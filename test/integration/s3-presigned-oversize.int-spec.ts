/**
 * Proves S3 enforces content-length-range (D25 / T01).
 * Production policy uses 1..524_288_000; uploading 501 MB is impractical in CI,
 * so we (1) assert the production Policy encodes that ceiling and (2) upload
 * bodySize = max+1 against the same Conditions shape on LocalStack.
 */
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { randomUUID } from 'node:crypto';
import { MAX_VIDEO_SIZE_BYTES } from '../../src/domain/video-file';
import type { VideoEnv } from '../../src/infrastructure/config/env';
import { S3PresignedPostAdapter } from '../../src/infrastructure/storage/s3-presigned-post.adapter';
import { applyIntegrationEnv } from '../helpers/integration-infra';

describe('S3 content-length-range (501 MB / D25)', () => {
  let client: S3Client;
  let env: VideoEnv;
  let bucket: string;

  beforeAll(async () => {
    const infra = await applyIntegrationEnv({
      NODE_ENV: 'test',
      APP_ENV: 'test',
      PORT: '3002',
      LOG_LEVEL: 'silent',
      OTEL_SERVICE_NAME: 'video-service',
      JWT_ISSUER: 'http://issuer.test',
      JWT_AUDIENCE: 'fiapx-api',
      JWKS_URL: 'http://issuer.test/jwks.json',
      TRUST_GATEWAY_IP: 'false',
    });
    bucket = infra.s3Bucket;
    env = {
      NODE_ENV: 'test',
      APP_ENV: 'test',
      PORT: 3002,
      LOG_LEVEL: 'silent',
      DATABASE_URL: infra.databaseUrl,
      REDIS_URL: infra.redisUrl,
      AWS_REGION: 'us-east-1',
      AWS_ENDPOINT: infra.awsEndpoint,
      AWS_ACCESS_KEY_ID: 'test',
      AWS_SECRET_ACCESS_KEY: 'test',
      OTEL_EXPORTER_OTLP_ENDPOINT: '',
      OTEL_SERVICE_NAME: 'video-service',
      JWT_ISSUER: 'http://issuer.test',
      JWT_AUDIENCE: 'fiapx-api',
      JWKS_URL: 'http://issuer.test/jwks.json',
      TRUST_GATEWAY_IP: false,
      S3_BUCKET: infra.s3Bucket,
      S3_PUBLIC_ENDPOINT: infra.awsEndpoint,
      VIDEO_PROCESS_QUEUE_URL: infra.videoProcessQueueUrl,
      VIDEO_STATUS_QUEUE_URL: infra.videoStatusQueueUrl,
    };
    client = new S3Client({
      region: 'us-east-1',
      endpoint: infra.awsEndpoint,
      forcePathStyle: true,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    });
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch {
      // already exists
    }
  }, 120_000);

  it('production adapter Policy encodes content-length-range 1..524288000', async () => {
    const adapter = new S3PresignedPostAdapter(env);
    const upload = await adapter.createPost({
      bucket,
      key: `raw/test/${randomUUID()}.mp4`,
      contentType: 'video/mp4',
      maxSizeBytes: MAX_VIDEO_SIZE_BYTES,
      expiresInSeconds: 900,
    });

    const policy = JSON.parse(Buffer.from(upload.fields.Policy, 'base64').toString('utf8')) as {
      conditions: unknown[];
    };
    const range = policy.conditions.find(
      (c) => Array.isArray(c) && c[0] === 'content-length-range',
    ) as [string, number, number] | undefined;
    expect(range).toEqual(['content-length-range', 1, MAX_VIDEO_SIZE_BYTES]);
    expect(MAX_VIDEO_SIZE_BYTES + 1).toBe(524_288_001);
  });

  it('LocalStack rejects POST body one byte over the signed max', async () => {
    const maxBytes = 1024;
    const key = `raw/test/${randomUUID()}.mp4`;
    const { url, fields } = await createPresignedPost(client, {
      Bucket: bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, maxBytes],
        ['eq', '$Content-Type', 'video/mp4'],
      ],
      Fields: { 'Content-Type': 'video/mp4' },
      Expires: 900,
    });

    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) {
      form.append(name, value);
    }
    form.append('file', new Blob([Buffer.alloc(maxBytes + 1)]), 'oversize.mp4');

    const response = await fetch(url, { method: 'POST', body: form });
    expect(response.ok).toBe(false);
    expect(response.status).toBeGreaterThanOrEqual(400);
  });
});
