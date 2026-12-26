import {
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, expect, test } from 'vitest';
import {
  createTextTarget,
  projectAnnotationText,
} from '../../src/lib/annotation-projection.mjs';
import { localDay } from '../../src/lib/local-day.mjs';
import { createContentStore } from '../content/content-store.mjs';
import { exportBlog } from '../export-blog.mjs';
import { initializeWorkspace } from '../workspace/init-workspace.mjs';
import {
  blogSlug,
  createPublicationStore,
  pageLinks,
  projectMetadata,
  publishedAssetPath,
  rewritePublishedAssets,
  updatedDateFor,
} from './publication-store.mjs';

const roots: string[] = [];
test('Not By AI is the default; only this page can opt out, never a publish override or prior snapshot', () => {
  const page = (value: unknown) => ({
    id: 'authorship',
    path: 'authorship.mdx',
    markdown: 'Human or AI is not inferred from the body.',
    frontmatter: {
      title: 'Authorship',
      notByAi: value,
      aiSummary: 'AI summary',
    },
  });
  // Missing/null keeps the default without writing the field.
  for (const value of [undefined, null])
    expect(
      projectMetadata(page(value), { notByAi: false }, { notByAi: false })
    ).not.toHaveProperty('notByAi');
  // An explicit opt-out and unknown formats are not a declaration.
  for (const value of [false, 'true', 1, { version: 900 }])
    expect(
      projectMetadata(page(value), { notByAi: true }, { notByAi: true })
    ).toHaveProperty('notByAi', false);
  expect(projectMetadata(page(true), { notByAi: false })).toHaveProperty(
    'notByAi',
    true
  );
});

