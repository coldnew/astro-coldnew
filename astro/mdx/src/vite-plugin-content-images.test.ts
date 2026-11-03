import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { vitePluginContentImages } from './vite-plugin-content-images';

test('copies referenced public assets and excludes private, deleted and unused attachments', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-assets-'));
  try {
    const content = path.join(root, 'content/blog');
    fs.mkdirSync(content, { recursive: true });
    fs.writeFileSync(
      path.join(content, 'public.mdx'),
      '---\ntitle: Public\npublished: true\n---\n![image](public.png)\n[download](/blog/shared.pdf)'
    );
    fs.writeFileSync(
      path.join(content, 'private.mdx'),
      '---\ntitle: Private\npublished: false\n---\n![secret](secret.png)'
    );
    fs.writeFileSync(
      path.join(content, 'deleted.mdx'),
      '---\ntitle: Deleted\npublished: true\ndeletedAt: today\n---\n![deleted](deleted.png)'
    );
    for (const name of [
      'public.png',
      'secret.png',
      'deleted.png',
      'unused.png',
      'shared.pdf',
    ])
      fs.writeFileSync(path.join(content, name), 'asset');
    const plugin = vitePluginContentImages() as any;
    plugin.configResolved({
      root,
      command: 'build',
      build: { outDir: path.join(root, 'dist') },
    });
    plugin.closeBundle();
    expect(fs.readdirSync(path.join(root, 'dist/blog')).sort()).toEqual([
      'public.png',
      'shared.pdf',
    ]);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
