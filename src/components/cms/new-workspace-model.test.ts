import { describe, expect, it } from 'vitest';
import {
  BLANK_BLUEPRINT,
  KNOWLEDGE_BASE_BLUEPRINT,
  LEETCODE_BLUEPRINT,
  PROJECT_PLANNER_BLUEPRINT,
  READING_BLUEPRINT,
} from '../../lib/workspace-blueprints';
import {
  summarizeBlueprint,
  validateWorkspaceName,
} from './new-workspace-model';

describe('summarizeBlueprint', () => {
  it('summarizes blank blueprint', () => {
    const summary = summarizeBlueprint(BLANK_BLUEPRINT);
    expect(summary.name).toBe('空白工作區');
    expect(summary.databasesCount).toBe(0);
    expect(summary.templatesCount).toBe(0);
    expect(summary.pagesCount).toBe(0);
  });

  it('summarizes LeetCode blueprint with database views and templates', () => {
    const summary = summarizeBlueprint(LEETCODE_BLUEPRINT);
    expect(summary.name).toBe('LeetCode 刷題與複習');
    expect(summary.databasesCount).toBe(1);
    expect(summary.databases[0].title).toBe('LeetCode 題庫');
    expect(summary.databases[0].views).toEqual([
      '全部題目',
      '刷題狀態看板',
      '演算法分類看板',
      '今日待複習',
    ]);
    expect(summary.templatesCount).toBe(2);
    expect(summary.templates[0].title).toBe('LeetCode 解題範本');
    expect(summary.pagesCount).toBe(1);
    expect(summary.pages[0].title).toBe('LeetCode 刷題首頁');
    expect(summary.hasImporters).toBe(true);
    expect(summary.importers[0].id).toBe('leetcode-problem');
  });

  it('summarizes Reading and Project Planner blueprints', () => {
    const reading = summarizeBlueprint(READING_BLUEPRINT);
    expect(reading.name).toBe('讀書筆記與書單管理');
    expect(reading.databasesCount).toBe(1);
    expect(reading.databases[0].title).toBe('個人書庫');
    expect(reading.templatesCount).toBe(1);

    const project = summarizeBlueprint(PROJECT_PLANNER_BLUEPRINT);
    expect(project.name).toBe('專案與 Sprint 任務追蹤');
    expect(project.databasesCount).toBe(1);
    expect(project.databases[0].title).toBe('專案任務池');
    expect(project.templatesCount).toBe(1);
  });

  it('summarizes Knowledge Base blueprint', () => {
    const summary = summarizeBlueprint(KNOWLEDGE_BASE_BLUEPRINT);
    expect(summary.name).toBe('技術研究與知識庫');
    expect(summary.databasesCount).toBe(1);
    expect(summary.databases[0].title).toBe('RFC 與技術提案');
    expect(summary.templatesCount).toBe(1);
  });
});

describe('validateWorkspaceName', () => {
  it('validates non-empty names', () => {
    expect(validateWorkspaceName('演算法', ['個人筆記', 'Blog'])).toEqual({
      valid: true,
    });
  });

  it('rejects empty or whitespace-only names', () => {
    expect(validateWorkspaceName('', [])).toEqual({
      valid: false,
      error: '請輸入工作區名稱',
    });
    expect(validateWorkspaceName('   ', [])).toEqual({
      valid: false,
      error: '請輸入工作區名稱',
    });
  });

  it('rejects names exceeding 80 characters', () => {
    const longName = 'a'.repeat(81);
    expect(validateWorkspaceName(longName, [])).toEqual({
      valid: false,
      error: '工作區名稱上限為 80 個字元',
    });
  });

  it('rejects duplicated names case-insensitively', () => {
    expect(validateWorkspaceName('BLOG', ['個人筆記', 'blog'])).toEqual({
      valid: false,
      error: '工作區名稱已存在',
    });
    expect(validateWorkspaceName('個人筆記', ['個人筆記', 'blog'])).toEqual({
      valid: false,
      error: '工作區名稱已存在',
    });
  });
});
