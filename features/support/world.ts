import { setWorldConstructor, World } from '@cucumber/cucumber';
import { e2eConfig, type E2eConfig } from './config';
import { asRecord, asString, httpRequest, type HttpResponse } from './http';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface UserContext {
  name: string;
  email: string;
  password: string;
  id?: string;
  tokens?: TokenPair;
  previousRefreshToken?: string;
}

export class E2eWorld extends World {
  readonly config: E2eConfig = e2eConfig;
  users = new Map<string, UserContext>();
  lastResponse?: HttpResponse;
  lastVideoId?: string;
  lastUpload?: {
    url: string;
    fields: Record<string, string>;
  };
  lastDownloadUrl?: string;
  lastFrameCount?: number;
  listedStatuses: string[] = [];
  processingSeenConcurrent = false;
  fixtureFile?: string;
  batchIds: string[] = [];
  lastLoginIp?: string;

  alias(label: string): UserContext {
    const key = label.trim().toLowerCase();
    const existing = this.users.get(key);
    if (existing) {
      return existing;
    }
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const created: UserContext = {
      name: `E2E ${label}`,
      email: `e2e.${key}.${stamp}@fiapx.local`,
      password: this.config.password,
    };
    this.users.set(key, created);
    return created;
  }

  requireUser(label: string): UserContext {
    const user = this.users.get(label.trim().toLowerCase());
    if (!user) {
      throw new Error(`Usuário "${label}" ainda não foi preparado no cenário`);
    }
    return user;
  }

  async auth(
    method: string,
    path: string,
    options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<HttpResponse> {
    this.lastResponse = await httpRequest(this.config.authBaseUrl, method, path, options);
    return this.lastResponse;
  }

  async video(
    method: string,
    path: string,
    options: { token?: string; body?: unknown; headers?: Record<string, string> } = {},
  ): Promise<HttpResponse> {
    this.lastResponse = await httpRequest(this.config.videoBaseUrl, method, path, options);
    return this.lastResponse;
  }

  storeTokens(user: UserContext, body: unknown): void {
    const record = asRecord(body);
    const accessToken = asString(record.accessToken);
    const refreshToken = asString(record.refreshToken);
    if (!accessToken || !refreshToken) {
      throw new Error(`TokenPair incompleto: ${JSON.stringify(body)}`);
    }
    if (user.tokens?.refreshToken) {
      user.previousRefreshToken = user.tokens.refreshToken;
    }
    user.tokens = { accessToken, refreshToken };
  }

  async pollVideoStatus(
    user: UserContext,
    videoId: string,
    expected: string | string[],
  ): Promise<Record<string, unknown>> {
    const wanted = new Set(Array.isArray(expected) ? expected : [expected]);
    const deadline = Date.now() + this.config.pollTimeoutMs;
    let last: Record<string, unknown> | undefined;
    while (Date.now() < deadline) {
      const token = user.tokens?.accessToken;
      if (!token) {
        throw new Error('Access token ausente para polling');
      }
      const response = await this.video('GET', `/videos/${videoId}`, { token });
      if (response.status === 200) {
        last = asRecord(response.body);
        const status = asString(last.status);
        if (wanted.has(status)) {
          return last;
        }
      }
      await new Promise((r) => setTimeout(r, this.config.pollIntervalMs));
    }
    throw new Error(
      `Timeout aguardando status ${[...wanted].join('|')} em ${videoId}; último=${JSON.stringify(last)}`,
    );
  }
}

setWorldConstructor(E2eWorld);
