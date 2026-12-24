import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { loadMdx } from '../../src/components/cms/mdx-adapter';
import {
  createChatAgent,
  safeInlineMdx,
  safeMdx,
  unwrapFence,
} from './chat-agent.mjs';
import { createChatStore } from './chat-store.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

const page = (
  id: string,
  title: string,
  markdown: string,
  workspaceId = 'personal'
) => ({
  id,
  title,
  path: `${id}.mdx`,
  workspaceId,
  markdown,
  modifiedAt: '2026-11-01T00:00:00.000Z',
  deletedAt: '',
});

const pages = [
  page('p1', '台南牛肉湯', '阿村牛肉湯要早上去排隊。'),
  page('p2', 'Rust 筆記', '所有權與借用。', 'work'),
  { ...page('p3', '已刪除', '牛肉湯舊筆記'), deletedAt: '2026-10-01' },
];

type Call = {
  messages: { role: string; content: string }[];
  tools?: unknown[];
  system: string;
};

async function setup(replies: ((call: Call) => unknown)[]) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-'));
  roots.push(root);
  const chats = createChatStore(root);
  const calls: Call[] = [];
  const complete = async (call: Call) => {
    calls.push(structuredClone(call));
    const next = replies.shift();
    if (!next) throw new Error('no more replies');
    return next(call);
  };
  const agent = createChatAgent({
    complete,
    notes: { list: async () => pages },
    chats,
    now: () => new Date('2026-11-06T10:00:00.000Z'),
  });
  return { agent, chats, calls, chat: await chats.create() };
}

const toolCall = (id: string, name: string, args: object) => ({
  id,
  type: 'function',
  function: { name, arguments: JSON.stringify(args) },
});

test('the agent searches and reads notes, then answers with sources', async () => {
  const { agent, calls, chat } = await setup([
    () => ({
      content: '',
      tool_calls: [toolCall('c1', 'search_notes', { query: '牛肉湯' })],
    }),
    () => ({
      content: '',
      tool_calls: [toolCall('c2', 'read_note', { id: 'p1' })],
    }),
    () => ({ content: '有，見 [台南牛肉湯](page:p1)。' }),
  ]);
  const result = await agent.send(chat.id, '我有寫過牛肉湯嗎？');
  expect(result.title).toBe('我有寫過牛肉湯嗎？');
  expect(result.messages).toHaveLength(2);
  expect(result.messages[1]).toMatchObject({
    role: 'assistant',
    content: '有，見 [台南牛肉湯](page:p1)。',
    sources: ['p1'],
  });
  const search = JSON.parse(calls[1].messages.at(-1)?.content ?? '[]');
  expect(search.map((item: { id: string }) => item.id)).toEqual(['p1']);
  const read = JSON.parse(calls[2].messages.at(-1)?.content ?? '{}');
  expect(read.markdown).toContain('阿村');
  expect(calls[0].system).toContain('2026-11-06');
  expect(calls[0].tools).toHaveLength(5);
});

test('site inspection passes screenshot pixels and page text to the model', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-browser-'));
  roots.push(root);
  const chats = createChatStore(root);
  const calls: unknown[] = [];
  const agent = createChatAgent({
    complete: async (request: unknown) => {
      calls.push(request);
      return calls.length === 1
        ? {
            content: '',
            tool_calls: [toolCall('site-1', 'inspect_site', { path: '/app' })],
          }
        : { content: '我看到了筆記首頁。' };
    },
    notes: { list: async () => pages },
    chats,
    browserTools: {
      run: async () => ({
        title: '筆記工作區',
        url: 'http://127.0.0.1:4321/app',
        visibleText: '個人筆記',
        images: [
          {
            path: 'site-screenshot.jpg',
            alt: '筆記工作區',
            bytes: 3,
            dataUrl: 'data:image/jpeg;base64,AAEC',
          },
        ],
      }),
    },
  });
  const chat = await chats.create();
  const result = await agent.send(chat.id, '看看網站畫面');
  expect(result.messages.at(-1)?.content).toBe('我看到了筆記首頁。');
  const second = calls[1] as {
    messages: {
      role: string;
      content: string | { type: string; image_url?: { url: string } }[];
    }[];
  };
  expect(
    second.messages.some(
      (message) =>
        message.role === 'tool' && String(message.content).includes('個人筆記')
    )
  ).toBe(true);
  expect(second.messages.at(-1)?.content).toEqual([
    expect.objectContaining({ type: 'text' }),
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAEC' } },
  ]);
});

