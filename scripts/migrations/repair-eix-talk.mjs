import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createContentStore } from '../content/content-store.mjs';
import {
  createPublicationStore,
  projectMetadata,
} from '../publish/publication-store.mjs';
import { publicationDir } from '../workspace/workspace-paths.mjs';

const apply = process.argv.includes('--apply');
const notes = createContentStore('workspace/pages');
const pubs = createPublicationStore(publicationDir(), {
  notesRoot: 'workspace/pages',
});
const all = await notes.list();
const changes = [];
const targetIds = new Set([
  'legacy:修正-emacs-在-x11-下不能使用中文輸入法的問題',
  'hexo-4bc009ef',
  'legacy:COSCUP-2013-"Org-Mode---emacs-下的瑞士軍刀"-投影片',
]);
for (const note of all) {
  if (!targetIds.has(note.id)) continue;
  let next = note.markdown;
  if (
    note.id === 'legacy:修正-emacs-在-x11-下不能使用中文輸入法的問題' ||
    note.id === 'hexo-4bc009ef'
  )
    next = next.replace(
      /^```text(?=\r?\n\s*\[I\] (?:media-fonts\/|x11-apps\/xlsclients))/gm,
      '```eix'
    );
  if (note.id === 'legacy:COSCUP-2013-"Org-Mode---emacs-下的瑞士軍刀"-投影片') {
    const legacy =
      /<div className="row "><div className="col-md-4 col-md-offset-3">[\s\S]*?<\/div><\/div>/;
    if (legacy.test(next))
      next = next.replace(
        legacy,
        '<LinkButtons leftLabel="投影片線上看" leftHref="http://coldnew.github.io/slides/COSCUP2013_org-mode/slide.html" rightLabel="投影片與範例程式" rightHref="https://github.com/coldnew/COSCUP2013_org-mode" />'
      );
  }
  const entry = (await pubs.manifest()).entries[note.id];
  const canPublish =
    entry &&
    note.frontmatter.published === true &&
    note.frontmatter.draft !== true;
  const needsSnapshot =
    canPublish && (await pubs.snapshot(entry)).markdown !== next;
  if (next === note.markdown && !needsSnapshot) continue;
  assert.equal(note.workspaceId, 'blog');
  changes.push({
    id: note.id,
    path: note.path,
    kind: next.includes('<LinkButtons') ? 'talk-buttons' : 'eix',
  });
  if (apply) {
    const file = path.join('workspace/pages', note.path),
      raw = await readFile(file, 'utf8');
    const header = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(raw)?.[0];
    assert(header);
    assert.equal(raw.slice(header.length), note.markdown);
    assert.equal(await readFile(file, 'utf8'), raw, 'Concurrent edit');
    if (next !== note.markdown) await writeFile(file, header + next);
    const saved = await notes.read(note.path);
    if (
      entry &&
      saved.frontmatter.published === true &&
      saved.frontmatter.draft !== true
    )
      await pubs.publish(saved, projectMetadata(saved), entry.snapshot);
  }
}
if (apply && changes.length)
  await writeFile(
    'docs/migrations/eix-talk-repair.json',
    `${JSON.stringify({ changes }, null, 2)}\n`
  );
console.log({ apply, changes });
