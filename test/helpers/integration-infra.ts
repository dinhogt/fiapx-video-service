import { CreateBucketCommand, PutBucketEncryptionCommand, S3Client } from '@aws-sdk/client-s3';
import { CreateQueueCommand, GetQueueAttributesCommand, SQSClient } from '@aws-sdk/client-sqs';
import { LocalstackContainer, type StartedLocalStackContainer } from '@testcontainers/localstack';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

export type IntegrationInfra = {
  databaseUrl: string;
  redisUrl: string;
  awsEndpoint: string;
  s3Bucket: string;
  videoProcessQueueUrl: string;
  videoStatusQueueUrl: string;
};

type Started = {
  postgres: StartedPostgreSqlContainer;
  redis: StartedRedisContainer;
  localstack: StartedLocalStackContainer;
  urls: IntegrationInfra;
};

const RUNTIME_FILE = join(__dirname, '.integration-runtime.json');

let started: Started | undefined;
let starting: Promise<IntegrationInfra> | undefined;

const LOCAL_DATABASE_URL =
  'postgresql://video_svc:change-me@localhost:5432/fiapx?schema=video&connection_limit=5&sslmode=disable';
const LOCAL_REDIS_URL = 'redis://localhost:6379';
const LOCAL_AWS_ENDPOINT = 'http://localhost:4566';
const LOCAL_BUCKET = 'fiapx-local-videos';
const LOCAL_PROCESS_QUEUE = `${LOCAL_AWS_ENDPOINT}/000000000000/fiapx-local-video-process`;
const LOCAL_STATUS_QUEUE = `${LOCAL_AWS_ENDPOINT}/000000000000/fiapx-local-video-status-updates`;

function readRuntimeFile(): IntegrationInfra | undefined {
  if (!existsSync(RUNTIME_FILE)) {
    return undefined;
  }
  return JSON.parse(readFileSync(RUNTIME_FILE, 'utf8')) as IntegrationInfra;
}

function writeRuntimeFile(urls: IntegrationInfra): void {
  writeFileSync(RUNTIME_FILE, JSON.stringify(urls), 'utf8');
}

function preferLocalCompose(): boolean {
  if (process.env.CI === 'true' || process.env.USE_TESTCONTAINERS === 'true') {
    return false;
  }
  return true;
}

async function canReachPostgres(url: string): Promise<boolean> {
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 1_500 });
  try {
    await client.connect();
    await client.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function bootstrapPostgres(postgres: StartedPostgreSqlContainer): Promise<string> {
  const baseUrl = postgres.getConnectionUri();
  const client = new Client({ connectionString: baseUrl });
  await client.connect();
  try {
    await client.query('CREATE SCHEMA IF NOT EXISTS video');
  } finally {
    await client.end();
  }

  const databaseUrl = `${baseUrl}?schema=video&connection_limit=5&sslmode=disable`;
  execFileSync('yarn', ['prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'inherit',
  });
  return databaseUrl;
}

async function createQueue(sqs: SQSClient, name: string, visibility: string): Promise<string> {
  const created = await sqs.send(
    new CreateQueueCommand({
      QueueName: name,
      Attributes: {
        VisibilityTimeout: visibility,
        MessageRetentionPeriod: '345600',
        ReceiveMessageWaitTimeSeconds: '20',
      },
    }),
  );
  return created.QueueUrl!;
}

async function bootstrapLocalstack(endpoint: string): Promise<{
  bucket: string;
  processQueueUrl: string;
  statusQueueUrl: string;
}> {
  const credentials = { accessKeyId: 'test', secretAccessKey: 'test' };
  const region = 'us-east-1';
  const sqs = new SQSClient({ region, endpoint, credentials });
  const s3 = new S3Client({ region, endpoint, credentials, forcePathStyle: true });

  const processQueueUrl = await createQueue(sqs, 'fiapx-local-video-process', '120');
  const statusQueueUrl = await createQueue(sqs, 'fiapx-local-video-status-updates', '30');

  const bucket = 'fiapx-local-videos';
  try {
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  } catch {
    // already exists
  }
  try {
    await s3.send(
      new PutBucketEncryptionCommand({
        Bucket: bucket,
        ServerSideEncryptionConfiguration: {
          Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }],
        },
      }),
    );
  } catch {
    // LocalStack may ignore encryption config
  }

  await sqs.send(
    new GetQueueAttributesCommand({
      QueueUrl: processQueueUrl,
      AttributeNames: ['QueueArn'],
    }),
  );

  return { bucket, processQueueUrl, statusQueueUrl };
}

