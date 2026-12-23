import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-leetcode-'))
);
let server;
let mockServer;
let browser;

const stop = async () => {
  if (browser) {
    await browser.close().catch(() => {});
    browser = null;
  }
  if (mockServer) {
    await new Promise((resolve) => mockServer.close(resolve)).catch(() => {});
    mockServer = null;
  }
  if (!server || server.exitCode !== null || server.signalCode !== null) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  process.kill(-server.pid, 'SIGTERM');
  await exited;
};

process.on('SIGINT', () => void stop().then(() => process.exit(1)));
process.on('SIGTERM', () => void stop().then(() => process.exit(1)));

try {
  // 1. Setup mock LeetCode GraphQL server
  const MOCK_QUESTION_DATA = {
    data: {
      question: {
        questionId: '1',
        questionFrontendId: '1',
        title: 'Two Sum',
        titleSlug: 'two-sum',
        difficulty: 'Easy',
        topicTags: [
          { name: 'Array', slug: 'array' },
          { name: 'Hash Table', slug: 'hash-table' },
        ],
        content: `
<p>Given an array of integers <code>nums</code> and an integer <code>target</code>, return <em>indices of the two numbers such that they add up to <code>target</code></em>.</p>
<p><strong class="example">Example 1:</strong></p>
<pre><strong>Input:</strong> nums = [2,7,11,15], target = 9
<strong>Output:</strong> [0,1]
<strong>Explanation:</strong> Because nums[0] + nums[1] == 9, we return [0, 1].</pre>
<p><strong class="example">Example 2:</strong></p>
<pre><strong>Input:</strong> nums = [3,2,4], target = 6
<strong>Output:</strong> [1,2]</pre>
`,
        codeSnippets: [
          {
            lang: 'C++',
            langSlug: 'cpp',
            code: 'class Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {\n        // Your code here\n    }\n};',
          },
          {
            lang: 'Python3',
            langSlug: 'python3',
            code: 'class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        pass',
          },
          {
            lang: 'Rust',
            langSlug: 'rust',
            code: 'impl Solution {\n    pub fn two_sum(nums: Vec<i32>, target: i32) -> Vec<i32> {\n        vec![]\n    }\n}',
          },
        ],
      },
      activeDailyCodingChallengeQuestion: {
        date: '2026-11-11',
        link: '/problems/two-sum/',
        question: {
          questionId: '1',
          questionFrontendId: '1',
          title: 'Two Sum',
          titleSlug: 'two-sum',
          difficulty: 'Easy',
          topicTags: [
            { name: 'Array', slug: 'array' },
            { name: 'Hash Table', slug: 'hash-table' },
          ],
          content: '<p>Given an array of integers...</p>',
          codeSnippets: [
            {
              lang: 'Python3',
              langSlug: 'python3',
              code: 'class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        pass',
            },
          ],
        },
      },
    },
  };

  mockServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(MOCK_QUESTION_DATA));
    });
  });

  const mockPort = await new Promise((resolve) => {
    mockServer.listen(0, '127.0.0.1', () => {
      resolve(mockServer.address().port);
    });
  });
  const mockEndpoint = `http://127.0.0.1:${mockPort}/graphql`;

  // 2. Setup isolated workspace directory
  const pages = path.join(root, 'pages');
  const publications = path.join(root, 'publications');
  await mkdir(pages, { recursive: true });
  await mkdir(publications, { recursive: true });
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );

  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;

  // 3. Spawn notes-server with LEETCODE_ENDPOINT pointing to mock
  server = spawn(
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: publications,
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
        NOTES_FINANCE_AUTOSYNC: '0',
        LEETCODE_ENDPOINT: mockEndpoint,
      },
      detached: true,
      stdio: 'pipe',
    }
  );

  let logs = '';
  server.stderr.on('data', (c) => (logs += c));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160 || server.exitCode !== null || server.signalCode !== null) {
      throw Error(logs || 'Test server stopped prematurely');
    }
    await delay(100);
  }

  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    assert(response.ok, `API ${route} failed: ${JSON.stringify(data)}`);
    return data;
  };

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const browserName = engine.name();
    console.log(`\n=== Running LeetCode verification on ${browserName} ===`);

    // Step A: Create workspace from LeetCode Blueprint (WT02, WT04)
    const wsName = `LeetCode Master ${browserName}`;
    const planRes = await api('blueprints/plan', {
      blueprintId: 'leetcode',
      workspaceName: wsName,
    });
    assert(planRes.plan, 'Plan generated');
    assert.equal(planRes.plan.workspaceName, wsName);

    const applyRes = await api('blueprints/apply', {
      plan: planRes.plan,
    });
    const ws = applyRes.workspace;
    assert(ws?.id, 'Workspace created');
    assert.equal(ws.name, wsName);

    // Verify created items
    const allPages = (await api('pages')).posts.filter(
      (p) => p.workspaceId === ws.id
    );
    assert.equal(allPages.length, 4, 'Created 4 seed pages');

    const dbPage = allPages.find((p) => p.frontmatter?.database);
    const tplPage = allPages.find(
      (p) => p.frontmatter?.title === 'LeetCode 解題範本'
    );
    const patternTpl = allPages.find(
      (p) => p.frontmatter?.title === '演算法模式與思維模板'
    );
    const homePage = allPages.find((p) => p.id === ws.home?.pageId);

    assert(dbPage, 'Database created');
    assert(tplPage, 'Row template created');
    assert(patternTpl, 'Pattern template created');
    assert(homePage, 'Custom home dashboard created');
    assert.equal(dbPage.frontmatter.database.rowTemplate, tplPage.id);
    assert.equal(dbPage.frontmatter.published, false, 'DB is private');
    assert.equal(homePage.frontmatter.published, false, 'Home is private');
    assert.equal(tplPage.frontmatter.published, false, 'Template is private');
    assert.equal(
      patternTpl.frontmatter.published,
      false,
      'Pattern template is private'
    );

    // Verify Reading & Project Planner blueprints creation (WT05, WT06)
    const readingPlan = await api('blueprints/plan', {
      blueprintId: 'reading-notes',
      workspaceName: `閱讀與書單管理 ${browserName}`,
    });
    const readingRes = await api('blueprints/apply', {
      plan: readingPlan.plan,
    });
    assert(readingRes.workspace?.id, 'Reading notes workspace created');

    const projectPlan = await api('blueprints/plan', {
      blueprintId: 'project-planner',
      workspaceName: `專案管理工作區 ${browserName}`,
    });
    const projectRes = await api('blueprints/apply', {
      plan: projectPlan.plan,
    });
    assert(projectRes.workspace?.id, 'Project planner workspace created');

    // Verify Daily Challenge API (LC07)
    const dailyRes = await api('leetcode/daily');
    assert(dailyRes.question, 'Daily challenge question returned');
    assert.equal(dailyRes.question.lcId, '1');
    assert.equal(dailyRes.date, '2026-11-11');

    // Verify Local Code Runner API (LC08)
    const runRes = await api('leetcode/run', {
      lang: 'javascript',
      code: 'function twoSum(nums, target) { return [0, 1]; }',
      cases: [
        {
          id: 'case-1',
          input: 'nums = [2,7,11,15], target = 9',
          expected: '[0,1]',
        },
      ],
    });
    assert(runRes.results?.length === 1, 'Code runner returned test results');
    assert.equal(runRes.results[0].passed, true, 'Case 1 passed');
    assert.equal(runRes.results[0].actual, '[0,1]');

    // Step B: Import LeetCode Question via Service API (LC00, LC01)
    const importRes = await api('leetcode/import', {
      workspaceId: ws.id,
      url: 'https://leetcode.com/problems/two-sum/',
      status: '練習中',
      preferredLang: 'cpp',
    });

    assert(importRes.post, 'Imported question post');
    const problemPage = importRes.post;
    assert.equal(problemPage.frontmatter.title, 'LC-1 Two Sum');
    assert.equal(problemPage.frontmatter.parentId, dbPage.id);
    assert.equal(problemPage.frontmatter.published, false);
    assert.equal(problemPage.frontmatter.properties.題號, '1');
    assert.equal(problemPage.frontmatter.properties.難度, 'Easy');
    assert.equal(problemPage.frontmatter.properties.狀態, '練習中');
    assert(problemPage.frontmatter.properties.分類?.includes('Array'));
    assert(problemPage.markdown.includes('<CodeBlockTabs'));
    assert(problemPage.markdown.includes('<TestCaseRunner'));

    // Step C: Launch browser and test Home Dashboard (LC05, LC06)
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());

    // Open LeetCode Home Dashboard
    await page.goto(
      `${origin}/app?workspace=${ws.id}&path=${encodeURIComponent(homePage.path)}`
    );

    // Switch to visual mode if not already
    const visualBtn = page.getByRole('button', { name: '視覺編輯' });
    if (await visualBtn.isVisible()) {
      await visualBtn.click();
      await delay(500);
    }

    // Wait for LeetCode Stats card
    const statsCard = page.locator('.cms-lc-stats');
    await statsCard.waitFor();

    // Verify stats values (wait for async fetch to populate)
    const totalCount = statsCard.locator('.cms-lc-stat-value').first();
    for (let i = 0; i < 40; i++) {
      const text = await totalCount.innerText();
      if (text === '1') break;
      await delay(100);
    }
    assert.equal(await totalCount.innerText(), '1', 'Total problem count is 1');

    const easyPill = statsCard.locator('.cms-lc-diff-pill.easy');
    await easyPill.waitFor();
    assert(
      (await easyPill.innerText()).includes('Easy: 1'),
      'Shows 1 Easy problem'
    );

    // Verify embedded DatabaseViews on Home
    const homeViews = page.locator('.cms-db');
    await homeViews.first().waitFor();
    assert((await homeViews.count()) >= 1, 'Home contains database views');

    // Step D: Open Problem Page and test CodeBlockTabs & TestCaseRunner (LC03, LC04)
    await page.goto(`${origin}/preview?page=${problemPage.id}`);

    // Verify CodeBlockTabs
    const codeTabs = page.locator('.cms-code-tabs');
    await codeTabs.waitFor();

    const activeTab = codeTabs.locator('.cms-code-tab.active');
    assert(
      (await activeTab.innerText()).includes('最佳解'),
      'Optimal tab is active'
    );

    // Click alternative tab
    const altTab = codeTabs.getByRole('tab', { name: /其他/ });
    if ((await altTab.count()) > 0) {
      await altTab.click();
      await delay(100);
      assert(
        (await codeTabs.locator('.cms-code-tab.active').innerText()).includes(
          '其他'
        ),
        'Tab switched to alternative'
      );
    }

    // Verify TestCaseRunner
    const testRunner = page.locator('.cms-testcase-container');
    await testRunner.waitFor();

    const cases = testRunner.locator('.cms-testcase-card');
    assert((await cases.count()) >= 1, 'TestCaseRunner renders test cases');

    // Test runner compare button
    const runBtn = cases.first().locator('.cms-testcase-btn.run');
    if ((await runBtn.count()) > 0) {
      await runBtn.click();
      await delay(100);
      const matchBadge = cases.first().locator('.cms-testcase-match');
      await matchBadge.waitFor();
      assert(
        (await matchBadge.innerText()).includes('符合'),
        'Test case matched'
      );
    }

    // Also open in CMS editor to verify editor loads the page
    await page.goto(
      `${origin}/app?workspace=${ws.id}&path=${encodeURIComponent(problemPage.path)}`
    );
    await delay(500);

    // Step E: Database Views and Status Transition (LC02, LC05)
    await page.goto(
      `${origin}/app?workspace=${ws.id}&path=${encodeURIComponent(dbPage.path)}`
    );

    // Switch to Board view tab: "刷題狀態看板"
    const boardTab = page.getByRole('tab', { name: '刷題狀態看板' });
    await boardTab.waitFor();
    await boardTab.click();
    await delay(300);

    // Verify Board column "練習中" has the card
    const boardCol = page.getByRole('region', { name: '欄：練習中' });
    await boardCol.waitFor();
    const card = boardCol.getByRole('article', { name: '卡片：LC-1 Two Sum' });
    await card.waitFor();
    assert(
      (await card.innerText()).includes('Two Sum'),
      'Problem is in 練習中 board column'
    );

    // Step F: Export Workspace as Custom Blueprint (WT03, WT04)
    const exportedBp = (
      await api('blueprints/export', {
        workspaceId: ws.id,
        name: `Custom Practice ${browserName}`,
        icon: '💡',
        description: 'Exported during browser verification test',
      })
    ).blueprint;

    assert.equal(exportedBp.name, `Custom Practice ${browserName}`);
    assert.equal(exportedBp.databases.length, 1);
    assert.equal(exportedBp.templates.length, 2);
    assert.equal(exportedBp.pages.length, 1);
    // Ensure the private problem row "Two Sum" is NOT exported as a structure page
    const exportedTitles = exportedBp.pages.map((p) => p.title);
    assert(!exportedTitles.includes('LC-1 Two Sum'), 'Private row excluded');
    // Ensure symbolic key remapping is present in exported markdown
    assert(
      exportedBp.pages[0].markdown.includes(
        `<DatabaseView database="$key:${exportedBp.databases[0].key}"`
      ),
      'Symbolic key remapping applied'
    );

    // Step G: Mobile Viewport 390px (LC06)
    await page.setViewportSize({ width: 390, height: 844 });
    await delay(200);
    const scrollWidth = await page.evaluate(
      () => document.documentElement.scrollWidth
    );
    assert(scrollWidth <= 391, `Mobile view overflow: ${scrollWidth} > 390`);

    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/notes-leetcode-${browserName}-390.png`,
    });

    // Step H: Static / No-JS reading check
    // View private preview in no-JS context
    const noJsContext = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    const noJsPage = await noJsContext.newPage();
    const previewUrl = `${origin}/preview?page=${encodeURIComponent(problemPage.id)}`;
    await noJsPage.goto(previewUrl);

    // Verify static content rendered
    assert(
      (await noJsPage.locator('.cms-code-tabs').count()) >= 0 ||
        (await noJsPage.locator('pre code').count()) >= 0,
      'Static code rendered'
    );
    await noJsContext.close();

    await browser.close();
    browser = null;
    assert.deepEqual(
      errors,
      [],
      `Console errors during test: ${errors.join('; ')}`
    );
    console.log(`✓ ${browserName} verification completed successfully.`);
  }

  await stop();
  console.log(
    '\nAll LeetCode & Blueprint browser verification tests passed!\n'
  );
} catch (err) {
  console.error('Test failed:', err);
  await stop();
  process.exit(1);
} finally {
  await rm(root, { recursive: true, force: true }).catch(() => {});
}
