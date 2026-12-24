import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { detectArchify } from './ai/archify-runner.mjs';
import { createWorkspaceApi } from './workspace/workspace-api.mjs';

/**
 * AI13 over HTTP: inline AI draws a repo with archify (one repair round),
 * the preview is sandboxed, inserting saves attachments next to the page,
 * the panel's diagram proposal applies to the open note, and 重新產生 only
 * reads a candidate from the page's own folder.
 */
const archify = await detectArchify();
const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))
      ),
      GIT_AUTHOR_NAME: 'T',
      GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'T',
      GIT_COMMITTER_EMAIL: 't@example.com',
    },
  })
    .toString()
    .trim();

async function listen(server: ReturnType<typeof createServer>) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () => new Promise<void>((resolve) => server.close(() => resolve()))
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  return address.port;
}

type Body = { messages: { role: string; content: string }[] };
const lastTool = (body: Body) =>
  JSON.parse(
    body.messages.filter((message) => message.role === 'tool').at(-1)
      ?.content ?? '{}'
  );
const call = (name: string, args: object) => ({
  content: '',
  tool_calls: [
    {
      id: `${name}-${Math.random()}`,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});
const candidate = (end: number) => ({
  meta: { title: 'Demo 架構' },
  layout: { mode: 'grid', cols: 3 },
  components: [
    {
      id: 'server',
      type: 'backend',
      label: 'Server',
      row: 0,
      col: 0,
      sources: [{ path: 'src/server.js', line: 1, end_line: end }],
    },
    { id: 'db', type: 'database', label: 'DB', row: 0, col: 1 },
  ],
  connections: [{ id: 'q', from: 'server', to: 'db', label: 'query' }],
});

async function setup(replies: ((body: Body) => object)[]) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'archify-api-'))
  );
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const repos = path.join(root, 'code');
  const repo = path.join(repos, 'demo');
  await mkdir(path.join(repo, 'src'), { recursive: true });
  await writeFile(
    path.join(repo, 'src/server.js'),
    'export const serve = () => 1;\nexport const stop = () => 0;\n'
  );
  git(repo, 'init', '-q');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'init');
  git(repo, 'remote', 'add', 'origin', 'https://example.com/demo.git');
  const modelPort = await listen(
    createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const next = replies.shift();
        const message = next ? next(JSON.parse(body)) : { content: '完成' };
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message }] }));
      });
    })
  );
  // The notes workspace is its own folder: AI may not read it as a repository.
  await mkdir(path.join(root, 'workspace', 'pages'), { recursive: true });
  const api = createWorkspaceApi({
    root: path.join(root, 'workspace', 'pages'),
    publicationsRoot: path.join(root, 'workspace', 'publications'),
  });
  const port = await listen(
    createServer((req, res) => {
      void api.handle(req, res, () => {
        res.statusCode = 404;
        res.end();
      });
    })
  );
  const url = (route: string) =>
    `http://127.0.0.1:${port}/api/workspace/${route}`;
  const request = async (route: string, data?: unknown) => {
    const response = await fetch(
      url(route),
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
  const stream = async (route: string, data: unknown) => {
    const response = await fetch(url(route), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.headers.get('content-type')?.includes('event-stream'))
      return { status: response.status, events: [] as Record<string, any>[] };
    return {
      status: response.status,
      events: (await response.text())
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => JSON.parse(line.slice(5))) as Record<string, any>[],
    };
  };
  const settings = (await request('settings')).data;
  const saved = await request('settings', {
    ...settings,
    enabled: true,
    endpoint: `http://127.0.0.1:${modelPort}/v1/chat/completions`,
    model: 'fake',
    repoFolders: [repos],
    archifyPath: archify.found ? archify.path : '',
  });
  expect(saved.status).toBe(200);
  const note = await request('page', {
    frontmatter: { title: '架構筆記', workspaceId: 'personal' },
    markdown: '開頭。\n',
  });
  return { root, repo, url, request, stream, note: note.data.post };
}

const drawRepo = (repo: string) => [
  () => call('inspect_repo', { repo }),
  () =>
    call('render_diagram', {
      type: 'architecture',
      repo,
      candidate: candidate(9),
    }),
  (body: Body) => {
    expect(lastTool(body)).toMatchObject({ ok: false, category: 'evidence' });
    return call('render_diagram', {
      type: 'architecture',
      repo,
      candidate: candidate(2),
    });
  },
  () => ({ content: '已畫出 demo 的架構。' }),
];

