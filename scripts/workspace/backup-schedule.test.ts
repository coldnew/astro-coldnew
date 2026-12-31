import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
  backupName,
  createBackupService,
  listBackups,
  normalizeBackupSettings,
} from './backup-schedule.mjs';
import { restoreWorkspaceBackup } from './workspace-backup.mjs';

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

/** A workspace with its publications inside, like the real one. */
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'backup-schedule-'));
  roots.push(root);
  const workspace = path.join(root, 'workspace');
  const publications = path.join(workspace, 'publications', 'blog');
  const destination = path.join(root, 'nas');
  await mkdir(path.join(workspace, 'pages', 'diary'), { recursive: true });
  await mkdir(path.join(publications, 'snapshots'), { recursive: true });
  await mkdir(path.join(workspace, 'logs'), { recursive: true });
  await mkdir(destination);
  await writeFile(
    path.join(workspace, 'pages', 'diary', '2026-12-26.mdx'),
    '# 日記\n'
  );
  await writeFile(path.join(publications, 'manifest.json'), '{}');
  await writeFile(path.join(workspace, 'auth.json'), '{"password":"secret"}');
  await writeFile(path.join(workspace, 'logs', 'errors.jsonl'), '');
  await writeFile(
    path.join(workspace, 'backup-settings.json'),
    JSON.stringify({ frequency: 'daily', keep: 3, destination })
  );
  return { root, workspace, publications, destination };
}

test('settings fall back to safe defaults', () => {
  expect(
    normalizeBackupSettings({
      frequency: 'hourly',
      keep: 5,
      destination: 'rel',
    })
  ).toMatchObject({
    frequency: 'daily',
    keep: 7,
  });
  expect(normalizeBackupSettings({}).destination).toMatch(
    /SynologyDrive\/私人\/notes-backups$/
  );
  expect(backupName(new Date(2026, 11, 26, 9, 5, 7))).toBe(
    'notes-2026-12-26-090507'
  );
});

test('a backup made while serving restores, leaves secrets out and keeps the newest', async () => {
  const { root, workspace, publications, destination } = await setup();
  let clock = new Date(2026, 11, 20, 3, 0, 0).getTime();
  const backups = createBackupService({
    workspace,
    publications,
    now: () => new Date(clock),
  });
  expect(await backups.due()).toBe(true);
  for (let day = 0; day < 4; day++) {
    await backups.runNow();
    clock += 24 * 3600_000;
  }
  const list = await listBackups(destination);
  expect(list.map((entry) => entry.name)).toEqual([
    'notes-2026-12-23-030000',
    'notes-2026-12-22-030000',
    'notes-2026-12-21-030000',
  ]);
  clock -= 12 * 3600_000;
  expect(await backups.due()).toBe(false);

  const restored = path.join(root, 'restored');
  await restoreWorkspaceBackup({
    backup: path.join(destination, list[0].name),
    destination: restored,
    offline: true,
  });
  expect(
    await readFile(
      path.join(restored, 'workspace/pages/diary/2026-12-26.mdx'),
      'utf8'
    )
  ).toBe('# 日記\n');
  expect(
    await readdir(path.join(restored, 'workspace/publications/blog'))
  ).toContain('manifest.json');
  const top = await readdir(path.join(restored, 'workspace'));
  expect(top).not.toContain('auth.json');
  expect(top).not.toContain('logs');
});

test('a missing destination fails without creating it', async () => {
  const { workspace, publications, destination } = await setup();
  await rm(destination, { recursive: true });
  const errors: string[] = [];
  const backups = createBackupService({
    workspace,
    publications,
    onError: (message) => errors.push(message),
  });
  await expect(backups.runNow()).rejects.toThrow('找不到備份資料夾');
  expect(errors[0]).toContain('備份失敗');
  await expect(readdir(destination)).rejects.toThrow();
  expect((await backups.status()).last?.ok).toBe(false);
});

test('a missing backup folder is not due and is reported absent', async () => {
  const { workspace, publications, destination } = await setup();
  await rm(destination, { recursive: true });
  const backups = createBackupService({ workspace, publications });
  expect(await backups.due()).toBe(false);
  expect(await backups.status()).toMatchObject({
    destinationFound: false,
    backups: [],
  });
});
