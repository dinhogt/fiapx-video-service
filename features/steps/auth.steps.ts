import assert from 'node:assert/strict';
import { Given, Then, When } from '@cucumber/cucumber';
import { asRecord, asString } from '../support/http';
import type { E2eWorld } from '../support/world';

Given('um usuário {string} ainda não cadastrado', function (this: E2eWorld, label: string) {
  this.alias(label);
});

Given(
  'um usuário {string} cadastrado e autenticado',
  async function (this: E2eWorld, label: string) {
    const user = this.alias(label);
    const register = await this.auth('POST', '/auth/register', {
      body: { name: user.name, email: user.email, password: user.password },
    });
    assert.equal(register.status, 201, register.text);
    user.id = asString(asRecord(register.body).id);

    const login = await this.auth('POST', '/auth/login', {
      body: { email: user.email, password: user.password },
    });
    assert.equal(login.status, 200, login.text);
    this.storeTokens(user, login.body);
  },
);

When(
  'o usuário {string} se cadastra com senha válida',
  async function (this: E2eWorld, label: string) {
    const user = this.alias(label);
    this.lastResponse = await this.auth('POST', '/auth/register', {
      body: { name: user.name, email: user.email, password: user.password },
    });
    if (this.lastResponse.status === 201) {
      user.id = asString(asRecord(this.lastResponse.body).id);
    }
  },
);

When(
  'o usuário {string} tenta cadastrar o mesmo e-mail novamente',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    this.lastResponse = await this.auth('POST', '/auth/register', {
      body: { name: user.name, email: user.email, password: user.password },
    });
  },
);

When(
  'o usuário {string} tenta login com senha incorreta',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    this.lastResponse = await this.auth('POST', '/auth/login', {
      body: { email: user.email, password: `${user.password}-errada` },
      headers: { 'x-client-ip': `e2e-${label}-${Date.now()}` },
    });
  },
);

When(
  'o usuário {string} falha o login {int} vezes em sequência',
  async function (this: E2eWorld, label: string, times: number) {
    const user = this.requireUser(label);
    const ip = `e2e-rate-${label}-${Date.now()}`;
    this.lastLoginIp = ip;
    for (let i = 0; i < times; i += 1) {
      this.lastResponse = await this.auth('POST', '/auth/login', {
        body: { email: user.email, password: `${user.password}-errada` },
        headers: { 'x-client-ip': ip },
      });
    }
  },
);

When(
  'o usuário {string} tenta login com senha incorreta no mesmo IP',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const ip = this.lastLoginIp ?? `e2e-rate-${label}-${Date.now()}`;
    this.lastResponse = await this.auth('POST', '/auth/login', {
      body: { email: user.email, password: `${user.password}-errada` },
      headers: { 'x-client-ip': ip },
    });
  },
);

When('o usuário {string} faz login com sucesso', async function (this: E2eWorld, label: string) {
  const user = this.requireUser(label);
  this.lastResponse = await this.auth('POST', '/auth/login', {
    body: { email: user.email, password: user.password },
  });
  if (this.lastResponse.status === 200) {
    this.storeTokens(user, this.lastResponse.body);
  }
});

When('o usuário {string} renova o refresh token', async function (this: E2eWorld, label: string) {
  const user = this.requireUser(label);
  const refreshToken = user.tokens?.refreshToken;
  assert.ok(refreshToken, 'refresh token ausente');
  this.lastResponse = await this.auth('POST', '/auth/refresh', {
    body: { refreshToken },
  });
  if (this.lastResponse.status === 200) {
    this.storeTokens(user, this.lastResponse.body);
  }
});

When(
  'o usuário {string} reapresenta o refresh token anterior',
  async function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    const previous = user.previousRefreshToken;
    assert.ok(previous, 'refresh token anterior ausente');
    this.lastResponse = await this.auth('POST', '/auth/refresh', {
      body: { refreshToken: previous },
    });
  },
);

When('o usuário {string} faz logout', async function (this: E2eWorld, label: string) {
  const user = this.requireUser(label);
  const token = user.tokens?.accessToken;
  assert.ok(token, 'access token ausente');
  this.lastResponse = await this.auth('POST', '/auth/logout', { token });
});

When(
  'o usuário {string} chama {string} sem token',
  async function (this: E2eWorld, _label: string, path: string) {
    this.lastResponse = await this.video('GET', path);
  },
);

When(
  'o usuário {string} chama {string} com o access token atual',
  async function (this: E2eWorld, label: string, path: string) {
    const user = this.requireUser(label);
    const token = user.tokens?.accessToken;
    assert.ok(token, 'access token ausente');
    this.lastResponse = await this.video('GET', path, { token });
  },
);

When(
  'o usuário {string} chama {string} com token de assinatura inválida',
  async function (this: E2eWorld, _label: string, path: string) {
    this.lastResponse = await this.video('GET', path, {
      token: 'not-a-valid.jwt.signature',
    });
  },
);

Then(
  'o usuário {string} deve possuir um novo par de tokens',
  function (this: E2eWorld, label: string) {
    const user = this.requireUser(label);
    assert.ok(user.tokens?.accessToken);
    assert.ok(user.tokens?.refreshToken);
    assert.ok(user.previousRefreshToken);
    assert.notEqual(user.tokens.refreshToken, user.previousRefreshToken);
  },
);
