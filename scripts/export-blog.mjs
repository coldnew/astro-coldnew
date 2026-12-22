import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { publicImage } from './public-image.mjs';
import {
  createPublicationStore,
  pageLinks,
  publishedAssetPath,
  rewritePublishedAssets,
} from './publication-store.mjs';
import {
  generatedContentDir,
  pagesDir,
  publicationDir,
} from './workspace-paths.mjs';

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

export async function exportBlog({
  root = publicationDir(),
  notesRoot = pagesDir(),
  output = generatedContentDir(),
} = {}) {
  const publications = await createPublicationStore(root, {
    notesRoot,
  }).active();
  const ids = new Set(publications.map((entry) => entry.pageId));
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
