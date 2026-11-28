import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createServer, type Server } from 'node:http';
import { exportJWK, generateKeyPair, type KeyLike, type JWK } from 'jose';
import { AppModule } from '../../src/app.module';
import { loadEnv } from '../../src/infrastructure/config/env';
import { ProblemDetailsFilter } from '../../src/interfaces/http/problem-details.filter';
import { applyIntegrationEnv, type IntegrationInfra } from './integration-infra';

export type VideoIntBoot = {
  app: NestExpressApplication;
  jwksServer: Server;
  infra: IntegrationInfra;
  privateKey: KeyLike;
  jwk: JWK;
  kid: string;
};

export async function startJwksServer(jwk: object): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    if (req.url === '/jwks.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind JWKS server');
  }
  return { server, url: `http://127.0.0.1:${address.port}/jwks.json` };
}

/** Boots Nest video-service against compose or Testcontainers (CI). */
export async function bootVideoIntApp(options: {
  kid: string;
  issuer?: string;
  audience?: string;
  extraEnv?: Record<string, string>;
}): Promise<VideoIntBoot> {
  const issuer = options.issuer ?? 'http://issuer.test';
  const audience = options.audience ?? 'fiapx-api';
  const keys = await generateKeyPair('RS256');
  const jwk = await exportJWK(keys.publicKey);
  jwk.kid = options.kid;
  jwk.alg = 'RS256';
  jwk.use = 'sig';
  const started = await startJwksServer(jwk);

  const infra = await applyIntegrationEnv({
    NODE_ENV: 'test',
    APP_ENV: 'test',
    PORT: '3002',
    LOG_LEVEL: 'silent',
    OTEL_SERVICE_NAME: 'video-service',
    JWT_ISSUER: issuer,
    JWT_AUDIENCE: audience,
    JWKS_URL: started.url,
    TRUST_GATEWAY_IP: 'false',
    ...options.extraEnv,
  });

  const env = loadEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    logger: false,
  });
  app.useGlobalFilters(new ProblemDetailsFilter());
  await app.init();

  return {
    app,
    jwksServer: started.server,
    infra,
    privateKey: keys.privateKey,
    jwk,
    kid: options.kid,
  };
}

export async function closeVideoIntApp(boot: VideoIntBoot): Promise<void> {
  await boot.app.close();
  await new Promise<void>((resolve, reject) => {
    boot.jwksServer.close((error) => (error ? reject(error) : resolve()));
  });
}
