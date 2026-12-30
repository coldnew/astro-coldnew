import { expect, test } from 'vitest';
import {
  groupSlashItems,
  rankSlashItems,
  readSlashHistory,
  recentSlashItems,
  recordSlashUse,
  slashAlias,
  slashAliases,
  slashCompletion,
  slashFeature,
  slashLookalikeAt,
  slashOpensAfter,
} from './slash-complete';

const items = [
  { id: 'LinkPicker', title: '連結', keywords: ['link', 'url', 'github'] },
  { id: 'Linked', title: '資料庫檢視', keywords: ['linked', 'database'] },
  { id: 'Image', title: '圖片', keywords: ['image', 'photo'] },
];

test('completes to the highlighted item, shortest name first', () => {
  expect(slashCompletion('lin', items)).toEqual({
    text: 'link',
    item: items[0],
  });
  expect(slashCompletion('LIN', items)?.text).toBe('link');
  expect(slashCompletion('lin', items, 1)).toEqual({
    text: 'linked',
    item: items[1],
  });
  expect(slashCompletion('gi', items)?.text).toBe('github');
  expect(slashCompletion('連', items)?.text).toBe('連結');
});

test('falls back to the next matching item, or nothing', () => {
  // The highlighted image item has no name starting with "da".
  expect(slashCompletion('da', items, 2)?.text).toBe('database');
  // Already the highlighted item's name: Tab leaves it as it is.
  expect(slashCompletion('link', items, 0)).toBeNull();
  expect(slashCompletion('link', items, 1)?.text).toBe('linked');
  expect(slashCompletion('zzz', items)).toBeNull();
  expect(slashCompletion('', items)).toBeNull();
});

test('ranks name starts, then keyword starts, then contains, then description', () => {
  const menu = [
    {
      id: 'Bulleted',
      title: '項目清單',
      keywords: ['list', 'bullet'],
      description: '以圓點列出項目',
    },
    {
      id: 'Callout',
      title: 'Callout',
      keywords: ['note', 'tip'],
      description: '醒目的提示',
    },
    {
      id: 'Link',
      title: '連結',
      keywords: ['link', 'url'],
      description: '貼上網址',
    },
    {
      id: 'Toc',
      title: '目錄',
      keywords: ['toc', 'outline'],
      description: '依本頁標題自動產生',
    },
    {
      id: 'Linked',
      title: '資料庫檢視',
      keywords: ['database', 'linked'],
      description: '在此頁顯示',
    },
  ];
  const ids = (query: string) =>
    rankSlashItems(query, menu).map((item) => item.id);
  // Keyword starts, closest first (link and list tie: the shorter name
  // 連結 first; then linked), before a keyword that only contains it
  // (out-li-ne).
  expect(ids('li')).toEqual(['Link', 'Bulleted', 'Linked', 'Toc']);
  expect(ids('lin')).toEqual(['Link', 'Linked', 'Toc']);
  // An exact name comes first.
  expect(ids('link')).toEqual(['Link', 'Linked']);
  expect(ids('linked')).toEqual(['Linked']);
  // A name start beats a keyword start further up the menu.
  expect(ids('call')).toEqual(['Callout']);
  // 目錄 starts with 目, 項目清單 contains it, 醒目 is only in a description.
  expect(ids('目')).toEqual(['Toc', 'Bulleted', 'Callout']);
  // Only the description mentions 標題: last, but still listed.
  expect(ids('標題')).toEqual(['Toc']);
  expect(ids('ote')).toEqual(['Callout']);
  // Equally close: the item listing that name earlier, then the plainer
  // block (shorter name).
  expect(
    rankSlashItems('h', [
      { id: 'Divider', title: '分隔線', keywords: ['divider', 'hr'] },
      { id: 'H1', title: '標題 1', keywords: ['h1', 'heading'] },
    ]).map((item) => item.id)
  ).toEqual(['H1', 'Divider']);
  expect(
    rankSlashItems('code', [
      { id: 'Tabs', title: '多語言程式碼分頁', keywords: ['code', 'tabs'] },
      { id: 'Code', title: '程式碼', keywords: ['code', 'pre'] },
    ]).map((item) => item.id)
  ).toEqual(['Code', 'Tabs']);
  expect(ids('')).toEqual(menu.map((item) => item.id));
  expect(ids('zzz')).toEqual([]);
});

test('recently used items: often and lately used first, a use halves in two weeks', () => {
  const day = 24 * 60 * 60 * 1000;
  const now = 100 * day;
  const menu = [
    'Paragraph',
    'Heading',
    'Code',
    'Image',
    'LinkPicker',
    'Table',
  ].map((id) => ({ id }));
  let history = {};
  for (let i = 0; i < 3; i++)
    history = recordSlashUse(history, 'Code', now - 30 * day);
  history = recordSlashUse(history, 'LinkPicker', now - day);
  history = recordSlashUse(history, 'LinkPicker', now - day);
  history = recordSlashUse(history, 'Image', now);
  history = recordSlashUse(history, 'Removed', now);
  const ids = recentSlashItems(history, menu, 5, now).map((item) => item.id);
  // 3 uses a month ago (≈0.7 now) count less than 2 uses yesterday (≈1.9)
  // or 1 use now (1); items no longer offered are left out.
  expect(ids).toEqual(['LinkPicker', 'Image', 'Code']);
  expect(
    recentSlashItems(history, menu, 2, now).map((item) => item.id)
  ).toEqual(['LinkPicker', 'Image']);
  expect(recentSlashItems({}, menu)).toEqual([]);
});

