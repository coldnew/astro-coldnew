import { createHash, randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { isPrivateWorkspace } from '../src/lib/workspace-features.ts';
import { publicImage } from './publish/public-image.mjs';
import {
  assertNoFinanceBlocks,
  createPublicationStore,
  pageLinks,
  publishedAssetPath,
  rewritePublishedAssets,
} from './publish/publication-store.mjs';
import {
  generatedContentDir,
  pagesDir,
  publicationDir,
} from './workspace/workspace-paths.mjs';

/**
 * Replace `output` with the finished `stage`. Another export may swap its
 * own complete tree in at the same moment; then move that aside and retry.
 * @param {string} stage
 * @param {string} output
 */
async function swapIn(stage, output) {
  for (let attempt = 0; ; attempt++) {
    const old = `${output}.old-${process.pid}-${randomUUID()}`;
    await rename(output, old).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    try {
      await rename(stage, output);
      await rm(old, { recursive: true, force: true });
      return;
    } catch (error) {
      const raced = ['ENOTEMPTY', 'EEXIST'].includes(
        /** @type {NodeJS.ErrnoException} */ (error).code ?? ''
      );
      if (raced && attempt < 5) {
        await rm(old, { recursive: true, force: true });
        continue;
      }
      // Put the previous output back rather than leave none.
      await rename(old, output).catch(() => {});
      throw error;
    }
  }
}

/**
 * Ids of the notes that now live in a private (or 理財) workspace: a page
 * published from Blog and later moved there must not reach the site.
 * @param {string} notesRoot
 */
async function privatePageIds(notesRoot) {
  let registry;
  try {
    registry = JSON.parse(
      await readFile(
        path.join(path.dirname(notesRoot), 'workspaces.json'),
        'utf8'
      )
    );
  } catch (error) {
    if (error.code === 'ENOENT') return new Set();
    throw error;
  }
  const hidden = new Set(
    (registry.workspaces ?? [])
      .filter((item) => isPrivateWorkspace(item))
      .map((item) => item.id)
  );
  const ids = new Set();
  if (!hidden.size) return ids;
  const files = await readdir(notesRoot, { recursive: true });
  for (const file of files) {
    if (!/\.mdx?$/.test(file)) continue;
    const parts = file.split(path.sep);
    if (parts.some((part) => part.startsWith('.'))) continue;
    const { data } = matter(await readFile(path.join(notesRoot, file), 'utf8'));
    if (data.id && (hidden.has(parts[0]) || hidden.has(data.workspaceId)))
      ids.add(String(data.id));
  }
  return ids;
}

export async function exportBlog({
  root = publicationDir(),
  notesRoot = pagesDir(),
  output = generatedContentDir(),
} = {}) {
  const publications = await createPublicationStore(root, {
    notesRoot,
  }).active();
  const ids = new Set(publications.map((entry) => entry.pageId));
  const hidden = await privatePageIds(notesRoot);
  // Each export stages on its own, so overlapping exports (a deploy and a
  // leftover one) can never delete each other's files; the last rename wins
  // with a complete tree.
  const stage = `${output}.staging-${process.pid}-${randomUUID()}`;
  await rm(stage, { recursive: true, force: true });
  await mkdir(path.join(stage, 'blog'), { recursive: true });
  const assets = new Map();
  try {
    for (const entry of publications) {
      if (
        entry.data.metadata.draft === true ||
        entry.data.metadata.draft === 'true'
      )
        throw new Error(
          `Draft snapshot cannot be exported: ${entry.exportPath}`
        );
      // Last gate before coldnew.github.io: nothing private gets out, even if
      // a note was moved or a snapshot was written by hand.
      if (hidden.has(entry.pageId))
        throw new Error(
          `${entry.exportPath} 現在在私人工作區，不能發布到網站；請先撤銷發布，或把筆記移回 Blog`
        );
      assertNoFinanceBlocks(entry.data.markdown);
      for (const asset of entry.data.assets)
        if (
          String(asset.path)
            .split('/')
            .some((part) => part.startsWith('.'))
        )
          throw new Error(`私人檔案不能發布：${asset.path}`);
      for (const target of pageLinks(entry.data.markdown))
        if (!ids.has(target))
          throw new Error(
            `Publication ${entry.exportPath} links to an unpublished page: ${target}`
          );
      const file = path.resolve(stage, 'blog', entry.exportPath);
      if (!file.startsWith(`${path.resolve(stage, 'blog')}${path.sep}`))
        throw new Error('Export path escapes content root');
      await mkdir(path.dirname(file), { recursive: true });
      const exportedAssets = [];
      for (const asset of entry.data.assets) {
        const bytes = await readFile(path.join(root, asset.blob));
        if (createHash('sha256').update(bytes).digest('hex') !== asset.digest)
          throw new Error(`Corrupt published attachment: ${asset.path}`);
        const image = await publicImage(
          bytes,
          path.extname(asset.blob).toLowerCase(),
          entry.url,
          { cacheDir: `${output}.image-cache` }
        );
        const hash = createHash('sha256').update(image.bytes).digest('hex');
        const exported = {
          ...asset,
          digest: hash,
          blob: `assets/${hash}${image.extension}`,
        };
        exportedAssets.push(exported);
        if (
          assets.has(publishedAssetPath(exported)) &&
          assets.get(publishedAssetPath(exported)) !== exported.digest
        )
          throw new Error(`Published attachments conflict: ${asset.path}`);
        assets.set(publishedAssetPath(exported), exported.digest);
        const target = path.resolve(
          stage,
          'blog',
          publishedAssetPath(exported)
        );
        if (!target.startsWith(`${path.resolve(stage, 'blog')}${path.sep}`))
          throw new Error('Attachment path escapes export');
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, image.bytes);
        if (publishedAssetPath(exported) !== publishedAssetPath(asset)) {
          // Existing content-addressed image URLs may be linked directly.
          const original = path.resolve(
            stage,
            'blog',
            publishedAssetPath(asset)
          );
          if (!original.startsWith(`${path.resolve(stage, 'blog')}${path.sep}`))
            throw new Error('Attachment path escapes export');
          assets.set(publishedAssetPath(asset), asset.digest);
          await writeFile(original, bytes);
        }
      }
      const generated = rewritePublishedAssets({
        ...entry.data,
        assets: exportedAssets,
        exportPath: entry.exportPath,
      });
      await writeFile(
        file,
        matter.stringify(generated.markdown, generated.metadata)
      );
    }
    await mkdir(path.dirname(output), { recursive: true });
    await swapIn(stage, output);
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
  return { publications: publications.length, assets: assets.size };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(await exportBlog());
