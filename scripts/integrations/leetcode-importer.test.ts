import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContentStore } from '../content/content-store.mjs';
import {
  createBlueprintService,
  LEETCODE_BLUEPRINT,
} from '../workspace/workspace-blueprints.mjs';
import { createWorkspaceRegistry } from '../workspace/workspace-registry.mjs';
import { createLeetCodeImporter } from './leetcode-importer.mjs';

describe('createLeetCodeImporter', () => {
  let root: string;
  let store: ReturnType<typeof createContentStore>;
  let registry: ReturnType<typeof createWorkspaceRegistry>;
  let wsId: string;
  let mockLeetCode: { fetchQuestion: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    root = await realpath(
      await mkdtemp(path.join(tmpdir(), 'lc-import-test-'))
    );
    const pagesDir = path.join(root, 'pages');
    await mkdir(pagesDir, { recursive: true });
    store = createContentStore(pagesDir, { workspaceLayout: false });
    registry = createWorkspaceRegistry(root);

    // Initialize a LeetCode workspace using the blueprint engine
    const bpService = createBlueprintService({
      store,
      workspaceRegistry: registry,
    });
    const plan = bpService.plan({
      blueprint: LEETCODE_BLUEPRINT,
      workspaceName: 'LeetCode Practice',
    });
    const { workspace } = await bpService.apply(plan);
    wsId = workspace.id;

    mockLeetCode = {
      fetchQuestion: vi.fn().mockResolvedValue({
        lcId: '1',
        title: 'Two Sum',
        titleSlug: 'two-sum',
        difficulty: 'Easy',
        tags: ['Array', 'Hash Table'],
        markdown:
          'Given an array of integers `nums` and an integer `target`...\n\n**Example 1:**\n\nInput: nums = [2,7,11,15], target = 9\nOutput: [0,1]\n',
        codeSnippets: [
          {
            lang: 'C++',
            langSlug: 'cpp',
            code: 'class Solution {\npublic:\n    vector<int> twoSum() {}\n};',
          },
          {
            lang: 'Python3',
            langSlug: 'python3',
            code: 'class Solution:\n    def twoSum(self): pass',
          },
        ],
        url: 'https://leetcode.com/problems/two-sum/',
      }),
    };
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true }).catch(() => {});
  });

  it('imports a problem into the problem database using blueprint rowTemplate', async () => {
    const fixedDate = new Date('2026-11-11T12:00:00.000Z');
    const importer = createLeetCodeImporter({
      store,
      leetcode: mockLeetCode as never,
      now: () => fixedDate,
    });

    const result = await importer.importQuestion({
      workspaceId: wsId,
      url: 'https://leetcode.com/problems/two-sum/',
      status: '練習中',
      preferredLang: 'C++',
    });

    expect(result.alreadyExisted).toBe(false);
    expect(result.post.frontmatter.title).toBe('LC-1 Two Sum');
    expect(result.post.frontmatter.workspaceId).toBe(wsId);
    expect(result.post.frontmatter.published).toBe(false);

    // Check properties
    const props = result.post.frontmatter.properties;
    expect(props.題號).toBe('1');
    expect(props.難度).toBe('Easy');
    expect(props.狀態).toBe('練習中');
    expect(props.分類).toEqual(['Array', 'Hash Table']);
    expect(props.網址).toBe('https://leetcode.com/problems/two-sum/');
    expect(props.上次練習).toBe('2026-11-11');
    expect(props.下次複習).toBe('2026-11-12');

    // Check markdown
    expect(result.post.markdown).toContain(
      'Given an array of integers `nums` and an integer `target`...'
    );
    expect(result.post.markdown).toContain(
      '<CodeBlockTabs defaultValue="optimal">'
    );
    expect(result.post.markdown).toContain('vector<int> twoSum()');
    expect(result.post.markdown).toContain('def twoSum(self): pass');
    expect(result.post.markdown).toContain('<TestCaseRunner data=');
    expect(result.post.markdown).toContain('nums = [2,7,11,15], target = 9');

    // Verify it is a child of the problems database
    expect(result.post.frontmatter.parentId).toBe(result.targetDatabase.id);
  });

  it('detects already existing question and prevents duplicate row creation', async () => {
    const importer = createLeetCodeImporter({
      store,
      leetcode: mockLeetCode as never,
    });

    const first = await importer.importQuestion({
      workspaceId: wsId,
      url: 'two-sum',
    });
    expect(first.alreadyExisted).toBe(false);

    const second = await importer.importQuestion({
      workspaceId: wsId,
      url: 'two-sum',
    });
    expect(second.alreadyExisted).toBe(true);
    expect(second.post.id).toBe(first.post.id);
  });

  it('rejects import if no problem database exists in workspace', async () => {
    // Create an empty workspace without database
    const emptyWs = await registry.create('Empty WS');
    const importer = createLeetCodeImporter({
      store,
      leetcode: mockLeetCode as never,
    });

    await expect(
      importer.importQuestion({
        workspaceId: emptyWs.id,
        url: 'two-sum',
      })
    ).rejects.toMatchObject({
      status: 404,
      message:
        '在此工作區中找不到題庫資料庫，請先套用 LeetCode 藍圖或建立資料庫',
    });
  });
});