test('a gateway tool-argument error is retried once, then reported as an error', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-gateway-'));
  roots.push(root);
  const chats = createChatStore(root);
  const refusal =
    '⚠ Could not execute tool(s): "edits": expected array, got string';
  const run = async (replies: string[]) => {
    const seen: { messages: { content: unknown }[] }[] = [];
    const agent = createChatAgent({
      complete: async (request: any) => {
        seen.push(request);
        return { content: replies.shift() ?? '完成' };
      },
      notes: { list: async () => pages },
      chats,
    });
    const chat = await agent.send((await chats.create()).id, '加一行');
    return { last: chat.messages.at(-1), seen };
  };
  const recovered = await run([refusal, '已加上。']);
  expect(recovered.last).toMatchObject({ content: '已加上。' });
  expect(recovered.last?.error).toBeUndefined();
  expect(String(recovered.seen[1].messages.at(-1)?.content)).toContain(
    '真正的 JSON'
  );
  const failed = await run([refusal, refusal]);
  expect(failed.last?.content).toBe('');
  expect(failed.last?.error).toContain('工具參數格式錯誤');
});

test('site inspection only previews pages this chat can read', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-browser-'));
  roots.push(root);
  const chats = createChatStore(root);
  const opened: unknown[] = [];
  const paths = [
    '/app?page=secret',
    '/preview?page=secret',
    '/preview',
    `/preview?page=${pages[0].id}`,
  ];
  let call = 0;
  const agent = createChatAgent({
    complete: async () =>
      call < paths.length
        ? {
            content: '',
            tool_calls: [
              toolCall(`s${call}`, 'inspect_site', { path: paths[call++] }),
            ],
          }
        : { content: 'done' },
    notes: { list: async () => pages },
    chats,
    browserTools: {
      run: async (_name, args) => {
        opened.push(args.path);
        return { title: 't', url: '', visibleText: '', images: [] };
      },
    },
  });
  await agent.send((await chats.create()).id, '看看網站畫面');
  expect(opened).toEqual([`/preview?page=${pages[0].id}`]);
});

test('temporary repo checkout is cleaned after the answer', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-checkout-'));
  roots.push(root);
  const chats = createChatStore(root);
  const cleaned: string[] = [];
  let count = 0;
  const agent = createChatAgent({
    complete: async () =>
      ++count === 1
        ? {
            content: '',
            tool_calls: [
              toolCall('repo-1', 'clone_repo', {
                repo: 'https://example.com/repo.git',
              }),
            ],
          }
        : { content: '已檢查 repository。' },
    notes: { list: async () => pages },
    chats,
    repoTools: {
      run: async () => ({
        repo: 'https://example.com/repo.git',
        checkout: 'temporary',
      }),
      cleanup: async (context: { turnId: string }) => {
        cleaned.push(context.turnId);
      },
    },
  });
  const chat = await chats.create();
  await agent.send(chat.id, 'clone repo');
  expect(cleaned).toHaveLength(1);
});

test('scope limits the notes the agent can see', async () => {
  const { agent, calls, chat } = await setup([
    () => ({
      content: '',
      tool_calls: [toolCall('c1', 'read_note', { id: 'p2' })],
    }),
    () => ({ content: '找不到。' }),
  ]);
  const result = await agent.send(chat.id, 'Rust?', { scope: 'personal' });
  expect(
    JSON.parse(calls[1].messages.at(-1)?.content ?? '{}').error
  ).toBeTruthy();
  expect(result.messages[1].sources).toBeUndefined();
});

test('finance workspaces stay out of chats not scoped to them', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-private-'));
  roots.push(root);
  const chats = createChatStore(root);
  const calls: Call[] = [];
  const reads = ['p2', 'p2'];
  const agent = createChatAgent({
    complete: async (call: Call) => {
      calls.push(structuredClone(call));
      return calls.length % 2
        ? {
            content: '',
            tool_calls: [toolCall('c', 'read_note', { id: reads.shift() })],
          }
        : { content: '好' };
    },
    notes: { list: async () => pages },
    chats,
    // 'work' (p2) is a finance workspace here.
    privateWorkspaces: async () => new Set(['work']),
  });
  const read = (index: number) =>
    JSON.parse(calls[index].messages.at(-1)?.content ?? '{}');
  await agent.send((await chats.create()).id, 'Rust?');
  expect(read(1).error).toBeTruthy();
  await agent.send((await chats.create()).id, 'Rust?', { scope: 'work' });
  expect(read(3).markdown).toContain('借用');
});

