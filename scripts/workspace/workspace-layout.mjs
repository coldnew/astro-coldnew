import { randomUUID } from 'node:crypto';
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ContentError, createContentStore } from '../content/content-store.mjs';
import {
  atomicNoteJson,
  chooseTitlePath,
  stringifyNote,
  validWorkspaceId,
} from '../content/note-paths.mjs';
import { localReference, noteReferences } from '../content/note-references.mjs';
import { pagesDir } from './workspace-paths.mjs';

const key = (value) => value.normalize('NFC').toLocaleLowerCase('en-US');
export async function migrateWorkspaceDirectories({
  root = pagesDir(),
  apply = false,
} = {}) {
  root = await realpath(root);
  try {
    await readFile(path.join(root, '.layout.json'));
    return {
      alreadyMigrated: true,
      notes: (await createContentStore(root).list()).length,
    };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const legacy = createContentStore(root, { workspaceLayout: false }),
    pages = (await legacy.list()).sort((a, b) =>
      a.path < b.path ? -1 : a.path > b.path ? 1 : 0
    );
  const occupied = new Map(),
    destinations = new Map(),
    byOld = new Map(),
    ids = new Set(),
    counts = {};
  for (const page of pages) {
    if (!validWorkspaceId(page.workspaceId) || ids.has(page.id))
      throw new ContentError(
        'Invalid workspace or duplicate note ID; migration stopped',
        409
      );
    ids.add(page.id);
    byOld.set(key(page.path), page);
    const target = chooseTitlePath(
      page.workspaceId,
      page.frontmatter.title || page.routeId,
      path.extname(page.path),
      occupied,
      page.id
    );
    occupied.set(key(target), page.id);
    destinations.set(page.id, target);
    counts[page.workspaceId] = (counts[page.workspaceId] || 0) + 1;
  }
  const files = [];
  async function walk(directory, prefix = '') {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isSymbolicLink())
        throw new ContentError('Symlinks prevent safe workspace migration');
      if (entry.name.startsWith('.')) continue;
      const relative = `${prefix}${entry.name}`;
      if (entry.isDirectory())
        await walk(path.join(directory, entry.name), `${relative}/`);
      else if (entry.isFile() && !/\.mdx?$/.test(entry.name))
        files.push(relative);
    }
  }
  await walk(root);
  const assets = new Map(files.map((file) => [key(file), file])),
    owners = new Map();
  const own = (file, workspace) => {
    if (!owners.has(file)) owners.set(file, new Set());
    owners.get(file).add(workspace);
  };
  for (const page of pages) {
    const { references } = noteReferences(
      page.markdown,
      page.path.endsWith('.md') ? 'md' : 'mdx'
    );
    if (typeof page.frontmatter.heroImage === 'string')
      references.push(page.frontmatter.heroImage);
    if (typeof page.frontmatter.cover === 'string')
      references.push(page.frontmatter.cover);
    for (const reference of references) {
      const local = localReference(reference, page.path);
      if (local && assets.has(key(local.target)))
        own(assets.get(key(local.target)), page.workspaceId);
    }
    const sidecar = `${page.path.replace(/\.mdx?$/, '')}/`;
    for (const file of files)
      if (key(file).startsWith(key(sidecar))) own(file, page.workspaceId);
  }
  const summary = {
    alreadyMigrated: false,
    notes: pages.length,
    workspaces: counts,
    attachments: files.length,
  };
  if (!apply) return summary;
  const stage = path.join(path.dirname(root), `.pages-layout-${randomUUID()}`);
  const backupFolder = path.join(path.dirname(root), 'backups');
  await mkdir(backupFolder, { recursive: true });
  if ((await realpath(backupFolder)) !== backupFolder)
    throw new ContentError('Backup directory cannot be a symlink');
  const backup = path.join(
    backupFolder,
    `pages-layout-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`
  );
  await mkdir(stage);
  try {
    for (const file of files) {
      if (file === 'meta.json') {
        await copyFile(path.join(root, file), path.join(stage, file));
        continue;
      }
      const destinations = file.startsWith('_twitter/')
        ? ['']
        : Array.from(owners.get(file) || new Set(['blog']));
      for (const workspace of destinations) {
        const target = path.join(stage, workspace, file);
        await mkdir(path.dirname(target), { recursive: true });
        await copyFile(path.join(root, file), target);
      }
    }
    for (const metadata of ['.legacy-import.json'])
      try {
        await copyFile(path.join(root, metadata), path.join(stage, metadata));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    const redirects = {};
    for (const page of pages) {
      const target = destinations.get(page.id);
      const rewrite = (value) => {
        const reference = localReference(value, page.path);
        if (!reference) return value;
        const linked = byOld.get(key(reference.target));
        if (linked && !reference.suffix) return `page:${linked.id}`;
        const asset = assets.get(key(reference.target));
        if (!asset) return value;
        if (value.startsWith('/blog/_twitter/')) return value;
        const destination = asset.startsWith('_twitter/')
          ? asset
          : `${page.workspaceId}/${asset}`;
        const existingAtDestination = localReference(value, target);
        if (
          !value.startsWith('/blog/') &&
          existingAtDestination?.target === destination &&
          existingAtDestination.suffix === reference.suffix
        )
          return value;
        const relative =
          path.posix.relative(path.posix.dirname(target), destination) +
          reference.suffix;
        return relative === value ? value : encodeURI(relative);
      };
      const markdown = noteReferences(
        page.markdown,
        page.path.endsWith('.md') ? 'md' : 'mdx',
        rewrite
      ).markdown;
      const metadata = {
        ...page.frontmatter,
        id: page.id,
        workspaceId: page.workspaceId,
      };
      if (typeof metadata.heroImage === 'string')
        metadata.heroImage = rewrite(metadata.heroImage);
      await mkdir(path.dirname(path.join(stage, target)), { recursive: true });
      await writeFile(
        path.join(stage, target),
        stringifyNote(markdown, metadata),
        { flag: 'wx' }
      );
      const timestamps = await stat(path.join(root, page.path));
      await utimes(
        path.join(stage, target),
        timestamps.atime,
        timestamps.mtime
      );
      if (page.path !== target) redirects[page.path] = { id: page.id, target };
    }
    await atomicNoteJson(path.join(stage, '.paths.json'), {
      version: 1,
      redirects,
    });
    await atomicNoteJson(path.join(stage, '.layout.json'), {
      version: 1,
      layout: 'workspace-title',
    });
    const migrated = createContentStore(stage),
      current = await migrated.list();
    if (current.length !== pages.length)
      throw new ContentError('Migration note count mismatch');
    for (const page of pages) {
      const result = await migrated.read(destinations.get(page.id));
      if (result.id !== page.id || result.workspaceId !== page.workspaceId)
        throw new ContentError('Migration identity mismatch');
    }
    // Ensure all source revisions still match before the directory switch.
    for (const page of pages)
      if ((await legacy.read(page.path)).revision !== page.revision)
        throw new ContentError(
          'Notes changed during migration; stop the server and retry',
          409
        );
    await rename(root, backup);
    try {
      await rename(stage, root);
    } catch (error) {
      await rename(backup, root);
      throw error;
    }
    return { ...summary, backup };
  } catch (error) {
    await rm(stage, { recursive: true, force: true });
    throw error;
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (
    !['--check', '--apply'].includes(process.argv[2]) ||
    process.argv.length !== 3
  )
    throw Error(
      'Usage: workspace-layout.mjs --check | --apply (stop notes server before --apply)'
    );
  console.log(
    JSON.stringify(
      await migrateWorkspaceDirectories({
        apply: process.argv[2] === '--apply',
      }),
      null,
      2
    )
  );
}
