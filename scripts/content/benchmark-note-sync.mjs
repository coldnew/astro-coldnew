import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { planIncrementalMdx } from '../../src/components/cms/incremental-mdx.ts';
import { loadMdx } from '../../src/components/cms/mdx-adapter.ts';
import { createNotePatch } from '../../src/lib/note-patch.ts';
import { createContentStore } from './content-store.mjs';
import { createReliableNoteSave } from './reliable-note-save.mjs';

const source = Array.from(
  { length: 500 },
  (_, i) => `Paragraph ${i}: ${'An unchanged sentence. '.repeat(8)}\n\n`
).join('');
const target = source.replace('Paragraph 250:', 'Paragraph 250 updated:');
const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    medianMs: +sorted[Math.floor(sorted.length / 2)].toFixed(3),
    p95Ms: +sorted[Math.ceil(sorted.length * 0.95) - 1].toFixed(3),
  };
};
const loaded = loadMdx(source);
const full = [],
  incremental = [];
for (let i = 0; i < 25; i++) {
  let started = performance.now();
  loadMdx(target);
  if (i >= 5) full.push(performance.now() - started);
  started = performance.now();
  const plan = planIncrementalMdx(loaded.value, loaded.session, target);
  assert(plan && plan.changed.length === 1);
  if (i >= 5) incremental.push(performance.now() - started);
}
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'note-sync-benchmark-'))
);
const saves = {};
try {
  for (const mode of ['full', 'patch']) {
    const pages = path.join(root, mode, 'pages');
    await mkdir(pages, { recursive: true });
    const store = createContentStore(pages);
    const save = createReliableNoteSave({
      directory: path.join(root, mode, 'operations/saves'),
      store,
      save: (input) => store.save(input),
    });
    let post = await store.save({
      path: 'benchmark.mdx',
      frontmatter: { title: 'Synthetic benchmark', workspaceId: 'personal' },
      markdown: source,
    });
    const timings = [],
      bytes = [],
      fullReplies = [],
      compactReplies = [];
    for (let i = 0; i < 12; i++) {
      const markdown = i % 2 ? source : target;
      const input = {
        requestId: randomUUID(),
        path: post.path,
        revision: post.revision,
        frontmatter: {},
        ...(mode === 'full'
          ? { markdown }
          : {
              patch: createNotePatch(
                post.id,
                post.revision,
                post.markdown,
                markdown
              ),
            }),
      };
      const started = performance.now();
      const result = await save.execute(input);
      if (i >= 2) {
        timings.push(performance.now() - started);
        bytes.push(Buffer.byteLength(JSON.stringify(input)));
        // Receipts as /api/cms/save sends them, with and without confirm: 'digest-v1'.
        const { markdown: text, ...rest } = result.post;
        fullReplies.push(Buffer.byteLength(JSON.stringify(result)));
        compactReplies.push(
          Buffer.byteLength(
            JSON.stringify({
              ...result,
              post: rest,
              markdownDigest: createHash('sha256').update(text).digest('hex'),
            })
          )
        );
      }
      assert.equal(result.post.markdown, markdown);
      post = result.post;
    }
    saves[mode] = {
      ...stats(timings),
      requestBytes: Math.round(bytes.reduce((a, b) => a + b, 0) / bytes.length),
      fullResponseBytes: Math.round(
        fullReplies.reduce((a, b) => a + b, 0) / fullReplies.length
      ),
      compactResponseBytes: Math.round(
        compactReplies.reduce((a, b) => a + b, 0) / compactReplies.length
      ),
    };
  }
  console.log(
    JSON.stringify(
      {
        fixture: {
          paragraphs: 500,
          sourceBytes: Buffer.byteLength(source),
          edit: 'one phrase in paragraph 250',
        },
        editorPreparation: {
          fullParse: stats(full),
          incrementalPlan: stats(incremental),
          samples: 20,
          scope: 'Node preparation only; excludes DOM/paint/network',
        },
        reliableSave: {
          ...saves,
          samples: 10,
          scope:
            'temporary disk service including receipts; excludes HTTP, checkpoints and link-renames; patch includes MDX validation',
        },
      },
      null,
      2
    )
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