describe.skipIf(!archify.found)('archify diagrams over the API', () => {
  test('inline preview, sandboxed HTML, insert and regenerate guards', async () => {
    let repoPath = '';
    const replies: ((body: Body) => object)[] = [];
    const ctx = await setup(replies);
    repoPath = ctx.repo;
    replies.push(...drawRepo(repoPath));
    const { events } = await ctx.stream('ai/inline', {
      instruction: `用 archify 畫 ${repoPath} 的架構`,
      kind: 'empty',
      pageId: ctx.note.id,
    });
    const done = events.at(-1);
    expect(done).toMatchObject({
      type: 'done',
      diagram: { title: 'Demo 架構', attempts: 2, evidence: true },
    });
    expect(
      events.filter((event) => event.type === 'step').map((event) => event.step)
    ).toEqual([
      'repo',
      'compose',
      'validate',
      'invalid',
      'compose',
      'validate',
      'done',
    ]);
    // Nothing was written to the note by the preview.
    expect(
      (await ctx.request(`page?id=${ctx.note.id}`)).data.post.markdown
    ).toBe('開頭。\n');

    const preview = await fetch(ctx.url(`ai/diagram?id=${done?.diagram.id}`));
    expect(preview.headers.get('content-type')).toContain('text/html');
    expect(preview.headers.get('content-security-policy')).toMatch(
      /^sandbox allow-scripts/
    );
    expect(await preview.text()).toContain('<svg');
    expect((await ctx.request('ai/diagram?id=../../etc')).status).toBe(400);

    const placed = await ctx.request('ai/diagram/save', {
      id: done?.diagram.id,
      path: ctx.note.path,
    });
    expect(placed.status).toBe(200);
    expect(placed.data.mdx).toMatch(
      /^<ArchifyDiagram src="架構筆記\/diagrams\/demo-架構-[0-9a-f]{8}\.archify\.html" candidate="架構筆記\/diagrams\/demo-架構-[0-9a-f]{8}\.archify\.json" title="Demo 架構" type="architecture" repo=".+demo" commit="[0-9a-f]{40}" date="\d{4}-\d{2}-\d{2}" \/>$/
    );
    const folder = path.join(
      ctx.root,
      'workspace',
      'pages',
      path.dirname(ctx.note.path)
    );
    const html = await readFile(
      path.join(folder, placed.data.props.src),
      'utf8'
    );
    expect(html).toContain('Demo 架構');
    const json = JSON.parse(
      await readFile(path.join(folder, placed.data.props.candidate), 'utf8')
    );
    expect(json.meta.repository.url).toBe('https://example.com/demo.git');

    // 重新產生 reads only a candidate inside the page's own folder.
    for (const bad of [
      '../server-settings.archify.json',
      '/etc/passwd.archify.json',
      'x.json',
    ])
      expect(
        (
          await ctx.stream('ai/inline', {
            regenerate: { path: ctx.note.path, candidate: bad, repo: repoPath },
          })
        ).status
      ).toBeGreaterThanOrEqual(400);
    replies.push(
      (body) => {
        // The old candidate is the target; the instruction names the repo.
        const user = body.messages.find((message) => message.role === 'user');
        expect(user?.content).toContain('"Demo 架構"');
        expect(user?.content).toContain('重新 inspect_repo');
        return call('render_diagram', {
          type: 'architecture',
          repo: repoPath,
          candidate: candidate(2),
        });
      },
      () => ({ content: '已更新。' })
    );
    const again = await ctx.stream('ai/inline', {
      regenerate: {
        path: ctx.note.path,
        candidate: placed.data.props.candidate,
        repo: repoPath,
      },
    });
    expect(again.events.at(-1)).toMatchObject({
      type: 'done',
      diagram: { title: 'Demo 架構' },
    });
  });

  test('the panel proposes the diagram and 套用 appends it to the open note', async () => {
    const replies: ((body: Body) => object)[] = [];
    const ctx = await setup(replies);
    replies.push(...drawRepo(ctx.repo));
    const chat = (await ctx.request('chats', {})).data.chat;
    const { events } = await ctx.stream('chat/stream', {
      id: chat.id,
      text: `用 archify 畫 ${ctx.repo} 的架構`,
      activePageId: ctx.note.id,
    });
    const answer = events.at(-1)?.chat.messages[1];
    const proposal = answer.proposals[0];
    expect(proposal).toMatchObject({
      kind: 'diagram',
      pageId: ctx.note.id,
      status: 'pending',
      diagram: { title: 'Demo 架構' },
    });
    const applied = await ctx.request('chat/apply', {
      id: chat.id,
      proposalId: proposal.id,
    });
    expect(applied.status).toBe(200);
    expect(applied.data.post.markdown).toMatch(
      /^開頭。\n\n<ArchifyDiagram src="架構筆記\/diagrams\/.+\.archify\.html"/
    );
    // 復原 restores the note from the checkpoint taken before applying.
    const reverted = await ctx.request('chat/revert', {
      id: chat.id,
      proposalId: proposal.id,
    });
    expect(reverted.status).toBe(200);
    expect(
      (await ctx.request(`page?id=${ctx.note.id}`)).data.post.markdown
    ).toBe('開頭。\n');
  });
});
