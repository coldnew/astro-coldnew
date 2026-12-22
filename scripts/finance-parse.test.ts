import { describe, expect, it } from 'vitest';
import {
  matchName,
  mentionedAccount,
  normalizeDrafts,
  parseAmount,
  parseTransactions,
  readReceipt,
  resolveDate,
} from './finance-parse.mjs';

describe('parseAmount', () => {
  it.each([
    ['180', 180],
    ['1,234.5', 1234.5],
    ['NT$ 135 元', 135],
    ['八十塊', 80],
    ['十五', 15],
    ['一百八', 180],
    ['一百八十', 180],
    ['兩千三', 2300],
    ['一千零五', 1005],
    ['一千零五十', 1050],
    ['三萬五', 35000],
    ['3萬5千', 35000],
    ['1.5萬', 15000],
    ['3千', 3000],
    [42, 42],
  ])('%s → %s', (raw, value) => expect(parseAmount(raw)).toBe(value));
  it.each(['', '零', '很多', '-5', 0, null])('%s is not an amount', (raw) =>
    expect(parseAmount(raw)).toBeNull());
});

describe('resolveDate', () => {
  // 2026-12-22 is a Tuesday.
  const today = '2026-12-22';
  it.each([
    ['', today],
    ['今天', today],
    ['昨天', '2026-12-21'],
    ['前天', '2026-12-20'],
    ['週一', '2026-12-21'],
    ['星期二', today],
    ['週五', '2026-12-18'],
    ['上週五', '2026-12-18'],
    ['上禮拜一', '2026-12-14'],
    ['上週日', '2026-12-20'],
    ['12/20', '2026-12-20'],
    ['12月25日', '2025-12-25'],
    ['2026-01-03', '2026-01-03'],
    ['115/12/20', '2026-12-20'],
    ['民國115年12月20日', '2026-12-20'],
    ['2026.12.20', '2026-12-20'],
  ])('%s → %s', (raw, date) => expect(resolveDate(raw, today)).toBe(date));
  it.each(['下個月', '2/30'])('%s does not resolve', (raw) =>
    expect(resolveDate(raw, today)).toBeNull());
});

describe('matchName', () => {
  const accounts = [
    { id: 'a', name: '國泰世華信用卡' },
    { id: 'b', name: '玉山銀行' },
    { id: 'c', name: '玉山信用卡' },
  ];
  it('matches an alias inside the name', () =>
    expect(matchName('國泰', accounts)?.id).toBe('a'));
  it('refuses an ambiguous alias', () =>
    expect(matchName('玉山', accounts)).toBeNull());
  it('prefers the exact name', () =>
    expect(matchName('玉山銀行', accounts)?.id).toBe('b'));
});

const context = {
  today: '2026-12-22',
  accounts: [
    { id: 'cash', name: '錢包' },
    { id: 'cathay', name: '國泰世華信用卡' },
  ],
  categories: [
    { path: '飲食/午餐', kind: 'expense' as const },
    { path: '飲食/咖啡', kind: 'expense' as const },
    { path: '薪水', kind: 'income' as const },
  ],
  defaultAccountId: 'cash',
};

describe('normalizeDrafts', () => {
  it('turns two items of one sentence into two drafts', () => {
    expect(
      normalizeDrafts(
        [
          {
            kind: 'expense',
            amount: '一百八',
            payee: '全家',
            category: '午餐',
          },
          {
            kind: 'expense',
            amount: '135',
            payee: '星巴克',
            category: '飲食/咖啡',
            account: '國泰',
            date: '昨天',
          },
        ],
        context
      )
    ).toEqual([
      {
        kind: 'expense',
        amount: '180',
        date: '2026-12-22',
        payee: '全家',
        category: '飲食/午餐',
        accountId: 'cash',
        toAccountId: '',
        memo: '',
        uncertain: [],
      },
      {
        kind: 'expense',
        amount: '135',
        date: '2026-12-21',
        payee: '星巴克',
        category: '飲食/咖啡',
        accountId: 'cathay',
        toAccountId: '',
        memo: '',
        uncertain: [],
      },
    ]);
  });
  it('marks what it cannot resolve instead of guessing', () => {
    const [draft] = normalizeDrafts(
      [
        {
          amount: '一些',
          account: '中信',
          category: '旅遊',
          date: '下個月',
        },
      ],
      context
    );
    expect(draft).toMatchObject({
      amount: '',
      accountId: '',
      category: '',
      date: '2026-12-22',
    });
    expect(draft.uncertain).toEqual(['amount', 'date', 'account', 'category']);
  });
  it('needs both accounts for a transfer', () => {
    const [draft] = normalizeDrafts(
      [{ kind: 'transfer', amount: '5000', account: '錢包', toAccount: '' }],
      context
    );
    expect(draft).toMatchObject({
      kind: 'transfer',
      accountId: 'cash',
      category: '',
    });
    expect(draft.uncertain).toEqual(['toAccount']);
  });
});

