import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { loadNotesTransport } from './notes-transport';

it('keeps HTTP as the default and requires both TLS files', async () => {
  expect(await loadNotesTransport({})).toEqual({
    tls: undefined,
    redirect: undefined,
  });
  await expect(
    loadNotesTransport({ NOTES_TLS_CERT: 'cert.pem' })
  ).rejects.toThrow('together');
  await expect(
    loadNotesTransport({ NOTES_TLS_KEY: 'key.pem' })
  ).rejects.toThrow('together');
});

it('rejects redirect configuration without TLS or a fixed HTTPS origin', async () => {
  for (const config of [
    { NOTES_HTTP_PORT: '4321' },
    { NOTES_TLS_CERT: 'cert', NOTES_TLS_KEY: 'key', NOTES_HTTP_PORT: '4321' },
    { NOTES_HTTPS_ORIGIN: 'https://localhost' },
  ])
    await expect(loadNotesTransport(config)).rejects.toThrow('requires');
});

it('rejects invalid redirect ports and origins before reading certificates', async () => {
  const base = {
    NOTES_TLS_CERT: 'cert',
    NOTES_TLS_KEY: 'key',
    NOTES_HTTP_PORT: '4321',
    NOTES_HTTPS_ORIGIN: 'https://localhost:8443',
  };
  for (const port of ['', '-1', '65536', '4.5', '0x50', 'abc'])
    await expect(
      loadNotesTransport({ ...base, NOTES_HTTP_PORT: port })
    ).rejects.toThrow('port');
  for (const origin of [
    'http://localhost',
    'https://user:pass@localhost',
    'https://localhost/path',
    'https://localhost/?query=1',
    'https://localhost/#hash',
  ])
    await expect(
      loadNotesTransport({ ...base, NOTES_HTTPS_ORIGIN: origin })
    ).rejects.toThrow('HTTPS origin');
});

it('fails closed on unreadable or malformed certificates', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-tls-config-'));
  try {
    const config = {
      NOTES_TLS_CERT: path.join(root, 'cert'),
      NOTES_TLS_KEY: path.join(root, 'key'),
    };
    await expect(loadNotesTransport(config)).rejects.toThrow('Unable to read');
    await writeFile(config.NOTES_TLS_CERT, 'not a certificate');
    await writeFile(config.NOTES_TLS_KEY, 'not a key');
    await expect(loadNotesTransport(config)).rejects.toThrow(
      'Invalid or mismatched'
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
