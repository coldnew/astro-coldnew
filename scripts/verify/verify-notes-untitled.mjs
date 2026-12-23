import assert from 'node:assert/strict';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness, until, waitSaved } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-untitled-' });
try {
  for (const engine of [chromium, firefox]) {
    const source = (
      await fixture.api('page', {
        frontmatter: {
          title: `Title ${engine.name()}`,
          workspaceId: 'personal',
          custom: { keep: true },
        },
        markdown: '<Unknown keep={{ value: "中文🙂" }} />\n\nOriginal body.\n',
      })
    ).post;
    const browser = withoutServiceWorker(await fixture.launch(engine));
    const context = await browser.newContext();
    const writer = await context.newPage();
    const reader = await context.newPage();
    const errors = [],
      rejected = [];
    for (const page of [writer, reader]) {
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('response', (response) => {
        if (
          new URL(response.url()).pathname === '/api/workspace/save' &&
          response.status() >= 400
        )
          rejected.push(response.status());
      });
      await page.goto(
        `${fixture.origin}/app?workspace=personal&path=${encodeURIComponent(source.path)}`
      );
      await page.waitForFunction(
        (title) =>
          document.querySelector('[aria-label="筆記標題"]')?.value === title,
        source.frontmatter.title
      );
    }
    await writer.getByLabel('筆記標題', { exact: true }).fill('');
    const blank = await fixture.saved(
      source.id,
      (post) =>
        !post.frontmatter.title && post.path === `personal/${source.id}.mdx`
    );
    await waitSaved(writer);
    assert.deepEqual(blank.frontmatter.custom, source.frontmatter.custom);
    assert.equal(blank.markdown, source.markdown);
    await reader.waitForFunction(
      () => document.querySelector('[aria-label="筆記標題"]')?.value === ''
    );
    await writer
      .getByRole('button', { name: 'MDX 原始碼', exact: true })
      .click();
    const body = source.markdown.replace(
      'Original body.',
      'Untitled body edit.'
    );
    await writer.getByLabel('MDX 原始碼', { exact: true }).fill(body);
    await fixture.saved(
      source.id,
      (post) => post.markdown === body && post.path === blank.path
    );
    await waitSaved(writer);
    await writer.reload();
    await writer.waitForFunction(
      () => document.querySelector('[aria-label="筆記標題"]')?.value === ''
    );
    await writer
      .getByLabel('筆記標題', { exact: true })
      .fill(`Restored ${engine.name()}`);
    const restored = await fixture.saved(
      source.id,
      (post) => post.frontmatter.title === `Restored ${engine.name()}`
    );
    await waitSaved(writer);
    assert.equal(restored.id, source.id);
    assert.equal(restored.markdown, body);
    assert.equal(
      (await fixture.api(`page?path=${encodeURIComponent(source.path)}`)).post
        .id,
      source.id
    );
    assert.equal(
      (await fixture.api(`page?path=${encodeURIComponent(blank.path)}`)).post
        .id,
      source.id
    );
    assert.equal(
      (await fixture.api('pages')).posts.filter((post) => post.id === source.id)
        .length,
      1
    );

    const existing = new Set(
      (await fixture.api('pages')).posts.map((post) => post.id)
    );
    await writer.goto(`${fixture.origin}/app?workspace=personal`);
    await writer.getByRole('button', { name: '建立筆記', exact: true }).click();
    await writer.getByLabel('筆記標題', { exact: true }).fill('');
    await writer
      .getByRole('button', { name: 'MDX 原始碼', exact: true })
      .click();
    await writer
      .getByLabel('MDX 原始碼', { exact: true })
      .fill('New note without a title.\n');
    const created = await until(
      async () =>
        (await fixture.api('pages')).posts.find(
          (post) => !existing.has(post.id)
        ),
      Boolean,
      { label: 'Untitled creation' }
    );
    const saved = await fixture.saved(
      created.id,
      (post) => post.markdown === 'New note without a title.\n'
    );
    await waitSaved(writer);
    assert.equal(saved.path, `personal/${saved.id}.mdx`);
    assert.equal(saved.frontmatter.title, undefined);
    assert.deepEqual(rejected, []);
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: clear title, UID path, remote sync, body edits, reload, retitle and untitled creation passed`
    );
    await browser.close();
  }
} finally {
  await fixture.close();
}
