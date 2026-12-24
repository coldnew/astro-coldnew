import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDiagramStore } from '../content/diagram-store.mjs';
import {
  createDiagramTools,
  MAX_DIAGRAM_ATTEMPTS,
} from '../content/diagram-tools.mjs';
import { createRepoCache, createRepoTools } from '../repo-access.mjs';
import {
  classifyDiagnostic,
  detectArchify,
  prepareCandidate,
  renderCandidate,
  typeGuide,
} from './archify-runner.mjs';
import { createChatAgent } from './chat-agent.mjs';
import { createChatStore } from './chat-store.mjs';

const archify = await detectArchify();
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

let home: string;
let repoRoot: string;
let revision: string;

beforeAll(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), 'archify-runner-'));
  repoRoot = path.join(home, 'Workspace', 'demo');
  await mkdir(path.join(repoRoot, 'src'), { recursive: true });
  await writeFile(path.join(repoRoot, 'README.md'), '# Demo\n');
  await writeFile(
    path.join(repoRoot, 'src/server.js'),
    'import { db } from "./db.js";\nexport function serve() {\n  return db.query();\n}\n'
  );
  await writeFile(
    path.join(repoRoot, 'src/db.js'),
    'export const db = {\n  query() { return 1; },\n};\n'
  );
  git(repoRoot, 'init', '-q');
  git(repoRoot, 'add', '.');
  git(repoRoot, 'commit', '-qm', 'init');
  git(repoRoot, 'remote', 'add', 'origin', 'https://example.com/demo.git');
  revision = git(repoRoot, 'rev-parse', 'HEAD');
});
afterAll(async () => {
  await rm(home, { recursive: true, force: true });
});

const candidate = (serverEnd = 4) => ({
  schema_version: 1,
  diagram_type: 'architecture',
  meta: { title: 'Demo 架構' },
  layout: { mode: 'grid', cols: 3 },
  components: [
    {
      id: 'server',
      type: 'backend',
      label: 'Server',
      row: 0,
      col: 0,
      sources: [{ path: 'src/server.js', line: 2, end_line: serverEnd }],
    },
    {
      id: 'db',
      type: 'database',
      label: 'DB',
      row: 0,
      col: 1,
      sources: [{ path: 'src/db.js', line: 1, end_line: 3 }],
    },
  ],
  connections: [{ id: 'q', from: 'server', to: 'db', label: 'query' }],
});
const repo = () => ({
  root: repoRoot,
  origin: 'https://example.com/demo.git',
  revision,
  linkMode: 'local-only',
});

test('diagnostic codes map to repair categories', () => {
  expect(classifyDiagnostic('schema/additionalProperties')).toBe('schema');
  expect(classifyDiagnostic('repository-evidence/line-out-of-range')).toBe(
    'evidence'
  );
  expect(classifyDiagnostic('architecture/unknown-endpoint')).toBe('reference');
  expect(classifyDiagnostic('layout/component-overlap')).toBe('layout');
  expect(classifyDiagnostic('workflow/lane-overflow')).toBe('layout');
  expect(classifyDiagnostic('internal/unclassified')).toBe('internal');
  expect(classifyDiagnostic('something/else')).toBe('other');
});

test('the server pins repository identity and output; sources need an origin', () => {
  const pinned = prepareCandidate(
    { meta: { output: '../../etc/x.html', repository: { url: 'evil' } } },
    'tree',
    repo()
  );
  expect(pinned.candidate.meta).toMatchObject({
    output: 'diagram.html',
    quality_profile: 'showcase',
    locale: 'zh-TW',
    repository: { url: 'https://example.com/demo.git', revision },
  });
  expect(pinned.candidate.diagram_type).toBe('tree');
  const stripped = prepareCandidate(candidate(), 'architecture', {
    ...repo(),
    origin: '',
  });
  expect(stripped.evidence).toBe(false);
  expect(JSON.stringify(stripped.candidate)).not.toContain('sources');
});

test('a missing archify is reported, not thrown', async () => {
  expect(await detectArchify('/nonexistent/archify', home)).toEqual({
    found: false,
  });
  expect(await detectArchify('', home)).toEqual({ found: false });
});

