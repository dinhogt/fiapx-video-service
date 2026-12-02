import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { resolve } from 'node:path';
import { e2eConfig } from '../support/config';
import { clearMailpit, waitForMailpitMessage } from '../support/mailpit';
import type { E2eWorld } from '../support/world';

Given('que a infraestrutura local está disponível', async function (this: E2eWorld) {
  const mailpit = await fetch(`${e2eConfig.mailpitApiUrl}/api/v1/info`);
  assert.equal(mailpit.ok, true, `Mailpit indisponível em ${e2eConfig.mailpitApiUrl}`);

  const health = await fetch(`${e2eConfig.localstackUrl}/_localstack/health`);
  assert.equal(health.ok, true, `LocalStack indisponível em ${e2eConfig.localstackUrl}`);
});

Given('que a caixa de e-mail do Mailpit está vazia', async function () {
  await clearMailpit();
});

Given(
  'que o arquivo de fixture {string} será usado no upload',
  function (this: E2eWorld, fileName: string) {
    this.fixtureFile = resolve(e2eConfig.fixturesDir, fileName);
  },
);

When('eu aguardo {int} segundos', async function (seconds: number) {
  await new Promise((r) => setTimeout(r, seconds * 1000));
});

When(
  'eu aguardo a expiração configurada em {string}',
  async function (this: E2eWorld, envName: string) {
    const map: Record<string, number> = {
      E2E_ACCESS_TTL_WAIT_SECONDS: this.config.accessTtlWaitSeconds,
      E2E_IDLE_TTL_WAIT_SECONDS: this.config.idleTtlWaitSeconds,
      E2E_ABSOLUTE_TTL_WAIT_SECONDS: this.config.absoluteTtlWaitSeconds,
    };
    const seconds = map[envName] ?? 0;
    if (seconds <= 0) {
      return 'pending';
    }
    await new Promise((r) => setTimeout(r, seconds * 1000));
  },
);

Then('a resposta HTTP deve ter status {int}', function (this: E2eWorld, status: number) {
  assert.equal(this.lastResponse?.status, status, this.lastResponse?.text);
});

Then(
  'a resposta não deve conter o campo {string}',
  function (this: E2eWorld, field: string) {
    const body = this.lastResponse?.body;
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      assert.equal(
        Object.prototype.hasOwnProperty.call(body, field),
        false,
        `Campo ${field} presente em ${JSON.stringify(body)}`,
      );
    }
  },
);

Then('um e-mail deve chegar no Mailpit', async function () {
  await waitForMailpitMessage(1);
});
