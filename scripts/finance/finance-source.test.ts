import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { validateFinanceSource } from './finance-source.mjs';
import { expectSplitRoundTrip } from './finance-split-roundtrip';
import { createFinanceStore } from './finance-store.mjs';

let root: string;
let stores: Awaited<ReturnType<typeof createFinanceStore>>[];
let store: Awaited<ReturnType<typeof createFinanceStore>>;
const source = () => path.join(root, 'finance/ledger.json');
const open = async (directory = root) => {
  const next = await createFinanceStore(directory);
  stores.push(next);
  return next;
};
const account = (name: string, workspace = 'personal') =>
  store.createAccount(workspace, {
    id: randomUUID(),
    name,
    currency: 'TWD',
    opening: '1000.29',
  });
const entry = (accountId: string, extra = {}) => ({
  id: randomUUID(),
  accountId,
  kind: 'expense',
  amount: '12.34',
  date: '2026-11-06',
  category: '飲食',
  memo: '保留原文與來源筆記',
  ...extra,
});
const exported = (workspace = 'personal') => {
  const { exportedAt, ...value } = store.exportData(workspace);
  return value;
};
const removeIndex = async () => {
  for (const name of [
    'finance.sqlite',
    'finance.sqlite-wal',
    'finance.sqlite-shm',
  ])
    await rm(path.join(root, 'data', name), { force: true });
};
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-source-'))
  );
  stores = [];
  store = await open();
});
afterEach(async () => {
  await expectSplitRoundTrip(root);
  vi.restoreAllMocks();
  for (const handle of stores)
    try {
      handle.close();
    } catch {}
  await rm(root, { recursive: true, force: true });
});
it('rebuilds every record and relation after deleting SQLite, without rewriting source', async () => {
  const bank = account('銀行'),
    cash = account('現金');
  account('Blog account', 'blog');
  const tx = store.createTransaction(
    'personal',
    entry(bank.id),
    'note-original'
  );
  store.createTransaction(
    'personal',
    entry(bank.id, { kind: 'transfer', amount: '200', toAccountId: cash.id }),
    'note-transfer'
  );
  store.setDeleted('personal', { id: tx.id, revision: 1, deleted: true });
  store.addSymbol('personal', '2330');
  store.saveQuotes('personal', [
    {
      symbol: '2330',
      name: '台積電',
      priceMinor: 224000,
      tradeDate: '2026-11-05',
    },
  ]);
  store.removeSymbol('personal', '2330');
  store.saveQuotes('personal', [], '保留同步錯誤');
  const before = exported(),
    other = exported('blog'),
    raw = await readFile(source(), 'utf8');
  store.close();
  await removeIndex();
  store = await open();
  expect(exported()).toEqual(before);
  expect(exported('blog')).toEqual(other);
  expect(
    store
      .snapshot('personal', '2026-11')
      .entries.find((e: any) => e.id === tx.id)?.revision
  ).toBe(2);
  store.rebuild();
  expect(await readFile(source(), 'utf8')).toBe(raw);
});
it('restores a fresh clone with only Git source files and no SQLite', async () => {
  const a = account('現金');
  store.createTransaction('personal', entry(a.id), 'stable-note-id');
  const expected = exported();
  const clone = path.join(root, 'clone');
  await fs.promises.mkdir(clone);
  await cp(path.join(root, 'finance'), path.join(clone, 'finance'), {
    recursive: true,
  });
  const restored = await open(clone);
  const { exportedAt, ...data } = restored.exportData('personal');
  expect(data).toEqual(expected);
});
it('reconciles source changes from Git on existing handles before reads and writes', async () => {
  const first = account('第一個');
  const revisionA = await readFile(source(), 'utf8');
  const second = account('第二個');
  const revisionB = await readFile(source(), 'utf8');
  const peer = await open();
  await writeFile(source(), revisionA);
  expect(
    peer.snapshot('personal', '2026-11').accounts.map((a: any) => a.id)
  ).toEqual([first.id]);
  expect(() =>
    store.createTransaction('personal', entry(second.id), 'note')
  ).toThrow('帳戶');
  expect(await readFile(source(), 'utf8')).toBe(revisionA);
  await writeFile(source(), revisionB);
  expect(store.snapshot('personal', '2026-11').accounts).toHaveLength(2);
});
it('fails closed when source is missing, including after also deleting the cache', async () => {
  account('保留帳戶');
  const raw = await readFile(source(), 'utf8');
  await unlink(source());
  expect(() => store.snapshot('personal', '2026-11')).toThrow('遺失');
  expect(() => account('不可新增')).toThrow('遺失');
  store.close();
  await removeIndex();
  await expect(open()).rejects.toThrow('遺失');
  expect(fs.existsSync(source())).toBe(false);
  await writeFile(source(), raw);
  store = await open();
  expect(store.snapshot('personal', '2026-11').accounts).toHaveLength(1);
});
it('does not return stale cache or overwrite malformed/merged/newer sources', async () => {
  account('原始');
  const raw = await readFile(source(), 'utf8');
  for (const bad of [
    `<<<<<<< HEAD\n${raw}=======\n{}\n>>>>>>> branch`,
    '{broken',
    JSON.stringify({ ...JSON.parse(raw), version: 999 }),
  ]) {
    await writeFile(source(), bad);
    expect(() => store.snapshot('personal', '2026-11')).toThrow('財務來源');
    expect(() => account('不得寫入')).toThrow('財務來源');
    expect(await readFile(source(), 'utf8')).toBe(bad);
  }
  await writeFile(source(), raw);
  expect(store.snapshot('personal', '2026-11').accounts[0].name).toBe('原始');
});
it('validates financial invariants before accepting source edits', async () => {
  const a = account('現金');
  store.createTransaction('personal', entry(a.id), 'page');
  const raw = JSON.parse(await readFile(source(), 'utf8'));
  for (const mutate of [
    (d: any) => d.postings.pop(),
    (d: any) => {
      d.postings[0].amount = 12;
    },
    (d: any) => {
      d.accounts[0].workspace = 'blog';
    },
    (d: any) => {
      d.accounts[0].opening = 0.1;
    },
    (d: any) => {
      d.transactions[0].extra = 'unknown';
    },
    (d: any) => d.accounts.push({ ...d.accounts[0] }),
  ]) {
    const value = structuredClone(raw);
    mutate(value);
    expect(() => validateFinanceSource(value)).toThrow('財務來源');
  }
});
it('rolls back SQL and preserves source when atomic file replacement fails', async () => {
  account('保留');
  const raw = await readFile(source(), 'utf8');
  const rename = fs.renameSync;
  vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
    if (String(to) === source())
      throw Object.assign(Error('simulated write failure'), { code: 'EACCES' });
    return rename(from, to);
  });
  expect(() => account('不能成功')).toThrow('simulated write failure');
  vi.restoreAllMocks();
  expect(await readFile(source(), 'utf8')).toBe(raw);
  expect(
    store.snapshot('personal', '2026-11').accounts.map((a: any) => a.name)
  ).toEqual(['保留']);
  expect(
    (await readdir(path.join(root, 'finance'))).some((name) =>
      name.endsWith('.tmp')
    )
  ).toBe(false);
});
it('recovers a durable source if cache COMMIT fails, retaining request deduplication', async () => {
  const payload = {
    id: randomUUID(),
    name: '來源已落盤',
    currency: 'TWD',
    opening: '1.23',
  };
  const exec = DatabaseSync.prototype.exec;
  let armed = true;
  vi.spyOn(DatabaseSync.prototype, 'exec').mockImplementation(function (
    this: DatabaseSync,
    sql: string
  ) {
    if (sql === 'COMMIT' && armed) {
      armed = false;
      throw Error('simulated crash before cache commit');
    }
    return exec.call(this, sql);
  });
  expect(() => store.createAccount('personal', payload)).toThrow(
    'simulated crash'
  );
  vi.restoreAllMocks();
  expect(store.snapshot('personal', '2026-11').accounts[0].id).toBe(payload.id);
  expect(store.createAccount('personal', payload).id).toBe(payload.id);
  expect(store.snapshot('personal', '2026-11').accounts).toHaveLength(1);
});
it('backs up and migrates a legacy SQLite-only ledger before exporting sources', async () => {
  const a = account('舊版');
  const tx = store.createTransaction('personal', entry(a.id), 'legacy-note');
  store.setDeleted('personal', { id: tx.id, revision: 1, deleted: true });
  const expected = exported();
  store.close();
  const legacy = new DatabaseSync(path.join(root, 'data/finance.sqlite'));
  legacy.exec('DROP TABLE finance_source_state;PRAGMA user_version=2;');
  legacy.close();
  await rm(path.join(root, 'finance'), { recursive: true });
  store = await open();
  expect(exported()).toEqual(expected);
  const files = await readdir(path.join(root, 'backups'));
  expect(files).toHaveLength(1);
  const backup = new DatabaseSync(path.join(root, 'backups', files[0]), {
    readOnly: true,
  });
  expect(backup.prepare('PRAGMA user_version').get()?.user_version).toBe(2);
  expect(
    backup.prepare('SELECT deleted FROM transactions').get()?.deleted
  ).toBe(1);
  backup.close();
  store.close();
  await removeIndex();
  store = await open();
  expect(exported()).toEqual(expected);
});
it('serializes independent processes without losing source records', async () => {
  const code = `import {randomUUID} from 'node:crypto';import{createFinanceStore}from './scripts/finance/finance-store.mjs';const store=await createFinanceStore(process.argv[1]);try{for(let i=0;i<6;i++)store.createAccount('personal',{id:randomUUID(),name:process.pid+'-'+i,currency:'TWD',opening:'0'});}finally{store.close();}`;
  await Promise.all(
    [1, 2].map(
      () =>
        new Promise<void>((resolve, reject) => {
          const child = spawn(
            process.execPath,
            ['--input-type=module', '-e', code, root],
            { stdio: 'pipe' }
          );
          let output = '';
          child.stderr.on('data', (c) => (output += c));
          child.on('error', reject);
          child.on('exit', (status) =>
            status === 0 ? resolve() : reject(Error(output))
          );
        })
    )
  );
  expect(store.snapshot('personal', '2026-11').accounts).toHaveLength(12);
  expect(JSON.parse(await readFile(source(), 'utf8')).accounts).toHaveLength(
    12
  );
});

