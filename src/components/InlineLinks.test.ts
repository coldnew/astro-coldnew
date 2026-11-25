import { describe, expect, it } from 'vitest';
import { inlineLinkParts } from './InlineLinks';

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
