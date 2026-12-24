import { describe, expect, it } from 'vitest';
import {
  applyView,
  groupRows,
  type Row,
  readSchema,
} from '../../src/lib/database-model';
import { LEETCODE_BLUEPRINT } from '../../src/lib/workspace-blueprints';

describe('LC02: LeetCode Database Views and Status Management', () => {
  const problemsDbDef = LEETCODE_BLUEPRINT.databases.find(
    (db) => db.key === 'problems-db'
  );
  if (!problemsDbDef) {
    throw new Error('problems-db definition not found in LEETCODE_BLUEPRINT');
  }

  it('defines the required schema properties and options in LEETCODE_BLUEPRINT', () => {
    const propertyNames = problemsDbDef.properties.map((p) => p.name);
    expect(propertyNames).toEqual([
      '題號',
      '難度',
      '狀態',
      '分類',
      '語言',
      '網址',
      '上次練習',
      '下次複習',
    ]);

    const statusProp = problemsDbDef.properties.find((p) => p.name === '狀態');
    expect(statusProp?.type).toBe('status');
    expect(statusProp?.options).toEqual([
      '未開始',
      '練習中',
      '已掌握',
      '需重刷',
    ]);

    const difficultyProp = problemsDbDef.properties.find(
      (p) => p.name === '難度'
    );
    expect(difficultyProp?.type).toBe('select');
    expect(difficultyProp?.options).toEqual(['Easy', 'Medium', 'Hard']);

    const categoryProp = problemsDbDef.properties.find(
      (p) => p.name === '分類'
    );
    expect(categoryProp?.type).toBe('multi_select');
    expect(categoryProp?.options).toContain('Dynamic Programming');
    expect(categoryProp?.options).toContain('Tree');
    expect(categoryProp?.options).toContain('Array');

    const langProp = problemsDbDef.properties.find((p) => p.name === '語言');
    expect(langProp?.type).toBe('multi_select');
    expect(langProp?.options).toEqual([
      'C++',
      'Python3',
      'Rust',
      'Go',
      'Java',
      'TypeScript',
    ]);
  });

  it('configures default views: 全部題目, 刷題狀態看板, 演算法分類看板, 今日待複習', () => {
    expect(problemsDbDef.views).toHaveLength(4);

    // 1. 全部題目 (Table, sorted by 題號)
    const allView = problemsDbDef.views.find((v) => v.name === '全部題目');
    expect(allView).toBeDefined();
    expect(allView?.type).toBe('table');
    expect(allView?.sort).toEqual([{ property: '題號', direction: 'asc' }]);

    // 2. 刷題狀態看板 (Board, grouped by 狀態)
    const boardView = problemsDbDef.views.find(
      (v) => v.name === '刷題狀態看板'
    );
    expect(boardView).toBeDefined();
    expect(boardView?.type).toBe('board');
    expect(boardView?.groupBy).toBe('狀態');

    // 3. 演算法分類看板 (Board, grouped by 分類)
    const categoryView = problemsDbDef.views.find(
      (v) => v.name === '演算法分類看板'
    );
    expect(categoryView).toBeDefined();
    expect(categoryView?.type).toBe('board');
    expect(categoryView?.groupBy).toBe('分類');

    // 4. 今日待複習 (Table, filtered by 狀態 is_not 未開始, sorted by 下次複習 asc)
    const reviewView = problemsDbDef.views.find((v) => v.name === '今日待複習');
    expect(reviewView).toBeDefined();
    expect(reviewView?.type).toBe('table');
    expect(reviewView?.filter).toEqual([
      { property: '狀態', op: 'is_not', value: '未開始' },
    ]);
    expect(reviewView?.sort).toEqual([
      { property: '下次複習', direction: 'asc' },
    ]);
  });

  it('parses correctly with readSchema', () => {
    const schema = readSchema({
      properties: problemsDbDef.properties,
      views: problemsDbDef.views,
    });
    expect(schema).toBeDefined();
    expect(schema?.properties.map((p) => p.name)).toEqual(
      problemsDbDef.properties.map((p) => p.name)
    );
    expect(schema?.views).toEqual(problemsDbDef.views);
  });

  describe('Database View Operations with Problem Rows', () => {
    const schema = readSchema({
      properties: problemsDbDef.properties,
      views: problemsDbDef.views,
    });
    if (!schema) throw new Error('schema failed to parse');

    const sampleRows: Row[] = [
      {
        id: 'lc-1',
        title: 'LC-1 Two Sum',
        values: {
          題號: '1',
          難度: 'Easy',
          狀態: '已掌握',
          分類: ['Array', 'Hash Table'],
          語言: ['C++', 'Python3'],
          網址: 'https://leetcode.com/problems/two-sum/',
          上次練習: '2026-11-01',
          下次複習: '2026-11-20',
        },
      },
      {
        id: 'lc-15',
        title: 'LC-15 3Sum',
        values: {
          題號: '15',
          難度: 'Medium',
          狀態: '練習中',
          分類: ['Array', 'Two Pointers'],
          語言: ['Python3'],
          網址: 'https://leetcode.com/problems/3sum/',
          上次練習: '2026-11-10',
          下次複習: '2026-11-11',
        },
      },
      {
        id: 'lc-42',
        title: 'LC-42 Trapping Rain Water',
        values: {
          題號: '42',
          難度: 'Hard',
          狀態: '需重刷',
          分類: ['Two Pointers', 'Stack'],
          語言: ['C++'],
          網址: 'https://leetcode.com/problems/trapping-rain-water/',
          上次練習: '2026-11-05',
          下次複習: '2026-11-06',
        },
      },
      {
        id: 'lc-104',
        title: 'LC-104 Maximum Depth of Binary Tree',
        values: {
          題號: '104',
          難度: 'Easy',
          狀態: '未開始',
          分類: ['Tree', 'Binary Search'],
          語言: ['Java'],
          網址: 'https://leetcode.com/problems/maximum-depth-of-binary-tree/',
          上次練習: null,
          下次複習: null,
        },
      },
      {
        id: 'lc-2',
        title: 'LC-2 Add Two Numbers',
        values: {
          題號: '2',
          難度: 'Medium',
          狀態: '練習中',
          分類: ['Linked List', 'Math'],
          語言: ['Rust'],
          網址: 'https://leetcode.com/problems/add-two-numbers/',
          上次練習: '2026-11-09',
          下次複習: '2026-11-13',
        },
      },
    ];

    it('sorts numerically by 題號 in "全部題目" view', () => {
      const allView = problemsDbDef.views.find((v) => v.name === '全部題目');
      if (!allView) throw new Error('allView not found');
      const sorted = applyView(sampleRows, allView, schema);
      const sortedIds = sorted.map((r) => r.values.題號);
      // Numerical sort: 1, 2, 15, 42, 104
      expect(sortedIds).toEqual(['1', '2', '15', '42', '104']);
    });

    it('groups rows into Kanban columns by 狀態 in option order', () => {
      const groups = groupRows(sampleRows, schema, '狀態');
      expect(groups.map((g) => g.key)).toEqual([
        '未開始',
        '練習中',
        '已掌握',
        '需重刷',
        '',
      ]);

      const byKey = new Map(
        groups.map((g) => [g.key, g.rows.map((r) => r.id)])
      );
      expect(byKey.get('未開始')).toEqual(['lc-104']);
      expect(byKey.get('練習中')).toEqual(['lc-15', 'lc-2']);
      expect(byKey.get('已掌握')).toEqual(['lc-1']);
      expect(byKey.get('需重刷')).toEqual(['lc-42']);
    });

    it('filters out "未開始" and sorts by 下次複習 in "今日待複習" view', () => {
      const reviewView = problemsDbDef.views.find(
        (v) => v.name === '今日待複習'
      );
      if (!reviewView) throw new Error('reviewView not found');
      const filtered = applyView(sampleRows, reviewView, schema);
      const resultIds = filtered.map((r) => r.id);

      // lc-104 (未開始) should be excluded
      expect(resultIds).not.toContain('lc-104');

      // Remaining should be ordered by 下次複習 asc:
      // lc-42 (2026-11-06) -> lc-15 (2026-11-11) -> lc-2 (2026-11-13) -> lc-1 (2026-11-20)
      expect(resultIds).toEqual(['lc-42', 'lc-15', 'lc-2', 'lc-1']);
    });

    it('supports custom filtering by difficulty, category, and language', () => {
      // Filter by 難度 = Medium
      const mediumOnly = applyView(
        sampleRows,
        {
          name: 'Mediums',
          type: 'table',
          filter: [{ property: '難度', op: 'is', value: 'Medium' }],
        },
        schema
      );
      expect(mediumOnly.map((r) => r.id)).toEqual(['lc-15', 'lc-2']);

      // Filter by 分類 multi-select includes 'Two Pointers'
      const twoPointers = applyView(
        sampleRows,
        {
          name: 'Two Pointers',
          type: 'table',
          filter: [{ property: '分類', op: 'is', value: 'Two Pointers' }],
        },
        schema
      );
      expect(twoPointers.map((r) => r.id)).toEqual(['lc-15', 'lc-42']);

      // Filter by 語言 multi-select includes 'Python3'
      const python3 = applyView(
        sampleRows,
        {
          name: 'Python3',
          type: 'table',
          filter: [{ property: '語言', op: 'is', value: 'Python3' }],
        },
        schema
      );
      expect(python3.map((r) => r.id)).toEqual(['lc-1', 'lc-15']);

      // Filter by 下次複習 before 2026-11-12, sorted by 下次複習 asc
      const overdue = applyView(
        sampleRows,
        {
          name: 'Overdue',
          type: 'table',
          filter: [{ property: '下次複習', op: 'before', value: '2026-11-12' }],
          sort: [{ property: '下次複習', direction: 'asc' }],
        },
        schema
      );
      expect(overdue.map((r) => r.id)).toEqual(['lc-42', 'lc-15']);
    });
  });
});
