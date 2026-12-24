import { describe, expect, it } from 'vitest';
import {
  isQuestion,
  matchName,
  mentionedAccount,
  normalizeDrafts,
  parseAmount,
  parseTransactions,
  readReceipt,
  resolveDate,
  resolvePeriod,
  suggestCategories,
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
    ).rejects.toThrow('AI 回覆的格式看不懂');
  });
  it('takes a bare empty array as no transactions', async () => {
    const result = await parseTransactions(async () => ({ text: '[]' }), {
      text: '今天天氣很好',
      ...context,
    });
    expect(result).toEqual({ drafts: [] });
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

describe('FIN-AI03 questions', () => {
  it.each([
    ['這個月吃飯花多少', true],
    ['跟上個月比呢？', true],
    ['星巴克總共花了幾次', true],
    ['今天全家午餐 180、星巴克 135 刷國泰', false],
    ['昨天搭計程車兩百五', false],
  ])('isQuestion(%s) → %s', (text, expected) => {
    expect(isQuestion(text)).toBe(expected);
  });

  // 2026-12-23 is a Wednesday.
  it.each([
    ['', '2026-12-01', '2026-12-23', '本月', '2026-11-01', '2026-11-30'],
    ['這個月', '2026-12-01', '2026-12-23', '本月', '2026-11-01', '2026-11-30'],
    [
      '上個月',
      '2026-11-01',
      '2026-11-30',
      '上個月',
      '2026-10-01',
      '2026-10-31',
    ],
    ['這週', '2026-12-21', '2026-12-23', '本週', '2026-12-14', '2026-12-20'],
    ['上週', '2026-12-14', '2026-12-20', '上週', '2026-12-07', '2026-12-13'],
    [
      '最近7天',
      '2026-12-17',
      '2026-12-23',
      '最近 7 天',
      '2026-12-10',
      '2026-12-16',
    ],
    [
      '近三十天',
      '2026-11-24',
      '2026-12-23',
      '最近 30 天',
      '2026-10-25',
      '2026-11-23',
    ],
    ['今年', '2026-01-01', '2026-12-23', '今年', '2025-01-01', '2025-12-31'],
    ['昨天', '2026-12-22', '2026-12-22', '昨天', '2026-12-21', '2026-12-21'],
    [
      '二月',
      '2026-02-01',
      '2026-02-28',
      '2026 年 2 月',
      '2026-01-01',
      '2026-01-31',
    ],
    [
      '2025-03',
      '2025-03-01',
      '2025-03-31',
      '2025 年 3 月',
      '2025-02-01',
      '2025-02-28',
    ],
  ])('resolvePeriod(%s)', (raw, from, to, label, prevFrom, prevTo) => {
    const period = resolvePeriod(raw, '2026-12-23');
    expect([period.from, period.to, period.label]).toEqual([from, to, label]);
    expect([period.previous.from, period.previous.to]).toEqual([
      prevFrom,
      prevTo,
    ]);
  });

  it('a month that has not come yet this year means last year', () => {
    expect(resolvePeriod('12月', '2026-03-05').from).toBe('2025-12-01');
  });

  const names = {
    today: '2026-12-23',
    accounts: [
      { id: 'cash', name: '錢包' },
      { id: 'cathay', name: '國泰世華信用卡' },
    ],
    categories: [
      { path: '飲食/午餐', kind: 'expense' },
      { path: '飲食/咖啡', kind: 'expense' },
      { path: '薪水', kind: 'income' },
    ],
  };

  it('turns a question into a query without showing the model amounts', async () => {
    const seen: string[] = [];
    const { query } = (await parseTransactions(
      async ({ context }) => {
        seen.push(context);
        return {
          text: '```json\n{"kind":"expense","period":"這個月","compare":true,"category":"支出：飲食","account":"國泰","payee":""}\n```',
        };
      },
      { text: '這個月吃飯刷國泰花多少？跟上個月比', ...names }
    )) as unknown as {
      query: Record<string, unknown>;
    };
    expect(query).toEqual({
      kind: 'expense',
      from: '2026-12-01',
      to: '2026-12-23',
      label: '本月',
      previous: { from: '2026-11-01', to: '2026-11-30', label: '上個月' },
      category: '飲食',
      accountId: 'cathay',
      payee: '',
      uncertain: [],
    });
    expect(JSON.parse(seen[0])).toEqual({
      question: '這個月吃飯刷國泰花多少？跟上個月比',
      today: '2026-12-23',
      accounts: ['錢包', '國泰世華信用卡'],
      categories: ['支出：飲食/午餐', '支出：飲食/咖啡', '收入：薪水'],
    });
  });

  it('flags names it cannot resolve and drops the comparison unless asked', async () => {
    const { query } = (await parseTransactions(
      async () => ({
        text: '{"kind":"expense","period":"上週","category":"旅遊","account":"玉山","payee":"星巴克"}',
      }),
      { text: '上週星巴克花多少', ...names }
    )) as unknown as { query: Record<string, unknown> };
    expect(query).toMatchObject({
      from: '2026-12-14',
      previous: null,
      category: '',
      accountId: '',
      payee: '星巴克',
      uncertain: ['category', 'account'],
    });
  });

  it('takes names the question says outright over the model', async () => {
    const ask = async (text: string, answer: Record<string, unknown>) =>
      (
        (await parseTransactions(
          async () => ({
            text: JSON.stringify({ kind: 'expense', ...answer }),
          }),
          { text, ...names }
        )) as unknown as { query: Record<string, unknown> }
      ).query;
    // The model picked the parent, or nothing: the question said 咖啡.
    expect((await ask('這個月咖啡花多少', { category: '飲食' })).category).toBe(
      '飲食/咖啡'
    );
    expect((await ask('這個月咖啡花多少', {})).category).toBe('飲食/咖啡');
    // 薪水 is an income category, whatever kind the model chose.
    expect(await ask('今年薪水總共多少', { period: '今年' })).toMatchObject({
      kind: 'income',
      category: '薪水',
    });
    // An account name the model also put in payee is dropped from payee.
    expect(
      await ask('上週國泰刷了多少', { period: '上週', payee: '國泰' })
    ).toMatchObject({ accountId: 'cathay', payee: '' });
  });

  it('refuses an answer that is not a query', async () => {
    await expect(
      parseTransactions(async () => ({ text: '這個月你花了很多' }), {
        text: '這個月花多少',
        ...names,
      })
    ).rejects.toThrow('看不懂這個問題');
  });
});

describe('suggestCategories', () => {
  const categories = [
    { path: '飲食/午餐', kind: 'expense' as const },
    { path: '交通/計程車', kind: 'expense' as const },
    { path: '薪資/薪水', kind: 'income' as const },
  ];
  it('sends payee and memo only and keeps answers from the list', async () => {
    let context = '';
    const { suggestions } = await suggestCategories(
      async (request) => {
        context = request.context;
        return {
          text: '{"suggestions":[{"key":"a","category":"支出：飲食/午餐"},{"key":"b","category":"薪資/薪水"},{"key":"c","category":"娛樂"},{"key":"x","category":"飲食/午餐"}]}',
        };
      },
      {
        items: [
          {
            key: 'a',
            kind: 'expense',
            payee: '全家',
            memo: '便當',
            amount: 180,
          },
          { key: 'b', kind: 'expense', payee: '公司', memo: '' },
          { key: 'c', kind: 'expense', payee: '威秀', memo: '' },
        ],
        categories,
      }
    );
    // b is an expense, so an income category is refused; c is not listed.
    expect(suggestions).toEqual([{ key: 'a', category: '飲食/午餐' }]);
    const sent = JSON.parse(context);
    expect(Object.keys(sent.items[0])).toEqual([
      'key',
      'kind',
      'payee',
      'memo',
    ]);
    expect(context).not.toContain('180');
  });
  it('refuses without categories or with too many items', async () => {
    const generate = async () => ({ text: '[]' });
    await expect(
      suggestCategories(generate, { items: [], categories: [] })
    ).rejects.toThrow('請先建立分類');
    await expect(
      suggestCategories(generate, {
        items: Array.from({ length: 31 }, (_, i) => ({
          key: String(i),
          kind: 'expense',
          payee: 'x',
        })),
        categories,
      })
    ).rejects.toThrow('一次最多 30 筆');
  });
});
