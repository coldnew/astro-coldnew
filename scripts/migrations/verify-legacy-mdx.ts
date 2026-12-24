import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadMdx, saveMdx } from '../../src/components/cms/mdx-adapter';
import { createContentStore } from '../content/content-store.mjs';
import { assetFiles, pageLinks } from '../publish/publication-store.mjs';
import { renderWorkspacePreview } from '../workspace/workspace-preview';

const root = path.resolve(process.env.WORKSPACE_DIR || 'workspace', 'pages');
const report = JSON.parse(
  await readFile('docs/migrations/legacy-articles.json', 'utf8')
);
const store = createContentStore(root);
const ids = new Set((await store.list()).map((note) => note.id));
const assets = new Map<string, { sha256: string }>();
let count = 0;
for (const entry of report.articles.filter(
  (entry: any) => entry.status === 'imported'
)) {
  const note = await store.read(entry.path);
  assert.equal(note.id, entry.pageId);
  assert.equal(note.frontmatter.legacySource.sha256, entry.sourceSha256);
  for (const id of pageLinks(note.markdown))
    assert(ids.has(id), `Missing linked note: ${id}`);
  const loaded = loadMdx(note.markdown);
  assert.equal(
    saveMdx(loaded.value, loaded.session),
    note.markdown,
    `Editor round trip changed ${note.path}`
  );
  const captured = await assetFiles(note, root);
  const expected = new Set<string>(
    (entry.assets || []).map((asset: any) => asset.path)
  );
  assert.equal(
    captured.length,
    expected.size,
    `Missing snapshot attachment: ${note.path}`
  );
  for (const asset of captured) assert(expected.has(asset.path));
  for (const asset of entry.assets || []) assets.set(asset.path, asset);
  // Use the actual private-preview pipeline, including syntax highlighting and components.
  const html = await renderWorkspacePreview(
    note,
    { root },
    { css: [], script: '/__preview-verification.js' }
  );
  assert(html.includes('noindex,nofollow'));
  assert(
    !html.includes('LEGACY_LITERAL_') && !html.includes('MIGRATION_SOURCE_')
  );
  count++;
}
for (const [file, asset] of assets)
  assert.equal(
    createHash('sha256')
      .update(await readFile(path.join(root, file)))
      .digest('hex'),
    asset.sha256,
    file
  );
console.log({
  verifiedPrivatePreviews: count,
  exactEditorRoundTrips: count,
  verifiedAssets: assets.size,
});