test('authorship changes only enter a public snapshot on explicit republish, including opt-out after rename', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  let note = await notes.save({
    path: 'authorship.mdx',
    frontmatter: { title: 'Authorship', extra: { untouched: true } },
    markdown: 'Unchanged body.\n\n<Unknown value={items.map(x => x)} />',
  });
  const first = await publications.publish(note, { slug: 'stable-authorship' });
  expect(first.publication.metadata).not.toHaveProperty('notByAi');
  note = await notes.save({ ...note, frontmatter: { notByAi: false } });
  expect((await publications.status(note)).changes).toEqual(['metadata']);
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const file = path.join(output, 'blog/stable-authorship.mdx');
  expect(await readFile(file, 'utf8')).not.toContain('notByAi:');
  const second = await publications.publish(
    note,
    {},
    first.publication.snapshot
  );
  expect(second.publication.metadata.notByAi).toBe(false);
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const optedOut = await readFile(file, 'utf8');
  expect(optedOut).toContain('notByAi: false');
  expect(optedOut).not.toContain('untouched');
  const originalId = note.id;
  const originalPath = note.path;
  const originalMarkdown = note.markdown;
  // save updates an existing path; an external rename must happen on disk
  // before re-reading the stable ID and revision at its new location.
  await rename(
    path.join(notesRoot, originalPath),
    path.join(notesRoot, 'renamed-authorship.mdx')
  );
  note = await notes.read('renamed-authorship.mdx');
  expect(note.id).toBe(originalId);
  await expect(notes.read(originalPath)).rejects.toMatchObject({ status: 404 });
  note = await notes.save({ ...note, frontmatter: { notByAi: null } });
  expect(note.markdown).toBe(originalMarkdown);
  expect(note.frontmatter.extra).toEqual({ untouched: true });
  expect(note.markdown).toContain('<Unknown value={items.map(x => x)} />');
  expect((await publications.status(note)).changed).toBe(true);
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  expect(await readFile(file, 'utf8')).toBe(optedOut);
  const third = await publications.publish(
    note,
    {},
    second.publication.snapshot
  );
  expect(third.publication.url).toBe(first.publication.url);
  expect(third.publication.metadata).not.toHaveProperty('notByAi');
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  expect(await readFile(file, 'utf8')).not.toContain('notByAi:');
  expect(
    (await publications.snapshot(second.publication)).metadata.notByAi
  ).toBe(false);
});
test('contextual export validates references without leaking private quote metadata', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  const markdown = 'One **quotation** and tail.';
  const target = createTextTarget(projectAnnotationText(markdown), 4, 13);
  let note = await notes.save({
    path: 'contextual.mdx',
    frontmatter: {
      title: 'Context',
      annotations: [
        {
          id: 'public',
          text: 'Public thought',
          export: true,
          target,
          privateExtra: 'NEVER_EXPORT',
        },
        { id: 'private', text: 'SECRET_THOUGHT' },
      ],
    },
    markdown,
  });
  const published = await publications.publish(note, { slug: 'contextual' });
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const exported = await readFile(
    path.join(output, 'blog/contextual.mdx'),
    'utf8'
  );
  expect(exported).toContain('quoteHash:');
  expect(exported).not.toMatch(
    /NEVER_EXPORT|SECRET_THOUGHT|prefix:|suffix:|sourceHash:/
  );
  note = await notes.save({ ...note, markdown: 'Quotation removed.' });
  await expect(
    publications.publish(note, {}, published.publication.snapshot)
  ).rejects.toThrow('待定位');
  expect((await publications.active())[0].snapshot).toBe(
    published.publication.snapshot
  );
});
async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'notes-publish-'));
  roots.push(root);
  const notesRoot = path.join(root, 'notes'),
    publicationsRoot = path.join(root, 'publications'),
    output = path.join(root, 'content');
  await mkdir(notesRoot);
  return {
    notesRoot,
    publicationsRoot,
    output,
    notes: createContentStore(notesRoot),
    publications: createPublicationStore(publicationsRoot, { notesRoot }),
  };
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});
test('private edits and attachments do not change an exported snapshot until explicitly published', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  await writeFile(path.join(notesRoot, 'image.png'), 'image A');
  const note = await notes.save({
    path: 'note.mdx',
    frontmatter: { title: 'A', secret: 'do not export' },
    markdown: 'Version A ![image](image.png)',
  });
  expect((await publications.active()).length).toBe(0);
  const published = await publications.publish(note, { slug: 'stable-url' });
  const changed = await notes.save({
    ...note,
    frontmatter: { title: 'B' },
    markdown: 'Version B ![image](image.png)',
  });
  await writeFile(path.join(notesRoot, 'image.png'), 'image B');
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const first = await readFile(
    path.join(output, 'blog/stable-url.mdx'),
    'utf8'
  );
  expect(first).toContain('Version A');
  expect(first).not.toContain('Version B');
  expect(first).not.toContain('secret');
  expect(
    await readFile(
      path.join(
        output,
        'blog',
        publishedAssetPath((await publications.active())[0].data.assets[0])
      ),
      'utf8'
    )
  ).toBe('image A');
  expect((await publications.status(changed)).changed).toBe(true);
  await publications.publish(
    changed,
    { title: 'Published B' },
    published.publication.snapshot
  );
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  expect(
    await readFile(path.join(output, 'blog/stable-url.mdx'), 'utf8')
  ).toContain('Version B');
  expect(
    await readFile(
      path.join(
        output,
        'blog',
        publishedAssetPath((await publications.active())[0].data.assets[0])
      ),
      'utf8'
    )
  ).toBe('image B');
});
test('export rewrites a public image without changing its publication snapshot', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  const original = await sharp({
    create: { width: 3000, height: 2000, channels: 3, background: '#56789a' },
  })
    .jpeg()
    .toBuffer();
  await writeFile(path.join(notesRoot, 'photo.jpg'), original);
  const note = await notes.save({
    path: 'image.mdx',
    frontmatter: { title: 'Photo' },
    markdown: '![photo](photo.jpg)',
  });
  await publications.publish(note, { slug: 'image' });
  const snapshot = (await publications.active())[0].data;
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const mdx = await readFile(path.join(output, 'blog/image.mdx'), 'utf8');
  const publicPath = /\/blog\/_assets\/[a-f0-9]{64}\.webp/.exec(mdx)?.[0];
  expect(publicPath).toBeTruthy();
  if (!publicPath) throw new Error('Public image path missing');
  const image = await readFile(path.join(output, publicPath.slice(1)));
  expect((await sharp(image).metadata()).xmp?.toString()).toContain(
    'https://coldnew.github.io/blog/image/'
  );
  expect(image.length).toBeLessThan(original.length);
  expect(
    await readFile(path.join(publicationsRoot, snapshot.assets[0].blob))
  ).toEqual(original);
  expect(
    await readFile(
      path.join(output, 'blog', publishedAssetPath(snapshot.assets[0]))
    )
  ).toEqual(original);
});
test('withdrawal removes export and exclusive assets, keeps note and immutable history', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  await writeFile(path.join(notesRoot, 'only.png'), 'image');
  const note = await notes.save({
    path: 'note.mdx',
    frontmatter: { title: 'Note' },
    markdown: '![image](only.png)',
  });
  const result = await publications.publish(note);
  await publications.withdraw(note.id, result.publication.snapshot);
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  await expect(
    readFile(path.join(output, 'blog/note.mdx'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(
    readFile(path.join(output, 'blog/only.png'))
  ).rejects.toMatchObject({ code: 'ENOENT' });
  expect((await notes.read(note.path)).markdown).toContain('only.png');
  expect((await publications.snapshot(result.publication)).markdown).toContain(
    'only.png'
  );
});
test('rejects private page dependencies, stale edits, publication races and duplicate URLs', async () => {
  const { notes, publications } = await setup();
  const target = await notes.save({
    path: 'target.mdx',
    frontmatter: { title: 'Target' },
    markdown: 'Private',
  });
  const source = await notes.save({
    path: 'source.mdx',
    frontmatter: { title: 'Source' },
    markdown: `[target](page:${target.id})`,
  });
  await expect(publications.publish(source)).rejects.toThrow(
    'without a published version'
  );
  const first = await publications.publish(target, { slug: 'target' });
  await publications.publish(source);
  await expect(publications.publish(target)).rejects.toMatchObject({
    status: 409,
  });
  await notes.save({ ...target, markdown: 'Changed' });
  await expect(
    publications.publish(target, {}, first.publication.snapshot)
  ).rejects.toMatchObject({ status: 409 });
  const another = await notes.save({
    path: 'another.mdx',
    frontmatter: { title: 'Another' },
  });
  await expect(
    publications.publish(another, { slug: 'target' })
  ).rejects.toThrow('already in use');
  // A receipt from the workspace ledger never becomes a public asset.
  const { notesRoot } = await setup();
  const hidden = createContentStore(notesRoot);
  await mkdir(path.join(notesRoot, '.finance', 'receipts'), {
    recursive: true,
  });
  await writeFile(path.join(notesRoot, '.finance', 'receipts', 'r.png'), 'x');
  const leak = await hidden.save({
    path: 'leak.mdx',
    frontmatter: { title: 'Leak' },
    markdown: '![](.finance/receipts/r.png)',
  });
  await expect(
    createPublicationStore(path.join(notesRoot, '..', 'publications'), {
      notesRoot,
    }).publish(leak)
  ).rejects.toThrow('Hidden files are not publishable');
});
test('migration preserves legacy URLs and private files, and never overwrites edits or re-publishes withdrawals', async () => {
  const { notesRoot, publicationsRoot, notes, publications } = await setup();
  const legacyRoot = `${notesRoot}-legacy`;
  await mkdir(legacyRoot);
  await writeFile(
    path.join(legacyRoot, '使用-C++-測試.mdx'),
    '---\ntitle: C++\npublished: true\nalias: [/old/path]\n---\nOriginal'
  );
  await writeFile(
    path.join(legacyRoot, 'private.mdx'),
    '---\ntitle: Private\npublished: false\n---\nSecret'
  );
  await initializeWorkspace({ legacyRoot, notesRoot, publicationsRoot });
  const active = await publications.active();
  expect(active).toHaveLength(1);
  expect(active[0].exportPath).toBe('使用-C++-測試.mdx');
  expect(active[0].url).toBe('/blog/使用-c-測試/');
  expect(active[0].data.metadata.alias).toEqual(['/old/path']);
  expect((await notes.read('private.mdx')).markdown).toContain('Secret');
  const note = await notes.read('使用-C++-測試.mdx');
  await notes.save({ ...note, markdown: 'Working version' });
  await publications.withdraw(note.id, active[0].snapshot);
  await initializeWorkspace({ legacyRoot, notesRoot, publicationsRoot });
  expect((await notes.read(note.path)).markdown).toContain('Working version');
  expect(await publications.active()).toHaveLength(0);
});
test('status reports only differences a publish would actually export', async () => {
  const { notesRoot, publications, notes } = await setup();
  await writeFile(path.join(notesRoot, 'image.png'), 'image A');
  let note = await notes.save({
    path: 'note.mdx',
    frontmatter: { title: 'Private title', tags: ['private'] },
    markdown: 'Body ![image](image.png)',
  });
  await publications.publish(note, {
    title: 'Public title',
    description: 'Public summary',
    tags: ['public'],
  });
  const status = async () => {
    const result = await publications.status(note);
    return { changed: result.changed, changes: result.changes };
  };
  expect(await status()).toEqual({ changed: false, changes: [] });

  // Private-only edits: favorite, ordering, private title and tags.
  note = await notes.save({
    ...note,
    frontmatter: {
      ...note.frontmatter,
      title: 'Renamed privately',
      tags: ['other'],
      favorite: true,
      order: 4,
    },
  });
  expect(await status()).toEqual({ changed: false, changes: [] });

  // Same-name attachment replaced with different bytes.
  await writeFile(path.join(notesRoot, 'image.png'), 'image B');
  expect(await status()).toEqual({ changed: true, changes: ['assets'] });
  expect((await publications.status(note)).review).toEqual({
    assets: { added: [], removed: [], changed: ['image.png'] },
  });
  await writeFile(path.join(notesRoot, 'image.png'), 'image A');
  expect(await status()).toEqual({ changed: false, changes: [] });

  // A frontmatter field the snapshot never stored would be picked up on publish.
  note = await notes.save({
    ...note,
    frontmatter: { ...note.frontmatter, heroImage: 'image.png' },
  });
  expect(await status()).toEqual({ changed: true, changes: ['metadata'] });
  expect((await publications.status(note)).review.metadata).toEqual([
    { key: 'heroImage', before: null, after: 'image.png' },
  ]);
  note = await notes.save({
    ...note,
    frontmatter: { ...note.frontmatter, heroImage: undefined },
  });

  note = await notes.save({ ...note, markdown: 'Edited ![image](image.png)' });
  expect(await status()).toEqual({ changed: true, changes: ['markdown'] });
  expect((await publications.status(note)).review.markdown).toEqual({
    before: 'Body ![image](image.png)',
    after: 'Edited ![image](image.png)',
  });
  await rm(path.join(notesRoot, 'image.png'));
  expect((await status()).changes).toEqual(['markdown', 'assets']);
});
test('published X cards carry their copied photos, video and poster', async () => {
  const { notesRoot, publications, notes } = await setup();
  await mkdir(path.join(notesRoot, '_twitter'));
  const file = (name: string, body: string) =>
    writeFile(path.join(notesRoot, '_twitter', name), body);
  const a = `${'a'.repeat(64)}.webp`;
  const b = `${'b'.repeat(64)}.webp`;
  const v = `${'c'.repeat(64)}.mp4`;
  const p = `${'d'.repeat(64)}.webp`;
  await Promise.all([file(a, 'A'), file(b, 'B'), file(v, 'V'), file(p, 'P')]);
  const note = await notes.save({
    path: 'cards.mdx',
    frontmatter: { title: 'Cards' },
    markdown: `<XPostCard photos="/blog/_twitter/${a} /blog/_twitter/${b}" video="/blog/_twitter/${v}" poster="/blog/_twitter/${p}" author="A" handle="@a" timestamp="2026-11-03" sourceUrl="https://x.com/a/status/1" fetchedAt="2026-11-06T00:00:00.000Z">\n\nText\n\n</XPostCard>\n`,
  });
  await publications.publish(note);
  const [entry] = await publications.active();
  expect(entry.data.assets.map((asset: any) => asset.path).sort()).toEqual(
    [a, b, v, p].map((name) => `_twitter/${name}`).sort()
  );
  const published = rewritePublishedAssets(entry.data).markdown;
  expect(published).not.toContain('/blog/_twitter/');
  expect(published).toMatch(
    /photos="\/blog\/_assets\/[a-f0-9]{64}\.webp \/blog\/_assets\/[a-f0-9]{64}\.webp"/
  );
  expect(published).toMatch(/video="\/blog\/_assets\/[a-f0-9]{64}\.mp4"/);
  expect(published).toMatch(/poster="\/blog\/_assets\/[a-f0-9]{64}\.webp"/);
});

test('published diagrams carry their interactive page and both preview images', async () => {
  const { notesRoot, publications, notes } = await setup();
  await mkdir(path.join(notesRoot, '圖'));
  await writeFile(path.join(notesRoot, '圖', 'flow.html'), '<p>flow</p>');
  await writeFile(path.join(notesRoot, '圖', 'light.png'), 'light');
  await writeFile(path.join(notesRoot, '圖', 'dark.png'), 'dark');
  const note = await notes.save({
    path: 'diagram.mdx',
    frontmatter: { title: 'Diagram' },
    markdown:
      '<Diagram src="圖/flow.html" image="圖/light.png" darkImage="圖/dark.png" alt="flow" />\n',
  });
  await publications.publish(note);
  const [entry] = await publications.active();
  expect(entry.data.assets.map((asset: any) => asset.path).sort()).toEqual([
    '圖/dark.png',
    '圖/flow.html',
    '圖/light.png',
  ]);
  const published = rewritePublishedAssets(entry.data).markdown;
  expect(published).toMatch(/src="\/blog\/_assets\/[a-f0-9]{64}\.html"/);
  expect(published).toMatch(/image="\/blog\/_assets\/[a-f0-9]{64}\.png"/);
  expect(published).toMatch(/darkImage="\/blog\/_assets\/[a-f0-9]{64}\.png"/);
});
test('an asset URL with a line break after the query is still rewritten', async () => {
  const { notesRoot, publications, notes } = await setup();
  await writeFile(path.join(notesRoot, 'pic.png'), 'png');
  // A JSX attribute value may span lines.
  const note = await notes.save({
    path: 'multiline.mdx',
    frontmatter: { title: 'Multiline' },
    markdown: '<img src="pic.png?v=1\nx#top" alt="pic" />\n',
  });
  await publications.publish(note);
  const [entry] = await publications.active();
  expect(entry.data.assets.map((asset: any) => asset.path)).toEqual([
    'pic.png',
  ]);
  const published = rewritePublishedAssets(entry.data).markdown;
  expect(published).toMatch(
    /src="\/blog\/_assets\/[a-f0-9]{64}\.png\?v=1\nx#top"/
  );
});
test('nested export slugs lowercase every path segment consistently with Astro', () => {
  expect(blogSlug('如何升級/降級-HTC-One-X-的-HBOOT.mdx')).toBe(
    '如何升級/降級-htc-one-x-的-hboot'
  );
  expect(blogSlug('stm32f746/ST-Link/V2-韌體更新.mdx')).toBe(
    'stm32f746/st-link/v2-韌體更新'
  );
});

test('explicit draft marker cannot be published until cleared', async () => {
  const { notes, publications } = await setup();
  const draft = await notes.save({
    path: 'draft.mdx',
    frontmatter: { title: 'Draft', draft: true },
    markdown: 'Unfinished',
  });
  await expect(publications.publish(draft)).rejects.toThrow(
    'Drafts cannot be published'
  );
  expect((await publications.active()).length).toBe(0);
});

test('a link to a heading depends on its page being published', () => {
  expect(pageLinks('[a](page:x#setup) [b](page:x) [c](page:y#z)')).toEqual([
    'x',
    'y',
  ]);
});

test('private annotations stay out of exports and public metadata can be removed on republish', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  let note = await notes.save({
    path: 'annotated.mdx',
    frontmatter: {
      title: 'Annotated',
      aiSummary: 'Accepted summary',
      annotations: [
        { id: 'private', text: 'NEVER_EXPORT' },
        {
          id: 'public',
          text: 'Author note',
          export: true,
          privateExtra: 'NEVER_EXPORT',
        },
      ],
    },
    markdown: 'Unchanged body',
  });
  const first = await publications.publish(note, { slug: 'annotations' });
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const file = path.join(output, 'blog/annotations.mdx');
  const initial = await readFile(file, 'utf8');
  expect(initial).toContain('Accepted summary');
  expect(initial).toContain('Author note');
  expect(initial).not.toContain('NEVER_EXPORT');
  note = await notes.save({
    ...note,
    frontmatter: {
      annotations: [
        { id: 'private', text: 'changed private' },
        { id: 'public', text: 'Author note', export: true },
      ],
    },
  });
  expect((await publications.status(note)).changed).toBe(false);
  note = await notes.save({
    ...note,
    frontmatter: { aiSummary: null, annotations: null },
  });
  expect((await publications.status(note)).changed).toBe(true);
  await publications.publish(note, {}, first.publication.snapshot);
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  const cleared = await readFile(file, 'utf8');
  expect(cleared).not.toContain('Accepted summary');
  expect(cleared).not.toContain('Author note');
  expect(cleared).toContain('Unchanged body');
});

test('updated date: none on first publish, today when the text changed, a hand-set date wins', () => {
  const day = '2026-11-12';
  expect(updatedDateFor({}, {}, undefined, 'a', day)).toBeUndefined();
  expect(updatedDateFor({}, {}, 'a', 'a', day)).toBeUndefined();
  expect(updatedDateFor({}, {}, 'a', 'b', day)).toBe(day);
  // An inherited date moves forward when the text changes.
  expect(
    updatedDateFor(
      { updatedDate: '2026-11-05' },
      { updatedDate: '2026-11-05' },
      'a',
      'b',
      day
    )
  ).toBe(day);
  // A date the author just typed is kept.
  expect(
    updatedDateFor(
      { updatedDate: '2026-11-10' },
      { updatedDate: '2026-11-05' },
      'a',
      'b',
      day
    )
  ).toBe('2026-11-10');
  // Metadata-only republishes keep the old date.
  expect(
    updatedDateFor(
      { updatedDate: '2026-11-05' },
      { updatedDate: '2026-11-05' },
      'a',
      'a',
      day
    )
  ).toBe('2026-11-05');
});

test('republishing changed text records today as the updated date', async () => {
  const { notes, publications } = await setup();
  let note = await notes.save({
    path: 'updated.mdx',
    frontmatter: { title: 'Updated', date: '2026-11-04' },
    markdown: 'First draft.',
  });
  const first = await publications.publish(note, {
    slug: 'updated',
    date: '2026-11-04',
  });
  expect(first.publication.metadata.date).toBe('2026-11-04');
  expect(first.publication.metadata).not.toHaveProperty('updatedDate');
  // Same text again: no updated date.
  const same = await publications.publish(note, {}, first.publication.snapshot);
  expect(same.publication.metadata).not.toHaveProperty('updatedDate');
  note = await notes.save({ ...note, markdown: 'Second draft.' });
  const second = await publications.publish(
    note,
    {},
    same.publication.snapshot
  );
  expect(second.publication.metadata.date).toBe('2026-11-04');
  expect(second.publication.metadata.updatedDate).toBe(localDay());
  // The recorded date does not make the page look changed afterwards.
  expect((await publications.status(note)).changed).toBe(false);
});

test('unresolved offline attachments cannot be published even when source files bypass the editor', async () => {
  const { notes, publications } = await setup();
  const note = await notes.save({
    path: 'offline-pending.mdx',
    frontmatter: { title: 'Pending' },
    markdown:
      '![pending](offline-attachment:12345678-1234-4234-8234-123456789abc)\n',
  });
  await expect(publications.publish(note)).rejects.toThrow('離線附件尚未完成');
});

test('confirmed offline attachment references export through the normal snapshot assets', async () => {
  const { notesRoot, notes, publications } = await setup();
  let note = await notes.save({
    path: 'offline-ready.mdx',
    frontmatter: { title: 'Offline ready' },
    markdown: 'Before\n',
  });
  const asset = `_offline/${note.id}/${'a'.repeat(64)}.png`;
  await mkdir(path.dirname(path.join(notesRoot, asset)), { recursive: true });
  await writeFile(path.join(notesRoot, asset), 'offline-image-fixture');
  note = await notes.save({
    path: note.path,
    revision: note.revision,
    markdown: `![ready](/blog/${asset})\n`,
  });
  const result = await publications.publish(note, { slug: 'offline-ready' });
  const snapshot = await publications.snapshot(result.publication);
  expect(snapshot.assets.map((entry) => entry.path)).toEqual([asset]);
  expect(rewritePublishedAssets(snapshot).markdown).toContain('/blog/_assets/');
  expect(rewritePublishedAssets(snapshot).markdown).not.toContain(
    '/blog/_offline/'
  );
});

test('overlapping exports never leave a partial blog behind', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  const slugs = ['one', 'two', 'three', 'four', 'five', 'six'];
  for (const slug of slugs) {
    const note = await notes.save({
      path: `${slug}.mdx`,
      frontmatter: { title: slug },
      markdown: `Body of ${slug}.`,
    });
    await publications.publish(note, { slug });
  }
  await Promise.all([
    exportBlog({ root: publicationsRoot, notesRoot, output }),
    exportBlog({ root: publicationsRoot, notesRoot, output }),
    exportBlog({ root: publicationsRoot, notesRoot, output }),
  ]);
  for (const slug of slugs)
    expect(
      await readFile(path.join(output, `blog/${slug}.mdx`), 'utf8')
    ).toContain(`Body of ${slug}.`);
});

