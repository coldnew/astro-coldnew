/** One-time recovery of legacy CATEGORIES as explicit MDX series. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { legacySlug, taxonomyTerms } from '../../src/lib/blog-taxonomy.mjs';
import { createContentStore } from '../content/content-store.mjs';
import {
  createPublicationStore,
  projectMetadata,
} from '../publish/publication-store.mjs';
import { publicationDir } from '../workspace/workspace-paths.mjs';
import { patchMetadata } from './publish-blog.mjs';

const apply = process.argv.includes('--apply');
const report = JSON.parse(
  await readFile('docs/migrations/legacy-articles.json', 'utf8')
);
const oldConfig = JSON.parse(
  await readFile('src/data/legacy-blog.json', 'utf8')
);
const groups = new Map();
for (const entry of report.articles) {
  const source = await readFile(
    path.join(
      '/Users/coldnew/Workspace/coldnew.github.io/source/_posts',
      entry.source
    ),
    'utf8'
  );
  for (const match of source.matchAll(/^#\+CATEGORIES:[ \t]*(.*)$/gim))
    for (const category of match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)) {
      const group = groups.get(category) || { category, sources: [] };
      group.sources.push({ pageId: entry.pageId, file: entry.source });
      groups.set(category, group);
    }
}
const known = {
  'Android Things 學習筆記 (Raspberry Pi 3)': 'android-things',
  'emacs 套件介紹': 'emacs-packages',
  'webOS OSE 研究筆記': 'webos-ose',
};
const registry = [...groups.values()].map((group) => ({
  ...group,
  slug:
    known[group.category] ||
    legacySlug(
      oldConfig.categoryMap[group.category] || group.category
    ).toLowerCase(),
  title: group.category,
  description: `依原始分類「${group.category}」整理的文章，按閱讀順序排列。`,
}));
const notes = createContentStore('workspace/pages');
const all = await notes.list();
const publications = createPublicationStore(publicationDir(), {
  notesRoot: 'workspace/pages',
});
const manifest = await publications.manifest();
const changes = [];
for (const group of registry) {
  const members = all
    .filter(
      (note) =>
        note.workspaceId === 'blog' &&
        taxonomyTerms(note.frontmatter.category).includes(group.category)
    )
    .sort(
      (a, b) =>
        String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id)
    );
  for (const origin of group.sources) {
    const note = all.find((note) => note.id === origin.pageId);
    assert(note, origin.file);
    assert(
      taxonomyTerms(note.frontmatter.category).includes(group.category),
      `Lost category: ${origin.file}`
    );
  }
  let order = Math.max(
    0,
    ...all
      .filter((note) => note.frontmatter.series === group.slug)
      .map((note) => Number(note.frontmatter.seriesOrder) || 0)
  );
  for (const note of members) {
    if (note.frontmatter.series) continue;
    const values = {
      series: group.slug,
      seriesOrder: ++order,
      seriesLabel: note.title.replace(/^.*?[:：]\s*/, ''),
    };
    const file = path.join('workspace/pages', note.path),
      raw = await readFile(file, 'utf8'),
      next = patchMetadata(raw, values);
    if (apply) {
      assert.equal(await readFile(file, 'utf8'), raw);
      await writeFile(file, next);
      const saved = await notes.read(note.path);
      if (
        manifest.entries[note.id] &&
        saved.frontmatter.published === true &&
        saved.frontmatter.draft !== true
      )
        await publications.publish(
          saved,
          projectMetadata(saved),
          manifest.entries[note.id].snapshot
        );
    }
    changes.push({ path: note.path, pageId: note.id, values });
  }
}
if (apply) {
  await writeFile(
    'src/data/legacy-series.json',
    `${JSON.stringify(registry, null, 2)}\n`
  );
  if (changes.length)
    await writeFile(
      'docs/migrations/legacy-series.json',
      `${JSON.stringify({ groups: registry, changes }, null, 2)}\n`
    );
}
console.log(
  JSON.stringify({
    apply,
    originalCategories: registry.length,
    updatedNotes: changes.length,
  })
);
