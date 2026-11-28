/**
 * Exports the Nest OpenAPI document to docs/api/openapi-video.json (B1 / F3.11).
 */
import { NestFactory } from '@nestjs/core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AppModule } from '../src/app.module';
import { loadEnv } from '../src/infrastructure/config/env';
import { buildOpenApiDocument } from '../src/infrastructure/http/swagger';

async function main(): Promise<void> {
  Object.assign(process.env, {
    NODE_ENV: process.env.NODE_ENV ?? 'test',
    APP_ENV: process.env.APP_ENV ?? 'test',
    PORT: process.env.PORT ?? '3002',
    LOG_LEVEL: process.env.LOG_LEVEL ?? 'silent',
    DATABASE_URL:
      process.env.DATABASE_URL ??
      'postgresql://video_svc:change-me@localhost:5432/fiapx?schema=video&connection_limit=5&sslmode=disable',
    REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
    AWS_REGION: process.env.AWS_REGION ?? 'us-east-1',
    AWS_ENDPOINT: process.env.AWS_ENDPOINT ?? 'http://localhost:4566',
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ?? 'test',
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
    OTEL_SERVICE_NAME: process.env.OTEL_SERVICE_NAME ?? 'video-service',
    JWT_ISSUER: process.env.JWT_ISSUER ?? 'http://localhost:3001',
    JWT_AUDIENCE: process.env.JWT_AUDIENCE ?? 'fiapx-api',
    JWKS_URL: process.env.JWKS_URL ?? 'http://localhost:3001/.well-known/jwks.json',
    TRUST_GATEWAY_IP: process.env.TRUST_GATEWAY_IP ?? 'false',
    S3_BUCKET: process.env.S3_BUCKET ?? 'fiapx-local-videos',
    S3_PUBLIC_ENDPOINT: process.env.S3_PUBLIC_ENDPOINT ?? 'http://localhost:4566',
    VIDEO_PROCESS_QUEUE_URL:
      process.env.VIDEO_PROCESS_QUEUE_URL ??
      'http://localhost:4566/000000000000/fiapx-local-video-process',
    VIDEO_STATUS_QUEUE_URL:
      process.env.VIDEO_STATUS_QUEUE_URL ??
      'http://localhost:4566/000000000000/fiapx-local-video-status-updates',
  });

  const env = loadEnv();
  const app = await NestFactory.create(AppModule.forRoot(env), { logger: false });
  await app.init();

  const document = buildOpenApiDocument(app);
  const outPath = join(__dirname, '..', 'docs', 'api', 'openapi-video.json');
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${outPath} (${Object.keys(document.paths ?? {}).length} paths)`);

  await app.close();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
