import { describe, expect, it } from 'vitest';
import {
  formatDateInput,
  getImageAlt,
  getPostTime,
  getPostTimelineDates,
  joinList,
  listValues,
  type PostSummary,
  slugify,
  splitList,
} from './post-values';

const post = (date: string | null, updatedDate: string | null) =>
  ({ date, updatedDate }) as PostSummary;

describe('getPostTimelineDates', () => {
  it('uses dates stored in MDX after an editor save', () => {
    expect(
      getPostTimelineDates({
        date: '2018-12-22',
        updatedDate: '2018-12-22',
        createdAt: '2026-11-07',
        modifiedAt: '2026-12-10',
        frontmatter: {
          createdAt: '2018-12-22T03:24:00.000Z',
          updatedAt: '2026-12-10T09:16:24.548Z',
        },
      } as unknown as PostSummary)
    ).toEqual({
      created: '2018-12-22T03:24:00.000Z',
      updated: '2026-12-10T09:16:24.548Z',
    });
  });

  it('uses document dates before migration file timestamps', () => {
    expect(
      getPostTimelineDates({
        date: '2018-12-22T03:24:00.000Z',
        updatedDate: '2018-12-22T03:24:55.590Z',
        createdAt: '2026-11-07T00:54:52.399Z',
        modifiedAt: '2026-11-07T01:21:16.217Z',
      } as PostSummary)
    ).toEqual({
      created: '2018-12-22T03:24:00.000Z',
      updated: '2018-12-22T03:24:55.590Z',
    });
  });

  it('falls back to the page date, then file timestamps', () => {
    expect(
      getPostTimelineDates({
        date: '2018-12-22',
        updatedDate: null,
        createdAt: '2026-11-07',
        modifiedAt: '2026-11-08',
      } as PostSummary)
    ).toEqual({ created: '2018-12-22', updated: '2018-12-22' });
    expect(
      getPostTimelineDates({
        date: null,
        updatedDate: null,
        createdAt: '2026-11-07',
        modifiedAt: '2026-11-08',
      } as PostSummary)
    ).toEqual({ created: '2026-11-07', updated: '2026-11-08' });
  });
});

describe('joinList', () => {
  it('joins arrays with a comma and a space', () => {
    expect(joinList(['a', 'b'])).toBe('a, b');
    expect(joinList([])).toBe('');
    expect(joinList(['only'])).toBe('only');
  });

  it('keeps strings as they are and drops everything else', () => {
    expect(joinList(' a ; b ')).toBe(' a ; b ');
    expect(joinList('')).toBe('');
    expect(joinList(undefined)).toBe('');
    expect(joinList(null)).toBe('');
    expect(joinList(3)).toBe('');
    expect(joinList({ a: 1 })).toBe('');
  });

  it('stringifies non-string array members', () => {
    expect(joinList([1, null, 'x', undefined])).toBe('1, , x, ');
  });
});

describe('formatDateInput', () => {
  it('keeps the first ten characters of a string', () => {
    expect(formatDateInput('2017-05-11T08:30:00.000Z')).toBe('2017-05-11');
    expect(formatDateInput('2017-05-11')).toBe('2017-05-11');
    // No validation: whatever comes first is kept.
    expect(formatDateInput('not a date at all')).toBe('not a date');
    expect(formatDateInput('')).toBe('');
  });

  it('is empty for anything that is not a string', () => {
    expect(formatDateInput(new Date('2017-05-11'))).toBe('');
    expect(formatDateInput(1494460800000)).toBe('');
    expect(formatDateInput(null)).toBe('');
    expect(formatDateInput(undefined)).toBe('');
  });
});

