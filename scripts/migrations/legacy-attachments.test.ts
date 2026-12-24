import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { assetFiles } from '../publish/publication-store.mjs';

test('legacy code, point-cloud and extensionless downloads are captured for static snapshots', async () => {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'legacy-downloads-'))
  );
  try {
    const extensions = ['py', 'sh', 'pcd', 'ini', 'patch', 'h', 'bin'];
    for (const extension of extensions)
      await writeFile(
        path.join(root, `download.${extension}`),
        `original ${extension} file`
      );
    const files = await assetFiles(
      {
        path: 'note.mdx',
        frontmatter: {},
        markdown: extensions
          .map((extension) => `[download](download.${extension})`)
          .join('\n\n'),
      },
      root
    );
    expect(files.map((file) => file.path)).toEqual(
      extensions.map((extension) => `download.${extension}`)
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