it('keeps sources in the workspace own Git repository, excludes secrets/caches, and reindexes git restore', async () => {
  const { execFileSync } = await import('node:child_process');
  const repo = path.join(root, 'repository'),
    workspace = path.join(repo, 'workspace');
  await fs.promises.mkdir(path.join(workspace, 'pages'), { recursive: true });
  // The code repository ignores the whole workspace; the workspace is its
  // own repository with its own ignore rules. Use a committed fixture, not
  // the developer's ignored private workspace (absent in fresh checkouts).
  await cp(path.resolve('.gitignore'), path.join(repo, '.gitignore'));
  await cp(
    new URL('../fixtures/workspace.gitignore', import.meta.url),
    path.join(workspace, '.gitignore')
  );
  const note =
    '---\nid: stable-note-id\nworkspaceId: personal\n---\n\n# Personal note\n\n<FinanceView />\n';
  await writeFile(path.join(workspace, 'pages/personal.mdx'), note);
  await writeFile(
    path.join(workspace, 'workspaces.json'),
    JSON.stringify({
      version: 1,
      workspaces: [{ id: 'personal', name: 'Personal', publication: null }],
    })
  );
  await writeFile(
    path.join(workspace, 'server-settings.json'),
    JSON.stringify({ apiKey: 'DO_NOT_TRACK_TEST_SECRET' })
  );
  const original = await open(workspace);
  const payload = {
    id: randomUUID(),
    name: 'Git cash',
    currency: 'TWD',
    opening: '100',
  };
  original.createAccount('personal', payload);
  original.createTransaction('personal', entry(payload.id), 'stable-note-id');
  await fs.promises.mkdir(path.join(workspace, 'backups'));
  await writeFile(
    path.join(workspace, 'backups/private.sqlite'),
    'ignored backup'
  );
  await writeFile(
    path.join(workspace, 'finance/ledger.json.test.tmp'),
    'ignored temporary'
  );
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: workspace,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  git('init', '--quiet');
  git('config', 'user.name', 'Storage test');
  git('config', 'user.email', 'storage@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  execFileSync('git', ['init', '--quiet'], { cwd: repo });
  expect(
    execFileSync(
      'git',
      [
        'check-ignore',
        'workspace/pages/personal.mdx',
        'workspace/finance/ledger.json',
      ],
      { cwd: repo, encoding: 'utf8' }
    )
      .trim()
      .split('\n')
  ).toHaveLength(2);
  git('add', '-A');
  const files = git('ls-files').trim().split('\n');
  expect(files).toContain('pages/personal.mdx');
  expect(files).toContain('workspaces.json');
  expect(files).toContain('finance/ledger.json');
  expect(files).toContain('finance/manifest.json');
  expect(
    files.some((file) => /sqlite|server-settings|backups|\.tmp$/.test(file))
  ).toBe(false);
  git('commit', '--quiet', '-m', 'Save workspace sources');
  const before = await readFile(
    path.join(workspace, 'finance/ledger.json'),
    'utf8'
  );
  original.createAccount('personal', {
    ...payload,
    id: randomUUID(),
    name: 'Uncommitted cash',
  });
  git('restore', 'finance/ledger.json');
  expect(original.snapshot('personal', '2026-11').accounts).toHaveLength(1);
  expect(
    await readFile(path.join(workspace, 'finance/ledger.json'), 'utf8')
  ).toBe(before);
  const clone = path.join(root, 'git-clone');
  git('clone', '--quiet', workspace, clone);
  expect(fs.existsSync(path.join(clone, 'data'))).toBe(false);
  const restored = await open(clone);
  const { exportedAt: originalTime, ...expected } =
    original.exportData('personal');
  const { exportedAt: restoredTime, ...actual } =
    restored.exportData('personal');
  expect(actual).toEqual(expected);
  expect(await readFile(path.join(clone, 'pages/personal.mdx'), 'utf8')).toBe(
    note
  );
});

it('repairs externally modified cache rows from the source without exporting the cache edits', async () => {
  const a = account('Canonical');
  const raw = await readFile(source(), 'utf8');
  const external = new DatabaseSync(path.join(root, 'data/finance.sqlite'));
  external
    .prepare('UPDATE accounts SET opening=? WHERE id=?')
    .run(999999, a.id);
  external.close();
  expect(store.snapshot('personal', '2026-11').accounts[0].opening).toBe(
    100029
  );
  expect(await readFile(source(), 'utf8')).toBe(raw);
});
