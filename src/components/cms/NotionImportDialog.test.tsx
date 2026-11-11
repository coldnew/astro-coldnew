import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NotionImportDialog } from './NotionImportDialog';

describe('NotionImportDialog', () => {
  it('renders dialog elements with title, file input and privacy notes', () => {
    const html = renderToStaticMarkup(
      <NotionImportDialog
        isOpen={true}
        workspaceId="ws-test-123"
        onClose={() => {}}
        onImported={() => {}}
      />
    );

    expect(html).toContain('匯入 Notion 匯出檔 (.zip)');
    expect(html).toContain('選擇 Notion 匯出之 .zip 檔案');
    expect(html).toContain('published: false');
    expect(html).toContain('type="file"');
  });

  it('renders nothing when isOpen is false', () => {
    const html = renderToStaticMarkup(
      <NotionImportDialog
        isOpen={false}
        workspaceId="ws-test-123"
        onClose={() => {}}
        onImported={() => {}}
      />
    );

    expect(html).toBe('');
  });
});
