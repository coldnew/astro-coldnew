import { describe, expect, it } from 'vitest';
import { groupByDate } from './NotesHome';
import type { PostSummary } from './post-values';

const page = (id: string, modifiedAt: string) =>
  ({ id, modifiedAt }) as PostSummary;

describe('groupByDate', () => {
  it('groups newest first into Apple Notes-style sections', () => {
    const now = new Date(2026, 11, 24, 15, 0);
    const at = (days: number, hour = 9) =>
      new Date(2026, 11, 24 - days, hour).toISOString();
    const groups = groupByDate(
      [
        page('old', new Date(2025, 2, 1).toISOString()),
        page('week', at(3)),
        page('today-early', at(0, 1)),
        page('month', at(20)),
        page('today-late', at(0, 14)),
      ],
      now
    );
    expect(
      groups.map(([label, pages]) => [label, pages.map((p) => p.id)])
    ).toEqual([
      ['今天', ['today-late', 'today-early']],
      ['前 7 天', ['week']],
      ['前 30 天', ['month']],
      ['2025 年', ['old']],
    ]);
  });
});

describe('groupByDate with a custom date', () => {
  it('sorts by the given date instead of the edit time', () => {
    const now = new Date(2026, 11, 24, 15, 0);
    const posts = [
      { id: 'moved', modifiedAt: now.toISOString(), date: '2016-06-23' },
      { id: 'new', modifiedAt: '2020-01-01', date: '2026-12-20' },
    ].map(
      (p) => ({ ...p, frontmatter: { date: p.date } }) as unknown as PostSummary
    );
    const groups = groupByDate(posts, now, (p) => String(p.frontmatter?.date));
    expect(
      groups.map(([label, pages]) => [label, pages.map((p) => p.id)])
    ).toEqual([
      ['前 7 天', ['new']],
      ['2016 年', ['moved']],
    ]);
  });
});
