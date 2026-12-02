import { readFileSync } from 'node:fs';

export async function uploadPresignedPost(params: {
  url: string;
  fields: Record<string, string>;
  filePath: string;
  fileName: string;
  contentType: string;
}): Promise<{ status: number; text: string }> {
  const bytes = readFileSync(params.filePath);
  const form = new FormData();
  for (const [key, value] of Object.entries(params.fields)) {
    form.append(key, value);
  }
  form.append(
    'file',
    new Blob([Uint8Array.from(bytes)], { type: params.contentType }),
    params.fileName,
  );

  const response = await fetch(params.url, { method: 'POST', body: form });
  const text = await response.text();
  return { status: response.status, text };
}
