import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DatabaseRowTemplate } from '../../lib/database-model';
import { DatabaseSplitAdd, defaultTemplateOf } from './DatabaseSplitAdd';

describe('DatabaseSplitAdd', () => {
  const sampleTemplates: DatabaseRowTemplate[] = [
    {
      id: 'tpl-1',
      name: 'Bug 回報',
      icon: '🐛',
      templateTitle: '[Bug] {date} - ',
      isDefault: true,
    },
    {
      id: 'tpl-2',
      name: '功能需求',
      icon: '✨',
      templateTitle: '[Feature] {date} - ',
    },
  ];

  it('renders primary add button and dropdown toggle', () => {
    const html = renderToStaticMarkup(
      <DatabaseSplitAdd
        templates={sampleTemplates}
        onAddRow={() => {}}
        onManageTemplates={() => {}}
      />
    );

    expect(html).toContain('cms-db-split-add');
    expect(html).toContain('cms-db-add-primary');
    expect(html).toContain('cms-db-add-toggle');
    expect(html).toContain('新增');
    expect(html).toContain('選擇新列範本');
    expect(html).toContain('套用範本：Bug 回報');
  });

  it('renders subtle variant for in-table use', () => {
    const html = renderToStaticMarkup(
      <DatabaseSplitAdd
        variant="subtle"
        templates={sampleTemplates}
        onAddRow={() => {}}
      />
    );

    expect(html).toContain('cms-db-split-add subtle');
  });

  it('handles empty templates list gracefully', () => {
    const html = renderToStaticMarkup(
      <DatabaseSplitAdd templates={[]} onAddRow={() => {}} />
    );

    expect(html).toContain('cms-db-split-add');
    expect(html).toContain('title="新增資料列"');
  });
});

describe('defaultTemplateOf', () => {
  it('prefers the marked default, then the first template, else none', () => {
    const a = { id: 'a', name: 'A' };
    const b = { id: 'b', name: 'B', isDefault: true };
    expect(defaultTemplateOf([a, b])?.id).toBe('b');
    expect(defaultTemplateOf([a])?.id).toBe('a');
    expect(defaultTemplateOf([])).toBeNull();
  });
});
