import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function loadEnvFile(path: string): void {
  if (!existsSync(path)) {
    return;
  }
  for (const raw of readFileSync(path, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) {
      continue;
    }
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(resolve(process.cwd(), '.env.e2e'));

function flag(name: string): boolean {
  const value = (process.env[name] ?? '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

function requiredNumber(name: string, fallback: number): number {
  const raw = (process.env[name] ?? '').trim();
  if (!raw) {
    return fallback;
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export const e2eConfig = {
  authBaseUrl: (process.env.E2E_AUTH_BASE_URL ?? 'http://localhost:3001').replace(/\/$/, ''),
  videoBaseUrl: (process.env.E2E_VIDEO_BASE_URL ?? 'http://localhost:3002').replace(/\/$/, ''),
  mailpitApiUrl: (process.env.E2E_MAILPIT_API_URL ?? 'http://localhost:8025').replace(/\/$/, ''),
  localstackUrl: (process.env.E2E_LOCALSTACK_URL ?? 'http://localhost:4566').replace(/\/$/, ''),
  password: process.env.E2E_PASSWORD ?? 'LocalTestPassword1!',
  pollIntervalMs: requiredNumber('E2E_POLL_INTERVAL_MS', 2_000),
  pollTimeoutMs: requiredNumber('E2E_POLL_TIMEOUT_MS', 180_000),
  httpTimeoutMs: requiredNumber('E2E_HTTP_TIMEOUT_MS', 15_000),
  appsReady: flag('E2E_APPS_READY'),
  shortTtlReady: flag('E2E_SHORT_TTL_READY'),
  workerParallelReady: flag('E2E_WORKER_PARALLEL_READY'),
  accessTtlWaitSeconds: requiredNumber('E2E_ACCESS_TTL_WAIT_SECONDS', 0),
  idleTtlWaitSeconds: requiredNumber('E2E_IDLE_TTL_WAIT_SECONDS', 0),
  absoluteTtlWaitSeconds: requiredNumber('E2E_ABSOLUTE_TTL_WAIT_SECONDS', 0),
  fixturesDir: resolve(process.cwd(), 'test/fixtures'),
};

export type E2eConfig = typeof e2eConfig;