test('the history keeps 30 items and survives bad storage', () => {
  let history = {};
  for (let i = 0; i < 40; i++)
    history = recordSlashUse(history, `item-${i}`, i);
  expect(Object.keys(history)).toHaveLength(30);
  expect(readSlashHistory({ getItem: () => 'not json' })).toEqual({});
  expect(readSlashHistory({ getItem: () => '[1,2]' })).toEqual({});
  expect(
    readSlashHistory({
      getItem: () =>
        JSON.stringify({ Code: { count: 2, last: 5 }, Bad: { count: 'x' } }),
    })
  ).toEqual({ Code: { count: 2, last: 5 } });
  expect(
    readSlashHistory({
      getItem: () => {
        throw new Error('blocked');
      },
    })
  ).toEqual({});
});

test('each item shows a name that brings it first when typed', () => {
  const menu = [
    {
      id: 'Tabs',
      title: '多語言程式碼分頁',
      keywords: ['code', 'tabs', '分頁'],
    },
    { id: 'Code', title: '程式碼', keywords: ['code', 'pre'] },
    { id: 'Image', title: '圖片', keywords: ['image', 'photo'] },
    { id: 'Carousel', title: '圖片輪播', keywords: ['image', 'carousel'] },
    { id: 'Link', title: '連結', keywords: ['link', 'url', 'github', '連結'] },
    { id: 'Date', title: '範本欄位：日期', keywords: ['template'] },
    { id: 'Time', title: '範本欄位：時間', keywords: ['template'] },
  ];
  const aliases = slashAliases(menu);
  // /code brings 程式碼 first, so the code tabs show /tabs instead.
  expect(aliases.get('Code')).toBe('code');
  expect(aliases.get('Tabs')).toBe('tabs');
  expect(aliases.get('Image')).toBe('image');
  expect(aliases.get('Carousel')).toBe('carousel');
  expect(aliases.get('Link')).toBe('link');
  // Only one of two items can own /template; the other shows nothing.
  expect([aliases.get('Date'), aliases.get('Time')]).toEqual([
    'template',
    undefined,
  ]);
  // While typing: the matching keyword when it leads to the item.
  expect(slashAlias(menu[4], 'gi', menu, aliases)).toBe('github');
  expect(slashAlias(menu[4], '連', menu, aliases)).toBe('連結');
  expect(slashAlias(menu[1], 'co', menu, aliases)).toBe('code');
  expect(slashAlias(menu[0], 'co', menu, aliases)).toBe('tabs');
  expect(slashAlias(menu[4], '網址', menu, aliases)).toBe('link');
});

test('the bare / menu: recent first, then sections in order', () => {
  const menu = [
    'FinanceView',
    'KnowledgeCallout',
    'Code',
    'Paragraph',
    'BulletedList',
    'LinkPicker',
    'KnowledgeFinanceBudget',
    'TemplateValue:date',
    'Image',
    'SomethingNew',
  ].map((id) => ({ id }));
  const recent = [menu[5]];
  expect(
    groupSlashItems(menu, recent).map(
      ({ item, section }) => `${section}:${item.id}`
    )
  ).toEqual([
    '最近使用:LinkPicker',
    // 文字 before Callout, though the menu lists Callout first.
    '文字:Paragraph',
    '文字:KnowledgeCallout',
    '清單:BulletedList',
    '媒體:Image',
    '程式與公式:Code',
    '理財:FinanceView',
    '理財:KnowledgeFinanceBudget',
    '範本:TemplateValue:date',
    '其他:SomethingNew',
  ]);
});

test('刷題 and 理財 items belong to their feature packs', () => {
  expect(slashFeature('LeetCode')).toBe('leetcode');
  expect(slashFeature('KnowledgeTestCaseRunner')).toBe('leetcode');
  expect(slashFeature('FinanceView')).toBe('finance');
  expect(slashFeature('KnowledgeFinanceBudget')).toBe('finance');
  expect(slashFeature('Paragraph')).toBeNull();
  expect(slashFeature('LinkPicker')).toBeNull();
});

test('/ opens the menu at line start, after a space or Chinese, not inside words', () => {
  for (const before of [
    '',
    '第一段 ',
    'hello ',
    '這裡',
    '說明：',
    '「好」',
    ' ',
    '日本語',
  ])
    expect(slashOpensAfter(before)).toBe(true);
  for (const before of [
    'and',
    '1',
    'https:',
    'https:/',
    'src',
    'a.b',
    'x)',
    'é',
  ])
    expect(slashOpensAfter(before)).toBe(false);
});

test('takes a full-width slash or 、 where / would open the menu', () => {
  for (const before of ['／', '、', '第一段 ／', '這裡、', 'hello 、'])
    expect(slashLookalikeAt(before)).toBe(true);
  for (const before of ['', '/', 'and／', 'a、', '這裡', '、 '])
    expect(slashLookalikeAt(before)).toBe(false);
});
