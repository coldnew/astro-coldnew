import { describe, expect, it } from 'vitest';
import { diaryDaysIn, yearReviewsIn } from './diary-queries';

const pages = [
  { id: 'a', workspaceId: 'w', frontmatter: { daily: '2026-12-01' } },
  {
    id: 'b',
    workspaceId: 'w',
    frontmatter: { daily: '2026-12-02' },
    deletedAt: 'x',
  },
  { id: 'c', workspaceId: 'other', frontmatter: { daily: '2026-12-03' } },
  { id: 'd', workspaceId: 'w', frontmatter: { yearReview: 2026 } },
  { id: 'e', workspaceId: 'w', frontmatter: { title: 'note' } },
];

describe('diary pages in a workspace', () => {
  it('lists days, leaving out trash and other workspaces', () => {
    expect(diaryDaysIn(pages, 'w')).toEqual(['2026-12-01']);
  });
  it('lists year reviews', () => {
    expect(yearReviewsIn(pages, 'w')).toEqual([{ year: 2026, id: 'd' }]);
  });
});
