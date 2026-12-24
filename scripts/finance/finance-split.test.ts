import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { joinFinanceSource, splitFinanceSource } from './finance-split.mjs';
import { createFinanceStore } from './finance-store.mjs';

let root: string;
let store: Awaited<ReturnType<typeof createFinanceStore>>;
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-split-'))
  );
  store = await createFinanceStore(root);
});
afterEach(async () => {
  store.close();
  await rm(root, { recursive: true, force: true });
});
const ledger = async () =>
  JSON.parse(await readFile(path.join(root, 'finance/ledger.json'), 'utf8'));

it('puts each workspace in its own files, a transaction with its postings on one line', async () => {
  const wallet = store.createAccount('personal', {
    id: randomUUID(),
    name: '錢包',
    currency: 'TWD',
    opening: '100',
  });
  store.createAccount('blog', {
    id: randomUUID(),
    name: '公司帳',
    currency: 'TWD',
    opening: '0',
  });
  const lunch = randomUUID();
  store.createTransaction('personal', {
    id: lunch,
    accountId: wallet.id,
    kind: 'expense',
    amount: '120',
    date: '2026-12-08',
    category: '飲食',
    memo: '午餐, "便當"',
  });
  store.setPrice('personal', {
    symbol: '2330',
    price: '1000',
    date: '2026-12-01',
  });
  const files = splitFinanceSource(await ledger());
  expect([...files.keys()].filter((file) => file.startsWith('blog/'))).toEqual([
    'blog/manifest.json',
    'blog/accounts.jsonl',
  ]);
  const month = files.get('personal/transactions/2026-12.jsonl') ?? '';
  expect(month.trim().split('\n')).toHaveLength(1);
  const line = JSON.parse(month);
  expect(line).toMatchObject({ id: lunch, memo: '午餐, "便當"' });
  expect(line.workspace).toBeUndefined();
  expect(line.postings).toEqual([{ accountId: wallet.id, amount: -12000 }]);
  expect(files.get('personal/prices/2330.csv')).toMatch(
    /^date,price,open,high,low,volume,source\n2026-12-01,/
  );
  // A source with a comma and quotes survives the CSV.
  const value = await ledger();
  value.prices[0].source = '手動, "備註"';
  const quoted = splitFinanceSource(value);
  expect(quoted.get('personal/prices/2330.csv')).toContain('"手動, ""備註"""');
  expect(joinFinanceSource(quoted).prices[0].source).toBe('手動, "備註"');
});

it('names the file and line that is broken', async () => {
  store.createAccount('personal', {
    id: randomUUID(),
    name: '錢包',
    currency: 'TWD',
    opening: '0',
  });
  const files = splitFinanceSource(await ledger());
  const broken = new Map(files);
  broken.set(
    'personal/accounts.jsonl',
    `${files.get('personal/accounts.jsonl')}<<<<<<< HEAD\n`
  );
  expect(() => joinFinanceSource(broken)).toThrow(
    'personal/accounts.jsonl 第 2 行不是有效的 JSON'
  );
  const unknown = new Map(files);
  unknown.set('personal/notes.jsonl', '');
  expect(() => joinFinanceSource(unknown)).toThrow(
    'personal/notes.jsonl 不是帳本檔案'
  );
  const newer = new Map(files);
  newer.set('blog/manifest.json', '{"format":"notes-finance","version":999}');
  expect(() => joinFinanceSource(newer)).toThrow(
    'blog/manifest.json 是較新的帳本版本'
  );
});

it('upgrades a workspace folder copied in from an older version on its own', async () => {
  store.createAccount('personal', {
    id: randomUUID(),
    name: '錢包',
    currency: 'TWD',
    opening: '0',
  });
  const files = splitFinanceSource(await ledger());
  // A v13 folder: closes without open, high, low and volume.
  files.set('blog/manifest.json', '{"format":"notes-finance","version":13}');
  files.set('blog/prices/VT.csv', 'date,price,source\n2026-12-01,10000,手動\n');
  const joined = joinFinanceSource(files);
  expect(joined.accounts.map((row) => row.workspace)).toEqual(['personal']);
  expect(joined.prices).toEqual([
    {
      workspace: 'blog',
      symbol: 'VT',
      date: '2026-12-01',
      price: '10000',
      open: '',
      high: '',
      low: '',
      volume: '',
      source: '手動',
    },
  ]);
});

it('moves the ledger into each workspace, keeps writing there, and moves it back', async () => {
  const { openFinanceDatabase } = await import('./finance-store/schema.mjs');
  const wallet = store.createAccount('personal', {
    id: randomUUID(),
    name: '錢包',
    currency: 'TWD',
    opening: '100',
  });
  const before = await ledger();
  store.close();
  const opened = await openFinanceDatabase(root);
  opened.atomic(() => opened.source?.convert(opened.db, true));
  opened.db.close();
  const ledgerFile = path.join(root, 'finance/ledger.json');
  await expect(readFile(ledgerFile)).rejects.toThrow();
  expect(JSON.parse(await readFile(`${ledgerFile}.migrated`, 'utf8'))).toEqual(
    before
  );
  const folder = path.join(root, 'pages/personal/.finance');
  expect(await readFile(path.join(folder, 'accounts.jsonl'), 'utf8')).toContain(
    '錢包'
  );

  // A write lands in this month's file; another store reading the files sees it.
  store = await createFinanceStore(root);
  store.createTransaction('personal', {
    id: randomUUID(),
    accountId: wallet.id,
    kind: 'expense',
    amount: '30',
    date: '2026-12-08',
    category: '飲食',
  });
  expect(store.sourceFile).toBe(path.join(root, 'pages', '*', '.finance'));
  expect(
    await readFile(path.join(folder, 'transactions/2026-12.jsonl'), 'utf8')
  ).toContain('"amount":-3000');
  const other = await createFinanceStore(root);
  try {
    expect(other.exportData('personal').transactions).toHaveLength(1);
  } finally {
    other.close();
  }

  // Moving back writes ledger.json with everything, including the new entry.
  store.close();
  const back = await openFinanceDatabase(root);
  back.atomic(() => back.source?.convert(back.db, false));
  back.db.close();
  expect((await ledger()).transactions).toHaveLength(1);
  await expect(readFile(path.join(folder, 'accounts.jsonl'))).rejects.toThrow();
  store = await createFinanceStore(root);
});
