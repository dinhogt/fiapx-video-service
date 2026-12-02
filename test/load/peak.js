/**
 * F6.4 / AC-70 — pico de 50 uploads simultâneos.
 *
 * Uso:
 *   k6 run -e AUTH_BASE_URL=http://localhost:3001 \
 *          -e VIDEO_BASE_URL=http://localhost:3002 \
 *          test/load/peak.js
 *
 * Variáveis opcionais:
 *   PASSWORD, VUS (default 50), POLL_INTERVAL_MS, POLL_TIMEOUT_MS,
 *   VIDEO_FILE (path relativo ao CWD), FPS, REQUIRE_FINAL (default true)
 */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { FormData } from 'https://jslib.k6.io/formdata/0.0.2/index.js';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.4/index.js';

const AUTH_BASE = (__ENV.AUTH_BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
const VIDEO_BASE = (__ENV.VIDEO_BASE_URL || 'http://localhost:3002').replace(/\/$/, '');
const PASSWORD = __ENV.PASSWORD || 'LocalTestPassword1!';
const VUS = Number(__ENV.VUS || 50);
const POLL_INTERVAL_MS = Number(__ENV.POLL_INTERVAL_MS || 2000);
const POLL_TIMEOUT_MS = Number(__ENV.POLL_TIMEOUT_MS || 600000);
const FPS = Number(__ENV.FPS || 1);
const REQUIRE_FINAL = String(__ENV.REQUIRE_FINAL || 'true').toLowerCase() !== 'false';
// open() é relativo ao arquivo do script (test/load/), não ao CWD.
const VIDEO_FILE = __ENV.VIDEO_FILE || '../fixtures/sample-5s.mp4';

const videoBytes = open(VIDEO_FILE, 'b');
const videoFileName = VIDEO_FILE.split(/[\\/]/).pop() || 'sample-5s.mp4';
const videoSize = videoBytes.byteLength;

const finalOk = new Rate('video_final_ok');
const completedCount = new Counter('videos_completed');
const failedCount = new Counter('videos_failed');
const stuckQueued = new Counter('videos_stuck_queued');
const endToEndMs = new Trend('video_e2e_ms', true);

export const options = {
  scenarios: {
    peak_uploads: {
      executor: 'shared-iterations',
      vus: VUS,
      iterations: VUS,
      maxDuration: '20m',
    },
  },
  thresholds: {
    checks: ['rate>0.99'],
    http_req_failed: ['rate<0.05'],
    video_final_ok: REQUIRE_FINAL ? ['rate==1'] : ['rate>=0'],
    videos_stuck_queued: ['count==0'],
  },
};

function jsonHeaders(token) {
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

/**
 * Um único usuário no setup: o rate limit de login é 5/IP/min (S-01 / AC-12).
 * AC-70 exige 50 uploads simultâneos, não 50 contas.
 */
export function setup() {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `k6.peak.${stamp}@fiapx.local`;
  const name = 'K6 Peak Load';

  // TRUST_GATEWAY_IP=true no auth local de carga: evita bater o limite 5/IP/min do setup.
  const setupHeaders = Object.assign(jsonHeaders(), { 'x-client-ip': `k6-peak-setup-${stamp}` });

  const reg = http.post(
    `${AUTH_BASE}/auth/register`,
    JSON.stringify({ name, email, password: PASSWORD }),
    { headers: setupHeaders },
  );
  if (reg.status !== 201) {
    throw new Error(`setup register failed: ${reg.status} ${reg.body}`);
  }

  const login = http.post(
    `${AUTH_BASE}/auth/login`,
    JSON.stringify({ email, password: PASSWORD }),
    { headers: setupHeaders },
  );
  if (login.status !== 200) {
    throw new Error(`setup login failed: ${login.status} ${login.body}`);
  }
  const body = login.json();
  return { accessToken: body.accessToken, email };
}

function uploadPresigned(upload, fileName) {
  const fd = new FormData();
  const fields = upload.fields || {};
  for (const key of Object.keys(fields)) {
    fd.append(key, String(fields[key]));
  }
  fd.append('file', http.file(videoBytes, fileName, 'video/mp4'));

  const res = http.post(upload.url, fd.body(), {
    headers: { 'Content-Type': 'multipart/form-data; boundary=' + fd.boundary },
    tags: { name: 'S3PresignedPost' },
  });
  return check(res, { 's3 upload 2xx': (r) => r.status >= 200 && r.status < 300 });
}

function pollUntilFinal(token, videoId) {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  let last = null;
  while (Date.now() < deadline) {
    const res = http.get(`${VIDEO_BASE}/videos/${videoId}`, {
      headers: jsonHeaders(token),
      tags: { name: 'GetVideo' },
    });
    if (res.status === 200) {
      last = res.json();
      const status = last.status;
      if (status === 'COMPLETED' || status === 'FAILED') {
        return last;
      }
    }
    sleep(POLL_INTERVAL_MS / 1000);
  }
  return last;
}

export default function (data) {
  const started = Date.now();
  const token = data && data.accessToken;
  if (!token) {
    finalOk.add(0);
    return;
  }

  const create = http.post(
    `${VIDEO_BASE}/videos`,
    JSON.stringify({
      fileName: `peak-${__VU}-${__ITER}-${videoFileName}`,
      sizeBytes: videoSize,
      contentType: 'video/mp4',
      fps: FPS,
    }),
    { headers: jsonHeaders(token), tags: { name: 'CreateVideo' } },
  );
  const created = check(create, { 'create 201': (r) => r.status === 201 });
  if (!created) {
    finalOk.add(0);
    return;
  }
  const createdBody = create.json();
  const videoId = createdBody.videoId;

  if (!uploadPresigned(createdBody.upload, videoFileName)) {
    finalOk.add(0);
    return;
  }

  const confirm = http.post(`${VIDEO_BASE}/videos/${videoId}/confirm`, null, {
    headers: jsonHeaders(token),
    tags: { name: 'ConfirmVideo' },
  });
  const confirmed = check(confirm, {
    'confirm 202': (r) => r.status === 202,
    'confirm QUEUED': (r) => {
      try {
        return r.json('status') === 'QUEUED';
      } catch (_) {
        return false;
      }
    },
  });
  if (!confirmed) {
    finalOk.add(0);
    return;
  }

  const finalView = pollUntilFinal(token, videoId);
  const status = finalView && finalView.status;
  const isFinal = status === 'COMPLETED' || status === 'FAILED';

  if (status === 'COMPLETED') {
    completedCount.add(1);
  } else if (status === 'FAILED') {
    failedCount.add(1);
  } else if (status === 'QUEUED' || status === 'PROCESSING' || !status) {
    stuckQueued.add(1);
  }

  const ok = check(
    { status },
    {
      'status final COMPLETED|FAILED': (s) => s.status === 'COMPLETED' || s.status === 'FAILED',
      'não ficou em QUEUED': (s) => s.status !== 'QUEUED',
    },
  );

  finalOk.add(ok && isFinal ? 1 : 0);
  endToEndMs.add(Date.now() - started);
}

export function handleSummary(data) {
  const metrics = data.metrics || {};
  const completed = (metrics.videos_completed && metrics.videos_completed.values.count) || 0;
  const failed = (metrics.videos_failed && metrics.videos_failed.values.count) || 0;
  const stuck = (metrics.videos_stuck_queued && metrics.videos_stuck_queued.values.count) || 0;
  const finalRate =
    (metrics.video_final_ok && metrics.video_final_ok.values.rate) != null
      ? metrics.video_final_ok.values.rate
      : 0;

  const report = {
    generatedAt: new Date().toISOString(),
    criterion: 'AC-70',
    scenario: {
      vus: VUS,
      iterations: VUS,
      authBaseUrl: AUTH_BASE,
      videoBaseUrl: VIDEO_BASE,
      videoFile: VIDEO_FILE,
      fps: FPS,
      requireFinal: REQUIRE_FINAL,
    },
    results: {
      completed,
      failed,
      stuckQueued: stuck,
      finalOkRate: finalRate,
      allTerminal: stuck === 0 && completed + failed === VUS,
      zeroQueued: stuck === 0,
    },
    rawThresholds: data.thresholds || {},
  };

  const md = [
    '# Relatório k6 — pico (AC-70)',
    '',
    `- Gerado em: \`${report.generatedAt}\``,
    `- VUs / iterações: **${VUS}**`,
    `- Fixture: \`${VIDEO_FILE}\` (${videoSize} bytes), fps=${FPS}`,
    `- AUTH: \`${AUTH_BASE}\` · VIDEO: \`${VIDEO_BASE}\``,
    '',
    '## Resultado',
    '',
    `| Métrica | Valor |`,
    `|---|---|`,
    `| COMPLETED | ${completed} |`,
    `| FAILED | ${failed} |`,
    `| stuck QUEUED/PROCESSING | ${stuck} |`,
    `| video_final_ok rate | ${(finalRate * 100).toFixed(1)}% |`,
    `| 100% terminal (COMPLETED\\|FAILED) | ${report.results.allTerminal ? 'SIM' : 'NÃO'} |`,
    `| 0 em QUEUED após drenagem | ${report.results.zeroQueued ? 'SIM' : 'NÃO'} |`,
    '',
    '## Como reproduzir',
    '',
    '```bash',
    'k6 run -e AUTH_BASE_URL=http://localhost:3001 -e VIDEO_BASE_URL=http://localhost:3002 test/load/peak.js',
    '```',
    '',
    'Homolog: apontar `AUTH_BASE_URL`/`VIDEO_BASE_URL` para o API Gateway.',
    '',
  ].join('\n');

  return {
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
    'docs/qa/k6-peak-summary.json': JSON.stringify(report, null, 2),
    'docs/qa/k6-peak-report.md': md,
  };
}
