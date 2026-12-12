import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { changelogSections, inlineRuns } from './changelog-sections';

describe('changelogSections', () => {
  test('versions, dates, groups and items in order', () => {
    const sections = changelogSections(
      [
        '# 更新紀錄',
        '',
        '說明。',
        '',
        '## Unreleased',
        '',
        '### 修復',
        '',
        '- 修正 A。',
        '',
        '## v1.1.0 — 2026-12-12',
        '',
        '### 新增',
        '',
        '- 新增 `B`。',
        '- 新增 C。',
        '### 改善',
        '',
        '## v1.0.1 — 2026-12-11',
        '- 沒有分類的條目。',
      ].join('\n')
    );
    expect(sections).toEqual([
      {
        version: 'Unreleased',
        date: undefined,
        groups: [{ title: '修復', items: ['修正 A。'] }],
      },
      {
        version: 'v1.1.0',
        date: '2026-12-12',
        groups: [{ title: '新增', items: ['新增 `B`。', '新增 C。'] }],
      },
      {
        version: 'v1.0.1',
        date: '2026-12-11',
        groups: [{ title: '', items: ['沒有分類的條目。'] }],
      },
    ]);
  });

  test('the real changelog parses into released versions', () => {
    const sections = changelogSections(readFileSync('CHANGELOG.md', 'utf8'));
    expect(sections[0].version).toBe('Unreleased');
    const released = sections.filter((s) => s.version !== 'Unreleased');
    expect(released.length).toBeGreaterThan(0);
    for (const section of released) {
      expect(section.version).toMatch(/^v\d+\.\d+\.\d+$/);
      expect(section.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(section.groups.length, section.version).toBeGreaterThan(0);
    }
  });

  test('inline code and bold become their own runs', () => {
    expect(inlineRuns('用 `/股價` 插入，**重要**。')).toEqual([
      { kind: 'text', text: '用 ' },
      { kind: 'code', text: '/股價' },
      { kind: 'text', text: ' 插入，' },
      { kind: 'strong', text: '重要' },
      { kind: 'text', text: '。' },
    ]);
  });
});