test('proposals are recorded as pending and nothing is written', async () => {
  const { agent, chat } = await setup([
    () => ({
      content: '',
      tool_calls: [
        toolCall('c1', 'propose_new_page', {
          title: '湯單',
          markdown: '# 湯\n\n- {x} <y',
        }),
        toolCall('c2', 'propose_append', {
          id: 'p1',
          markdown: '補充：週一公休。',
        }),
        toolCall('c3', 'propose_append', { id: 'missing', markdown: 'x' }),
      ],
    }),
    () => ({ content: '我提出了兩個建議。' }),
  ]);
  const result = await agent.send(chat.id, '幫我整理');
  const proposals = result.messages[1].proposals;
  expect(proposals).toHaveLength(2);
  expect(proposals[0]).toMatchObject({
    kind: 'create',
    title: '湯單',
    status: 'pending',
  });
  expect(proposals[0].markdown).toBe('# 湯\n\n- \\{x\\} \\<y');
  expect(proposals[1]).toMatchObject({
    kind: 'append',
    pageId: 'p1',
    title: '台南牛肉湯',
  });
  expect(await agent.proposal(chat.id, proposals[1].id)).toMatchObject({
    pageId: 'p1',
  });
  const settled = await agent.settle(chat.id, proposals[0].id, {
    status: 'applied',
    pageId: 'new',
  });
  expect(settled.messages[1].proposals[0]).toMatchObject({
    status: 'applied',
    pageId: 'new',
  });
  await expect(
    agent.settle(chat.id, proposals[0].id, { status: 'dismissed' })
  ).rejects.toMatchObject({ status: 409 });
  await expect(agent.settle(chat.id, 'nope', {})).rejects.toMatchObject({
    status: 404,
  });
});

test('models without tool support get matching notes in the prompt', async () => {
  const rejected = Object.assign(new Error('tools unsupported'), {
    code: 'request_rejected',
  });
  const { agent, calls, chat } = await setup([
    () => {
      throw rejected;
    },
    () => ({ content: '阿村牛肉湯。' }),
  ]);
  const result = await agent.send(chat.id, '牛肉湯');
  expect(calls[1].tools).toBeUndefined();
  expect(calls[1].messages.at(-1)?.content).toContain('阿村牛肉湯要早上去排隊');
  expect(result.messages[1]).toMatchObject({
    content: '阿村牛肉湯。',
    sources: ['p1'],
  });
});

test('a model without tools cannot claim it inspected the site', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-agent-no-browser-'));
  roots.push(root);
  const chats = createChatStore(root);
  let calls = 0;
  const agent = createChatAgent({
    complete: async () => {
      calls++;
      throw Object.assign(new Error('tools unsupported'), {
        code: 'request_rejected',
      });
    },
    notes: { list: async () => pages },
    chats,
    browserTools: { run: async () => ({}) },
  });
  const chat = await chats.create();
  const result = await agent.send(chat.id, '用瀏覽器看網站畫面');
  expect(calls).toBe(1);
  expect(result.messages.at(-1)?.error).toContain('不支援工具');
});

test('failures are saved with the question and can be retried', async () => {
  const { agent, calls, chat } = await setup([
    () => {
      throw new Error('AI 服務暫時無法使用');
    },
    () => ({ content: '第二次成功。' }),
  ]);
  const failed = await agent.send(chat.id, '你好');
  expect(failed.messages).toMatchObject([
    { role: 'user', content: '你好' },
    { role: 'assistant', content: '', error: 'AI 服務暫時無法使用' },
  ]);
  const retried = await agent.send(chat.id, '', { retry: true });
  expect(retried.messages).toHaveLength(2);
  expect(retried.messages[1]).toMatchObject({ content: '第二次成功。' });
  expect(retried.messages[1].error).toBeUndefined();
  expect(calls[1].messages).toEqual([{ role: 'user', content: '你好' }]);
  await expect(agent.send(chat.id, '   ')).rejects.toMatchObject({
    status: 400,
  });
});

test('safeMdx escapes MDX syntax outside code and keeps Markdown', () => {
  expect(safeMdx('**粗體**\r\n\r\n- a')).toBe('**粗體**\n\n- a');
  expect(safeMdx('a {b} <c')).toBe('a \\{b\\} \\<c');
  expect(safeMdx('牛肉湯 {早上}')).toBe('牛肉湯 \\{早上\\}');
  expect(safeMdx('<Danger />\n\n> 引用')).toBe('\\<Danger />\n\n> 引用');
  expect(safeMdx('用 `{x}`：\n\n```js\nif (a < b) {}\n```')).toBe(
    '用 `{x}`：\n\n```js\nif (a < b) {}\n```'
  );
  expect(safeMdx('已跳脫 \\{x}')).toBe('已跳脫 \\{x\\}');
});

