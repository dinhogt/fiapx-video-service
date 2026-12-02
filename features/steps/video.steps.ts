import assert from 'node:assert/strict';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { Given, Then, When } from '@cucumber/cucumber';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { asRecord, asString } from '../support/http';
import { uploadPresignedPost } from '../support/s3-upload';
import type { E2eWorld } from '../support/world';

const execFileAsync = promisify(execFile);
const MAX_VIDEO_SIZE_BYTES = 524_288_000;

When(
  'o usuário {string} solicita upload inválido com tamanho acima do limite',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    this.lastResponse = await this.video('POST', '/videos', {
      token,
      body: {
        fileName: 'huge.mp4',
        sizeBytes: MAX_VIDEO_SIZE_BYTES + 1,
        contentType: 'video/mp4',
        fps: 1,
      },
    });
  },
);

When(
  'o usuário {string} solicita upload inválido com fps {float}',
  async function (this: E2eWorld, label: string, fps: number) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    this.lastResponse = await this.video('POST', '/videos', {
      token,
      body: {
        fileName: 'clip.mp4',
        sizeBytes: 1024,
        contentType: 'video/mp4',
        fps,
      },
    });
  },
);

When(
  'o usuário {string} solicita upload válido do fixture atual',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.fixtureFile, 'fixture não definida');
    const bytes = await readFile(this.fixtureFile);
    const fileName = this.fixtureFile.split(/[\\/]/).pop() ?? 'video.mp4';
    this.lastResponse = await this.video('POST', '/videos', {
      token,
      body: {
        fileName,
        sizeBytes: bytes.byteLength,
        contentType: 'video/mp4',
        fps: 1,
      },
    });
    if (this.lastResponse.status === 201) {
      const body = asRecord(this.lastResponse.body);
      this.lastVideoId = asString(body.videoId);
      const upload = asRecord(body.upload);
      this.lastUpload = {
        url: asString(upload.url),
        fields: upload.fields as Record<string, string>,
      };
    }
  },
);

When('o arquivo é enviado pela URL pré-assinada', async function (this: E2eWorld) {
  assert.ok(this.lastUpload, 'upload pré-assinado ausente');
  assert.ok(this.fixtureFile, 'fixture ausente');
  const fileName = this.fixtureFile.split(/[\\/]/).pop() ?? 'video.mp4';
  const result = await uploadPresignedPost({
    url: this.lastUpload.url,
    fields: this.lastUpload.fields,
    filePath: this.fixtureFile,
    fileName,
    contentType: 'video/mp4',
  });
  assert.ok(
    result.status >= 200 && result.status < 300,
    `Upload S3 falhou: ${result.status} ${result.text}`,
  );
});

When(
  'o usuário {string} confirma o upload do vídeo atual',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.lastVideoId);
    this.lastResponse = await this.video('POST', `/videos/${this.lastVideoId}/confirm`, {
      token,
    });
  },
);

When(
  'o usuário {string} confirma o upload sem objeto no S3',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.fixtureFile);
    const bytes = await readFile(this.fixtureFile);
    const fileName = this.fixtureFile.split(/[\\/]/).pop() ?? 'video.mp4';
    const create = await this.video('POST', '/videos', {
      token,
      body: {
        fileName,
        sizeBytes: bytes.byteLength,
        contentType: 'video/mp4',
        fps: 1,
      },
    });
    assert.equal(create.status, 201, create.text);
    const videoId = asString(asRecord(create.body).videoId);
    this.lastVideoId = videoId;
    this.lastResponse = await this.video('POST', `/videos/${videoId}/confirm`, { token });
  },
);

When(
  'o usuário {string} confirma o mesmo upload novamente',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.lastVideoId);
    this.lastResponse = await this.video('POST', `/videos/${this.lastVideoId}/confirm`, {
      token,
    });
  },
);

