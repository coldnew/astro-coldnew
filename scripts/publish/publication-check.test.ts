import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import { checkPublication } from './publication-check.mjs';

test('publication excludes private/deleted pages and rejects private page links', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'blog-publication-'));
  try {
    const store = createContentStore(root);
    const secret = await store.save({
      path: 'secret.mdx',
      frontmatter: { title: 'Secret' },
    });
    await store.save({
      path: 'public.mdx',
      frontmatter: { title: 'Public', published: true },
      markdown: `[Secret](page:${secret.id})`,
    });
    const report = await checkPublication(root);
    expect(report.publicCount).toBe(1);
    expect(report.privateCount).toBe(1);
    expect(report.issues).toHaveLength(1);
    await mkdir(path.join(root, 'hidden'));
    await writeFile(path.join(root, 'hidden/meta.json'), '{"published":false}');
    await store.save({
      path: 'hidden/note.mdx',
      frontmatter: { title: 'Hidden', published: true },
    });
    expect((await checkPublication(root)).publicCount).toBe(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
