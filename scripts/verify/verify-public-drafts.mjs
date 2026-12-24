import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { isPublicData } from '../content/content-policy.mjs';
import { createContentStore } from '../content/content-store.mjs';
import { draftExportPath } from '../lib/static-corpus.mjs';
import {
  blogSlug,
  createPublicationStore,
} from '../publish/publication-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';
import {
  generatedContentDir,
  pagesDir,
  publicationDir,
} from '../workspace/workspace-paths.mjs';

const notes = await createContentStore(pagesDir()).list();
const pub = createPublicationStore(publicationDir(), { notesRoot: pagesDir() });
const manifest = await pub.manifest();
const drafts = notes
  .filter(
    (note) =>
      note.workspaceId === 'blog' &&
      !note.deletedAt &&
      !isPublicData(note.frontmatter) &&
      (process.env.STATIC_CORPUS === 'committed-fixtures' ||
        manifest.withdrawn?.[note.id])
  )
  .map((note) => ({
    ...note,
    originalPath:
      manifest.withdrawn?.[note.id]?.exportPath ??
      note.path.replace(/^blog\//, ''),
  }));
assert(drafts.length >= 4, 'Restored historical drafts missing');
const absent = async (file) => {
  try {
    await access(file);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw Error(`Draft output leaked: ${file}`);
};
for (const note of drafts) {
  assert(!manifest.entries[note.id], `Draft still published: ${note.path}`);
  const exportPath = draftExportPath(
    manifest,
    note.id,
    note.originalPath,
    process.env.STATIC_CORPUS
  );
  await absent(path.join(generatedContentDir(), 'blog', exportPath));
  await absent(path.join('dist/blog', blogSlug(exportPath), 'index.html'));
}
async function check(dir) {
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, file.name);
    if (
      file.isDirectory() &&
      file.name !== '_astro' &&
      file.name !== 'pagefind'
    )
      await check(full);
    else if (file.isFile() && /\.(html|xml|json)$/.test(file.name)) {
      const text = await readFile(full, 'utf8');
      for (const note of drafts)
        assert(!text.includes(note.title), `Draft title leaked in ${full}`);
    }
  }
}
await check('dist');
const preview = await startStaticPreview();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const note of drafts) {
    const route = `/blog/${blogSlug(draftExportPath(manifest, note.id, note.originalPath, process.env.STATIC_CORPUS))}/`;
    assert.equal(
      (await page.request.get(preview.origin + route)).status(),
      404,
      route
    );
    await page.goto(`${preview.origin}/`);
    await page.locator('astro-island:not([ssr])').first().waitFor();
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder('搜尋文章…');
    await input.waitFor();
    await input.fill(note.title);
    await page.waitForTimeout(700);
    assert.equal(
      await page
        .getByRole('dialog')
        .getByRole('link')
        .filter({ hasText: note.title })
        .count(),
      0,
      `Draft in Pagefind: ${note.title}`
    );
    await page.keyboard.press('Escape');
  }
} finally {
  await browser.close();
  await preview.close();
}
console.log(
  `Verified ${drafts.length} drafts absent from publication manifest, generated MDX, routes, all HTML/XML/JSON, and Pagefind search.`
);
