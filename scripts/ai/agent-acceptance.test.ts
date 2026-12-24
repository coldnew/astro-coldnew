// End-to-end acceptance for the AI agent (CU06): a scripted model drives the
// real notes API, a real agent worker over HTTP, a real Git checkout and a
// real Chromium screenshot, then the change is saved and undone through the
// API. Failure paths: edit races, worker offline, timeout, cancel, refused
// URLs, and private content staying out of the public build.
import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { exportBlog } from '../export-blog.mjs';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';
import { TOOL_CONTRACTS } from './agent-tool-contract.mjs';
import { createAgentWorker } from './agent-worker.mjs';

const TOKEN = 'acceptance-worker-token-0123456789';
const REPO_MARKER = 'ACCEPTANCE_REPO_MARKER';
const SITE_MARKER = 'ACCEPTANCE_SITE_MARKER';
const PRIVATE_MARKER = 'ACCEPTANCE_PRIVATE_MARKER';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function listen(server: Server) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      })
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  return `http://127.0.0.1:${address.port}`;
}

type Message = { role: string; content: unknown };
type Body = { messages: Message[]; tools?: { function: { name: string } }[] };
type Reply = object | ((body: Body) => object | Promise<object>);

const call = (id: string, name: string, args: object) => ({
  content: '',
  tool_calls: [
    {
      id,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
const lastTool = (body: Body) => {
  const tool = body.messages.filter((m) => m.role === 'tool').at(-1);
  return JSON.parse(String(tool?.content ?? 'null'));
};

/** A Chat Completions stand-in replaying scripted (possibly async) replies. */
async function fakeModel(replies: Reply[]) {
  const bodies: Body[] = [];
  const endpoint = await listen(
    createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => {
        raw += chunk;
      });
      req.on('end', async () => {
        const body = JSON.parse(raw);
        bodies.push(body);
        const next = replies.shift() ?? { content: '完' };
        try {
          const message = typeof next === 'function' ? await next(body) : next;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ choices: [{ message }] }));
        } catch (error) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(error) }));
        }
      });
    })
  );
  return { endpoint: `${endpoint}/v1/chat/completions`, bodies };
}

/** A local Git repository the worker clones as the "remote". */
async function fixtureRepo(root: string) {
  const repo = path.join(root, 'site-repo');
  await mkdir(repo);
  const git = (...args: string[]) =>
    execFileSync('git', args, {
      cwd: repo,
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'T',
        GIT_AUTHOR_EMAIL: 't@example.com',
        GIT_COMMITTER_NAME: 'T',
        GIT_COMMITTER_EMAIL: 't@example.com',
      },
    });
  git('init', '-q', '-b', 'main');
  await writeFile(
    path.join(repo, 'README.md'),
    `# Site\n\n部署指令：${REPO_MARKER}\n`
  );
  git('add', '.');
  git('commit', '-qm', 'init');
  return `file://${repo}`;
}

type BrowserStub = {
  run(name: string, args: unknown, context: { signal: AbortSignal }): unknown;
};

/**
 * Notes (workspace API + a minimal /app page) and the agent worker, each on
 * its own HTTP server; notes reaches the worker only with the token.
 */