async function startTestcontainers(): Promise<IntegrationInfra> {
  const [postgres, redis, localstack] = await Promise.all([
    new PostgreSqlContainer('postgres:16-alpine').withDatabase('fiapx').start(),
    new RedisContainer('redis:7-alpine').start(),
    new LocalstackContainer('localstack/localstack:4')
      .withEnvironment({ SERVICES: 's3,sqs,sns' })
      .start(),
  ]);

  const databaseUrl = await bootstrapPostgres(postgres);
  const redisUrl = redis.getConnectionUrl();
  const awsEndpoint = localstack.getConnectionUri();
  const aws = await bootstrapLocalstack(awsEndpoint);

  const urls: IntegrationInfra = {
    databaseUrl,
    redisUrl,
    awsEndpoint,
    s3Bucket: aws.bucket,
    videoProcessQueueUrl: aws.processQueueUrl,
    videoStatusQueueUrl: aws.statusQueueUrl,
  };
  started = { postgres, redis, localstack, urls };
  writeRuntimeFile(urls);
  return urls;
}

/**
 * Ensures Postgres + Redis + LocalStack (S3/SQS) for *.int-spec.ts.
 * Prefer local compose when reachable; otherwise start Testcontainers (CI).
 */
export async function ensureIntegrationInfra(): Promise<IntegrationInfra> {
  if (started) {
    return started.urls;
  }
  const fromFile = readRuntimeFile();
  if (fromFile) {
    return fromFile;
  }
  if (starting) {
    return starting;
  }

  starting = (async () => {
    const existing = readRuntimeFile();
    if (existing) {
      return existing;
    }
    if (preferLocalCompose()) {
      const databaseUrl = process.env.DATABASE_URL ?? LOCAL_DATABASE_URL;
      const redisUrl = process.env.REDIS_URL ?? LOCAL_REDIS_URL;
      const awsEndpoint = process.env.AWS_ENDPOINT ?? LOCAL_AWS_ENDPOINT;
      if (await canReachPostgres(databaseUrl)) {
        return {
          databaseUrl,
          redisUrl,
          awsEndpoint,
          s3Bucket: process.env.S3_BUCKET ?? LOCAL_BUCKET,
          videoProcessQueueUrl: process.env.VIDEO_PROCESS_QUEUE_URL ?? LOCAL_PROCESS_QUEUE,
          videoStatusQueueUrl: process.env.VIDEO_STATUS_QUEUE_URL ?? LOCAL_STATUS_QUEUE,
        };
      }
    }
    return startTestcontainers();
  })();

  try {
    return await starting;
  } finally {
    starting = undefined;
  }
}

export async function applyIntegrationEnv(
  overrides: Record<string, string> = {},
): Promise<IntegrationInfra> {
  const infra = await ensureIntegrationInfra();
  Object.assign(process.env, {
    DATABASE_URL: infra.databaseUrl,
    REDIS_URL: infra.redisUrl,
    AWS_ENDPOINT: infra.awsEndpoint,
    AWS_REGION: 'us-east-1',
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID ?? 'test',
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY ?? 'test',
    S3_BUCKET: infra.s3Bucket,
    S3_PUBLIC_ENDPOINT: infra.awsEndpoint,
    VIDEO_PROCESS_QUEUE_URL: infra.videoProcessQueueUrl,
    VIDEO_STATUS_QUEUE_URL: infra.videoStatusQueueUrl,
    ...overrides,
  });
  return infra;
}

export async function stopIntegrationInfra(): Promise<void> {
  if (!started) {
    return;
  }
  const current = started;
  started = undefined;
  await Promise.allSettled([
    current.postgres.stop(),
    current.redis.stop(),
    current.localstack.stop(),
  ]);
}