describe.skipIf(!archify.found)('with the installed archify', () => {
  test('validates and delivers a repository-backed candidate', async () => {
    const result = await renderCandidate({
      archify,
      type: 'architecture',
      candidate: JSON.stringify(candidate()),
      repo: repo(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const html = result.html.toString('utf8');
    expect(html).toContain('<svg');
    expect(html).toContain('Demo 架構');
    expect(result.evidence).toBe(true);
  });
  test('classifies evidence, schema and JSON errors for repair', async () => {
    const evidence = await renderCandidate({
      archify,
      type: 'architecture',
      candidate: candidate(99),
      repo: repo(),
    });
    expect(evidence).toMatchObject({ ok: false, category: 'evidence' });
    if (!evidence.ok)
      expect(evidence.errors[0].message).toContain('requests line 99');
    const bad = candidate();
    (bad.components[0] as Record<string, unknown>).color = 'red';
    expect(
      await renderCandidate({
        archify,
        type: 'architecture',
        candidate: bad,
        repo: repo(),
      })
    ).toMatchObject({ ok: false, category: 'schema' });
    expect(
      await renderCandidate({
        archify,
        type: 'architecture',
        candidate: '{oops',
        repo: repo(),
      })
    ).toMatchObject({ ok: false, category: 'json' });
    expect(
      await renderCandidate({
        archify,
        type: 'explainer',
        candidate: {},
        repo: null,
      })
    ).toMatchObject({ ok: false, category: 'schema' });
  });
  test('stops a run that takes too long', async () => {
    expect(
      await renderCandidate({
        archify,
        type: 'architecture',
        candidate: candidate(),
        repo: repo(),
        timeoutMs: 1,
      })
    ).toMatchObject({ ok: false, category: 'timeout' });
  });
  test('the guide carries the schema and an example', async () => {
    const guide = await typeGuide(archify, 'architecture');
    expect(guide.schema).toContain('"components"');
    expect(guide.example).toContain('"diagram_type":"architecture"');
    expect(await typeGuide(archify, 'nope')).toHaveProperty('error');
  });

  test('a diagram based on a note does not require a repository', async () => {
    const tools = createDiagramTools({
      settings: async () => ({ archifyPath: archify.path }),
      store: createDiagramStore({ dir: path.join(home, 'pending') }),
      home,
    });
    const prepared = await tools.prepare();
    expect(prepared.hint).toContain('目前筆記用 read_note');
    expect(prepared.hint).toContain('repository 才用 inspect_repo');
    expect(prepared.tools.map((tool) => tool.function.name)).toContain(
      'render_diagram'
    );
  });

  test('inline AI reads a repo, repairs one failed validation and returns a preview', async () => {
    const pages = [
      {
        id: 'p1',
        title: '筆記',
        path: 'p1.mdx',
        workspaceId: 'personal',
        markdown: '',
        modifiedAt: '2026-11-01T00:00:00.000Z',
        deletedAt: '',
      },
    ];
    const repoTools = createRepoTools({
      settings: async () => ({ repoFolders: ['~/Workspace'] }),
      cache: createRepoCache({ dir: path.join(home, 'cache') }),
      home,
    });
    const store = createDiagramStore({ dir: path.join(home, 'pending') });
    const diagramTools = createDiagramTools({
      settings: async () => ({ archifyPath: archify.path }),
      store,
      repoTools,
      home,
    });
    const call = (name: string, args: unknown) => ({
      content: '',
      tool_calls: [
        {
          id: name,
          type: 'function',
          function: { name, arguments: JSON.stringify(args) },
        },
      ],
    });
    const replies = [
      () => call('inspect_repo', { repo: '~/Workspace/demo' }),
      () =>
        call('render_diagram', {
          type: 'architecture',
          repo: '~/Workspace/demo',
          candidate: candidate(99),
        }),
      (messages: { role: string; content: string }[]) => {
        const last = JSON.parse(messages.at(-1)?.content ?? '{}');
        expect(last).toMatchObject({
          ok: false,
          attempt: 1,
          category: 'evidence',
        });
        return call('render_diagram', {
          type: 'architecture',
          repo: '~/Workspace/demo',
          candidate: candidate(),
        });
      },
      () => ({ content: '已畫出 Demo 的架構。' }),
    ];
    const tools: string[][] = [];
    const agent = createChatAgent({
      complete: async ({ messages, tools: offered }) => {
        tools.push(
          (offered ?? []).map(
            (tool: { function: { name: string } }) => tool.function.name
          )
        );
        const next = replies.shift();
        if (!next) throw new Error('no reply');
        return next(messages);
      },
      notes: { list: async () => pages },
      chats: createChatStore(path.join(home, 'chats')),
      repoTools,
      diagramTools,
    });
    const events: Record<string, unknown>[] = [];
    const result = await agent.inline(
      {
        instruction: '用 archify 畫 ~/Workspace/demo 的架構',
        kind: 'empty',
        pageId: 'p1',
      },
      undefined,
      (event: Record<string, unknown>) => events.push(event)
    );
    expect(tools[0]).toEqual(
      expect.arrayContaining([
        'inspect_repo',
        'read_repo_file',
        'render_diagram',
      ])
    );
    expect(tools[0]).not.toContain('edit_note');
    expect(result.text).toBe('已畫出 Demo 的架構。');
    expect(result.diagram).toMatchObject({
      type: 'architecture',
      title: 'Demo 架構',
      repo: '~/Workspace/demo',
      commit: revision,
      evidence: true,
      attempts: 2,
    });
    const steps = events
      .filter((event) => event.type === 'step')
      .map((event) => `${event.step}${event.attempt ?? ''}`);
    expect(steps).toEqual([
      'repo',
      'compose1',
      'validate1',
      'invalid1',
      'compose2',
      'validate2',
      'done2',
    ]);
    const saved = await store.get(result.diagram.id);
    expect(saved.html.toString()).toContain('<svg');
    expect(
      JSON.parse(saved.candidate.toString()).meta.repository.revision
    ).toBe(revision);
  });
});

describe('render_diagram limits and fallback', () => {
  const setup = (
    results: Array<{
      ok: boolean;
      candidate?: { meta: { title: string } };
      html?: Buffer;
      evidence?: boolean;
    }>
  ) => {
    const store = { put: async () => '00000000-0000-4000-8000-000000000000' };
    return createDiagramTools({
      settings: async () => ({}),
      store,
      detect: async () => ({ found: true, path: '/x', bin: '/x/bin' }),
      render: async () =>
        results.shift() ?? {
          ok: false,
          category: 'layout',
          hint: 'h',
          errors: [],
        },
    });
  };
  test('a note diagram can produce a preview without a repository', async () => {
    const tools = setup([
      {
        ok: true,
        candidate: { meta: { title: '筆記架構' } },
        html: Buffer.from('<svg></svg>'),
        evidence: false,
      },
    ]);
    const context: Record<string, unknown> = {
      requireDiagramPage: true,
      activePageId: 'p1',
    };
    expect(
      await tools.run(
        'render_diagram',
        { type: 'architecture', candidate: {} },
        context
      )
    ).toMatchObject({ ok: true });
    expect(context).toHaveProperty('diagram.repo', '');
    expect(context).toHaveProperty('diagram.title', '筆記架構');
  });
  test(`stops after ${MAX_DIAGRAM_ATTEMPTS} attempts`, async () => {
    const tools = setup([]);
    const context: Record<string, unknown> = {};
    for (let attempt = 1; attempt <= MAX_DIAGRAM_ATTEMPTS; attempt++)
      expect(
        await tools.run(
          'render_diagram',
          { type: 'tree', candidate: {} },
          context
        )
      ).toMatchObject({
        ok: false,
        attempt,
        remaining: MAX_DIAGRAM_ATTEMPTS - attempt,
      });
    expect(
      await tools.run(
        'render_diagram',
        { type: 'tree', candidate: {} },
        context
      )
    ).toMatchObject({ stop: true });
  });
  test('the panel needs an open note for a diagram', async () => {
    expect(
      await setup([]).run(
        'render_diagram',
        { type: 'tree', candidate: {} },
        { requireDiagramPage: true }
      )
    ).toHaveProperty('error');
  });
  test('without archify the model is told to answer with Mermaid', async () => {
    const tools = createDiagramTools({
      settings: async () => ({}),
      store: { put: async () => '' },
      detect: async () => ({ found: false }),
    });
    const prepared = await tools.prepare();
    expect(prepared.tools).toEqual([]);
    expect(prepared.hint).toContain('mermaid');
    expect(
      await tools.run('render_diagram', { type: 'tree', candidate: {} }, {})
    ).toHaveProperty('error');
  });
});
