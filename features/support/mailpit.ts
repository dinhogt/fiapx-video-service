import { e2eConfig } from './config';

export async function clearMailpit(): Promise<void> {
  await fetch(`${e2eConfig.mailpitApiUrl}/api/v1/messages`, { method: 'DELETE' });
}

export async function mailpitMessageCount(): Promise<number> {
  const response = await fetch(`${e2eConfig.mailpitApiUrl}/api/v1/messages`);
  if (!response.ok) {
    throw new Error(`Mailpit API ${response.status}`);
  }
  const body = (await response.json()) as { total?: number; messages?: unknown[] };
  if (typeof body.total === 'number') {
    return body.total;
  }
  return Array.isArray(body.messages) ? body.messages.length : 0;
}

export async function waitForMailpitMessage(minCount = 1): Promise<number> {
  const deadline = Date.now() + e2eConfig.pollTimeoutMs;
  while (Date.now() < deadline) {
    const count = await mailpitMessageCount();
    if (count >= minCount) {
      return count;
    }
    await new Promise((r) => setTimeout(r, e2eConfig.pollIntervalMs));
  }
  throw new Error(`Timeout aguardando e-mail no Mailpit (mínimo ${minCount})`);
}
