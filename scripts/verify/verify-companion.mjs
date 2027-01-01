// 陪伴 as a messenger (COMP01–04, 07, 10–11, 14–17, 19, 21–23): the launcher opens
// the thread; without a private model it says so; a text message gets a
// bubble (told it is texting, never spoken); a call shows her face, a touch
// is a reaction and its turns are saved with via="call" and fold into one
// call item back in the thread; facts land in <id>/memory.md and can be
// edited; the chat list switches companions; a new one gets her own model;
// deleting moves her to .trash; offline it says so calmly.
import assert from 'node:assert/strict';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { chromium, devices, firefox } from 'playwright';
import { testVrm } from '../lib/companion-vrm-fixture.mjs';
import { createNotesHarness, until } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';

const prompts = [];
/** The private model sees chat messages; only this turn's ask should pick the reply. */
function currentAsk(body) {
  try {
    const data = JSON.parse(body);
    const last = [...(data.messages ?? [])]
      .reverse()
      .find((message) => message.role === 'user');
    const content = last?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content))
      return content
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('');
  } catch {}
  return body;
}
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
  const asked = currentAsk(body);
  // A slow reply, to type more while she answers.
  if (asked.includes('慢慢想')) await new Promise((r) => setTimeout(r, 2500));
  const content = asked.includes('一陣子沒說話')
    ? '[happy] 你還在嗎？[動作：歪頭]'
    : asked.includes('摸了摸你的頭')
      ? '[happy] 嘿嘿，好舒服。我們去看櫻花吧！[場景：櫻花][動作：點頭]'
      : asked.includes('戳了戳你的臉頰')
        ? '[happy] 臉頰好癢。[動作：揮手]'
        : asked.includes('拍了拍你的肩膀')
          ? '[shy] 肩膀拍拍。'
          : '[shy] 麻糬好可愛！[記住：養了一隻貓叫麻糬]';
  // A streamed reply comes in two pieces, the second a little later.
  if (JSON.parse(body).stream) {
    res.setHeader('Content-Type', 'text/event-stream');
    // One sentence per piece; 說慢一點 waits before the last one.
    const pieces = content.split(/(?<=[。！])/);
    const piece = (text) =>
      `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
    for (const [index, text] of pieces.entries()) {
      if (index === pieces.length - 1 && asked.includes('說慢一點'))
        await new Promise((r) => setTimeout(r, 2500));
      else if (index) await new Promise((r) => setTimeout(r, 200));
      res.write(piece(text));
    }
    res.end('data: [DONE]\n\n');
    return;
  }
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
    await page.addInitScript(() => {
      localStorage.setItem('companion-muted', '1');
      // A speech engine that only writes down what she would say.
      const said = [];
      Object.assign(window, { said, speechMs: 400 });
      window.SpeechSynthesisUtterance = class {
        constructor(text) {
          this.text = text;
        }
      };
      // A microphone that always hears the same words when let go.
      window.SpeechRecognition = class {
        start() {}
        stop() {
          this.onresult?.({ results: [[{ transcript: '我今天好累' }]] });
          setTimeout(() => this.onend?.(), 20);
        }
      };
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          addEventListener() {},
          removeEventListener() {},
          getVoices: () => [],
          cancel: () => said.push('<cancel>'),
          speak: (line) => {
            said.push(line.text);
            setTimeout(() => line.onend?.(), window.speechMs);
          },
        },
      });
    });

    await page.goto(`${fixture.origin}/app`);
    await page.getByRole('link', { name: '陪伴' }).click();
    await page.waitForURL(/\/companion$/);
    const thread = page.getByRole('region', { name: '和若葉的對話' });
    await thread.getByRole('heading', { name: '若葉' }).waitFor();
    assert.equal(await page.title(), '陪伴');
    await thread.getByText(/私人 AI 還沒設定/).waitFor();

    await settings({
      financeEndpoint: `http://127.0.0.1:${provider.address().port}/v1`,
      financeModel: 'fake-companion',
    });
    await page.reload();
    // First visit: a first-meeting greeting by time of day.
    await thread.getByText(/初次見面，我是若葉。/).waitFor();

    // Messenger: a text message and her reply as bubbles.
    const input = thread.getByRole('textbox', { name: '想說的話' });
    await input.fill('我家的貓叫麻糬');
    await input.press('Enter');
    await thread
      .locator('.companion-bubble')
      .getByText('麻糬好可愛！')
      .waitFor();
    assert.match(prompts.at(-1), /現在是傳訊息/, 'told it is texting');
    assert.deepEqual(
      (await page.evaluate(() => window.said)).filter((s) => s !== '<cancel>'),
      [],
      `${name}: text replies are not spoken`
    );
    assert.doesNotMatch(
      await thread.locator('.companion-messages').innerText(),
      /\[|記住/,
      `${name}: tags are not shown`
    );
    const memoryFile = path.join(
      fixture.root,
      'companion',
      'wakaba',
      'memory.md'
    );
    await until(
      () => readFile(memoryFile, 'utf8').catch(() => ''),
      (text) => text.includes('養了一隻貓叫麻糬'),
      { label: `${name}: memory saved as a file` }
    );

    // Her words appear as they come, before the reply is complete.
    await input.fill('說慢一點');
    await input.press('Enter');
    const coming = thread
      .locator('.companion-bubble[data-role="assistant"]')
      .last();
    await coming.getByText('麻糬好可愛！', { exact: true }).waitFor();
    await until(
      () => thread.locator('.companion-typing').count(),
      (count) => count === 0,
      { label: `${name}: the streamed words replace the typing dots` }
    );
    assert.doesNotMatch(await coming.innerText(), /\[|記住/);
    await thread.locator('.companion-streaming').waitFor({ state: 'detached' });
    assert.deepEqual(
      (await page.evaluate(() => window.said)).filter((s) => s !== '<cancel>'),
      [],
      `${name}: streamed text replies are not spoken`
    );

    // Typing while she replies: queued, then sent after her answer, in order.
    await input.fill('慢慢想');
    await input.press('Enter');
    await input.fill('第二句');
    await input.press('Enter');
    const queued = thread.locator('.companion-queued-note');
    await queued.first().waitFor();
    await until(
      () => prompts.at(-1) ?? '',
      (body) => body.includes('第二句'),
      { label: `${name}: queued text sent after the reply` }
    );
    await until(
      () => queued.count(),
      (count) => count === 0,
      { label: `${name}: queued notes clear after send` }
    );
    await thread.locator('.companion-typing').waitFor({ state: 'detached' });
    await thread.locator('.companion-streaming').waitFor({ state: 'detached' });
    const said = await thread
      .locator('.companion-bubble[data-role="user"] p')
      .allInnerTexts();
    assert.deepEqual(said.slice(-2), ['慢慢想', '第二句']);
    // Closeness comes from the days talked: the first day is 初識.
    await thread.getByText('初識 · 聊過 1 天').waitFor();
    assert.match(prompts.at(-1), /關係（聊過 1 天，初識）：你們才剛認識/);

    // A call: her face, a pat is a reaction, the turns are marked as a call.
    await thread.getByRole('button', { name: '打給若葉' }).click();
    const call = page.getByRole('region', { name: '和若葉通話中' });
    await call.getByRole('timer').waitFor();
    // Unmuted for the pat: each sentence is spoken as soon as it arrives.
    await call.getByRole('button', { name: '開啟聲音' }).click();
    await page.evaluate(() => window.said.splice(0));
    const sawShape = call
      .locator('.companion-avatar [data-shape]')
      .waitFor({ state: 'attached' });
    await call
      .locator('[data-touch="head"]')
      // The breathing never stops moving it: no stability wait.
      .click({ position: { x: 60, y: 40 }, force: true });
    await call.locator('.companion-line').getByText('嘿嘿，好舒服。').waitFor();
    await call.getByRole('img', { name: '角色，表情：happy' }).waitFor();
    await call.locator('.companion-avatar[data-intensity="1.0"]').waitFor();
    await call.locator('.companion-avatar [data-action="nod"]').waitFor();
    await sawShape;
    assert.doesNotMatch(await call.innerText(), /動作|點頭/);
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.length === 2,
      { label: `${name}: two sentences spoken one after the other` }
    );
    assert.deepEqual(
      (await page.evaluate(() => window.said)).filter((s) => s !== '<cancel>'),
      ['嘿嘿，好舒服。', '我們去看櫻花吧！']
    );
    // Hold to talk: she stops speaking, letting go sends what was heard.
    await page.evaluate(() => window.said.splice(0));
    const talk = call.getByRole('button', { name: '按住說話' });
    await talk.dispatchEvent('pointerdown');
    await call.locator('.companion-line').getByText('聆聽中…').waitFor();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'talking interrupts her'
    );
    await call
      .getByRole('button', { name: '放開送出' })
      .dispatchEvent('pointerup');
    await until(
      () => Promise.resolve(prompts.at(-1) ?? ''),
      (prompt) => prompt.includes('我今天好累'),
      { label: `${name}: the spoken words are sent` }
    );
    await call
      .locator('.companion-line')
      .getByText('聆聽中…')
      .waitFor({ state: 'detached' });
    // One short line: poll the SVG mouth, because it can close before a
    // locator wait notices data-shape.
    const sawTalkShape = until(
      () =>
        page.evaluate(
          () =>
            document
              .querySelector('.companion-avatar [data-shape]')
              ?.getAttribute('data-shape') ?? ''
        ),
      (shape) => Boolean(shape),
      { label: `${name}: hold-to-talk reply shows a mouth shape` }
    );
    await call.locator('.companion-line').getByText('麻糬好可愛！').waitFor();
    await sawTalkShape;
    await call.getByRole('img', { name: '角色，表情：shy' }).waitFor();
    await call.locator('.companion-avatar[data-intensity="1.0"]').waitFor();
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('麻糬好可愛！'),
      { label: `${name}: hold-to-talk reply still speaks` }
    );
    await page.evaluate(() => window.said.splice(0));
    await call.getByRole('button', { name: '關閉聲音' }).click();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'mute stops her speaking'
    );
    await call.getByRole('button', { name: '開啟聲音' }).click();
    await page.evaluate(() => window.said.splice(0));
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after mute` }
    );
    const beforeUnmutePat = prompts.length;
    await call
      .locator('[data-touch="head"]')
      .click({ position: { x: 60, y: 40 }, force: true });
    await until(
      () =>
        prompts
          .slice(beforeUnmutePat)
          .some((body) => currentAsk(body).includes('摸了摸你的頭')),
      Boolean,
      { label: `${name}: unmute pat is sent` }
    );
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('嘿嘿，好舒服。'),
      { label: `${name}: unmute still speaks` }
    );
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after unmute` }
    );
    await page.evaluate(() => window.said.splice(0));
    const unmuteTalk = call.getByRole('button', { name: '按住說話' });
    await unmuteTalk.dispatchEvent('pointerdown');
    await call.locator('.companion-line').getByText('聆聽中…').waitFor();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'talking after unmute interrupts her'
    );
    await call
      .getByRole('button', { name: '放開送出' })
      .dispatchEvent('pointerup');
    await until(
      () =>
        prompts
          .slice(beforeUnmutePat)
          .some((body) => currentAsk(body).includes('我今天好累')),
      Boolean,
      { label: `${name}: spoken words after unmute are sent` }
    );
    await call
      .locator('.companion-line')
      .getByText('聆聽中…')
      .waitFor({ state: 'detached' });
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('麻糬好可愛！'),
      { label: `${name}: hold-to-talk after unmute still speaks` }
    );
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after unmute talk` }
    );
    const beforeWave = prompts.length;
    await page.evaluate(() => window.said.splice(0));
    // One short line: poll the SVG mouth, because it can close before a
    // locator wait notices data-shape.
    const sawFaceShape = until(
      () =>
        page.evaluate(
          () =>
            document
              .querySelector('.companion-avatar [data-shape]')
              ?.getAttribute('data-shape') ?? ''
        ),
      (shape) => Boolean(shape),
      { label: `${name}: face touch shows a mouth shape` }
    );
    await call.locator('[data-touch="face"]').click({ force: true });
    await until(
      () =>
        prompts
          .slice(beforeWave)
          .some((body) => currentAsk(body).includes('戳了戳你的臉頰')),
      Boolean,
      { label: `${name}: face touch is sent` }
    );
    await call.locator('.companion-line').getByText('臉頰好癢。').waitFor();
    await sawFaceShape;
    await call.getByRole('img', { name: '角色，表情：happy' }).waitFor();
    await call.locator('.companion-avatar[data-intensity="0.7"]').waitFor();
    await call.locator('.companion-avatar [data-action="wave"]').waitFor();
    assert.doesNotMatch(await call.innerText(), /動作|揮手/);
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('臉頰好癢。'),
      { label: `${name}: wave reply still speaks` }
    );
    await page.evaluate(() => window.said.splice(0));
    await call.getByRole('button', { name: '關閉聲音' }).click();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'mute after face touch stops her speaking'
    );
    await call.getByRole('button', { name: '開啟聲音' }).click();
    await page.evaluate(() => window.said.splice(0));
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after face-touch mute` }
    );
    const beforeFaceUnmutePat = prompts.length;
    await call
      .locator('[data-touch="head"]')
      .click({ position: { x: 60, y: 40 }, force: true });
    await until(
      () =>
        prompts
          .slice(beforeFaceUnmutePat)
          .some((body) => currentAsk(body).includes('摸了摸你的頭')),
      Boolean,
      { label: `${name}: face-touch unmute pat is sent` }
    );
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('嘿嘿，好舒服。'),
      { label: `${name}: face-touch unmute still speaks` }
    );
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after wave` }
    );
    await page.evaluate(() => window.said.splice(0));
    const faceUnmuteTalk = call.getByRole('button', { name: '按住說話' });
    await faceUnmuteTalk.dispatchEvent('pointerdown');
    await call.locator('.companion-line').getByText('聆聽中…').waitFor();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'talking after face-touch unmute interrupts her'
    );
    await call
      .getByRole('button', { name: '放開送出' })
      .dispatchEvent('pointerup');
    await until(
      () =>
        prompts
          .slice(beforeFaceUnmutePat)
          .some((body) => currentAsk(body).includes('我今天好累')),
      Boolean,
      { label: `${name}: spoken words after face-touch unmute are sent` }
    );
    await call
      .locator('.companion-line')
      .getByText('聆聽中…')
      .waitFor({ state: 'detached' });
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('麻糬好可愛！'),
      { label: `${name}: hold-to-talk after face-touch unmute still speaks` }
    );
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after face-touch unmute talk` }
    );
    const beforeBody = prompts.length;
    await page.evaluate(() => window.said.splice(0));
    // One short line: poll the SVG mouth, because it can close before a
    // locator wait notices data-shape.
    const sawBodyShape = until(
      () =>
        page.evaluate(
          () =>
            document
              .querySelector('.companion-avatar [data-shape]')
              ?.getAttribute('data-shape') ?? ''
        ),
      (shape) => Boolean(shape),
      { label: `${name}: body touch shows a mouth shape` }
    );
    await call.locator('[data-touch="body"]').click({ force: true });
    await until(
      () =>
        prompts
          .slice(beforeBody)
          .some((body) => currentAsk(body).includes('拍了拍你的肩膀')),
      Boolean,
      { label: `${name}: body touch is sent` }
    );
    await call.locator('.companion-line').getByText('肩膀拍拍。').waitFor();
    await sawBodyShape;
    await call.getByRole('img', { name: '角色，表情：shy' }).waitFor();
    await call.locator('.companion-avatar[data-intensity="0.7"]').waitFor();
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('肩膀拍拍。'),
      { label: `${name}: body touch still speaks` }
    );
    // The reply's [場景：櫻花] is drawn behind her, never shown as text.
    await call.locator('.companion-stage[data-scene="櫻花"]').waitFor();
    assert.doesNotMatch(await call.innerText(), /場景/);
    const lastCallAsk =
      prompts.findLast((body) => currentAsk(body).includes('摸了摸你的頭')) ??
      '';
    assert.match(lastCallAsk, /現在是通話/, 'told it is a call');
    assert.match(lastCallAsk, /養了一隻貓叫麻糬/, 'memory reaches the model');
    await page.evaluate(() => window.said.splice(0));
    await call.getByRole('button', { name: '關閉聲音' }).click();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'mute after body touch stops her speaking'
    );
    await call.getByRole('button', { name: '開啟聲音' }).click();
    await page.evaluate(() => window.said.splice(0));
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after body-touch mute` }
    );
    const beforeBodyUnmutePat = prompts.length;
    await call
      .locator('[data-touch="head"]')
      .click({ position: { x: 60, y: 40 }, force: true });
    await until(
      () =>
        prompts
          .slice(beforeBodyUnmutePat)
          .some((body) => currentAsk(body).includes('摸了摸你的頭')),
      Boolean,
      { label: `${name}: body-touch unmute pat is sent` }
    );
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('嘿嘿，好舒服。'),
      { label: `${name}: body-touch unmute still speaks` }
    );
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after body-touch unmute` }
    );
    await page.evaluate(() => window.said.splice(0));
    const bodyUnmuteTalk = call.getByRole('button', { name: '按住說話' });
    await bodyUnmuteTalk.dispatchEvent('pointerdown');
    await call.locator('.companion-line').getByText('聆聽中…').waitFor();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'talking after body-touch unmute interrupts her'
    );
    await call
      .getByRole('button', { name: '放開送出' })
      .dispatchEvent('pointerup');
    await until(
      () =>
        prompts
          .slice(beforeBodyUnmutePat)
          .some((body) => currentAsk(body).includes('我今天好累')),
      Boolean,
      { label: `${name}: spoken words after body-touch unmute are sent` }
    );
    await call
      .locator('.companion-line')
      .getByText('聆聽中…')
      .waitFor({ state: 'detached' });
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('麻糬好可愛！'),
      { label: `${name}: hold-to-talk after body-touch unmute still speaks` }
    );
    await until(
      () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after body-touch unmute talk` }
    );
    await page.evaluate(() => window.said.splice(0));
    await call.getByRole('button', { name: '掛斷' }).click();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'hang-up after the call stops her speaking'
    );
    // Back in the thread the call is one item that opens to its turns.
    const record = thread.locator('.companion-call-record');
    await record.getByText(/通話 · /).click();
    await record.getByText('嘿嘿，好舒服。').first().waitFor();

    // Offline: the thread says what happened.
    await context.setOffline(true);
    await input.fill('在嗎');
    await input.press('Enter');
    await thread.getByText(/連不到伺服器/).waitFor();
    await context.setOffline(false);

    const { chat } = await (
      await fetch(`${fixture.origin}/api/companion/day?id=wakaba`)
    ).json();
    const file = await readFile(
      path.join(fixture.root, 'companion', 'wakaba', `${chat.id}.mdx`),
      'utf8'
    );
    assert.match(file, /<Message role="user"[^>]*>\s+我家的貓叫麻糬/);
    assert.match(file, /<Message role="assistant"[^>]*via="call"[^>]*>\s+嘿嘿/);

    // What she remembers is in the editor: add one, forget one.
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await page.getByText(/記得的事/).click();
    await page.getByRole('textbox', { name: '新增記得的事' }).fill('喜歡拉麵');
    await page.getByRole('button', { name: '加入' }).click();
    // Each reply remembered the cat again: forget every line of it.
    const forget = page.getByRole('button', { name: /^忘記：.*麻糬/ });
    for (let left = await forget.count(); left > 0; left -= 1) {
      await forget.first().click();
      await until(
        () => forget.count(),
        (count) => count === left - 1,
        { label: `${name}: one memory forgotten` }
      );
    }
    await until(
      () => readFile(memoryFile, 'utf8'),
      (text) => text.includes('喜歡拉麵') && !text.includes('麻糬'),
      { label: `${name}: memory edited` }
    );
    // 關於我 is shared and saved with her; the preview shows what she gets.
    await page.getByRole('textbox', { name: '關於我' }).fill('我叫阿新');
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    const summaryBox = page.getByRole('textbox', { name: '對話摘要' });
    await until(
      () => summaryBox.isEnabled(),
      (ready) => ready,
      { label: `${name}: summary ready` }
    );
    await summaryBox.fill('先前聊過貓');
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await until(
      () => page.getByRole('textbox', { name: '對話摘要' }).inputValue(),
      (text) => text === '先前聊過貓',
      { label: `${name}: summary kept` }
    );
    await page.getByText('她實際收到的內容').click();
    const told = page.locator('.companion-told pre');
    await told.getByText(/<about_user>\s+我叫阿新/).waitFor();
    assert.match(await told.innerText(), /喜歡拉麵/);
    assert.match(await told.innerText(), /<summary>\s+先前聊過貓/);
    // Reading the diary (COMP09) is off until allowed, and saved at once.
    const diarySwitch = page.getByRole('checkbox', {
      name: /讓伴侶看昨天和今天的日記/,
    });
    assert.equal(await diarySwitch.isChecked(), false);
    await diarySwitch.check();
    const consent = path.join(fixture.root, 'companion', 'consent.json');
    await until(
      () => readFile(consent, 'utf8').catch(() => ''),
      (text) => text.includes('"diary":true'),
      { label: `${name}: diary allowed` }
    );
    await diarySwitch.uncheck();
    await until(
      () => readFile(consent, 'utf8'),
      (text) => text.includes('"diary":false'),
      { label: `${name}: diary not allowed` }
    );
    await page.getByRole('button', { name: '取消' }).click();

    // COMP11b: a private TTS endpoint speaks, and a public URL is refused.
    const ttsAsked = [];
    const ttsFinished = [];
    const tts = createHttpServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        ttsAsked.push(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        const samples = 800;
        const wav = Buffer.alloc(44 + samples * 2);
        wav.write('RIFF', 0);
        wav.writeUInt32LE(36 + samples * 2, 4);
        wav.write('WAVE', 8);
        wav.write('fmt ', 12);
        wav.writeUInt32LE(16, 16);
        wav.writeUInt16LE(1, 20);
        wav.writeUInt16LE(1, 22);
        wav.writeUInt32LE(8000, 24);
        wav.writeUInt32LE(16000, 28);
        wav.writeUInt16LE(2, 32);
        wav.writeUInt16LE(16, 34);
        wav.write('data', 36);
        wav.writeUInt32LE(samples * 2, 40);
        // Slow enough that a queued next line can be asked before this returns.
        setTimeout(() => {
          if (req.destroyed || res.writableEnded) return;
          ttsFinished.push(Date.now());
          res.writeHead(200, { 'Content-Type': 'audio/wav' });
          res.end(wav);
        }, 700);
      });
    });
    await new Promise((resolve) => tts.listen(0, '127.0.0.1', resolve));
    const ttsPort = tts.address().port;
    try {
      const refused = await fetch(`${fixture.origin}/api/companion/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: 'https://example.com/tts',
          refAudio: '',
        }),
      });
      assert.equal(refused.status, 400);
      await thread.getByRole('button', { name: '編輯伴侶' }).click();
      const ttsUrl = page.getByRole('textbox', { name: '自訂語音網址' });
      await ttsUrl.waitFor();
      await until(
        () => ttsUrl.isEnabled(),
        (ready) => ready,
        { label: `${name}: custom TTS settings loaded` }
      );
      await ttsUrl.fill(`http://127.0.0.1:${ttsPort}/tts`);
      await page
        .getByRole('textbox', { name: '參考音檔路徑' })
        .fill('/voices/her.wav');
      await page.getByRole('button', { name: '儲存' }).click();
      await thread.getByRole('button', { name: '編輯伴侶' }).waitFor();
      await thread.getByRole('button', { name: '編輯伴侶' }).click();
      const reopenedTts = page.getByRole('textbox', { name: '自訂語音網址' });
      await until(
        () => reopenedTts.inputValue(),
        (value) => value === `http://127.0.0.1:${ttsPort}/tts`,
        { label: `${name}: custom TTS URL saved` }
      );
      await page.getByRole('button', { name: '試聽' }).click();
      await until(
        () => Promise.resolve(ttsAsked.length),
        (count) => count > 0,
        { label: `${name}: custom TTS spoke the preview` }
      );
      assert.equal(ttsAsked[0].text.includes('今天過得好嗎'), true);
      assert.equal(ttsAsked[0].ref_audio_path, '/voices/her.wav');
      await page.getByRole('button', { name: '取消' }).click();
      ttsAsked.splice(0);
      ttsFinished.splice(0);
      await thread.getByRole('button', { name: '打給若葉' }).click();
      const preloadCall = page.getByRole('region', { name: '和若葉通話中' });
      await preloadCall.getByRole('timer').waitFor();
      const unmute = preloadCall.getByRole('button', { name: '開啟聲音' });
      if (await unmute.count()) await unmute.click();
      await preloadCall
        .locator('[data-touch="head"]')
        .click({ position: { x: 60, y: 40 }, force: true });
      await until(
        () => Promise.resolve(ttsAsked.length),
        (count) => count >= 2,
        {
          label: `${name}: next custom line requested while the first is loading`,
        }
      );
      assert.equal(
        ttsFinished.length,
        0,
        'second line was asked before the first TTS reply returned'
      );
      await preloadCall.getByRole('button', { name: '掛斷' }).click();
      await thread.getByRole('button', { name: '編輯伴侶' }).click();
      await page.getByRole('textbox', { name: '自訂語音網址' }).fill('');
      await page.getByRole('textbox', { name: '參考音檔路徑' }).fill('');
      await page.getByRole('button', { name: '儲存' }).click();
    } finally {
      await new Promise((resolve) => tts.close(resolve));
    }

    // COMP36: quiet talk is off until the editor turns it on.
    const beforeQuiet = prompts.length;
    await thread.getByRole('button', { name: '打給若葉' }).click();
    const quietOff = page.getByRole('region', { name: '和若葉通話中' });
    await quietOff.getByRole('timer').waitFor();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.equal(
      prompts
        .slice(beforeQuiet)
        .some((body) => currentAsk(body).includes('一陣子沒說話')),
      false,
      `${name}: quiet talk stays off by default`
    );
    await quietOff.getByRole('button', { name: '掛斷' }).click();
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await page.getByRole('checkbox', { name: /通話安靜時她會先開口/ }).check();
    await page.getByLabel('安靜幾秒後開口').fill('1');
    await page.getByLabel('連續最多幾句').fill('1');
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '打給若葉' }).click();
    const quietOn = page.getByRole('region', { name: '和若葉通話中' });
    await quietOn.getByRole('timer').waitFor();
    const quietUnmute = quietOn.getByRole('button', { name: '開啟聲音' });
    if (await quietUnmute.count()) await quietUnmute.click();
    const beforeQuietOn = prompts.length;
    await page.evaluate(() => window.said.splice(0));
    // One short line: poll the SVG mouth, because it can close before a
    // locator wait notices data-shape.
    const sawQuietSvgShape = until(
      () =>
        page.evaluate(
          () =>
            document
              .querySelector('.companion-avatar [data-shape]')
              ?.getAttribute('data-shape') ?? ''
        ),
      (shape) => Boolean(shape),
      { label: `${name}: quiet talk shows a mouth shape` }
    );
    await until(
      () =>
        prompts
          .slice(beforeQuietOn)
          .some((body) => currentAsk(body).includes('一陣子沒說話')),
      Boolean,
      { label: `${name}: quiet talk starts after the delay` }
    );
    await quietOn.locator('.companion-line').getByText('你還在嗎？').waitFor();
    await sawQuietSvgShape;
    await quietOn.locator('.companion-avatar[data-intensity="0.7"]').waitFor();
    await quietOn.locator('.companion-avatar [data-action="tilt"]').waitFor();
    assert.doesNotMatch(await quietOn.innerText(), /動作|歪頭/);
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('你還在嗎？'),
      { label: `${name}: quiet talk still speaks` }
    );
    await page.evaluate(() => window.said.splice(0));
    await quietOn.getByRole('button', { name: '關閉聲音' }).click();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'mute after quiet talk stops her speaking'
    );
    await quietOn.getByRole('button', { name: '開啟聲音' }).click();
    const quietAsked = prompts.filter((body) =>
      currentAsk(body).includes('一陣子沒說話')
    ).length;
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.equal(
      prompts.filter((body) => currentAsk(body).includes('一陣子沒說話'))
        .length,
      quietAsked,
      `${name}: quiet talk stops at the consecutive limit`
    );
    await page.evaluate(() => window.said.splice(0));
    await until(
      () => quietOn.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after quiet-talk mute` }
    );
    const beforeQuietUnmutePat = prompts.length;
    await quietOn
      .locator('[data-touch="head"]')
      .click({ position: { x: 60, y: 40 }, force: true });
    await until(
      () =>
        prompts
          .slice(beforeQuietUnmutePat)
          .some((body) => currentAsk(body).includes('摸了摸你的頭')),
      Boolean,
      { label: `${name}: quiet-talk unmute pat is sent` }
    );
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('嘿嘿，好舒服。'),
      { label: `${name}: quiet-talk unmute still speaks` }
    );
    await until(
      () => quietOn.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after quiet-talk unmute` }
    );
    await page.evaluate(() => window.said.splice(0));
    const quietUnmuteTalk = quietOn.getByRole('button', { name: '按住說話' });
    await quietUnmuteTalk.dispatchEvent('pointerdown');
    await quietOn.locator('.companion-line').getByText('聆聽中…').waitFor();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'talking after quiet-talk unmute interrupts her'
    );
    await quietOn
      .getByRole('button', { name: '放開送出' })
      .dispatchEvent('pointerup');
    await until(
      () =>
        prompts
          .slice(beforeQuietUnmutePat)
          .some((body) => currentAsk(body).includes('我今天好累')),
      Boolean,
      { label: `${name}: spoken words after quiet-talk unmute are sent` }
    );
    await quietOn
      .locator('.companion-line')
      .getByText('聆聽中…')
      .waitFor({ state: 'detached' });
    await until(
      () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
      (said) => said.includes('麻糬好可愛！'),
      { label: `${name}: hold-to-talk after quiet-talk unmute still speaks` }
    );
    await until(
      () => quietOn.getByRole('button', { name: '按住說話' }).isEnabled(),
      Boolean,
      { label: `${name}: call ready after quiet-talk unmute talk` }
    );
    await page.evaluate(() => window.said.splice(0));
    await quietOn.getByRole('button', { name: '掛斷' }).click();
    assert.ok(
      (await page.evaluate(() => window.said)).includes('<cancel>'),
      'hang-up stops her speaking'
    );
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await page
      .getByRole('checkbox', { name: /通話安靜時她會先開口/ })
      .uncheck();
    await page.getByRole('button', { name: '儲存' }).click();

    // Her daily notification (COMP20), in the App: set in the editor; a tap
    // opens her thread and she starts.
    const app = await context.newPage();
    await app.addInitScript(() => {
      const asked = [];
      const native = {
        postMessage: async (message) => {
          asked.push(message);
          if (message.type === 'voices')
            return [{ id: 'tw', name: '測試（zh-TW，加強）' }];
          return message.type === 'checkIn' ? true : null;
        },
      };
      Object.assign(window, { asked, webkit: { messageHandlers: { native } } });
    });
    await app.goto(`${fixture.origin}/companion`);
    await app.getByRole('button', { name: '編輯伴侶' }).click();
    const voice = app.getByRole('combobox', { name: '聲音' });
    await voice.selectOption('tw');
    await app.getByRole('button', { name: '試聽' }).click();
    assert.equal(
      await app.evaluate(
        () => window.asked.find((m) => m.type === 'speak')?.voice
      ),
      'tw'
    );
    await app.getByRole('button', { name: '儲存' }).click();
    await app.getByRole('button', { name: '編輯伴侶' }).click();
    assert.equal(await voice.inputValue(), 'tw');
    assert.ok(
      await app.evaluate(() => window.asked.some((m) => m.type === 'speakStop'))
    );
    await app.getByRole('checkbox', { name: /每天傳通知/ }).check();
    await app.getByRole('textbox', { name: '通知時間' }).waitFor();
    const scheduled = await app.evaluate(() =>
      window.asked.filter((message) => message.type === 'checkIn')
    );
    assert.deepEqual(
      { ...scheduled.at(-1), body: undefined },
      {
        type: 'checkIn',
        enabled: true,
        title: '若葉',
        body: undefined,
        path: '/companion?checkin=wakaba',
        hour: 21,
        minute: 0,
      }
    );
    await app.goto(`${fixture.origin}/companion?checkin=wakaba`);
    await until(
      () => Promise.resolve(prompts.at(-1) ?? ''),
      (prompt) => prompt.includes('點開了你傳來的通知'),
      { label: `${name}: the check-in makes her start` }
    );
    await app
      .getByRole('region', { name: '和若葉的對話' })
      .locator('.companion-typing')
      .waitFor({ state: 'detached' });
    assert.doesNotMatch(app.url(), /checkin/);
    assert.doesNotMatch(
      await app.getByRole('region', { name: '和若葉的對話' }).innerText(),
      /點開了你傳來的通知/,
      'the thread shows only her reply'
    );
    await app.close();

    // A second companion from the chat list: own name, look and model.
    const other = `澪${name}`;
    await thread.getByRole('button', { name: '伴侶', exact: true }).click();
    const list = page.getByRole('region', { name: '伴侶', exact: true });
    // The list shows her newest message: hold-to-talk after quiet-talk unmute.
    await list.getByText('麻糬好可愛！').waitFor();
    await list.getByLabel('通話').waitFor();
    await list.getByRole('button', { name: '新伴侶' }).click();
    await page.getByRole('textbox', { name: '名字' }).fill(other);
    await page
      .getByRole('group', { name: '個性範本' })
      .getByRole('button', { name: '傲嬌' })
      .click();
    assert.match(
      await page.getByRole('textbox', { name: '角色設定' }).inputValue(),
      new RegExp(`「${other}」.*嘴上常嫌他麻煩`)
    );
    await page
      .getByRole('combobox', { name: '髮型' })
      .selectOption('twintails');
    const outfit = page.getByRole('combobox', { name: '服裝款式' });
    for (const style of ['hoodie', 'sailor']) {
      await outfit.selectOption(style);
      await page
        .locator(`.companion-editor-preview [data-outfit="${style}"]`)
        .waitFor();
    }
    const model = page.getByRole('combobox', { name: '模型' });
    await model.locator('option', { hasText: 'other-model' }).waitFor({
      state: 'attached',
    });
    await model.selectOption('other-model');
    await page.getByRole('button', { name: '儲存' }).click();
    const otherThread = page.getByRole('region', { name: `和${other}的對話` });
    // Nothing said today yet: suggestions to start with.
    await otherThread.getByRole('button', { name: '我們來玩二選一吧' }).click();
    await otherThread
      .locator('.companion-bubble[data-role="user"]')
      .getByText('我們來玩二選一吧')
      .waitFor();
    await otherThread.getByText('麻糬好可愛！').waitFor();
    assert.equal(JSON.parse(prompts.at(-1)).model, 'other-model');

    // 陪我專心一下 starts a timer; when it runs out she is told.
    await otherThread
      .getByRole('textbox', { name: '想說的話' })
      .fill('陪我專心一下');
    await otherThread.getByRole('textbox', { name: '想說的話' }).press('Enter');
    await otherThread
      .getByRole('timer', { name: '專心剩下的時間' })
      .getByText(/專心中 · 2[45]:/)
      .waitFor();
    // Shorten the timer to two seconds; it is read back after a reload.
    await page.evaluate(() => {
      const focus = JSON.parse(localStorage.getItem('companion-focus') ?? '{}');
      localStorage.setItem(
        'companion-focus',
        JSON.stringify({ ...focus, end: Date.now() + 2000 })
      );
    });
    await page.reload();
    await until(
      () => prompts.at(-1) ?? '',
      (body) => body.includes('25 分鐘到了'),
      { label: `${name}: told when the focus time is over` }
    );
    await otherThread.getByRole('timer').waitFor({ state: 'detached' });

    // Deleting a companion moves her folder to companion/.trash.
    await otherThread.getByRole('button', { name: '編輯伴侶' }).click();
    assert.equal(await outfit.inputValue(), 'sailor');
    await page.getByRole('button', { name: '刪除伴侶' }).click();
    await page.getByRole('button', { name: '確定刪除' }).click();
    await list.getByRole('button', { name: /若葉/ }).click();
    await thread.getByRole('heading', { name: '若葉' }).waitFor();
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
    // Built-in 3D and VRM load only in the preview or a call. Text stays
    // usable with a broken file, and headless engines without WebGL keep SVG.
    assert.equal(
      await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .some((r) => /avatar-(?:3d|vrm)-/.test(r.name))
      ),
      false
    );
    const webgl = await page.evaluate(() =>
      Boolean(document.createElement('canvas').getContext('webgl2'))
    );
    if (name === 'chromium') assert.ok(webgl, 'Chromium must exercise WebGL');
    const rendered = webgl
      ? '.companion-vrm[data-status="ready"] canvas'
      : '.companion-vrm[data-status="failed"] svg';

    // Built-in 3D works out of the box without any avatar.vrm file, mirrors
    // appearance edits live, and handles touch/expression/action/mouth on call.
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    const renderer = page.getByRole('combobox', { name: '角色類型' });
    await renderer.selectOption('3d');
    await page.locator(rendered).waitFor();
    if (webgl) {
      await page
        .getByRole('combobox', { name: '髮型' })
        .selectOption('ponytail');
      await page
        .getByRole('combobox', { name: '服裝款式' })
        .selectOption('hoodie');
      await page
        .getByRole('combobox', { name: '配件' })
        .selectOption('glasses');
      await page
        .locator(
          '.companion-editor-preview canvas[data-hair="ponytail"][data-outfit="hoodie"][data-accessory="glasses"]'
        )
        .waitFor();
    }
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '打給若葉' }).click();
    await call.locator(rendered).waitFor();
    if (webgl) {
      const unmute = call.getByRole('button', { name: '開啟聲音' });
      if (await unmute.count()) await unmute.click();
      await page.evaluate(() => {
        window.said.splice(0);
        // Software WebGL can need several frames to show the mouth.
        window.speechMs = 1200;
      });
      const before3dPat = prompts.length;
      const canvas = call.locator('canvas');
      const box = await canvas.boundingBox();
      assert.ok(box, 'built-in 3D canvas is on screen');
      const saw3dShape = until(
        () => canvas.evaluate((el) => el.dataset.shape ?? '').catch(() => ''),
        Boolean,
        { label: `${name}: built-in 3D head touch shows a mouth shape` }
      );
      await canvas.click({
        position: { x: box.width / 2, y: box.height * 0.17 },
      });
      await call
        .locator('.companion-line')
        .getByText('嘿嘿，好舒服。')
        .waitFor();
      await call.getByRole('img', { name: '角色，表情：happy' }).waitFor();
      await call.locator('canvas[data-intensity="1.0"]').waitFor();
      await call.locator('canvas[data-action="nod"]').waitFor();
      await saw3dShape;
      assert.ok(
        prompts
          .slice(before3dPat)
          .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        '3D pat reaches the model'
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.length === 2,
        { label: `${name}: built-in 3D call speaks both sentences` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '掛斷' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'built-in 3D hang-up stops speaking'
      );
      await page.evaluate(() => {
        window.speechMs = 400;
      });
    } else {
      await call.getByRole('button', { name: '掛斷' }).click();
    }

    const avatar = path.join(fixture.root, 'companion', 'wakaba', 'avatar.vrm');
    await writeFile(avatar, 'broken');
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await renderer.selectOption('vrm');
    await page.getByText(/無法顯示 3D 角色/).waitFor();
    await page
      .locator('.companion-editor-preview svg.companion-avatar')
      .waitFor();
    const vrmFile = testVrm();
    await page.getByLabel('更換 VRM 檔案').setInputFiles({
      name: 'mint.vrm',
      mimeType: 'application/octet-stream',
      buffer: vrmFile,
    });
    await until(
      () => readFile(avatar),
      (contents) => contents.equals(vrmFile),
      { label: `${name}: VRM uploaded to the companion folder` }
    );
    await page.locator(rendered).waitFor();
    await until(() => page.getByLabel('更換 VRM 檔案').isEnabled(), Boolean, {
      label: `${name}: VRM upload finished`,
    });
    await page.getByLabel('更換 VRM 檔案').setInputFiles({
      name: 'broken.vrm',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('broken'),
    });
    await page.getByText('角色檔案格式錯誤', { exact: true }).waitFor();
    assert.deepEqual(await readFile(avatar), vrmFile);
    await page.locator(rendered).waitFor();
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '打給若葉' }).click();
    await call.locator(rendered).waitFor();
    if (webgl) {
      const unmute = call.getByRole('button', { name: '開啟聲音' });
      if (await unmute.count()) await unmute.click();
      await page.evaluate(() => window.said.splice(0));
      const beforeVrmPat = prompts.length;
      const sawVrmShape = call
        .locator('canvas[data-shape]')
        .waitFor({ state: 'attached' });
      await call.locator('canvas').click({ position: { x: 100, y: 40 } });
      await call
        .locator('.companion-line')
        .getByText('嘿嘿，好舒服。')
        .waitFor();
      await call.getByRole('img', { name: '角色，表情：happy' }).waitFor();
      await call.locator('canvas[data-intensity="1.0"]').waitFor();
      await call.locator('canvas[data-action="nod"]').waitFor();
      await sawVrmShape;
      assert.ok(
        prompts
          .slice(beforeVrmPat)
          .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        'VRM pat reaches the model'
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.length === 2,
        { label: `${name}: VRM call still speaks both sentences` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '關閉聲音' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM mute stops her speaking'
      );
      await call.getByRole('button', { name: '開啟聲音' }).click();
      await page.evaluate(() => window.said.splice(0));
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after mute` }
      );
      const beforeVrmUnmutePat = prompts.length;
      await call.locator('canvas').click({ position: { x: 100, y: 40 } });
      await until(
        () =>
          prompts
            .slice(beforeVrmUnmutePat)
            .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        Boolean,
        { label: `${name}: VRM unmute pat is sent` }
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('嘿嘿，好舒服。'),
        { label: `${name}: VRM unmute still speaks` }
      );
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after unmute` }
      );
      const beforeVrmWave = prompts.length;
      await page.evaluate(() => window.said.splice(0));
      const canvas = call.locator('canvas');
      const box = await canvas.boundingBox();
      assert.ok(box, 'VRM canvas is on screen');
      // One short line: poll the canvas, because the open-mouth shape can
      // disappear before a locator wait notices it.
      const sawVrmFaceShape = until(
        () =>
          call
            .locator('canvas')
            .evaluate((el) => el.dataset.shape ?? '')
            .catch(() => ''),
        (shape) => Boolean(shape),
        { label: `${name}: VRM face touch shows a mouth shape` }
      );
      await canvas.click({
        position: { x: box.width / 2, y: box.height * 0.45 },
      });
      await until(
        () =>
          prompts
            .slice(beforeVrmWave)
            .some((body) => currentAsk(body).includes('戳了戳你的臉頰')),
        Boolean,
        { label: `${name}: VRM face touch is sent` }
      );
      await call.locator('.companion-line').getByText('臉頰好癢。').waitFor();
      await sawVrmFaceShape;
      await call.getByRole('img', { name: '角色，表情：happy' }).waitFor();
      await call.locator('canvas[data-intensity="0.7"]').waitFor();
      await call.locator('canvas[data-action="wave"]').waitFor();
      assert.doesNotMatch(await call.innerText(), /動作|揮手/);
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('臉頰好癢。'),
        { label: `${name}: VRM wave reply still speaks` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '關閉聲音' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM mute after face touch stops her speaking'
      );
      await call.getByRole('button', { name: '開啟聲音' }).click();
      await page.evaluate(() => window.said.splice(0));
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after face-touch mute` }
      );
      const beforeVrmFaceUnmutePat = prompts.length;
      await call.locator('canvas').click({ position: { x: 100, y: 40 } });
      await until(
        () =>
          prompts
            .slice(beforeVrmFaceUnmutePat)
            .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        Boolean,
        { label: `${name}: VRM face-touch unmute pat is sent` }
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('嘿嘿，好舒服。'),
        { label: `${name}: VRM face-touch unmute still speaks` }
      );
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after wave` }
      );
      await page.evaluate(() => window.said.splice(0));
      const vrmFaceUnmuteTalk = call.getByRole('button', { name: '按住說話' });
      await vrmFaceUnmuteTalk.dispatchEvent('pointerdown');
      await call.locator('.companion-line').getByText('聆聽中…').waitFor();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM talking after face-touch unmute interrupts her'
      );
      await call
        .getByRole('button', { name: '放開送出' })
        .dispatchEvent('pointerup');
      await until(
        () =>
          prompts
            .slice(beforeVrmFaceUnmutePat)
            .some((body) => currentAsk(body).includes('我今天好累')),
        Boolean,
        { label: `${name}: VRM spoken words after face-touch unmute are sent` }
      );
      await call
        .locator('.companion-line')
        .getByText('聆聽中…')
        .waitFor({ state: 'detached' });
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('麻糬好可愛！'),
        {
          label: `${name}: VRM hold-to-talk after face-touch unmute still speaks`,
        }
      );
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after face-touch unmute talk` }
      );
      const beforeVrmBody = prompts.length;
      await page.evaluate(() => window.said.splice(0));
      // One short line: poll the canvas, because the open-mouth shape can
      // disappear before a locator wait notices it.
      const sawVrmBodyShape = until(
        () =>
          call
            .locator('canvas')
            .evaluate((el) => el.dataset.shape ?? '')
            .catch(() => ''),
        (shape) => Boolean(shape),
        { label: `${name}: VRM body touch shows a mouth shape` }
      );
      const bodyBox = await canvas.boundingBox();
      assert.ok(bodyBox, 'VRM canvas is on screen for a body touch');
      await canvas.click({
        position: { x: bodyBox.width / 2, y: bodyBox.height * 0.75 },
      });
      await until(
        () =>
          prompts
            .slice(beforeVrmBody)
            .some((body) => currentAsk(body).includes('拍了拍你的肩膀')),
        Boolean,
        { label: `${name}: VRM body touch is sent` }
      );
      await call.locator('.companion-line').getByText('肩膀拍拍。').waitFor();
      await sawVrmBodyShape;
      await call.getByRole('img', { name: '角色，表情：shy' }).waitFor();
      await call.locator('canvas[data-intensity="0.7"]').waitFor();
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('肩膀拍拍。'),
        { label: `${name}: VRM body touch still speaks` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '關閉聲音' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM mute after body touch stops her speaking'
      );
      await call.getByRole('button', { name: '開啟聲音' }).click();
      await page.evaluate(() => window.said.splice(0));
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after body-touch mute` }
      );
      const beforeVrmBodyUnmutePat = prompts.length;
      await call.locator('canvas').click({ position: { x: 100, y: 40 } });
      await until(
        () =>
          prompts
            .slice(beforeVrmBodyUnmutePat)
            .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        Boolean,
        { label: `${name}: VRM body-touch unmute pat is sent` }
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('嘿嘿，好舒服。'),
        { label: `${name}: VRM body-touch unmute still speaks` }
      );
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after body-touch unmute` }
      );
      await page.evaluate(() => window.said.splice(0));
      const beforeVrmTalk = prompts.length;
      const vrmTalk = call.getByRole('button', { name: '按住說話' });
      await vrmTalk.dispatchEvent('pointerdown');
      await call.locator('.companion-line').getByText('聆聽中…').waitFor();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM talking interrupts her'
      );
      await call
        .getByRole('button', { name: '放開送出' })
        .dispatchEvent('pointerup');
      await until(
        () =>
          prompts
            .slice(beforeVrmTalk)
            .some((body) => currentAsk(body).includes('我今天好累')),
        Boolean,
        { label: `${name}: VRM spoken words are sent` }
      );
      await call
        .locator('.companion-line')
        .getByText('聆聽中…')
        .waitFor({ state: 'detached' });
      // One short line: poll the canvas, because the open-mouth shape can
      // disappear before a locator wait notices it.
      const sawVrmTalkShape = until(
        () =>
          call
            .locator('canvas')
            .evaluate((el) => el.dataset.shape ?? '')
            .catch(() => ''),
        (shape) => Boolean(shape),
        { label: `${name}: VRM hold-to-talk reply shows a mouth shape` }
      );
      await call.locator('.companion-line').getByText('麻糬好可愛！').waitFor();
      await sawVrmTalkShape;
      await call.getByRole('img', { name: '角色，表情：shy' }).waitFor();
      await call.locator('canvas[data-intensity="1.0"]').waitFor();
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('麻糬好可愛！'),
        { label: `${name}: VRM hold-to-talk reply still speaks` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '關閉聲音' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM mute after hold-to-talk stops her speaking'
      );
      await call.getByRole('button', { name: '開啟聲音' }).click();
      await page.evaluate(() => window.said.splice(0));
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after hold-to-talk mute` }
      );
      const beforeVrmTalkUnmutePat = prompts.length;
      await call.locator('canvas').click({ position: { x: 100, y: 40 } });
      await until(
        () =>
          prompts
            .slice(beforeVrmTalkUnmutePat)
            .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        Boolean,
        { label: `${name}: VRM unmute after hold-to-talk pat is sent` }
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('嘿嘿，好舒服。'),
        { label: `${name}: VRM unmute after hold-to-talk still speaks` }
      );
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after hold-to-talk unmute` }
      );
      await page.evaluate(() => window.said.splice(0));
      const vrmUnmuteTalk = call.getByRole('button', { name: '按住說話' });
      await vrmUnmuteTalk.dispatchEvent('pointerdown');
      await call.locator('.companion-line').getByText('聆聽中…').waitFor();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM talking after unmute interrupts her'
      );
      await call
        .getByRole('button', { name: '放開送出' })
        .dispatchEvent('pointerup');
      await until(
        () =>
          prompts
            .slice(beforeVrmTalkUnmutePat)
            .some((body) => currentAsk(body).includes('我今天好累')),
        Boolean,
        { label: `${name}: VRM spoken words after unmute are sent` }
      );
      await call
        .locator('.companion-line')
        .getByText('聆聽中…')
        .waitFor({ state: 'detached' });
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('麻糬好可愛！'),
        { label: `${name}: VRM hold-to-talk after unmute still speaks` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '掛斷' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM hang-up after unmute talk stops her speaking'
      );
      await thread.getByRole('button', { name: '編輯伴侶' }).click();
      await page
        .getByRole('checkbox', { name: /通話安靜時她會先開口/ })
        .check();
      await page.getByLabel('安靜幾秒後開口').fill('1');
      await page.getByLabel('連續最多幾句').fill('1');
      await page.getByRole('button', { name: '儲存' }).click();
      await thread.getByRole('button', { name: '打給若葉' }).click();
      // Unmute and start watching before the canvas is ready: quiet talk
      // can begin after 1s, and a muted line never reaches speech.
      await call
        .getByRole('button', { name: '關閉聲音' })
        .or(call.getByRole('button', { name: '開啟聲音' }))
        .waitFor();
      if (await call.getByRole('button', { name: '開啟聲音' }).count())
        await call.getByRole('button', { name: '開啟聲音' }).click();
      const beforeVrmQuiet = prompts.length;
      await page.evaluate(() => window.said.splice(0));
      // One short line: poll the canvas, because the open-mouth shape can
      // disappear before a locator wait notices it.
      const sawQuietShape = until(
        () =>
          call
            .locator('canvas')
            .evaluate((el) => el.dataset.shape ?? '')
            .catch(() => ''),
        (shape) => Boolean(shape),
        { label: `${name}: VRM quiet talk shows a mouth shape` }
      );
      await call.locator(rendered).waitFor();
      await until(
        () =>
          prompts
            .slice(beforeVrmQuiet)
            .some((body) => currentAsk(body).includes('一陣子沒說話')),
        Boolean,
        { label: `${name}: VRM quiet talk starts after the delay` }
      );
      await call.locator('.companion-line').getByText('你還在嗎？').waitFor();
      await sawQuietShape;
      await call.locator('canvas[data-intensity="0.7"]').waitFor();
      await call.locator('canvas[data-action="tilt"]').waitFor();
      assert.doesNotMatch(await call.innerText(), /動作|歪頭/);
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('你還在嗎？'),
        { label: `${name}: VRM quiet talk still speaks` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '關閉聲音' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM mute after quiet talk stops her speaking'
      );
      await call.getByRole('button', { name: '開啟聲音' }).click();
      await page.evaluate(() => window.said.splice(0));
      await until(
        () => call.getByRole('button', { name: '按住說話' }).isEnabled(),
        Boolean,
        { label: `${name}: VRM call ready after quiet-talk mute` }
      );
      const beforeVrmQuietUnmutePat = prompts.length;
      await call.locator('canvas').click({ position: { x: 100, y: 40 } });
      await until(
        () =>
          prompts
            .slice(beforeVrmQuietUnmutePat)
            .some((body) => currentAsk(body).includes('摸了摸你的頭')),
        Boolean,
        { label: `${name}: VRM quiet-talk unmute pat is sent` }
      );
      await until(
        () => page.evaluate(() => window.said.filter((s) => s !== '<cancel>')),
        (said) => said.includes('嘿嘿，好舒服。'),
        { label: `${name}: VRM quiet-talk unmute still speaks` }
      );
      await page.evaluate(() => window.said.splice(0));
      await call.getByRole('button', { name: '掛斷' }).click();
      assert.ok(
        (await page.evaluate(() => window.said)).includes('<cancel>'),
        'VRM hang-up stops her speaking'
      );
      await thread.getByRole('button', { name: '編輯伴侶' }).click();
      await page
        .getByRole('checkbox', { name: /通話安靜時她會先開口/ })
        .uncheck();
      await page.getByRole('button', { name: '儲存' }).click();
    } else {
      await call.getByRole('button', { name: '掛斷' }).click();
    }
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await page.getByRole('button', { name: '移除 VRM 檔案' }).click();
    await page.getByLabel('上傳 VRM 檔案').waitFor();
    await page.getByText(/無法顯示 3D 角色/).waitFor();
    await assert.rejects(readFile(avatar), { code: 'ENOENT' });
    const avatarTrash = path.join(fixture.root, 'companion', '.trash');
    const archived = await Promise.all(
      (await readdir(avatarTrash))
        .filter((file) => file.endsWith('.vrm'))
        .map((file) => readFile(path.join(avatarTrash, file)))
    );
    assert.ok(
      archived.some((bytes) => bytes.equals(vrmFile)),
      'removed VRM is recoverable'
    );
    assert.ok(
      archived.some((bytes) => bytes.toString() === 'broken'),
      'replaced VRM is recoverable'
    );
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '打給若葉' }).click();
    await call.locator('.companion-vrm[data-status="failed"] svg').waitFor();
    await call.getByRole('button', { name: '掛斷' }).click();
    await thread.getByRole('button', { name: '編輯伴侶' }).click();
    await renderer.selectOption('svg');
    await page.getByRole('button', { name: '儲存' }).click();
    await thread.getByRole('button', { name: '編輯伴侶' }).waitFor();
    assert.deepEqual(errors, [], `${name}: page errors`);
    await browser.close();
    console.log(`${name}: companion passed`);
  }
} finally {
  provider.close();
  await fixture.close();
}
