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
import { isPublicFile } from '../content/content-policy.mjs';
import { createContentStore } from '../content/content-store.mjs';
import {
  atomicJson,
  createPublicationStore,
} from '../publish/publication-store.mjs';
import { migrateWorkspaceDirectories } from './workspace-layout.mjs';
import { pagesDir, publicationDir } from './workspace-paths.mjs';

export async function initializeWorkspace({
  legacyRoot = process.env.BLOG_IMPORT_ROOT
    ? path.resolve(process.env.BLOG_IMPORT_ROOT)
    : null,
  notesRoot = pagesDir(),
  publicationsRoot = publicationDir(),
  workspaceDirectories = notesRoot === pagesDir(),
} = {}) {
  await mkdir(notesRoot, { recursive: true });
  // Copy missing files only. Re-running must never replace private working edits.
  async function copyMissing(source, target) {
    for (const entry of await readdir(source, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const from = path.join(source, entry.name),
        to = path.join(target, entry.name);
      if (entry.isDirectory()) {
        await mkdir(to, { recursive: true });
        await copyMissing(from, to);
      } else if (entry.isFile()) {
        try {
          await writeFile(to, await readFile(from), { flag: 'wx' });
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
      }
    }
  }
  const marker = path.join(notesRoot, '.legacy-import.json');
  let imported = false;
  try {
    await readFile(marker);
    imported = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!imported && legacyRoot) {
    await copyMissing(legacyRoot, notesRoot);
    await atomicJson(marker, {
      source: legacyRoot,
      importedAt: new Date().toISOString(),
    });
  }
  let seeded = 0;
  // Never re-publish after the first manifest: withdrawal is persistent.
  try {
    await readFile(path.join(publicationsRoot, 'manifest.json'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const legacyStore = legacyRoot ? createContentStore(legacyRoot) : null;
    const legacy = (legacyStore ? await legacyStore.list() : []).filter(
      (page) =>
        page.published &&
        !page.deletedAt &&
        isPublicFile(path.join(legacyRoot, page.path), path.dirname(legacyRoot))
    );
    const stage = `${publicationsRoot}.import-staging`;
    await rm(stage, { recursive: true, force: true });
    const staging = createPublicationStore(stage, {
      notesRoot: legacyRoot ?? notesRoot,
    });
    try {
      for (const page of legacy) {
        await staging.publish(
          await legacyStore.read(page.path),
          { ...page.frontmatter, exportPath: page.path },
          null,
          legacy.map((item) => item.id)
        );
        seeded++;
      }
      if (!legacy.length)
        await atomicJson(path.join(stage, 'manifest.json'), {
          version: 1,
          entries: {},
        });
      await mkdir(path.dirname(publicationsRoot), { recursive: true });
      await rename(stage, publicationsRoot);
    } catch (error) {
      await rm(stage, { recursive: true, force: true });
      throw error;
    }
  }
  if (workspaceDirectories)
    await migrateWorkspaceDirectories({ root: notesRoot, apply: true });
  return { notes: (await createContentStore(notesRoot).list()).length, seeded };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(await initializeWorkspace());
