// @ts-check
/**
 * Builds a 「理財示範」 workspace with made-up data through a running notes
 * server's API, so 帳本 can be tried without a real ledger: grouped
 * accounts, three months of spending and salary, Taiwan and US holdings
 * with trades and a dividend, and generated daily prices (not real
 * quotes). Safe to run again: fixed IDs, and records that already exist
 * are skipped; prices are extended to today.
 *
 *   node scripts/finance/finance-demo.mjs [--origin http://127.0.0.1:4321]
 */
import { createHash } from 'node:crypto';

export const DEMO_NAME = '理財示範';

/** A fixed UUID-shaped ID for `key`, so a second run finds the same records. */
export const demoId = (/** @type {string} */ key) => {
  const hex = createHash('sha256').update(`finance-demo:${key}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** A repeatable pseudo-random sequence (mulberry32). */
export const random = (/** @type {number} */ seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** `YYYY-MM-DD`, `days` before `on`. */
export const daysBefore = (
  /** @type {string} */ on,
  /** @type {number} */ days
) => {
  const date = new Date(`${on}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

/**
 * Closing prices from `from` to `on`: every weekday in the last 60 days,
 * Fridays before that; a random walk that starts at `start` and drifts by
 * `drift` a year.
 *
 * @param {{ symbol: string, start: number, drift: number, from: string, on: string }} options
 */
export function demoPrices({ symbol, start, drift, from, on }) {
  const next = random(
    [...symbol].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7)
  );
  // The bars' own noise, so the closes stay as they were without bars.
  const jitter = random(
    [...symbol].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) + 1
  );
  const recent = daysBefore(on, 60);
  /** @type {{ date: string, price: string, open: string, high: string, low: string, volume: string }[]} */
  const rows = [];
  let price = start;
  for (let date = from; date <= on; date = daysBefore(date, -1)) {
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (day === 0 || day === 6) continue;
    const open = price * (1 + (jitter() - 0.5) * 0.01);
    price *= 1 + drift / 250 + (next() - 0.5) * 0.03;
    const high = Math.max(open, price) * (1 + jitter() * 0.01);
    const low = Math.min(open, price) * (1 - jitter() * 0.01);
    const volume = Math.round((0.5 + jitter()) * 2_000_000);
    if (date >= recent || day === 5)
      rows.push({
        date,
        price: price.toFixed(2),
        open: open.toFixed(2),
        high: high.toFixed(2),
        low: low.toFixed(2),
        volume: String(volume),
      });
  }
  return rows;
}

const HOLDINGS = [
  {
    account: 'tw',
    symbol: '2330',
    name: '台積電',
    start: 820,
    drift: 0.35,
    months: 30,
    quantity: '100',
  },
  {
    account: 'tw',
    symbol: '0050',
    name: '元大台灣50',
    start: 140,
    drift: 0.18,
    months: 30,
    quantity: '500',
  },
  {
    account: 'tw',
    symbol: '00679B',
    name: '元大美債20年',
    start: 29,
    drift: -0.04,
    months: 14,
    quantity: '2000',
  },
  {
    account: 'tw',
    symbol: '6488',
    name: '環球晶',
    start: 520,
    drift: 0.05,
    months: 8,
    quantity: '50',
  },
  {
    account: 'us',
    symbol: 'VT',
    name: 'Vanguard Total World Stock ETF',
    start: 105,
    drift: 0.12,
    months: 26,
    quantity: '60',
  },
  {
    account: 'us',
    symbol: 'AAPL',
    name: 'Apple Inc.',
    start: 190,
    drift: 0.1,
    months: 20,
    quantity: '15',
  },
  {
    account: 'us',
    symbol: 'TSLA',
    name: 'Tesla, Inc.',
    start: 240,
    drift: 0.2,
    months: 10,
    quantity: '10',
  },
];

