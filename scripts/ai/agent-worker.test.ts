import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createAgentWorker } from './agent-worker.mjs';
import { createWorkerTools } from './agent-worker-client.mjs';

const TOKEN = 'worker-test-token-123456';
let root: string;
let repo: string;
let origin: string;
let worker: ReturnType<typeof createAgentWorker>;
let server: ReturnType<typeof createServer>;
const browserCalls: { args: unknown; aborted: () => boolean }[] = [];
let releaseBrowser: (() => void) | undefined;

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'T',
      GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'T',
      GIT_COMMITTER_EMAIL: 't@example.com',
    },
  });

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), 'agent-worker-'));
  repo = path.join(root, 'app');
  await mkdir(repo);
  git(repo, 'init', '-q', '-b', 'main');
  await writeFile(path.join(repo, 'README.md'), '# App\nworker test\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'init');
  worker = createAgentWorker({
    token: TOKEN,
    cacheDir: path.join(root, 'cache'),
    allowFileRepos: true,
    tools: {
      browser: {
        async run(_name: string, args: unknown, context: any) {
          const signal: AbortSignal = context.signal;
          browserCalls.push({ args, aborted: () => signal.aborted });
          context.emit({ type: 'status', label: '開啟網站…' });
          if ((args as { path?: string }).path === '/slow')
            await new Promise<void>((resolve) => {
              releaseBrowser = resolve;
              signal.addEventListener('abort', () => resolve());
            });
          return { url: 'http://notes/app', title: 'Notes' };
        },
      },
      detect: async () => ({ found: true, path: '/bin/archify', version: '1' }),
      render: async () => ({
        ok: true,
        html: '<html>diagram</html>',
        candidate: { meta: { title: '架構' } },
        evidence: false,
      }),
    },
  });
  server = createServer((req, res) => void worker.handle(req, res));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  origin = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await worker.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
});

const stored: unknown[] = [];
const client = () =>
  createWorkerTools({
    origin,
    token: TOKEN,
    settings: async () => ({ repoRemote: true }),
    diagramStore: {
      put: async (record: unknown) => {
        stored.push(record);
        return `diagram-${stored.length}`;
      },
    },
  });

describe('agent worker', () => {
  test('health is open; every other route needs the token', async () => {
    expect((await fetch(`${origin}/health`)).status).toBe(200);
    const denied = await fetch(`${origin}/v1/run`, {
      method: 'POST',
      body: '{}',
      headers: { Authorization: 'Bearer wrong-token-0000000000' },
    });
    expect(denied.status).toBe(403);
    expect(() => createAgentWorker({ token: 'short', cacheDir: root })).toThrow(
      /16/
    );
  });

  test('repo tools keep per-answer checkouts in the worker and clean them up', async () => {
    const tools = client();
    const events: unknown[] = [];
    const context: Record<string, any> = {
      turnId: 'turn-repo',
      emit: (event: unknown) => events.push(event),
    };
    const url = `file://${repo}`;
    const cloned = await tools.repoTools.run(
      'clone_repo',
      { repo: url },
      context
    );
    expect(cloned).toMatchObject({ checkout: 'temporary', files: 1 });
    expect(events.length).toBeGreaterThan(0);
    const dirs: string[] = worker.turns.get('turn-repo')?.context.checkouts;
    expect(dirs).toHaveLength(1);
    // Later calls in the same answer see the same checkout.
    const read = await tools.repoTools.run(
      'read_repo_file',
      { repo: url, path: 'README.md' },
      context
    );
    expect(read.text).toContain('worker test');
    await tools.repoTools.cleanup(context);
    expect(worker.turns.has('turn-repo')).toBe(false);
    await expect(readdir(dirs[0])).rejects.toMatchObject({ code: 'ENOENT' });
  });

  test('only worker tools run there; notes tools are refused', async () => {
    const tools = client();
    await expect(
      tools.repoTools.run('read_note', { id: 'x' }, { turnId: 't' })
    ).rejects.toThrow(/worker 不提供 read_note/);
  });

  test('a rendered diagram is stored by notes under its own id', async () => {
    const tools = client();
    const context: Record<string, any> = {
      turnId: 'turn-diagram',
      activePageId: 'page-1',
      requireDiagramPage: true,
    };
    const prepared = await tools.diagramTools.prepare(context);
    expect(prepared.tools.length).toBeGreaterThan(0);
    const result = await tools.diagramTools.run(
      'render_diagram',
      { type: 'architecture/system', candidate: {} },
      context
    );
    expect(result).toMatchObject({ ok: true });
    expect(stored.at(-1)).toMatchObject({ html: '<html>diagram</html>' });
    expect(context.diagram).toMatchObject({
      id: `diagram-${stored.length}`,
      title: '架構',
    });
    expect(context.diagramPhase).toBe('done');
    await tools.repoTools.cleanup(context);
  });

  test('cancelling on the notes side aborts the tool in the worker', async () => {
    const tools = client();
    const controller = new AbortController();
    const pending = tools.browserTools.run(
      'inspect_site',
      { path: '/slow' },
      { turnId: 'turn-slow', signal: controller.signal }
    );
    await expect.poll(() => browserCalls.length).toBeGreaterThan(0);
    controller.abort();
    await expect(pending).rejects.toThrow();
    await expect.poll(() => browserCalls.at(-1)?.aborted()).toBe(true);
    releaseBrowser?.();
  });

  test('a worker that is down is an explicit error, not a local fallback', async () => {
    const tools = createWorkerTools({
      origin: 'http://127.0.0.1:9',
      token: TOKEN,
      settings: async () => ({}),
      diagramStore: { put: async () => 'x' },
    });
    await expect(
      tools.browserTools.run('inspect_site', {}, { turnId: 't' })
    ).rejects.toThrow(/無法連線，未執行/);
    // Without the worker, diagrams fall back to Mermaid.
    const prepared = await tools.diagramTools.prepare({ turnId: 't' });
    expect(prepared.tools).toEqual([]);
    expect(prepared.hint).toMatch(/mermaid/i);
  });
});

test('notes configured with a worker uses it for archify status and the repo cache', async () => {
  const { createWorkspaceApi } = await import('../workspace/workspace-api.mjs');
  const pages = path.join(root, 'notes-pages');
  await mkdir(pages, { recursive: true });
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
    agentWorker: { origin, token: TOKEN },
  });
  const notes = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => notes.listen(0, '127.0.0.1', resolve));
  const address = notes.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  const get = async (route: string) =>
    (
      await fetch(`http://127.0.0.1:${address.port}/api/workspace/${route}`)
    ).json();
  try {
    expect(await get('ai/archify')).toMatchObject({
      found: true,
      source: 'worker',
    });
    expect(await get('ai/repo-cache')).toMatchObject({ count: 0 });
  } finally {
    await new Promise((resolve) => notes.close(resolve));
  }
});
