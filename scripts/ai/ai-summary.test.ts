import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { ExportedAnnotations } from '../../src/components/ExportedAnnotations';
import { articleSummary } from '../../src/lib/article-content';
import {
  annotationPublicationState,
  publicAnnotations,
  summaryFreshness,
  summaryProvenance,
} from '../../src/lib/page-notes.mjs';
import { projectMetadata } from '../publish/publication-store.mjs';
import { generatePageSummary } from './ai-summary.mjs';

const page = {
  id: 'one',
  revision: 'r1',
  markdown: '# 正文',
  frontmatter: {
    title: 'Title',
    annotations: [
      { id: 'private', text: 'SECRET' },
      {
        id: 'public',
        text: '<script>text</script>',
        export: true,
        secret: 'hidden',
      },
      { id: 'invalid', text: 'hidden', export: 'true' },
    ],
    aiSummary: '摘要',
  },
};
test('publication projects only opted-in annotation text and current summary', () => {
  const metadata = projectMetadata(page);
  expect(metadata.publicAnnotations).toEqual([
    { id: 'public', text: '<script>text</script>' },
  ]);
  expect(JSON.stringify(metadata)).not.toContain('SECRET');
  expect(JSON.stringify(metadata)).not.toContain('hidden');
  expect(metadata.aiSummary).toBe('摘要');
  const cleared = projectMetadata(
    { ...page, frontmatter: { title: 'Title' } },
    {},
    metadata
  );
  expect(cleared).not.toHaveProperty('publicAnnotations');
  expect(cleared).not.toHaveProperty('aiSummary');
  expect(publicAnnotations(null)).toEqual([]);
});
test('a manual excerpt wins over the AI summary, which fills in otherwise', () => {
  expect(articleSummary({ aiSummary: 'AI', excerpt: 'Manual' }, 'Body')).toBe(
    'Manual'
  );
  expect(articleSummary({ aiSummary: 'AI' }, 'Body')).toBe('AI');
  expect(articleSummary({ aiSummary: ' ', excerpt: 'Manual' }, 'Body')).toBe(
    'Manual'
  );
});
test('AI summary reads only saved body, returns a proposal, and never writes', async () => {
  const store = { read: vi.fn().mockResolvedValue(page), save: vi.fn() };
  const generate = vi.fn().mockResolvedValue({ text: '提案' });
  expect(
    await generatePageSummary(store, generate, {
      path: 'one.mdx',
      revision: 'r1',
    })
  ).toEqual({ text: '提案', revision: 'r1' });
  expect(generate.mock.calls[0][0].context).toBe('# 正文');
  expect(JSON.stringify(generate.mock.calls)).not.toContain('SECRET');
  expect(store.save).not.toHaveBeenCalled();
});
test('summary refuses stale source before and after generation', async () => {
  const generate = vi.fn().mockResolvedValue({ text: '提案' });
  await expect(
    generatePageSummary({ read: async () => page }, generate, {
      path: 'one.mdx',
      revision: 'old',
    })
  ).rejects.toThrow('文章已變更');
  expect(generate).not.toHaveBeenCalled();
  const store = {
    read: vi
      .fn()
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce({ ...page, revision: 'r2' }),
  };
  await expect(
    generatePageSummary(store, generate, { path: 'one.mdx', revision: 'r1' })
  ).rejects.toThrow('文章已變更');
});

test('summary refuses a page trashed before or during generation', async () => {
  const trashed = {
    ...page,
    frontmatter: { ...page.frontmatter, deletedAt: '2026-11-20T00:00:00Z' },
  };
  const generate = vi.fn().mockResolvedValue({ text: '提案' });
  await expect(
    generatePageSummary({ read: async () => trashed }, generate, {
      path: 'one.mdx',
      revision: 'r1',
    })
  ).rejects.toThrow('文章已變更');
  expect(generate).not.toHaveBeenCalled();
  const store = {
    read: vi.fn().mockResolvedValueOnce(page).mockResolvedValueOnce(trashed),
  };
  await expect(
    generatePageSummary(store, generate, { path: 'one.mdx', revision: 'r1' })
  ).rejects.toThrow('文章已變更');
});

test('public annotations render as escaped text without executing MDX or HTML', () => {
  expect(
    renderToStaticMarkup(createElement(ExportedAnnotations, { entries: [] }))
  ).toBe('');
  const html = renderToStaticMarkup(
    createElement(ExportedAnnotations, {
      entries: publicAnnotations(page.frontmatter.annotations),
    })
  );
  expect(html).toContain('&lt;script&gt;text&lt;/script&gt;');
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('SECRET');
});

test('summary freshness tracks body and accepted text, not private annotations', () => {
  const source = summaryProvenance('body', 'summary');
  expect(summaryFreshness('body', 'summary', source)).toBe('current');
  expect(
    summaryFreshness(
      'body',
      ' summary ',
      summaryProvenance('body', ' summary ')
    )
  ).toBe('current');
  expect(summaryFreshness('edited', 'summary', source)).toBe('stale');
  expect(summaryFreshness('body', 'manual edit', source)).toBe('unknown');
  expect(summaryFreshness('body', 'summary', undefined)).toBe('unknown');
  expect(summaryFreshness('body', '', source)).toBe('empty');
  const metadata = projectMetadata({
    ...page,
    frontmatter: { ...page.frontmatter, aiSummarySource: source },
  });
  expect(metadata).not.toHaveProperty('aiSummarySource');
});

test('annotation status distinguishes private choices from existing public snapshots', () => {
  const published = [{ id: 'one', text: 'Public text' }];
  expect(
    annotationPublicationState({ id: 'two', text: 'Private' }, published)
  ).toBe('私人，未選入快照');
  expect(
    annotationPublicationState(
      { id: 'two', text: 'New', export: true },
      published
    )
  ).toBe('待加入公開快照');
  expect(
    annotationPublicationState(
      { id: 'one', text: 'Public text', export: true },
      published
    )
  ).toBe('公開快照已含');
  expect(
    annotationPublicationState(
      { id: 'one', text: 'Changed', export: true },
      published
    )
  ).toBe('快照文字待更新');
  expect(
    annotationPublicationState(
      { id: 'one', text: 'Public text', export: false },
      published
    )
  ).toBe('待從快照移除');
});
