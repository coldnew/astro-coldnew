import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createMarketSettings } from './market-settings.mjs';

let root = '';
const saved = process.env.TIINGO_API_KEY;
beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'market-settings-'));
  delete process.env.TIINGO_API_KEY;
});
afterEach(async () => {
  if (saved === undefined) delete process.env.TIINGO_API_KEY;
  else process.env.TIINGO_API_KEY = saved;
  await rm(root, { recursive: true, force: true });
});

it('starts empty with daily sync on, and never shows the key', async () => {
  const settings = createMarketSettings(root);
  expect(await settings.publicSettings()).toEqual({
    autoSync: true,
    tiingoKey: 'none',
  });
  expect(
    await settings.save({ tiingoApiKey: ' abcdef0123456789 ', autoSync: false })
  ).toEqual({ autoSync: false, tiingoKey: 'settings' });
  expect(await settings.tiingoKey()).toBe('abcdef0123456789');
  const file = path.join(root, 'market-settings.json');
  expect((await stat(file)).mode & 0o777).toBe(0o600);
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
    schemaVersion: 1,
    tiingoApiKey: 'abcdef0123456789',
    autoSync: false,
  });
  // A blank key keeps the saved one; other fields change alone.
  await settings.save({ tiingoApiKey: '', autoSync: true });
  expect(await settings.tiingoKey()).toBe('abcdef0123456789');
  await settings.save({ clearTiingoKey: true });
  expect(await settings.publicSettings()).toEqual({
    autoSync: true,
    tiingoKey: 'none',
  });
});

it('falls back to the environment, checks input and the stored file', async () => {
  const settings = createMarketSettings(root);
  process.env.TIINGO_API_KEY = 'fromenvironment1';
  expect((await settings.publicSettings()).tiingoKey).toBe('environment');
  expect(await settings.tiingoKey()).toBe('fromenvironment1');
  // The settings page wins over the environment.
  await settings.save({ tiingoApiKey: 'fromsettings12345' });
  expect(await settings.tiingoKey()).toBe('fromsettings12345');
  await expect(
    settings.save({ tiingoApiKey: 'has space in it' })
  ).rejects.toThrow('金鑰格式無效');
  await expect(settings.save({ autoSync: 'yes' })).rejects.toThrow(
    '自動同步設定無效'
  );
  await writeFile(path.join(root, 'market-settings.json'), '{"x":1}');
  await expect(settings.publicSettings()).rejects.toThrow('格式無效');
  await writeFile(path.join(root, 'market-settings.json'), '{');
  await expect(settings.publicSettings()).rejects.toThrow('JSON 損毀');
});
