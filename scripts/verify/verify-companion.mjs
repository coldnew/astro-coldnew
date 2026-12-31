// 陪伴 (COMP01–04, COMP14–16): the launcher opens it; without a private
// model it says so; with one, a reply has a face and words, a touch is a
// reaction, facts land in workspace/companion/<id>/memory.md and the day in
// <id>/YYYY-MM-DD.mdx; a new companion gets its own look and model; the
// day's log shows the talk; offline it says so calmly.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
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
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'GET')
    return res.end(
      JSON.stringify({
        data: [{ id: 'fake-companion' }, { id: 'other-model' }],
      })
    );
  prompts.push(body);
  const content = body.includes('摸了摸你的頭')
    ? '[happy] 嘿嘿，好舒服。'
    : '[shy] 麻糬好可愛！[記住：養了一隻貓叫麻糬]';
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
    await settings({ financeEndpoint: '', financeModel: '' });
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
    // First visit: a first-meeting greeting by time of day.
    await page
      .locator('.companion-line')
      .getByText(/我是若葉。/)
      .waitFor();
    const input = page.getByRole('textbox', { name: '想說的話' });
    await input.fill('我家的貓叫麻糬');
    await input.press('Enter');
    await page.locator('.companion-line').getByText('麻糬好可愛！').waitFor();
    await page.getByRole('img', { name: '角色，表情：shy' }).waitFor();
    assert.doesNotMatch(
      await page.locator('.companion-line').innerText(),
      /\[|記住/,
      `${name}: tags are not shown`
    );
    await until(
      () =>
        readFile(
          path.join(fixture.root, 'companion', 'wakaba', 'memory.md'),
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
    await page.locator('.companion-line').getByText('嘿嘿，好舒服。').waitFor();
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

    const { chat } = await (
      await fetch(`${fixture.origin}/api/companion/day?id=wakaba`)
    ).json();
    assert.ok(
      chat.messages.some((m) => m.content === '我家的貓叫麻糬'),
      `${name}: the chat is kept`
    );
    const file = await readFile(
      path.join(fixture.root, 'companion', 'wakaba', `${chat.id}.mdx`),
      'utf8'
    );
    assert.match(file, /<Message role="user"[^>]*>\s+我家的貓叫麻糬/);

    // The day's log on the phone is a full screen with the talk in it.
    await page.getByRole('button', { name: '對話紀錄' }).click();
    const log = page.getByRole('complementary', { name: '對話紀錄' });
    await log.getByText('嘿嘿，好舒服。').waitFor();
    // Memories can be forgotten and added; memory.md follows.
    await log.getByText(/記得的事/).click();
    await log.getByRole('textbox', { name: '新增記得的事' }).fill('喜歡拉麵');
    await log.getByRole('button', { name: '加入' }).click();
    await log.getByRole('button', { name: /^忘記：.*麻糬/ }).click();
    const memoryFile = path.join(
      fixture.root,
      'companion',
      'wakaba',
      'memory.md'
    );
    await until(
      () => readFile(memoryFile, 'utf8'),
      (text) => text.includes('喜歡拉麵') && !text.includes('麻糬'),
      { label: `${name}: memory edited` }
    );
    await log.getByText('記得的事（1）').waitFor();
    await log.getByRole('button', { name: '完成' }).click();

    // A second companion: own name, look and model on the private server.
    const other = `澪${name}`;
    await page.getByRole('button', { name: '若葉' }).click();
    await page.getByRole('button', { name: '新伴侶' }).click();
    await page.getByRole('textbox', { name: '名字' }).fill(other);
    await page
      .getByRole('combobox', { name: '髮型' })
      .selectOption('twintails');
    const model = page.getByRole('combobox', { name: '模型' });
    await model.locator('option', { hasText: 'other-model' }).waitFor({
      state: 'attached',
    });
    await model.selectOption('other-model');
    await page.getByRole('button', { name: '儲存' }).click();
    await page.getByRole('heading', { name: other }).waitFor();
    await input.fill('嗨');
    await input.press('Enter');
    await page.locator('.companion-line').getByText('麻糬好可愛！').waitFor();
    assert.equal(JSON.parse(prompts.at(-1)).model, 'other-model');
    // Switching back keeps each companion's own day.
    await page.getByRole('button', { name: other }).click();
    await page
      .getByRole('dialog', { name: '選擇伴侶' })
      .getByRole('button', { name: '若葉' })
      .click();
    await page.getByRole('heading', { name: '若葉' }).waitFor();

    // Deleting a companion moves her folder to companion/.trash.
    await page.getByRole('button', { name: '若葉' }).click();
    await page
      .getByRole('dialog', { name: '選擇伴侶' })
      .getByRole('button', { name: other })
      .click();
    await page.getByRole('button', { name: '編輯伴侶' }).click();
    await page.getByRole('button', { name: '刪除伴侶' }).click();
    await page.getByRole('button', { name: '確定刪除' }).click();
    await page.getByRole('heading', { name: '若葉' }).waitFor();
    const { companions } = await (
      await fetch(`${fixture.origin}/api/companion`)
    ).json();
    assert.ok(
      !companions.some((c) => c.name === other),
      `${name}: deleted companion is gone`
    );
    const trashed = await readdir(
      path.join(fixture.root, 'companion', '.trash')
    );
    assert.ok(trashed.length >= 1, `${name}: deleted companion kept in .trash`);
    assert.deepEqual(errors, [], `${name}: page errors`);
    await browser.close();
    console.log(`${name}: companion passed`);
  }
} finally {
  provider.close();
  await fixture.close();
}
