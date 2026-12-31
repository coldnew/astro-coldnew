import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { createContentStore } from './content-store.mjs';
import { createDailyNotes } from './daily-notes.mjs';

const roots: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'daily-'));
  roots.push(root);
  const store = createContentStore(root);
  let count = 0;
  const save = (payload: {
    path?: string;
    revision?: string;
    frontmatter: Record<string, unknown>;
    markdown: string;
  }) => store.save({ ...payload, path: payload.path ?? `page-${++count}.mdx` });
  return { store, daily: createDailyNotes({ store, save }) };
}

test('a day is created once under one root page, from the daily template', async () => {
  const { store, daily } = await setup();
  await store.save({
    path: 'template.mdx',
    frontmatter: {
      title: '日記範本',
      workspaceId: 'personal',
      template: true,
      dailyTemplate: true,
      icon: '🌤',
    },
    markdown: '## <TemplateValue name="weekday" />\n\n- [ ] 今天要做\n',
  });
  // Written on the day: no 補寫 note.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 8, 12) });
  const [first, again] = await Promise.all([
    daily.open('personal', '2026-11-07'),
    daily.open('personal', '2026-11-07'),
  ]);
  expect(first.created).toBe(true);
  expect(again.page.id).toBe(first.page.id);
  expect(first.page.frontmatter).toMatchObject({
    title: '2026-11-07',
    daily: '2026-11-07',
    icon: '🌤',
    published: false,
  });
  expect(first.page.markdown).toBe('## 週六\n\n- [ ] 今天要做\n');
  const second = await daily.open('personal', '2026-11-08');
  expect(second.page.frontmatter.parentId).toBe(
    first.page.frontmatter.parentId
  );
  const roots = (await store.list()).filter(
    (page) => page.frontmatter.dailyRoot
  );
  expect(roots).toHaveLength(1);
  expect(roots[0].title).toBe('每日筆記');
  expect((await daily.open('personal', '2026-11-07')).created).toBe(false);
  expect(await daily.month('personal', '2026-11')).toEqual([
    expect.objectContaining({ day: '2026-11-07' }),
    expect.objectContaining({ day: '2026-11-08' }),
  ]);
  expect(await daily.month('personal', '2026-12')).toEqual([]);
});

test('workspaces are separate and bad input is rejected', async () => {
  const { daily } = await setup();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 8, 12) });
  const a = await daily.open('personal', '2026-11-07');
  const b = await daily.open('blog', '2026-11-07');
  expect(a.page.id).not.toBe(b.page.id);
  expect(a.page.markdown).toBe('');
  await expect(daily.open('personal', '2026-02-30')).rejects.toMatchObject({
    status: 400,
  });
  await expect(daily.month('personal', '2026-1')).rejects.toMatchObject({
    status: 400,
  });
});

test('prune removes past days left empty or as the template, keeping written ones, today and the opened day', async () => {
  const { store, daily } = await setup();
  await store.save({
    path: 'template.mdx',
    frontmatter: {
      title: '日記範本',
      workspaceId: 'personal',
      template: true,
      dailyTemplate: true,
    },
    markdown: '- [ ] 今天要做\n',
  });
  for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-25'])
    await daily.open('personal', day);
  const written = (await store.list()).find(
    (page) => page.frontmatter.daily === '2026-12-02'
  );
  if (!written) throw new Error('missing day');
  await store.save({
    path: written.path,
    revision: written.revision,
    frontmatter: written.frontmatter,
    markdown: '- [x] 今天要做\n\n去散步。\n',
  });
  expect(await daily.prune('personal', '2026-12-25', '2026-12-03')).toEqual([
    '2026-12-01',
  ]);
  expect(
    (await store.list())
      .map((page) => page.frontmatter.daily)
      .filter(Boolean)
      .sort()
  ).toEqual(['2026-12-02', '2026-12-03', '2026-12-25']);
});

test('日記 chat appends a timed message once, both of two at once, never a future day', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'daily-'));
  roots.push(root);
  const store = createContentStore(root);
  let count = 0;
  const daily = createDailyNotes({
    store,
    save: (payload: {
      path?: string;
      revision?: string;
      frontmatter: Record<string, unknown>;
      markdown: string;
    }) =>
      payload.path
        ? store.save(payload)
        : store.save({ ...payload, path: `page-${++count}.mdx` }),
  });
  // A day created after it has passed gets the backfill warning.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 12) });
  const today = '2026-12-28';
  const send = (time: string, text: string, urls: string[] = []) =>
    daily.append('personal', today, { time, text, urls, today });
  const [a, b] = await Promise.all([
    send('09:00', '早餐'),
    send('09:01', '出門'),
  ]);
  expect([a.added, b.added]).toEqual([true, true]);
  const retry = await send('09:00', '早餐');
  expect(retry.added).toBe(false);
  await send('12:30', '', ['2026-12-28/lunch.jpg']);
  const page = (await store.list()).find((p) => p.frontmatter.daily === today);
  expect(page?.markdown.trim()).toBe(
    '09:00 早餐\n\n09:01 出門\n\n12:30\n\n![](2026-12-28/lunch.jpg)'
  );
  expect(() =>
    daily.append('personal', '2026-12-29', {
      time: '09:00',
      text: 'x',
      urls: [],
      today,
    })
  ).toThrow('還沒到');
  expect(() =>
    daily.append('personal', today, {
      time: '9:00',
      text: 'x',
      urls: [],
      today,
    })
  ).toThrow('Invalid time');
});

