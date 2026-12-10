import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArticleHeader, articleTimeline } from './ArticleHeader';

describe('ArticleHeader timeline', () => {
  it('prefers editor timestamps, then document dates', () => {
    expect(
      articleTimeline({
        date: '2026-11-14',
        updatedDate: '2026-11-20',
        createdAt: '2026-11-13T02:00:00.000Z',
        updatedAt: '2026-12-10T03:00:00.000Z',
      })
    ).toEqual({
      created: '2026-11-13T02:00:00.000Z',
      updated: '2026-12-10T03:00:00.000Z',
    });
    expect(articleTimeline({ date: '2026-11-14' })).toEqual({
      created: '2026-11-14',
      updated: '2026-11-14',
    });
    expect(articleTimeline({ date: 'not a date' })).toEqual({
      created: undefined,
      updated: undefined,
    });
  });

  it('shows created, latest update and the editor reading stats', () => {
    const html = renderToStaticMarkup(
      <ArticleHeader
        title="T"
        date="2026-11-14"
        updatedDate="2026-11-20"
        body={'第一段文字。\n\n## 標題\n\nHello world'}
      />
    );
    expect(html).toContain(
      '建立 <time dateTime="2026-11-14T00:00:00.000Z">2026/11/14</time>'
    );
    expect(html).toContain(
      '最後更新 <time dateTime="2026-11-20T00:00:00.000Z">2026/11/20</time>'
    );
    expect(html).toContain('<span>約 1 分鐘</span>');
    expect(html).toMatch(/<span>\d+ 字<\/span><span>\d+ 字元<\/span>/);
    expect(html).not.toContain('發表於');
  });
});
