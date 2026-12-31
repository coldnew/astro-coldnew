// 陪伴 (COMP01–03): the launcher opens it; without a private model it says
// so; with one, a reply has a face and words, a touch is a reaction, facts
// land in workspace/companion/memory.md, and offline it says so calmly.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { chromium, devices, firefox } from 'playwright';
import { createNotesHarness, until } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';

const prompts = [];
// A stand-in private model: shy and remembers the cat; a pat makes it happy.
const provider = createHttpServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  prompts.push(body);
  const content = body.includes('摸了摸你的頭')
    ? '[happy] 嘿嘿，好舒服。'
    : '[shy] 麻糬好可愛！[記住：養了一隻貓叫麻糬]';
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      choices: [{ message: { content }, finish_reason: 'stop' }],
    })
  );
});
await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
const fixture = await createNotesHarness({ prefix: 'notes-companion-' });
const settings = async (body) =>
  fetch(`${fixture.origin}/api/workspace/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(await (
        await fetch(`${fixture.origin}/api/workspace/settings`)
      ).json()),
      ...body,
    }),
  });
try {
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const name = engine.name();
    const browser = await fixture.launch(engine);
    const context = await browser.newContext(
      name === 'chromium'
        ? devices['iPhone 13']
        : { viewport: { width: 390, height: 844 } }
    );
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', appErrors(errors, fixture.origin));
    // Muted: no speech in a headless browser, the mouth still moves.
    await page.addInitScript(() =>
      localStorage.setItem('companion-muted', '1')
    );

    await page.goto(`${fixture.origin}/app`);
    await page.getByRole('link', { name: '陪伴' }).click();
    await page.waitForURL(/\/companion$/);
    await page.getByRole('heading', { name: '若葉' }).waitFor();
    assert.equal(await page.title(), '陪伴');
    await page.getByText(/私人 AI 還沒設定/).waitFor();

    await settings({
      financeEndpoint: `http://127.0.0.1:${provider.address().port}/v1`,
      financeModel: 'fake-companion',
    });
    await page.reload();
    await page.getByText('嗨，我是若葉。').waitFor();
    const input = page.getByRole('textbox', { name: '想說的話' });
    await input.fill('我家的貓叫麻糬');
    await input.press('Enter');
    await page.getByText('麻糬好可愛！').waitFor();
    await page.getByRole('img', { name: '角色，表情：shy' }).waitFor();
    assert.doesNotMatch(
      await page.locator('.companion-line').innerText(),
      /\[|記住/,
      `${name}: tags are not shown`
    );
    await until(
      () =>
        readFile(
          path.join(fixture.root, 'companion', 'memory.md'),
          'utf8'
        ).catch(() => ''),
      (text) => text.includes('養了一隻貓叫麻糬'),
      { label: `${name}: memory saved as a file` }
    );

    // Tapping the hair is a pat on the head.
    await page
      .locator('[data-touch="head"]')
      // The breathing never stops moving it: no stability wait.
      .click({ position: { x: 60, y: 40 }, force: true });
    await page.getByText('嘿嘿，好舒服。').waitFor();
    await page.getByRole('img', { name: '角色，表情：happy' }).waitFor();
    assert.match(
      prompts.at(-1),
      /養了一隻貓叫麻糬/,
      'memory reaches the model'
    );

    // Offline: the character stays, the line says what happened.
    await context.setOffline(true);
    await input.fill('在嗎');
    await input.press('Enter');
    await page.getByText(/連不到伺服器/).waitFor();
    await context.setOffline(false);

    const chat = await (await fetch(`${fixture.origin}/api/companion`)).json();
    assert.ok(
      chat.chat.messages.some((m) => m.content === '我家的貓叫麻糬'),
      `${name}: the chat is kept`
    );
    assert.deepEqual(errors, [], `${name}: page errors`);
    await browser.close();
    console.log(`${name}: companion passed`);
  }
} finally {
  provider.close();
  await fixture.close();
}