test('a day opened more than a day late starts with the 補寫 note, and still counts as blank', async () => {
  const { daily } = await setup();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 12) });
  const yesterday = await daily.open('personal', '2026-12-27');
  expect(yesterday.page.markdown).toBe('');
  const late = await daily.open('personal', '2026-12-25');
  expect(late.page.markdown).toBe(
    '> [!WARNING]\n> 這是事後回顧補寫的日記，記憶不一定精準。\n'
  );
  expect((await daily.open('personal', '2026-12-25')).blank).toBe(true);
  expect(await daily.range('personal', '2026-12-01', '2026-12-28')).toEqual([]);
  expect(await daily.prune('personal', '2026-12-28', undefined)).toEqual(
    expect.arrayContaining(['2026-12-25'])
  );
});

test('整理這一天 previews from the private model, saves to frontmatter only, and refuses stale days', async () => {
  const { daily } = await setup();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 20, 22) });
  const { page } = await daily.append('personal', '2026-12-20', {
    time: '21:05',
    text: '吃了拉麵，湯頭很濃',
    urls: [],
    today: '2026-12-20',
  });
  const asked: Record<string, unknown>[] = [];
  const generate = async (request: Record<string, unknown>) => {
    asked.push(request);
    return {
      text: '{"summary":"晚上吃了拉麵。","title":"拉麵","quote":"湯頭很濃","followUp":"下次還去嗎？"}',
    };
  };
  await expect(
    daily.summarize('personal', page.path, 'old', generate)
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    daily.summarize('blog', page.path, page.revision, generate)
  ).rejects.toMatchObject({ status: 404 });
  const preview = await daily.summarize(
    'personal',
    page.path,
    page.revision,
    generate
  );
  expect(asked[0]).toMatchObject({ use: 'finance' });
  expect(asked[0].context).toBe('21:05 吃了拉麵，湯頭很濃');
  expect(preview).toMatchObject({
    summary: '晚上吃了拉麵。',
    quote: '湯頭很濃',
  });
  const saved = await daily.saveSummary('personal', page.path, preview);
  expect(saved.markdown).toBe(page.markdown);
  expect(saved.frontmatter).toMatchObject({
    summary: '晚上吃了拉麵。',
    summaryTitle: '拉麵',
    summaryQuote: '湯頭很濃',
    followUp: '下次還去嗎？',
    summaryRevision: preview.summaryRevision,
  });
  await daily.append('personal', '2026-12-20', {
    time: '23:00',
    text: '又吃了宵夜',
    urls: [],
    today: '2026-12-20',
  });
  await expect(
    daily.saveSummary('personal', page.path, preview)
  ).rejects.toMatchObject({ status: 409 });
});

test('the nightly summary runs on written diary days without a fresh summary, once', async () => {
  const { daily } = await setup();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 20, 22) });
  const write = (workspaceId: string, text: string) =>
    daily.append(workspaceId, '2026-12-20', {
      time: '21:00',
      text,
      urls: [],
      today: '2026-12-20',
    });
  await write('personal', '散步');
  await write('blog', '不是日記');
  await daily.open('personal', '2026-12-19');
  let calls = 0;
  const generate = async () => {
    calls += 1;
    return {
      text: '{"summary":"散步了。","title":"散步","quote":"散步","followUp":""}',
    };
  };
  const errors: string[] = [];
  const run = () =>
    daily.summarizeDue(['personal'], '2026-12-20', generate, (_, path) =>
      errors.push(path)
    );
  expect(await run()).toHaveLength(1);
  expect(await run()).toEqual([]);
  expect(calls).toBe(1);
  await write('personal', '又走了一圈');
  expect(await run()).toHaveLength(1);
  const failing = async () => ({ text: 'nope' });
  await write('personal', '回家');
  expect(
    await daily.summarizeDue(['personal'], '2026-12-20', failing, (_, path) =>
      errors.push(path)
    )
  ).toEqual([]);
  expect(errors).toHaveLength(1);
});

test('digest: yesterday and today for 陪伴, summary or words and open to-dos', async () => {
  const { store, daily } = await setup();
  const day = (
    name: string,
    frontmatter: Record<string, unknown>,
    markdown: string
  ) =>
    store.save({
      path: `${name}.mdx`,
      frontmatter: {
        title: name,
        workspaceId: 'personal',
        daily: name,
        ...frontmatter,
      },
      markdown,
    });
  await day('2026-12-29', { summary: '太早了' }, '不該出現\n');
  await day(
    '2026-12-30',
    { summary: '去爬山，很累但開心。' },
    '爬山\n- [x] 買水\n- [ ] 洗登山鞋\n'
  );
  await day('2026-12-31', {}, '在家寫程式。\n');
  await store.save({
    path: 'other.mdx',
    frontmatter: { title: 'x', workspaceId: 'work', daily: '2026-12-31' },
    markdown: '別的工作區\n',
  });
  expect(await daily.digest('personal', '2026-12-31')).toBe(
    '昨天（2026-12-30）：去爬山，很累但開心。\n  還沒做的事：洗登山鞋\n今天（2026-12-31）：在家寫程式。'
  );
  expect(await daily.digest('personal', '2026-01-05')).toBe('');
});
