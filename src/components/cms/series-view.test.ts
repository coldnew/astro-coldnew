import { describe, expect, it } from 'vitest';
import { chapterName } from './SeriesView';

describe('chapterName', () => {
  it('drops the series title repeated at the start of a chapter', () => {
    expect(
      chapterName('zybo board 開發記錄: 硬體介紹', 'zybo board 開發記錄')
    ).toBe('硬體介紹');
    expect(chapterName('Ultra96 開發紀錄：快速開始', 'ultra96 開發紀錄')).toBe(
      '快速開始'
    );
    expect(chapterName('另一篇', 'zybo board 開發記錄')).toBe('另一篇');
    expect(chapterName('zybo board 開發記錄', 'zybo board 開發記錄')).toBe(
      'zybo board 開發記錄'
    );
  });
});
