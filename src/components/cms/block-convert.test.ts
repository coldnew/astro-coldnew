import { describe, expect, it } from 'vitest';
import {
  CONVERTIBLE,
  codeSource,
  inlineContent,
  plainText,
  TURN_INTO,
  withInline,
} from './block-convert';
import { loadMdx, saveMdx } from './mdx-adapter';

const block = (source: string) => Object.values(loadMdx(source).value)[0];

describe('turn into', () => {
  it('keeps marks and links when converting through MDX templates', () => {
    const source = block('Read **the docs** at [site](https://a.example).');
    const inline = inlineContent(source.value as never);
    expect(plainText(inline)).toBe('Read the docs at site.');
    for (const item of TURN_INTO.filter((entry) => entry.type !== 'Code')) {
      const template = block(item.template);
      expect(template.type).toBe(item.type);
      const converted = withInline(template.value[0] as never, inline);
      const loaded = loadMdx('x');
      const id = Object.keys(loaded.value)[0];
      const value = {
        [id]: { ...template, id, value: [converted] },
      };
      const out = saveMdx(value as never, loaded.session, () => '').trim();
      expect(out).toContain('**the docs**');
      expect(out).toContain('[site](https://a.example)');
    }
  });

  it('reads nested callout paragraphs as one line-broken inline run', () => {
    const callout = block('> [!NOTE]\n> First\n>\n> Second');
    const inline = inlineContent(callout.value as never);
    expect(plainText(inline)).toBe('First\nSecond');
  });

  it('builds code fences longer than any backtick run in the text', () => {
    expect(codeSource('a ``` b')).toBe('````text\na ``` b\n````');
    expect(codeSource('plain')).toBe('```text\nplain\n```');
  });

  it('only offers conversion from text blocks', () => {
    expect(CONVERTIBLE.has('Paragraph')).toBe(true);
    expect(CONVERTIBLE.has('Code')).toBe(false);
    expect(CONVERTIBLE.has('Image')).toBe(false);
  });
});