test('the export never lets a note out of a private workspace, even one published from Blog first', async () => {
  const { notesRoot, publicationsRoot, output, notes, publications } =
    await setup();
  const note = await notes.save({
    path: 'blog/moved.mdx',
    frontmatter: { title: 'Moved', workspaceId: 'blog' },
    markdown: 'Public for now.\n',
  });
  await publications.publish(note, { slug: 'moved' });
  const registry = path.join(path.dirname(notesRoot), 'workspaces.json');
  const write = (secret: object) =>
    writeFile(
      registry,
      JSON.stringify({
        workspaces: [
          { id: 'blog', name: 'Blog', publication: 'blog' },
          { id: 'secret', name: 'Secret', ...secret },
        ],
      })
    );
  await write({});
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  await mkdir(path.join(notesRoot, 'secret'));
  await rename(
    path.join(notesRoot, 'blog/moved.mdx'),
    path.join(notesRoot, 'secret/moved.mdx')
  );
  // An ordinary workspace is fine; private or 理財 stops the export.
  await exportBlog({ root: publicationsRoot, notesRoot, output });
  for (const secret of [{ private: true }, { features: ['finance'] }]) {
    await write(secret);
    await expect(
      exportBlog({ root: publicationsRoot, notesRoot, output })
    ).rejects.toThrow('私人工作區');
  }
  // The last good export is kept, not replaced by a partial one.
  expect(await readFile(path.join(output, 'blog/moved.mdx'), 'utf8')).toContain(
    'Public for now.'
  );
});
test('a withdrawn page can get its previous public snapshot back unchanged', async () => {
  const { publications, notes } = await setup();
  let note = await notes.save({
    path: 'back.mdx',
    frontmatter: { title: 'Back' },
    markdown: 'Public body',
  });
  await publications.publish(note);
  const [entry] = await publications.active();
  await publications.withdraw(note.id, entry.snapshot);
  note = await notes.save({ ...note, markdown: 'Private rewrite' });
  await expect(publications.reinstate(note.id, 'stale')).rejects.toThrow(
    /Publication changed/
  );
  await publications.reinstate(note.id, entry.snapshot);
  const [back] = await publications.active();
  expect(back.snapshot).toBe(entry.snapshot);
  expect(back.data.markdown).toBe('Public body');
  expect((await publications.status(note)).changes).toEqual(['markdown']);
  // Already public again: a second reinstate is refused.
  await expect(publications.reinstate(note.id, entry.snapshot)).rejects.toThrow(
    /Publication changed/
  );
});

test('a first publish is dated when it goes public, not by the note date; republishing keeps it', async () => {
  const { notes, publications } = await setup();
  const note = await notes.save({
    path: 'dated.mdx',
    frontmatter: { title: 'Dated', date: '2020-01-02' },
    markdown: 'Body.',
  });
  const before = Date.now();
  const first = await publications.publish(note, { slug: 'dated' });
  const date = first.publication.metadata.date;
  expect(Date.parse(date)).toBeGreaterThanOrEqual(before - 1000);
  expect(date).toBe(first.publication.publishedAt);
  const again = await publications.publish(
    note,
    { date: '' },
    first.publication.snapshot
  );
  expect(again.publication.metadata.date).toBe(date);
  // A date given by hand still wins on a first publish.
  const other = await notes.save({
    path: 'backdated.mdx',
    frontmatter: { title: 'Backdated' },
    markdown: 'Body.',
  });
  const hand = await publications.publish(other, {
    slug: 'backdated',
    date: '2019-05-06',
  });
  expect(hand.publication.metadata.date).toBe('2019-05-06');
});
