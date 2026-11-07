import matter from 'gray-matter';
import { describe, expect, it } from 'vitest';
import {
  historicalDate,
  isBulkPublishable,
  patchMetadata,
} from './publish-blog.mjs';

describe('historical publication metadata', () => {
  it('preserves Taipei instants across UTC day boundaries and omits absent updates', () => {
    expect(historicalDate('#+DATE: <2013-06-27 Thu 00:59>', 'DATE')).toBe(
      '2013-06-26T16:59:00.000Z'
    );
    expect(
      historicalDate('#+DATE: <2013-06-27 Thu 00:59>', 'UPDATED')
    ).toBeUndefined();
    expect(() => historicalDate('#+DATE: yesterday', 'DATE')).toThrow();
  });
  it('patches only selected scalar fields, retaining MDX, unknown fields and CRLF', () => {
    const raw =
      '---\r\ntitle: "An article"\r\ncustom:\r\n  date: untouched\r\ndate: "2026-01-01"\r\nupdatedDate: "2026-01-02"\r\npublished: false\r\n---\r\n\r\n<Tweet id="123" />\r\n\r\n```js\r\nconst x = "$$";\r\n```\r\n';
    expect(patchMetadata(raw, {})).toBe(raw);
    const result = patchMetadata(raw, {
      date: '2013-06-26T16:59:00.000Z',
      updatedDate: null,
      published: true,
    });
    expect(matter(result).content).toBe(matter(raw).content);
    expect(matter(result).data).toEqual({
      title: 'An article',
      custom: { date: 'untouched' },
      date: '2013-06-26T16:59:00.000Z',
      published: true,
    });
    expect(result).toContain('custom:\r\n  date: untouched');
    expect(
      patchMetadata(result, {
        date: '2013-06-26T16:59:00.000Z',
        updatedDate: null,
        published: true,
      })
    ).toBe(result);
  });
});

it('bulk publication requires explicit public visibility and excludes all draft forms', () => {
  const page = { workspaceId: 'blog', frontmatter: { published: true } };
  expect(isBulkPublishable(page)).toBe(true);
  for (const frontmatter of [
    { published: false },
    { published: 'false' },
    {},
    { published: true, draft: true },
    { published: true, draft: 'true' },
    { published: true, deletedAt: '2026-01-01' },
  ])
    expect(isBulkPublishable({ ...page, frontmatter })).toBe(false);
  expect(isBulkPublishable({ ...page, workspaceId: 'personal' })).toBe(false);
});
