import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ExportBlueprintDialog } from './ExportBlueprintDialog';

describe('ExportBlueprintDialog', () => {
  it('renders dialog elements with workspace name and default values', () => {
    const html = renderToStaticMarkup(
      <ExportBlueprintDialog
        isOpen={true}
        workspaceId="ws-test-123"
        workspaceName="LeetCode 刷題"
        onClose={() => {}}
      />
    );

    expect(html).toContain('匯出現有工作區為藍圖');
    expect(html).toContain('來源工作區');
    expect(html).toContain('LeetCode 刷題');
    expect(html).toContain('藍圖名稱');
    expect(html).toContain('藍圖代稱 (ID)');
    expect(html).toContain('藍圖說明');
    expect(html).toContain('開始匯出藍圖');
  });

  it('renders nothing when isOpen is false', () => {
    const html = renderToStaticMarkup(
      <ExportBlueprintDialog
        isOpen={false}
        workspaceId="ws-test-123"
        workspaceName="LeetCode 刷題"
        onClose={() => {}}
      />
    );

    expect(html).toBe('');
  });
});
