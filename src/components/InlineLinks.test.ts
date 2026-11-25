import { describe, expect, it } from 'vitest';
import {
  captionIncludesCredit,
  imageCaptionParts,
  inlineLinkParts,
} from './InlineLinks';

describe('inline annotation links', () => {
  it('keeps labels and surrounding text while linking web and local URLs', () => {
    expect(
      inlineLinkParts(
        '參考 [原始照片](https://example.com/a.jpg) 和 https://example.com/b。'
      )
    ).toEqual([
      { text: '參考 ' },
      { text: '原始照片', href: 'https://example.com/a.jpg' },
      { text: ' 和 ' },
      { text: 'https://example.com/b', href: 'https://example.com/b' },
      { text: '。' },
    ]);
    expect(inlineLinkParts('看 [這一節](#details)')).toEqual([
      { text: '看 ' },
      { text: '這一節', href: '#details' },
    ]);
  });

  it('leaves unsafe and unsupported markup as text', () => {
    expect(inlineLinkParts('[點我](javascript:alert(1)) <img src=x>')).toEqual([
      { text: '[點我](javascript:alert(1)) <img src=x>' },
    ]);
  });
});

describe('image credit inside a caption', () => {
  it('uses the credit URL for the written source and avoids a duplicate credit', () => {
    const caption = 'HWFLY 改機晶片組。圖片來源：wejn.org';
    expect(
      imageCaptionParts(caption, 'wejn.org', 'https://wejn.org/hwfly.jpg')
    ).toEqual([
      { text: 'HWFLY 改機晶片組。圖片來源：' },
      { text: 'wejn.org', href: 'https://wejn.org/hwfly.jpg' },
    ]);
    expect(captionIncludesCredit(caption, 'wejn.org')).toBe(true);
  });

  it('keeps unsafe credit URLs and existing Markdown links unchanged', () => {
    expect(
      imageCaptionParts('圖片來源：wejn.org', 'wejn.org', 'javascript:alert(1)')
    ).toEqual([{ text: '圖片來源：wejn.org' }]);
    expect(
      imageCaptionParts(
        '圖片來源：[wejn.org](https://wejn.org/a.jpg)',
        'wejn.org',
        'https://wejn.org/b.jpg'
      )
    ).toEqual([
      { text: '圖片來源：' },
      { text: 'wejn.org', href: 'https://wejn.org/a.jpg' },
    ]);
  });
});
