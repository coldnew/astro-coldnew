import { describe, expect, it } from 'vitest';
import { getMarkdownStats, getTextStats } from './markdown-stats';

describe('markdown stats', () => {
  it('counts Chinese characters and English words separately', () => {
    expect(getMarkdownStats('# 中文 blog post\n\nHello, 世界!')).toMatchObject({
      words: 7,
      headings: 1,
      minutes: 1,
    });
  });

  it('does not include code or Markdown syntax in the word count', () => {
    expect(
      getMarkdownStats(
        '## A title\n\nA [useful link](https://example.com).\n\n```ts\nignored code\n```'
      )
    ).toMatchObject({ words: 5, headings: 1, codeBlocks: 1 });
  });

  it('counts selected text using the same mixed-language rules', () => {
    expect(getTextStats('選取 text 123')).toEqual({
      words: 4,
      chars: 11,
      minutes: 1,
    });
  });
});
