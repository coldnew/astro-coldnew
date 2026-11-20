import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type {
  DatabaseRowTemplate,
  Property,
  Schema,
  Value,
} from '../../lib/database-model';
import {
  DatabaseTemplateDialog,
  TemplateValueInput,
} from './DatabaseTemplateDialog';

describe('DatabaseTemplateDialog', () => {
  const sampleSchema: Schema = {
    properties: [
      { name: '標題', type: 'text' },
      { name: '優先級', type: 'select', options: ['高', '中', '低'] },
      { name: '已完成', type: 'checkbox' },
    ],
    views: [{ name: '所有項目', type: 'table' }],
  };

  const sampleTemplates: DatabaseRowTemplate[] = [
    {
      id: 'tpl-1',
      name: 'Bug 回報',
      icon: '🐛',
      templateTitle: '[Bug] {date} - ',
      isDefault: true,
      properties: { 優先級: '高' },
      markdown: '## 重現步驟',
    },
    {
      id: 'tpl-2',
      name: '週會紀錄',
      icon: '📅',
      templateTitle: '週會 ({date})',
      isDefault: false,
    },
  ];

  it('renders dialog elements with database title and template list', () => {
    const html = renderToStaticMarkup(
      <DatabaseTemplateDialog
        isOpen={true}
        databaseId="db-1"
        databaseTitle="專案任務"
        schema={{ ...sampleSchema, templates: sampleTemplates }}
        onClose={() => {}}
        onSave={async () => {}}
      />
    );

    expect(html).toContain('資料庫列範本 — 專案任務');
    expect(html).toContain('新增範本');
    expect(html).toContain('Bug 回報');
    expect(html).toContain('🐛');
    expect(html).toContain('標題模式：');
    expect(html).toContain('[Bug] {date} - ');
    expect(html).toContain('週會紀錄');
    expect(html).toContain('📅');
    expect(html).toContain('預設');
    expect(html).toContain('編輯');
    expect(html).toContain('儲存變更');
  });

  it('renders empty prompt when database has no templates', () => {
    const html = renderToStaticMarkup(
      <DatabaseTemplateDialog
        isOpen={true}
        databaseId="db-1"
        databaseTitle="空資料庫"
        schema={sampleSchema}
        onClose={() => {}}
        onSave={async () => {}}
      />
    );

    expect(html).toContain('資料庫列範本 — 空資料庫');
    expect(html).toContain('目前尚無自訂列範本');
    expect(html).toContain('新增範本');
  });
});

describe('TemplateValueInput', () => {
  it('offers a select property its options, keeping an unlisted value', () => {
    const html = renderToStaticMarkup(
      <TemplateValueInput
        property={{ name: '優先級', type: 'select', options: ['高', '低'] }}
        value="中"
        onChange={() => {}}
      />
    );
    expect(html).toContain('<select');
    expect(html).toContain('（不預設）');
    expect(html).toContain('<option value="高">高</option>');
    expect(html).toContain('<option value="中" selected="">中</option>');
  });

  it('uses date, number and checkbox controls and joins multi-select values', () => {
    const render = (property: Property, value: Value | undefined): string =>
      renderToStaticMarkup(
        <TemplateValueInput
          property={property}
          value={value}
          onChange={() => {}}
        />
      );
    expect(render({ name: '截止', type: 'date' }, '2026-11-20')).toContain(
      'type="date"'
    );
    expect(render({ name: '工時', type: 'number' }, 3)).toContain(
      'type="number"'
    );
    expect(render({ name: '完成', type: 'checkbox' }, true)).toContain(
      'checked=""'
    );
    expect(
      render({ name: '標籤', type: 'multi_select', options: [] }, ['a', 'b'])
    ).toContain('value="a, b"');
  });
});