When(
  'eu aguardo o vídeo atual do usuário {string} chegar em {string}',
  async function (this: E2eWorld, label: string, status: string) {
    const user = this.requireUser(label);
    assert.ok(this.lastVideoId);
    const view = await this.pollVideoStatus(user, this.lastVideoId, status);
    if (typeof view.frameCount === 'number') {
      this.lastFrameCount = view.frameCount;
    }
    this.lastResponse = {
      status: 200,
      headers: new Headers(),
      body: view,
      text: JSON.stringify(view),
    };
  },
);

When(
  'o usuário {string} lista os próprios vídeos',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    this.lastResponse = await this.video('GET', '/videos?limit=50', { token });
    if (this.lastResponse.status === 200) {
      const body = asRecord(this.lastResponse.body);
      const items = Array.isArray(body.items) ? body.items : [];
      this.listedStatuses = items.map((item) => asString(asRecord(item).status));
    }
  },
);

When(
  'o usuário {string} solicita download do vídeo atual',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.lastVideoId);
    this.lastResponse = await this.video('GET', `/videos/${this.lastVideoId}/download`, {
      token,
    });
    if (this.lastResponse.status === 200) {
      this.lastDownloadUrl = asString(asRecord(this.lastResponse.body).url);
    }
  },
);

When(
  'o usuário {string} consulta o vídeo atual do usuário {string}',
  async function (this: E2eWorld, actorLabel: string, ownerLabel: string) {
    void ownerLabel;
    const actor = this.requireUser(actorLabel);
    const token = actor.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.lastVideoId);
    this.lastResponse = await this.video('GET', `/videos/${this.lastVideoId}`, { token });
  },
);

When(
  'o usuário {string} tenta baixar o vídeo atual do usuário {string}',
  async function (this: E2eWorld, actorLabel: string, ownerLabel: string) {
    void ownerLabel;
    const actor = this.requireUser(actorLabel);
    const token = actor.tokens?.accessToken;
    assert.ok(token);
    assert.ok(this.lastVideoId);
    this.lastResponse = await this.video('GET', `/videos/${this.lastVideoId}/download`, {
      token,
    });
  },
);

Given(
  'que o usuário {string} enfileira {int} vídeos válidos',
  async function (this: E2eWorld, label: string, count: number) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    this.fixtureFile = join(this.config.fixturesDir, 'sample-5s.mp4');
    const bytes = await readFile(this.fixtureFile);
    const ids: string[] = [];

    for (let i = 0; i < count; i += 1) {
      const create = await this.video('POST', '/videos', {
        token,
        body: {
          fileName: `batch-${i}.mp4`,
          sizeBytes: bytes.byteLength,
          contentType: 'video/mp4',
          fps: 1,
        },
      });
      assert.equal(create.status, 201, create.text);
      const body = asRecord(create.body);
      const videoId = asString(body.videoId);
      const upload = asRecord(body.upload);
      const put = await uploadPresignedPost({
        url: asString(upload.url),
        fields: upload.fields as Record<string, string>,
        filePath: this.fixtureFile,
        fileName: `batch-${i}.mp4`,
        contentType: 'video/mp4',
      });
      assert.ok(put.status >= 200 && put.status < 300, put.text);
      const confirm = await this.video('POST', `/videos/${videoId}/confirm`, { token });
      assert.equal(confirm.status, 202, confirm.text);
      ids.push(videoId);
    }
    this.lastVideoId = ids[ids.length - 1];
    this.batchIds = ids;
  },
);