describe('splitList', () => {
  it('splits on commas and semicolons, trimming and dropping blanks', () => {
    expect(splitList('a, b;c')).toEqual(['a', 'b', 'c']);
    expect(splitList(' a ,, ; b ')).toEqual(['a', 'b']);
    expect(splitList('')).toEqual([]);
    expect(splitList(' , ; ')).toEqual([]);
  });

  it('does not split on full-width punctuation or spaces', () => {
    expect(splitList('前端，後端')).toEqual(['前端，後端']);
    expect(splitList('two words')).toEqual(['two words']);
  });

  it('keeps duplicates', () => {
    expect(splitList('a, a')).toEqual(['a', 'a']);
  });
});

describe('listValues', () => {
  it('returns the same array untouched', () => {
    const values = [' a ', ''];
    expect(listValues(values)).toBe(values);
  });

  it('splits a string like splitList', () => {
    expect(listValues('a; b')).toEqual(['a', 'b']);
    expect(listValues('')).toEqual([]);
  });
});

describe('slugify', () => {
  it('lowercases and joins words with single hyphens', () => {
    expect(slugify('  Hello   World  ')).toBe('hello-world');
    expect(slugify('a - b')).toBe('a-b');
    expect(slugify('a--b')).toBe('a-b');
  });

  it('removes characters that are unsafe in file names', () => {
    expect(slugify('a/b\\c:d*e?f"g<h>i|j')).toBe('abcdefghij');
    expect(slugify('What? Why: How')).toBe('what-why-how');
  });

  it('keeps CJK text, dots and other punctuation', () => {
    expect(slugify('我的 第一篇 文章')).toBe('我的-第一篇-文章');
    expect(slugify('Astro 6 升級筆記')).toBe('astro-6-升級筆記');
    expect(slugify('v1.2_final (draft)!')).toBe('v1.2_final-(draft)!');
    // The full-width space counts as whitespace.
    expect(slugify('標題　副標')).toBe('標題-副標');
  });

  it('strips one leading and one trailing hyphen', () => {
    expect(slugify('-a-')).toBe('a');
    expect(slugify('/ a /')).toBe('a');
    expect(slugify('---')).toBe('');
  });

  it('is empty when nothing usable remains', () => {
    expect(slugify('')).toBe('');
    expect(slugify('   ')).toBe('');
    expect(slugify('???')).toBe('');
  });
});

describe('getPostTime', () => {
  const day = new Date('2020-01-02').getTime();
  const later = new Date('2021-03-04').getTime();

  it('reads the date', () => {
    expect(getPostTime(post('2020-01-02', '2021-03-04'), 'date')).toBe(day);
  });

  it('prefers the updated date and falls back to the date', () => {
    expect(getPostTime(post('2020-01-02', '2021-03-04'), 'updated')).toBe(
      later
    );
    expect(getPostTime(post('2020-01-02', null), 'updated')).toBe(day);
    expect(getPostTime(post('2020-01-02', ''), 'updated')).toBe(day);
  });

  it('is zero without a date and NaN for an unreadable one', () => {
    expect(getPostTime(post(null, null), 'date')).toBe(0);
    expect(getPostTime(post(null, '2021-03-04'), 'date')).toBe(0);
    expect(getPostTime(post('', null), 'updated')).toBe(0);
    expect(getPostTime(post('someday', null), 'date')).toBeNaN();
  });
});

describe('getImageAlt', () => {
  it('drops the extension and turns separators into spaces', () => {
    expect(getImageAlt('my-photo_01.png')).toBe('my photo 01');
    expect(getImageAlt('a--b__c.jpeg')).toBe('a b c');
    expect(getImageAlt('螢幕截圖-2024.png')).toBe('螢幕截圖 2024');
  });

  it('only drops the last extension', () => {
    expect(getImageAlt('archive.tar.gz')).toBe('archive.tar');
  });

  it('handles names without a usable stem', () => {
    expect(getImageAlt('plain')).toBe('plain');
    expect(getImageAlt('.png')).toBe('');
    expect(getImageAlt('-_-.png')).toBe('');
    expect(getImageAlt('')).toBe('');
  });
});