async function setup(
  replies: Reply[],
  {
    settings = {},
    browser,
    workerDown = false,
    contracts,
  }: {
    settings?: object;
    browser?: BrowserStub;
    workerDown?: boolean;
    contracts?: typeof TOOL_CONTRACTS;
  } = {}
) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'agent-acceptance-'))
  );
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'notes', 'pages');
  const publicationsRoot = path.join(root, 'publications');
  await mkdir(pages, { recursive: true });
  const repoUrl = await fixtureRepo(root);

  let notesHandler: (req: IncomingMessage, res: any) => void = () => {};
  let workerHandler: (req: IncomingMessage, res: any) => void = () => {};
  const notesOrigin = await listen(
    createServer((req, res) => notesHandler(req, res))
  );
  const workerServer = createServer((req, res) => workerHandler(req, res));
  const workerOrigin = await listen(workerServer);

  const worker = createAgentWorker({
    token: TOKEN,
    cacheDir: path.join(root, 'worker-cache'),
    browserOrigin: notesOrigin,
    allowFileRepos: true,
    tools: browser ? { browser } : {},
  });
  cleanups.push(() => worker.close());
  workerHandler = (req, res) => void worker.handle(req, res);
  if (workerDown)
    await new Promise<void>((resolve) => {
      workerServer.closeAllConnections();
      workerServer.close(() => resolve());
    });

  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot,
    agentWorker: { origin: workerOrigin, token: TOKEN },
    ...(contracts ? { agentToolContracts: contracts } : {}),
  });
  notesHandler = (req, res) =>
    void api.handle(req, res, () => {
      // The page the worker's browser opens.
      if (req.url?.startsWith('/app')) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(
          `<!doctype html><title>Notes</title><main class="cms-shell"><h1>${SITE_MARKER}</h1></main>`
        );
        return;
      }
      res.statusCode = 404;
      res.end();
    });

  const request = async (route: string, data?: unknown) => {
    const response = await fetch(
      `${notesOrigin}/api/workspace/${route}`,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }
    );
    return { status: response.status, data: await response.json() };
  };
  /** Sends a chat message over SSE; returns every event. */
  const send = async (payload: object, signal?: AbortSignal) => {
    const response = await fetch(`${notesOrigin}/api/workspace/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const text = await response.text();
    return text
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('data: '))
      .map((chunk) => JSON.parse(chunk.slice(6)));
  };
  const answer = async (payload: object) => {
    const events = await send(payload);
    const last = events.at(-1);
    expect(last?.type, JSON.stringify(last)).toBe('done');
    return { chat: last.chat, message: last.chat.messages.at(-1), events };
  };

  const model = await fakeModel(replies);
  const current = (await request('settings')).data;
  await request('settings', {
    ...current,
    enabled: true,
    endpoint: model.endpoint,
    model: 'fake',
    ...settings,
  });
  const note = async (
    title: string,
    markdown: string,
    workspaceId = 'personal'
  ) =>
    (await request('page', { frontmatter: { title, workspaceId }, markdown }))
      .data.post;
  const fileOf = (post: { path: string }) => path.join(pages, post.path);
  return {
    root,
    pages,
    publicationsRoot,
    repoUrl,
    worker,
    model,
    request,
    send,
    answer,
    note,
    fileOf,
  };
}

const ARTICLE = '# 部署筆記\n\n## 參考\n\n待補。\n';

test('clone → screenshot → insert into the open article → apply and undo over the API', {
  timeout: 60_000,
}, async () => {
  let target = '';
  let repoUrl = '';
  const env = await setup([
    () => call('c1', 'clone_repo', { repo: repoUrl }),
    (body) => {
      expect(lastTool(body)).toMatchObject({ checkout: 'temporary' });
      return call('c2', 'read_repo_file', { repo: repoUrl, path: 'README.md' });
    },
    (body) => {
      expect(lastTool(body).text).toContain(REPO_MARKER);
      return call('c3', 'inspect_site', { path: '/app' });
    },
    (body) => {
      const seen = lastTool(body);
      expect(seen.error).toBeUndefined();
      expect(seen.visibleText).toContain(SITE_MARKER);
      expect(seen.loaded).toEqual([
        expect.objectContaining({ path: 'site-screenshot.jpg' }),
      ]);
      // The real screenshot reaches the model as an image message.
      const images = body.messages.at(-1);
      expect(images?.role).toBe('user');
      expect(JSON.stringify(images?.content)).toMatch(
        /data:image\/jpeg;base64,\/9j\//
      );
      return call('c4', 'read_note', { id: target });
    },
    (body) =>
      call('c5', 'edit_note', {
        id: target,
        revision: lastTool(body).revision,
        edits: [
          {
            old_text: '待補。',
            new_text: `- 部署：${REPO_MARKER}\n- 網站標題：${SITE_MARKER}`,
          },
        ],
      }),
    (body) => {
      expect(lastTool(body)).toMatchObject({ proposed: true });
      return { content: '已依 repo 與網站畫面提出修改，請檢查後套用。' };
    },
  ]);
  repoUrl = env.repoUrl;
  const post = await env.note('部署筆記', ARTICLE);
  target = post.id;
  const { id } = (await env.request('chats', {})).data.chat;
  const { message } = await env.answer({
    id,
    text: '從 repo 和網站整理部署方式，補進目前文章',
    activePageId: target,
  });

  // Every tool really ran, in the worker for repo and browser.
  expect(
    message.tools.map((run: { tool: string; outcome: string }) => [
      run.tool,
      run.outcome,
    ])
  ).toEqual([
    ['clone_repo', 'ok'],
    ['read_repo_file', 'ok'],
    ['inspect_site', 'ok'],
    ['read_note', 'ok'],
    ['edit_note', 'ok'],
  ]);
  expect(message.warnings ?? []).toEqual([]);
  // The temporary checkout ended with the answer.
  expect(env.worker.turns.size).toBe(0);
  // Review mode: nothing written until applied.
  expect(await readFile(env.fileOf(post), 'utf8')).toContain('待補。');
  const [proposal] = message.proposals;
  expect(proposal).toMatchObject({
    kind: 'edit',
    pageId: target,
    status: 'pending',
  });

  const applied = await env.request('chat/apply', {
    id,
    proposalId: proposal.id,
  });
  expect(applied.status).toBe(200);
  const saved = await readFile(env.fileOf(post), 'utf8');
  expect(saved).toContain(`- 部署：${REPO_MARKER}`);
  expect(saved).toContain(`- 網站標題：${SITE_MARKER}`);
  expect(saved).toContain('title: 部署筆記');

  const undone = await env.request('chat/revert', {
    id,
    changeId: proposal.id,
  });
  expect(undone.status).toBe(200);
  expect(await readFile(env.fileOf(post), 'utf8')).toContain('待補。');
  expect(await readFile(env.fileOf(post), 'utf8')).not.toContain(REPO_MARKER);
});

test('races: a note changed after a proposal or a direct edit is never overwritten', async () => {
  let target = '';
  let env: Awaited<ReturnType<typeof setup>>;
  const userSave = async (markdown: string) => {
    const page = (await env.request(`page?id=${target}`)).data.post;
    const saved = await env.request('page', {
      path: page.path,
      revision: page.revision,
      frontmatter: {},
      markdown,
    });
    expect(saved.status).toBe(200);
  };
  env = await setup([
    // 1st answer (review mode): a proposal the user's later save outdates.
    () => call('c1', 'read_note', { id: target }),
    (body) =>
      call('c2', 'edit_note', {
        id: target,
        revision: lastTool(body).revision,
        edits: [{ old_text: '待補。', new_text: 'AI 版本' }],
      }),
    { content: '已提出。' },
    // 2nd answer (direct edits): the user saves between read and edit.
    () => call('d1', 'read_note', { id: target }),
    async (body) => {
      const read = lastTool(body);
      await userSave(`${read.markdown}\n使用者剛加的一行\n`);
      return call('d2', 'edit_note', {
        id: target,
        revision: read.revision,
        edits: [{ old_text: '待補。', new_text: 'AI 直接修改' }],
      });
    },
    (body) => {
      expect(lastTool(body).error).toBe('revision_mismatch');
      return call('d3', 'read_note', { id: target });
    },
    (body) => {
      expect(lastTool(body).markdown).toContain('使用者剛加的一行');
      return call('d4', 'edit_note', {
        id: target,
        revision: lastTool(body).revision,
        edits: [{ old_text: '待補。', new_text: 'AI 直接修改' }],
      });
    },
    { content: '已修改。' },
  ]);
  const post = await env.note('競態', ARTICLE);
  target = post.id;
  const { id } = (await env.request('chats', {})).data.chat;

  const first = await env.answer({ id, text: '補內容', activePageId: target });
  const [proposal] = first.message.proposals;
  await userSave('# 部署筆記\n\n使用者自己改寫了。\n');
  const stale = await env.request('chat/apply', {
    id,
    proposalId: proposal.id,
  });
  expect(stale.status).toBe(409);
  expect(stale.data.error).toMatch(/AI 提出修改後已變更/);
  expect(await readFile(env.fileOf(post), 'utf8')).toContain(
    '使用者自己改寫了'
  );
  expect(
    (await env.request(`chat?id=${id}`)).data.chat.messages[1].proposals[0]
      .status
  ).toBe('pending');

  // Direct edits: the AI rereads after the conflict and keeps the user's line.
  const current = (await env.request('settings')).data;
  await env.request('settings', { ...current, allowEdits: true });
  await userSave(ARTICLE);
  const second = await env.answer({ id, text: '直接改', activePageId: target });
  expect(second.message.error, JSON.stringify(second.message)).toBeUndefined();
  const [change] = second.message.changes;
  const edited = await readFile(env.fileOf(post), 'utf8');
  expect(edited).toContain('AI 直接修改');
  expect(edited).toContain('使用者剛加的一行');
  // Undo refuses once the user has edited again; their text stays.
  await userSave(`${edited.split('---\n').at(-1)?.trim()}\n\n再改一次\n`);
  const revert = await env.request('chat/revert', { id, changeId: change.id });
  expect(revert.status).toBe(409);
  expect(await readFile(env.fileOf(post), 'utf8')).toContain('再改一次');
});

test('worker offline: tools report 未執行 and a claim of success is flagged', async () => {
  let repoUrl = '';
  const env = await setup(
    [
      () => call('c1', 'clone_repo', { repo: repoUrl }),
      (body) => {
        expect(lastTool(body).error).toMatch(/無法連線，未執行/);
        return call('c2', 'inspect_site', { path: '/app' });
      },
      (body) => {
        expect(lastTool(body).error).toMatch(/無法連線，未執行/);
        return { content: '我已經複製了這個 repo，也看過網站了。' };
      },
    ],
    { workerDown: true }
  );
  repoUrl = env.repoUrl;
  const { id } = (await env.request('chats', {})).data.chat;
  const { message } = await env.answer({ id, text: 'clone 並看網站' });
  expect(message.tools.map((run: { outcome: string }) => run.outcome)).toEqual([
    'error',
    'error',
  ]);
  expect(message.warnings.join()).toContain('複製 repository');
  expect(message.warnings.join()).toContain('網站');
});

test('timeout: a hung worker tool is aborted and reported, not waited on', async () => {
  let aborted = false;
  const env = await setup(
    [
      call('c1', 'inspect_site', { path: '/app' }),
      (body) => {
        expect(lastTool(body)).toMatchObject({ error: 'timeout' });
        return { content: '網站沒有在時限內回應，未取得畫面。' };
      },
    ],
    {
      browser: {
        run: (_name, _args, context) =>
          new Promise((_resolve, reject) => {
            context.signal.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('aborted'));
            });
          }),
      },
      contracts: {
        ...TOOL_CONTRACTS,
        inspect_site: { ...TOOL_CONTRACTS.inspect_site, timeoutMs: 300 },
      },
    }
  );
  const { id } = (await env.request('chats', {})).data.chat;
  const { message } = await env.answer({ id, text: '看網站' });
  expect(message.tools).toEqual([
    expect.objectContaining({ tool: 'inspect_site', outcome: 'timeout' }),
  ]);
  // The worker stopped the tool when notes gave up on it.
  await expect.poll(() => aborted).toBe(true);
  await expect.poll(() => env.worker.turns.size).toBe(0);
});

test('cancel: stopping the answer aborts the worker tool and writes nothing', async () => {
  let started = false;
  let aborted = false;
  let target = '';
  const env = await setup(
    [
      () => call('c1', 'read_note', { id: target }),
      call('c2', 'inspect_site', { path: '/app' }),
      { content: '不應到這裡' },
    ],
    {
      settings: { allowEdits: true },
      browser: {
        run: (_name, _args, context) =>
          new Promise((_resolve, reject) => {
            started = true;
            context.signal.addEventListener('abort', () => {
              aborted = true;
              reject(new Error('aborted'));
            });
          }),
      },
    }
  );
  const post = await env.note('取消', ARTICLE);
  target = post.id;
  const before = await readFile(env.fileOf(post), 'utf8');
  const { id } = (await env.request('chats', {})).data.chat;
  const controller = new AbortController();
  const pending = env.send(
    { id, text: '看網站', activePageId: target },
    controller.signal
  );
  await expect.poll(() => started).toBe(true);
  controller.abort();
  await expect(pending).rejects.toThrow();
  await expect.poll(() => aborted).toBe(true);
  await expect.poll(() => env.worker.turns.size).toBe(0);
  expect(env.model.bodies).toHaveLength(2);
  expect(await readFile(env.fileOf(post), 'utf8')).toBe(before);
  const chat = (await env.request(`chat?id=${id}`)).data.chat;
  expect(
    chat.messages.filter((m: { role: string }) => m.role === 'assistant')
  ).toEqual([]);
});

test('refused URLs: private, plain-HTTP and off-site addresses never run', async () => {
  const refusals: string[] = [];
  const replies: Reply[] = [];
  const attempts: [string, object][] = [
    ['clone_repo', { repo: 'https://192.168.100.1/team/app.git' }],
    ['clone_repo', { repo: 'http://github.com/team/app' }],
    ['clone_repo', { repo: 'https://user:secret@github.com/team/app' }],
    ['clone_repo', { repo: 'https://localhost/team/app' }],
    ['inspect_site', { path: 'https://example.com/app' }],
    ['inspect_site', { path: '//example.com/app' }],
    ['inspect_site', { path: '/api/workspace/pages' }],
  ];
  attempts.forEach(([name, args], index) => {
    replies.push((body) => {
      if (index) refusals.push(lastTool(body).error);
      return call(`c${index}`, name, args);
    });
  });
  replies.push((body) => {
    refusals.push(lastTool(body).error);
    return { content: '這些網址都被拒絕，沒有執行。' };
  });
  const env = await setup(replies);
  const { id } = (await env.request('chats', {})).data.chat;
  const { message } = await env.answer({ id, text: '試這些網址' });
  expect(refusals).toHaveLength(attempts.length);
  for (const error of refusals) expect(error).toEqual(expect.any(String));
  expect(refusals.slice(0, 4).join('\n')).toMatch(/內網|https:\/\/|帳密/);
  expect(message.tools.map((run: { outcome: string }) => run.outcome)).toEqual(
    attempts.map(() => 'error')
  );
  // Nothing was cloned.
  const cache = path.join(env.root, 'worker-cache', 'repo-cache');
  const cached = await readdir(cache).catch(() => []);
  expect(cached.filter((name) => !name.startsWith('.'))).toEqual([]);
});

test('private notes and AI material stay out of publications and the built blog', async () => {
  let repoUrl = '';
  let target = '';
  const env = await setup(
    [
      () => call('c1', 'read_repo_file', { repo: repoUrl, path: 'README.md' }),
      () => call('c2', 'read_note', { id: target }),
      (body) =>
        call('c3', 'edit_note', {
          id: target,
          revision: lastTool(body).revision,
          edits: [{ old_text: '待補。', new_text: `私人：${REPO_MARKER}` }],
        }),
      { content: `已補上 ${PRIVATE_MARKER}` },
    ],
    { settings: { allowEdits: true } }
  );
  repoUrl = env.repoUrl;
  const secret = await env.note('私人筆記', `${PRIVATE_MARKER}\n\n${ARTICLE}`);
  target = secret.id;
  const { id } = (await env.request('chats', {})).data.chat;
  await env.answer({
    id,
    text: `補上 repo 內容 ${PRIVATE_MARKER}`,
    activePageId: target,
  });
  expect(await readFile(env.fileOf(secret), 'utf8')).toContain(REPO_MARKER);

  // The private page cannot be published from a private workspace.
  const refused = await env.request('publish', {
    path: secret.path,
    revision: (await env.request(`page?id=${target}`)).data.post.revision,
    publicationRevision: null,
  });
  expect(refused.status).toBeGreaterThanOrEqual(400);

  // A public page is published; the build holds only its snapshot.
  const open = await env.note('公開文章', '公開內容\n', 'blog');
  const published = await env.request('publish', {
    path: open.path,
    revision: open.revision,
    publicationRevision: null,
    settings: { slug: 'acceptance-public' },
  });
  expect(published.status, JSON.stringify(published.data)).toBe(200);
  const output = path.join(env.root, 'generated');
  await exportBlog({
    root: env.publicationsRoot,
    notesRoot: env.pages,
    output,
  });
  const files = await listFiles(output);
  expect(files.some((file) => file.endsWith('acceptance-public.mdx'))).toBe(
    true
  );
  for (const dir of [output, env.publicationsRoot])
    for (const file of await listFiles(dir)) {
      const text = await readFile(file, 'utf8').catch(() => '');
      expect(text, file).not.toContain(PRIVATE_MARKER);
      expect(text, file).not.toContain(REPO_MARKER);
    }
});

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory()
        ? listFiles(path.join(dir, entry.name))
        : [path.join(dir, entry.name)]
    )
  );
  return nested.flat();
}