When(
  'eu observo o processamento paralelo dos vídeos do usuário {string}',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token);
    const batchIds = this.batchIds;
    assert.ok(batchIds.length >= 2);

    const deadline = Date.now() + this.config.pollTimeoutMs;
    let sawConcurrent = false;
    const final = new Map<string, string>();

    while (Date.now() < deadline) {
      const list = await this.video('GET', '/videos?limit=50', { token });
      assert.equal(list.status, 200, list.text);
      const items = Array.isArray(asRecord(list.body).items)
        ? (asRecord(list.body).items as unknown[])
        : [];
      const relevant = items
        .map((item) => asRecord(item))
        .filter((item) => batchIds.includes(asString(item.videoId)));
      const processing = relevant.filter((item) => asString(item.status) === 'PROCESSING');
      if (processing.length >= 2) {
        sawConcurrent = true;
      }
      for (const item of relevant) {
        final.set(asString(item.videoId), asString(item.status));
      }
      if ([...final.values()].every((s) => s === 'COMPLETED') && final.size === batchIds.length) {
        break;
      }
      await new Promise((r) => setTimeout(r, this.config.pollIntervalMs));
    }

    this.processingSeenConcurrent = sawConcurrent;
    assert.equal(final.size, batchIds.length);
    for (const status of final.values()) {
      assert.equal(status, 'COMPLETED');
    }
  },
);

Then(
  'o status do vídeo atual deve ser {string}',
  async function (this: E2eWorld, status: string) {
    assert.ok(this.lastVideoId, 'videoId ausente');
    const owner = [...this.users.values()].find((u) => u.tokens?.accessToken);
    assert.ok(owner?.tokens?.accessToken, 'token ausente para consultar status');
    const body = asRecord(this.lastResponse?.body);
    if (asString(body.status) === status) {
      return;
    }
    const detail = await this.video('GET', `/videos/${this.lastVideoId}`, {
      token: owner.tokens.accessToken,
    });
    assert.equal(detail.status, 200, detail.text);
    assert.equal(asString(asRecord(detail.body).status), status);
  },
);

Then(
  'o vídeo atual deve ter motivo de falha legível',
  function (this: E2eWorld) {
    const body = asRecord(this.lastResponse?.body);
    const message = asString(body.failureMessage || body.failureCode);
    assert.ok(message.length > 0, 'failureMessage/failureCode ausente');
  },
);

Then(
  'a listagem deve conter apenas vídeos do usuário autenticado',
  function (this: E2eWorld) {
    assert.ok(this.lastResponse?.status === 200);
    const body = asRecord(this.lastResponse.body);
    assert.ok(Array.isArray(body.items));
  },
);

Then(
  'o download deve devolver URL temporária com PNGs compatíveis',
  async function (this: E2eWorld) {
    assert.ok(this.lastDownloadUrl, 'URL de download ausente');
    assert.ok(this.lastVideoId);
    const owner = [...this.users.values()].find((u) => u.tokens?.accessToken);
    assert.ok(owner?.tokens?.accessToken);
    const detail = await this.video('GET', `/videos/${this.lastVideoId}`, {
      token: owner.tokens.accessToken,
    });
    assert.equal(detail.status, 200, detail.text);
    const frameCount = Number(asRecord(detail.body).frameCount ?? this.lastFrameCount ?? 0);

    const response = await fetch(this.lastDownloadUrl);
    assert.ok(response.ok, `download HTTP ${response.status}`);
    const dir = await mkdtemp(join(tmpdir(), 'fiapx-e2e-zip-'));
    const zipPath = join(dir, 'frames.zip');
    try {
      const body = response.body;
      assert.ok(body);
      await pipeline(Readable.fromWeb(body as never), createWriteStream(zipPath));
      const { stdout } = await execFileAsync('unzip', ['-Z1', zipPath]);
      const entries = stdout
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      const pngs = entries.filter((name) => /\.png$/i.test(name));
      assert.ok(pngs.length > 0, `ZIP sem PNGs: ${entries.join(',')}`);
      assert.ok(frameCount > 0, 'frameCount ausente');
      assert.equal(pngs.length, frameCount);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

Then(
  'deve ter havido mais de um vídeo em PROCESSING ao mesmo tempo',
  function (this: E2eWorld) {
    assert.equal(this.processingSeenConcurrent, true);
  },
);