describe('parseTransactions', () => {
  it('sends only the sentence, date and names, and resolves the reply', async () => {
    let sent = '';
    const result = await parseTransactions(
      async ({ context: text }) => {
        sent = text;
        return {
          text: '```json\n{"transactions":[{"kind":"expense","amount":"180","payee":"全家","category":"支出：飲食/午餐"}]}\n```',
        };
      },
      {
        text: '今天全家午餐 180',
        ...context,
        accounts: [...context.accounts, { id: 'x', name: '投資', balance: 99 }],
      }
    );
    expect(JSON.parse(sent)).toEqual({
      sentence: '今天全家午餐 180',
      today: '2026-12-22',
      accounts: ['錢包', '國泰世華信用卡', '投資'],
      categories: ['支出：飲食/午餐', '支出：飲食/咖啡', '收入：薪水'],
    });
    expect(result.drafts[0]).toMatchObject({
      amount: '180',
      category: '飲食/午餐',
    });
  });
  it('rejects a reply that is not JSON', async () => {
    await expect(
      parseTransactions(async () => ({ text: '好的！' }), {
        text: '午餐 180',
        ...context,
      })
    ).rejects.toThrow('AI 未回傳可用的交易');
  });
});

describe('readReceipt', () => {
  const photo = 'data:image/jpeg;base64,/9j/AAAA';
  it('sends the photo with names only and resolves the ROC date', async () => {
    let request: { context: string; images?: string[] } = { context: '' };
    const result = await readReceipt(
      async (sent) => {
        request = sent;
        return {
          text: '{"transactions":[{"kind":"expense","amount":"NT$1,280","date":"115/12/20","payee":"全聯","category":"飲食"}]}',
        };
      },
      {
        image: photo,
        ...context,
        categories: [{ path: '飲食', kind: 'expense' }],
      }
    );
    expect(request.images).toEqual([photo]);
    expect(Object.keys(JSON.parse(request.context))).toEqual([
      'source',
      'today',
      'accounts',
      'categories',
    ]);
    expect(result.drafts[0]).toMatchObject({
      amount: '1280',
      date: '2026-12-20',
      payee: '全聯',
      category: '飲食',
      accountId: 'cash',
      // The receipt names no card: the default account is flagged.
      uncertain: ['account'],
    });
  });
  it('refuses anything but an image data URL', async () => {
    await expect(
      readReceipt(async () => ({ text: '{}' }), {
        image: 'https://example.com/x.jpg',
        ...context,
      })
    ).rejects.toThrow('請附上收據照片');
  });
});

describe('accounts the model left out', () => {
  const accounts = [
    { id: 'cash', name: '錢包' },
    { id: 'esun', name: '玉山銀行' },
    { id: 'cathay', name: '國泰世華信用卡' },
  ];
  const names = {
    today: '2026-12-22',
    accounts,
    categories: [{ path: '薪水', kind: 'income' as const }],
    defaultAccountId: 'cash',
  };
  it('finds the one account a sentence names', () => {
    expect(mentionedAccount('上週五薪水入帳三萬五到玉山', accounts)?.id).toBe(
      'esun'
    );
    expect(mentionedAccount('星巴克 135 刷國泰', accounts)?.id).toBe('cathay');
    expect(mentionedAccount('午餐 180', accounts)).toBeNull();
    expect(mentionedAccount('錢包付 50、國泰刷 90', accounts)).toBeNull();
  });
  it('uses it when the model names none, but not for a transfer', () => {
    const [income, transfer] = normalizeDrafts(
      [
        { kind: 'income', amount: '三萬五', category: '薪水' },
        { kind: 'transfer', amount: '5000', toAccount: '玉山' },
      ],
      { ...names, text: '上週五薪水入帳三萬五到玉山' }
    );
    expect(income).toMatchObject({ accountId: 'esun', uncertain: [] });
    expect(transfer).toMatchObject({ accountId: 'cash', toAccountId: 'esun' });
  });
  it('flags the default account on a receipt that shows none', () => {
    const [draft] = normalizeDrafts([{ amount: '438' }], {
      ...names,
      unsaidAccountUncertain: true,
    });
    expect(draft).toMatchObject({ accountId: 'cash', uncertain: ['account'] });
  });
});