test('inline AI permits only a literal image block that Yoopta can project', () => {
  const source =
    '前言。\n\n<NoteImage src="photo.jpg" alt="照片" caption="說明" credit="來源" creditUrl="https://example.com/photo.jpg" width="100" />\n\n參考連結：<https://example.com/photo.jpg>';
  const output = safeInlineMdx(source);
  expect(output).toContain('<NoteImage src="photo.jpg"');
  expect(
    Object.values(loadMdx(output).value).map((block) => block.type)
  ).toContain('Image');
  expect(safeInlineMdx('<Danger />')).toBe('\\<Danger />');
  expect(safeInlineMdx('<NoteImage src={danger()} />')).toContain(
    '\\<NoteImage'
  );
  expect(
    safeInlineMdx('<NoteImage src="photo.jpg" onLoad="danger" />')
  ).toContain('\\<NoteImage');
  expect(safeInlineMdx('```mdx\n<NoteImage src="photo.jpg" />\n```')).toBe(
    '```mdx\n<NoteImage src="photo.jpg" />\n```'
  );
});

test('inline AI reads notes but can only answer with text', async () => {
  const { agent, calls } = await setup([
    () => ({
      content: '我先讀一下。',
      tool_calls: [
        toolCall('c1', 'read_note', { id: 'p1' }),
        toolCall('c2', 'propose_append', { id: 'p1', markdown: '偷偷補充' }),
        toolCall('c3', 'edit_note', { id: 'p1', revision: 'x', edits: [] }),
      ],
    }),
    () => ({ content: '```markdown\n阿村牛肉湯 **早上** 去 {排隊}\n```' }),
  ]);
  const events: { type: string }[] = [];
  const result = await agent.inline(
    {
      instruction: '改善寫作',
      kind: 'selection',
      target: '阿村牛肉湯早上排隊',
      document: '整篇筆記',
      pageId: 'p1',
      pageIds: ['p2', 'missing'],
    },
    undefined,
    (event: { type: string }) => events.push(event)
  );
  expect(result.text).toBe('阿村牛肉湯 **早上** 去 {排隊}');
  expect(result.mdx).toBe('阿村牛肉湯 **早上** 去 \\{排隊\\}');
  expect(result.sources).toEqual(['p1']);
  const names = (calls[0].tools as { function: { name: string } }[]).map(
    (tool) => tool.function.name
  );
  expect(names).toContain('read_note');
  expect(names).not.toContain('propose_append');
  expect(names).not.toContain('edit_note');
  expect(calls[0].system).toContain('page:p1');
  expect(calls[0].system).toContain('page:p2');
  expect(calls[0].messages[0].content).toContain('<target kind="selection">');
  expect(calls[0].messages[0].content).toContain('<document>');
  const toolResults = calls[1].messages
    .filter((message) => message.role === 'tool')
    .map((message) => JSON.parse(message.content));
  expect(toolResults[1].error).toMatch(/只能閱讀/);
  expect(toolResults[2].error).toMatch(/只能閱讀/);
  expect(events.map((event) => event.type)).toContain('status');
});

test('inline AI follow-ups keep the target in the first turn', async () => {
  const { agent, calls } = await setup([() => ({ content: '更短的版本' })]);
  await agent.inline({
    instruction: '再短一點',
    kind: 'empty',
    document: '前文',
    history: [
      { role: 'user', content: '接續撰寫' },
      { role: 'assistant', content: '第一版' },
    ],
  });
  expect(calls[0].messages.map((message) => message.role)).toEqual([
    'user',
    'assistant',
    'user',
  ]);
  expect(calls[0].messages[0].content).toContain('接續撰寫');
  expect(calls[0].messages[0].content).toContain('<target kind="empty">');
  expect(calls[0].messages[2].content).toBe('再短一點');
  await expect(agent.inline({ instruction: '  ' })).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    agent.inline({
      instruction: 'x',
      history: [{ role: 'user', content: 'a' }],
    })
  ).rejects.toMatchObject({ status: 400 });
});

test('unwrapFence removes only a fence around the whole reply', () => {
  expect(unwrapFence('```\n一\n二\n```')).toBe('一\n二');
  expect(unwrapFence('前言\n```js\nx\n```')).toBe('前言\n```js\nx\n```');
  expect(unwrapFence('```js\na\n```\n\n```js\nb\n```')).toBe(
    '```js\na\n```\n\n```js\nb\n```'
  );
});
