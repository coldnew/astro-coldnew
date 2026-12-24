import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-ai-status-'));
let harness, browser;
let requests = 0;
let upstreamStatus = 200;
const provider = createServer(async (req, res) => {
  for await (const _chunk of req);
  requests++;
  if (upstreamStatus !== 200) {
    res.writeHead(upstreamStatus);
    res.end('private provider detail');
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  res.end(
    JSON.stringify({
      choices: [{ message: { content: 'OK' }, finish_reason: 'stop' }],
    })
  );
});
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const providerUrl = `http://127.0.0.1:${provider.address().port}/v1/chat/completions`;
  harness = await createNotesHarness({ root });
  const { origin } = harness;
  const api = async (route, body) => {
    const res = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(res.ok, await res.clone().text());
    return res.json();
  };
  const saveSettings = async (patch) => {
    const current = await api('settings');
    return api('settings', { ...current, ...patch });
  };
  await api('page', {
    path: 'status.mdx',
    frontmatter: { title: 'AI status', workspaceId: 'personal' },
    markdown: 'Private body for status checks.\n',
  });

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    upstreamStatus = 200;
    requests = 0;
    // Official endpoint without a key: never ready, never contacts anything.
    await saveSettings({
      enabled: true,
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: `gpt-test-${engine.name()}`,
      clearApiKey: true,
    });
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const notice = page.locator('.cms-ai-drawer .cms-chat-notice');
    const panelButton = page.getByRole('button', { name: '✦ AI', exact: true });
    const openPanel = async () => {
      await panelButton.click();
      await page.locator('.cms-ai-drawer').waitFor();
    };
    const closePanel = async () => {
      await page
        .getByRole('button', { name: '關閉 AI 面板', exact: true })
        .click();
    };
    await page.goto(`${origin}/app?workspace=personal&path=status.mdx`);
    await openPanel();
    await notice.getByText(/缺少 API 金鑰/).waitFor();
    // Inline AI reports the same problem and links to the settings.
    await page.locator('[data-slate-string]').first().click();
    await page.keyboard.press(
      `${process.platform === 'darwin' ? 'Meta' : 'Control'}+j`
    );
    const prompt = page.getByRole('combobox', { name: '詢問 AI' });
    await prompt.waitFor();
    await prompt.fill('幫我整理重點');
    await prompt.press('Enter');
    await page
      .locator('.cms-inline-ai-error')
      .getByRole('button', { name: '開啟 AI 設定' })
      .click();
    // Back from settings, the instruction is still typed in.
    await page.locator('.notes-settings-dialog').waitFor();
    await page.getByRole('button', { name: '關閉設定', exact: true }).click();
    assert.equal(await prompt.inputValue(), '幫我整理重點');
    await prompt.press('Escape');
    assert.equal(requests, 0);

    // Local service without a key is usable but untested.
    await closePanel();
    await saveSettings({ endpoint: providerUrl });
    await openPanel();
    // Usable but untested: the panel stays quiet (settings show 尚未測試).
    await page
      .locator('.cms-ai-drawer')
      .getByRole('textbox', { name: '詢問 AI' })
      .waitFor();
    await delay(300);
    assert.equal(await notice.count(), 0);

    // A real authentication failure is classified and shown.
    upstreamStatus = 401;
    const composer = page
      .locator('.cms-ai-drawer')
      .getByRole('textbox', { name: '詢問 AI' });
    await composer.fill('整理');
    await composer.press('Enter');
    await page
      .getByText(/拒絕認證（HTTP 401）/)
      .first()
      .waitFor();
    assert(!(await page.content()).includes('private provider detail'));
    await closePanel();
    await openPanel();
    await notice.getByText(/認證失敗/).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await notice.isVisible());
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/ai-status-${engine.name()}-390.png`,
    });
    await page.setViewportSize({ width: 1440, height: 1000 });

    // Settings show the same result; a successful test makes it usable.
    await notice.getByRole('button', { name: /AI 設定/ }).click();
    const dialog = page.getByRole('dialog', { name: 'AI' });
    await dialog.waitFor();
    const settingsStatus = dialog.locator('.notes-ai-connection');
    await settingsStatus.getByText('認證失敗').waitFor();
    await dialog.getByText(/本機／內網 Gateway 通常可留白/).waitFor();
    upstreamStatus = 200;
    await page
      .getByRole('button', { name: '測試已儲存的連線', exact: true })
      .click();
    await settingsStatus.getByText('可使用').waitFor();
    assert.equal(await settingsStatus.getAttribute('data-tone'), 'ok');
    await page.screenshot({
      path: `agent-screenshots/ai-status-settings-${engine.name()}.png`,
    });
    // Saved elsewhere meanwhile: the draft survives, and either side can win.
    await dialog.getByText('進階設定（系統指令、編輯權限與逾時）').click();
    const instruction = dialog.getByRole('textbox', { name: '助手指令' });
    await instruction.fill('我的指令');
    await saveSettings({ systemPrompt: '別處的指令' });
    await dialog.getByRole('button', { name: '儲存設定', exact: true }).click();
    const conflict = dialog.locator('.notes-settings-conflict');
    await conflict.getByText(/伺服器上的版本不同：助手指令/).waitFor();
    assert.equal(await instruction.inputValue(), '我的指令');
    await conflict.getByRole('button', { name: '保留我的修改' }).click();
    await dialog.getByRole('button', { name: '儲存設定', exact: true }).click();
    await dialog.getByText('設定已儲存').waitFor();
    assert.equal((await api('settings')).systemPrompt, '我的指令');
    await instruction.fill('又一次');
    await saveSettings({ systemPrompt: '別處第二次' });
    await dialog.getByRole('button', { name: '儲存設定', exact: true }).click();
    await conflict.getByRole('button', { name: '改用最新設定' }).click();
    assert.equal(await instruction.inputValue(), '別處第二次');
    assert.equal((await api('settings')).systemPrompt, '別處第二次');
    await page.getByRole('button', { name: '關閉設定', exact: true }).click();
    if (await page.locator('.cms-ai-drawer').count()) await closePanel();
    await openPanel();
    await page
      .locator('.cms-ai-drawer')
      .getByRole('textbox', { name: '詢問 AI' })
      .waitFor();
    await delay(300);
    assert.equal(await notice.count(), 0, 'working service shows no warning');
    // Changing settings invalidates the previous success.
    await saveSettings({ model: 'gpt-test-changed' });
    assert.equal((await api('settings')).check, null);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${engine.name()}: missing official key, keyless local service, classified 401, settings status and successful retest passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/ai-status-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  provider.closeAllConnections();
  await new Promise((resolve) => provider.close(resolve));
  await rm(root, { recursive: true, force: true });
}