/** @param {string} origin */
async function main(origin) {
  /**
   * @param {string} path
   * @param {unknown} [body]
   * @returns {Promise<any>} null when the record already exists
   */
  const call = async (path, body) => {
    const response = await fetch(`${origin}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 409) return null;
    if (!response.ok)
      throw new Error(`${path}: ${data.error ?? response.status}`);
    return data;
  };
  const { workspaces } = await call('/api/cms/workspaces');
  let workspace = workspaces.find(
    (/** @type {{ name: string }} */ item) => item.name === DEMO_NAME
  );
  workspace ??= (await call('/api/cms/workspaces', { name: DEMO_NAME }))
    .workspace;
  await call('/api/cms/workspaces/settings', {
    id: workspace.id,
    features: ['finance'],
  });
  const ws = workspace.id;
  /** @param {string} route @param {Record<string, unknown>} body */
  const finance = (route, body) =>
    call(`/api/workspace/finance/${route}`, { workspace: ws, ...body });
  const on = new Date().toISOString().slice(0, 10);

  const accounts = {
    bank: {
      name: '玉山銀行',
      type: 'bank',
      currency: 'TWD',
      opening: '186000',
      groupName: '銀行',
    },
    card: {
      name: '國泰世華信用卡',
      type: 'credit',
      currency: 'TWD',
      opening: '0',
      groupName: '信用卡',
    },
    cash: {
      name: '錢包',
      type: 'cash',
      currency: 'TWD',
      opening: '4200',
      groupName: '',
    },
    tw: {
      name: '元大證券',
      type: 'investment',
      currency: 'TWD',
      opening: '600000',
      groupName: '台股帳戶',
    },
    us: {
      name: '複委託美股',
      type: 'investment',
      currency: 'USD',
      opening: '30000',
      groupName: '美股帳戶',
    },
  };
  for (const [key, account] of Object.entries(accounts))
    await finance('accounts', { id: demoId(`account:${key}`), ...account });
  await finance('rates', { currency: 'USD', rate: '32.4', date: on });

  // Three months of everyday spending and a monthly salary.
  const next = random(42);
  const spend = [
    ['飲食/午餐', ['全家', '7-ELEVEN', '自助餐', '麥當勞'], 90, 220, 'card'],
    ['飲食/咖啡', ['星巴克', '路易莎'], 60, 160, 'card'],
    ['交通/捷運', ['台北捷運'], 20, 60, 'cash'],
    ['交通/計程車', ['台灣大車隊'], 150, 420, 'card'],
    ['購物/日用品', ['全聯', '家樂福'], 200, 1800, 'card'],
  ];
  let entries = 0;
  for (let back = 90; back >= 0; back--) {
    const date = daysBefore(on, back);
    for (const [category, payees, low, high, account] of spend)
      if (next() < (category === '飲食/午餐' ? 0.8 : 0.3)) {
        const payee = /** @type {string[]} */ (payees)[
          Math.floor(next() * payees.length)
        ];
        const amount = Math.round(
          Number(low) + next() * (Number(high) - Number(low))
        );
        await finance('transactions', {
          id: demoId(`spend:${date}:${category}`),
          kind: 'expense',
          accountId: demoId(`account:${account}`),
          amount: String(amount),
          date,
          payee,
          category,
        });
        entries++;
      }
    if (date.endsWith('-05'))
      await finance('transactions', {
        id: demoId(`salary:${date}`),
        kind: 'income',
        accountId: demoId('account:bank'),
        amount: '68000',
        date,
        payee: '公司',
        category: '薪資',
      });
    if (date.endsWith('-20'))
      await finance('transactions', {
        id: demoId(`card:${date}`),
        kind: 'transfer',
        accountId: demoId('account:bank'),
        toAccountId: demoId('account:card'),
        amount: '11000',
        date,
        payee: '信用卡繳款',
      });
  }

  // Holdings: a buy when the history starts, a second buy halfway, prices.
  let closes = 0;
  for (const item of HOLDINGS) {
    const from = daysBefore(on, item.months * 30.5);
    const prices = demoPrices({ ...item, from, on });
    const buy = (/** @type {number} */ at, /** @type {string} */ key) => {
      const row = prices[at];
      return finance('trades', {
        id: demoId(`trade:${item.symbol}:${key}`),
        accountId: demoId(`account:${item.account}`),
        symbol: item.symbol,
        name: item.name,
        kind: 'buy',
        date: row.date,
        quantity: item.quantity,
        price: row.price,
        fee: item.account === 'tw' ? '20' : '1',
      });
    };
    await buy(0, 'first');
    await buy(Math.floor(prices.length / 2), 'second');
    for (const row of prices) {
      await finance('prices', { symbol: item.symbol, ...row, source: '示範' });
      closes++;
    }
  }
  await finance('trades', {
    id: demoId('trade:0050:dividend'),
    accountId: demoId('account:tw'),
    symbol: '0050',
    name: '元大台灣50',
    kind: 'dividend',
    date: daysBefore(on, 40),
    quantity: '0',
    price: '0',
    amount: '1800',
    fee: '0',
  });
  return { workspace: ws, entries, closes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const at = process.argv.indexOf('--origin');
  const origin = at > 0 ? process.argv[at + 1] : 'http://127.0.0.1:4321';
  const result = await main(origin);
  console.log(
    `已建立「${DEMO_NAME}」（${result.workspace}）：${result.entries} 筆消費、${result.closes} 筆示範收盤價。打開 ${origin}/finance 後切換到「${DEMO_NAME}」。`
  );
}
