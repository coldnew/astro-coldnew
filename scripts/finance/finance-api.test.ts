import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';

let root: string,
  origin: string,
  api: ReturnType<typeof createWorkspaceApi>,
  server: ReturnType<typeof createServer>;
beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'finance-api-')));
  await mkdir(path.join(root, 'pages'));
  api = createWorkspaceApi({
    root: path.join(root, 'pages'),
    publicationsRoot: path.join(root, 'publications'),
  });
  server = createServer(
    (req, res) => void api.handle(req, res, () => res.writeHead(404).end())
  );
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as import('node:net').AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await api.close();
  await rm(root, { recursive: true, force: true });
});
const request = async (route: string, body?: any, headers = {}) => {
  const response = await fetch(`${origin}/api/workspace/${route}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: response.status,
    data: await response.json(),
    cache: response.headers.get('cache-control'),
  };
};
const note = (file: string, workspaceId = 'personal', markdown = 'A note.\n') =>
  request('page', {
    path: file,
    frontmatter: { title: file, workspaceId },
    markdown,
  });
it('scopes every finance operation to a live note and its workspace', async () => {
  const a = await note('a.mdx');
  await note('b.mdx', 'blog');
  const id = randomUUID();
  expect(
    (
      await request('finance/accounts', {
        path: 'a.mdx',
        id,
        name: '現金',
        currency: 'TWD',
        opening: '1000',
      })
    ).status
  ).toBe(200);
  const entryId = randomUUID();
  expect(
    (
      await request('finance/transactions', {
        path: 'a.mdx',
        id: entryId,
        accountId: id,
        amount: '99',
        kind: 'expense',
        date: '2026-11-06',
        category: '飲食',
      })
    ).status
  ).toBe(200);
  const snapshot = await request('finance?path=a.mdx&month=2026-11');
  expect(snapshot.cache).toBe('no-store');
  expect(snapshot.data.entries[0].pageId).toBe(a.data.post.id);
  expect(snapshot.data.entries[0].pagePath).toBe('a.mdx');
  expect(
    (await request('finance?path=b.mdx&month=2026-11')).data.accounts
  ).toEqual([]);
  expect(
    (
      await request('finance/transactions', {
        path: 'b.mdx',
        id: randomUUID(),
        accountId: id,
        amount: '1',
        kind: 'expense',
        date: '2026-11-06',
      })
    ).status
  ).toBe(404);
  expect(
    (
      await request('finance/transaction-state', {
        path: 'b.mdx',
        id: entryId,
        revision: 1,
        deleted: true,
      })
    ).status
  ).toBe(404);
  expect(
    (await request('finance/export?path=b.mdx')).data.transactions
  ).toEqual([]);
  expect(
    (await request('finance/export?path=a.mdx')).data.transactions
  ).toHaveLength(1);
  expect((await request('finance?path=missing.mdx&month=2026-11')).status).toBe(
    404
  );
  expect(
    (
      await request(
        'finance/accounts',
        { path: 'a.mdx', id: randomUUID(), name: 'bad', currency: 'TWD' },
        { Origin: 'https://other.example' }
      )
    ).status
  ).toBe(403);
});
it('prevents private components, including nested views, from entering publication snapshots', async () => {
  const page = (
    await note(
      'private.mdx',
      'blog',
      '<div>\n\n<FinanceView month="2026-11" />\n\n</div>\n'
    )
  ).data.post;
  const result = await request('publish', {
    path: page.path,
    revision: page.revision,
    publicationRevision: null,
  });
  expect(result.status).toBe(400);
  expect(result.data.error).toContain('私人財務檢視');
  expect((await api.publications.manifest()).entries).toEqual({});
});

it('rejects financial operations through a trashed source note', async () => {
  const page = (await note('trash-finance.mdx')).data.post;
  const trashed = await request('trash', {
    path: page.path,
    revision: page.revision,
  });
  expect(trashed.status).toBe(200);
  expect(
    (await request('finance?path=trash-finance.mdx&month=2026-11')).status
  ).toBe(409);
  expect(
    (
      await request('finance/accounts', {
        path: 'trash-finance.mdx',
        id: randomUUID(),
        name: 'Blocked',
        currency: 'TWD',
        opening: '0',
      })
    ).status
  ).toBe(409);
});

it('the finance app works on a workspace without a note', async () => {
  const account = randomUUID();
  expect(
    (
      await request('finance/accounts', {
        workspace: 'personal',
        id: account,
        name: '錢包',
        currency: 'TWD',
        type: 'cash',
      })
    ).data.account
  ).toMatchObject({ type: 'cash' });
  const created = await request('finance/transactions', {
    workspace: 'personal',
    id: randomUUID(),
    accountId: account,
    amount: '80',
    kind: 'expense',
    date: '2026-11-07',
    category: '飲食',
    payee: '麵店',
  });
  expect(created.data.entry).toMatchObject({ pageId: '', amount: 8000 });
  const edited = await request('finance/transactions/update', {
    workspace: 'personal',
    id: created.data.entry.id,
    revision: 1,
    amount: '90',
  });
  expect(edited.data.entry.amount).toBe(9000);
  const list = await request('finance/transactions?workspace=personal&text=麵');
  expect(list.data.entries).toHaveLength(1);
  const overview = await request('finance/overview?workspace=personal');
  expect(overview.data.accounts[0]).toMatchObject({
    name: '錢包',
    balance: -9000,
  });
  expect(overview.data.payees[0]).toMatchObject({ payee: '麵店' });
  // Other workspaces cannot be named into.
  expect(
    (await request('finance/overview?workspace=nope')).status
  ).toBeGreaterThanOrEqual(400);
});

it('attaches receipts to transactions, serves them per workspace and removes unused files', async () => {
  const account = randomUUID();
  await request('finance/accounts', {
    workspace: 'personal',
    id: account,
    name: '錢包',
    currency: 'TWD',
  });
  const created = await request('finance/transactions', {
    workspace: 'personal',
    id: randomUUID(),
    accountId: account,
    amount: '80',
    kind: 'expense',
    date: '2026-11-07',
    category: '飲食',
  });
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const upload = await fetch(
    `${origin}/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace: 'personal', transactionId: created.data.entry.id, name: '發票.png' })}`,
    { method: 'POST', body: png }
  );
  const uploaded = await upload.json();
  expect(upload.status).toBe(200);
  const [receipt] = uploaded.entry.receipts;
  expect(receipt).toMatchObject({ name: '發票.png', size: png.length });
  expect(receipt.file).toMatch(/^[a-f0-9]{64}\.png$/);
  const served = await fetch(
    `${origin}/api/workspace/finance/receipt?workspace=personal&file=${receipt.file}`
  );
  expect(served.headers.get('content-type')).toBe('image/png');
  expect(Buffer.from(await served.arrayBuffer()).equals(png)).toBe(true);
  expect(
    (
      await fetch(
        `${origin}/api/workspace/finance/receipt?workspace=blog&file=${receipt.file}`
      )
    ).status
  ).toBe(404);
  const bad = await fetch(
    `${origin}/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace: 'personal', transactionId: created.data.entry.id, name: 'x.exe' })}`,
    { method: 'POST', body: png }
  );
  expect(bad.status).toBe(415);
  await request('finance/receipts/delete', {
    workspace: 'personal',
    transactionId: created.data.entry.id,
    file: receipt.file,
  });
  expect(
    (
      await fetch(
        `${origin}/api/workspace/finance/receipt?workspace=personal&file=${receipt.file}`
      )
    ).status
  ).toBe(404);
  const { readdir } = await import('node:fs/promises');
  expect(await readdir(path.join(root, 'finance', 'receipts'))).toEqual([]);
});

it('syncs watchlists automatically once per weekday after the close', async () => {
  const workspace = 'personal';
  await note('watch.mdx');
  expect(
    (await request('finance/watchlist', { path: 'watch.mdx', symbol: '2330' }))
      .status
  ).toBe(200);
  const calls: string[] = [];
  const fake = (async (url: string) => {
    calls.push(String(url));
    return new Response(
      JSON.stringify([
        {
          Code: '2330',
          Name: '台積電',
          Date: '1151106',
          ClosingPrice: '1,050.00',
        },
      ]),
      { headers: { 'content-type': 'application/json' } }
    );
  }) as never;
  // Saturday, and a weekday morning: nothing.
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-07T08:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: [] });
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-06T02:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: [] });
  // Friday 15:00 in Taipei: synced, and the close joins the price history.
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-06T07:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: [workspace] });
  expect(calls).toHaveLength(1);
  const { readFile } = await import('node:fs/promises');
  const ledger = JSON.parse(
    await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8')
  );
  expect(ledger.prices).toMatchObject([
    {
      workspace,
      symbol: '2330',
      date: '2026-11-06',
      price: '1050',
      source: 'TWSE',
    },
  ]);
  // Only once that day.
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-06T08:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: [] });
});

it('uses 設定 → 行情: the saved Tiingo key for US closes, and auto sync off', async () => {
  await note('watch-us.mdx');
  expect(
    (await request('finance/watchlist', { path: 'watch-us.mdx', symbol: 'VT' }))
      .status
  ).toBe(200);
  const headers: string[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    headers.push(
      `${url} ${(init.headers as Record<string, string>).Authorization}`
    );
    return Response.json(
      String(url).endsWith('/prices')
        ? [{ date: '2026-11-05T00:00:00.000Z', close: 100 }]
        : { name: 'Vanguard' }
    );
  }) as never;
  expect((await request('market/settings', { autoSync: false })).status).toBe(
    200
  );
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-06T07:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: [], off: true });
  expect(headers).toEqual([]);
  await request('market/settings', {
    autoSync: true,
    tiingoApiKey: 'savedkey12345',
  });
  expect((await request('market/settings')).data).toEqual({
    autoSync: true,
    tiingoKey: 'settings',
    lastAuto: null,
    // This test workspace has no Git repository to back the ledger up to.
    lastBackup: {
      at: '2026-11-06T07:00:00.000Z',
      state: 'unavailable',
      message: '工作區不是 Git repository，帳本未備份。',
    },
  });
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-06T07:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: ['personal'] });
  expect(headers[0]).toBe(
    'https://api.tiingo.com/tiingo/daily/vt/prices Token savedkey12345'
  );
});

it('daily update: held symbols and exchange rates too, never the demo', async () => {
  const account = async (path: string, extra: Record<string, unknown>) => {
    const id = randomUUID();
    await request('finance/accounts', { path, id, opening: '0', ...extra });
    return id;
  };
  await note('held.mdx');
  await note('demo.mdx', 'blog');
  // personal: holds 2330 (no watchlist) and has a USD account.
  const broker = await account('held.mdx', {
    name: '證券',
    currency: 'TWD',
    type: 'investment',
    opening: '100000',
  });
  await account('held.mdx', { name: '美元', currency: 'USD' });
  await request('finance/trades', {
    path: 'held.mdx',
    id: randomUUID(),
    accountId: broker,
    kind: 'buy',
    symbol: '2330',
    name: '台積電',
    date: '2026-11-02',
    quantity: '1',
    price: '1000',
  });
  // blog: 理財示範-style generated prices.
  const demo = await account('demo.mdx', {
    name: '示範證券',
    currency: 'TWD',
    type: 'investment',
    opening: '100000',
  });
  await request('finance/trades', {
    path: 'demo.mdx',
    id: randomUUID(),
    accountId: demo,
    kind: 'buy',
    symbol: '0050',
    name: '元大台灣50',
    date: '2026-11-02',
    quantity: '1',
    price: '100',
  });
  await request('finance/prices', {
    path: 'demo.mdx',
    symbol: '0050',
    date: '2026-11-05',
    price: '101',
    source: '示範',
  });
  const calls: string[] = [];
  const fake = (async (url: string) => {
    calls.push(String(url));
    if (String(url).includes('er-api'))
      return Response.json({
        result: 'success',
        base_code: 'TWD',
        rates: { USD: 0.03125 },
      });
    return Response.json(
      String(url).includes('STOCK_DAY_ALL')
        ? [
            {
              Code: '2330',
              Name: '台積電',
              Date: '1151106',
              ClosingPrice: '1,050.00',
            },
          ]
        : []
    );
  }) as never;
  expect(
    await api.finance.autoSync({
      now: new Date('2026-11-06T07:00:00Z'),
      fetchImpl: fake,
    })
  ).toEqual({ synced: ['personal'] });
  expect(calls.some((url) => url.includes('er-api'))).toBe(true);
  const { lastAuto } = (await request('market/settings')).data;
  expect(lastAuto.workspaces).toEqual([
    { workspace: 'personal', prices: '已更新 1 檔', rates: '已更新 1 種匯率' },
  ]);
  const prices = (
    await request(`finance/investments/prices?workspace=blog&symbols=0050`)
  ).data;
  expect(JSON.stringify(prices)).not.toMatch(/TWSE/);
});

it('backs the ledger up to the workspace repository once a day', async () => {
  const { execFileSync } = await import('node:child_process');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await note('backup.mdx');
  await request('finance/accounts', {
    path: 'backup.mdx',
    id: randomUUID(),
    name: '現金',
    currency: 'TWD',
    opening: '100',
  });
  const now = new Date('2026-11-07T02:00:00Z');
  await api.finance.autoSync({ now });
  expect((await request('market/settings')).data.lastBackup).toMatchObject({
    state: 'committed',
  });
  expect(git('log', '--format=%s')).toContain(
    'finance: 每日帳本備份 2026-11-07'
  );
  expect(git('show', '--name-only', '--format=', 'HEAD').trim()).toContain(
    'finance/ledger.json'
  );
  // Once that day, even after more changes.
  await request('finance/accounts', {
    path: 'backup.mdx',
    id: randomUUID(),
    name: '銀行',
    currency: 'TWD',
    opening: '0',
  });
  await api.finance.autoSync({ now: new Date('2026-11-07T09:00:00Z') });
  expect(git('log', '--format=%s').trim().split('\n')).toHaveLength(1);
});

it('keeps receipts in the workspace .finance folder after finance:split', async () => {
  const { openFinanceDatabase } = await import('./finance-store/schema.mjs');
  const { readdir } = await import('node:fs/promises');
  await note('r.mdx');
  const account = randomUUID();
  await request('finance/accounts', {
    workspace: 'personal',
    id: account,
    name: '錢包',
    currency: 'TWD',
  });
  const spend = async () =>
    (
      await request('finance/transactions', {
        workspace: 'personal',
        id: randomUUID(),
        accountId: account,
        amount: '80',
        kind: 'expense',
        date: '2026-11-07',
      })
    ).data.entry.id;
  const upload = async (id: string, hex: string) =>
    (
      await (
        await fetch(
          `${origin}/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace: 'personal', transactionId: id, name: 'r.png' })}`,
          { method: 'POST', body: Buffer.from(hex, 'hex') }
        )
      ).json()
    ).entry.receipts[0].file;
  const read = (file: string) =>
    fetch(
      `${origin}/api/workspace/finance/receipt?workspace=personal&file=${file}`
    );
  const oldTx = await spend();
  const before = await upload(oldTx, '89504e470d0a1a0a01');
  const moved = await openFinanceDatabase(root);
  moved.atomic(() => moved.source?.convert(moved.db, true));
  moved.db.close();
  const newTx = await spend();
  const after = await upload(newTx, '89504e470d0a1a0a02');
  const folder = path.join(root, 'pages', 'personal', '.finance', 'receipts');
  expect(await readdir(folder)).toEqual([after]);
  // Receipts saved before the move are still read from finance/receipts.
  expect((await read(before)).status).toBe(200);
  expect((await read(after)).status).toBe(200);
  await request('finance/receipts/delete', {
    workspace: 'personal',
    transactionId: newTx,
    file: after,
  });
  expect(await readdir(folder)).toEqual([]);
  expect((await read(after)).status).toBe(404);
  // After finance:join, receipts saved in the workspace are still served.
  const kept = await upload(newTx, '89504e470d0a1a0a03');
  const back = await openFinanceDatabase(root);
  back.atomic(() => back.source?.convert(back.db, false));
  back.db.close();
  expect(await readdir(folder)).toEqual([kept]);
  expect((await read(kept)).status).toBe(200);
  expect((await read(before)).status).toBe(200);
});

it('backs up the ledger files inside each workspace after finance:split', async () => {
  const { execFileSync } = await import('node:child_process');
  const { openFinanceDatabase } = await import('./finance-store/schema.mjs');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' });
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await note('split.mdx');
  await request('finance/accounts', {
    path: 'split.mdx',
    id: randomUUID(),
    name: '現金',
    currency: 'TWD',
    opening: '100',
  });
  const moved = await openFinanceDatabase(root);
  moved.atomic(() => moved.source?.convert(moved.db, true));
  moved.db.close();
  await request('finance/accounts', {
    path: 'split.mdx',
    id: randomUUID(),
    name: '銀行',
    currency: 'TWD',
    opening: '0',
  });
  await api.finance.autoSync({ now: new Date('2026-11-08T02:00:00Z') });
  const files = git('show', '--name-only', '--format=', 'HEAD');
  expect(files).toMatch(/^pages\/[a-z0-9-]+\/\.finance\/accounts\.jsonl$/m);
  expect(files).toContain('finance/manifest.json');
  // The ledger never shows up as notes (search and publishing read this list).
  const listed = JSON.stringify((await request('pages')).data);
  expect(listed).toContain('split.mdx');
  expect(listed).not.toContain('.finance');
});

it('saves a review as a private note once per period', async () => {
  await note('review.mdx');
  const first = await request('finance/review/note', {
    path: 'review.mdx',
    period: 'month',
    at: '2026-11',
  });
  expect(first.status).toBe(200);
  expect(first.data.created).toBe(true);
  const page = (
    await request(`page?path=${encodeURIComponent(first.data.path)}`)
  ).data.post;
  expect(page.frontmatter).toMatchObject({
    title: '2026 年 11 月理財回顧',
    workspaceId: 'personal',
    financeReview: 'month:2026-11:TWD',
  });
  // New notes are private: nothing marks it published.
  expect(page.frontmatter.published).toBeFalsy();
  expect(page.markdown).toContain('## 分類健檢');
  // Asking again opens the same note rather than writing over it.
  const again = await request('finance/review/note', {
    path: 'review.mdx',
    period: 'month',
    at: '2026-11',
  });
  expect(again.data).toEqual({ path: first.data.path, created: false });
});
