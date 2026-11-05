import { describe, expect, it } from 'vitest';
import { loadMdx, saveMdx } from './mdx-adapter';
import { parseXPostGrid, replaceGridCard } from './x-post-grid-model';
import { setXPostLayout } from './x-post-model';

const card = (name: string) =>
  `<XPostCard author="${name}" handle="@example" timestamp="2026-11-06" sourceUrl="https://x.com/example/status/12345" fetchedAt="2026-11-06T00:00:00Z">\n\nKeep **${name}** and [link](https://example.com/ "title").\n\n</XPostCard>`;
const source = `<XPostGrid>\n\n${card('First')}\n\n${card('Second')}\n\n</XPostGrid>`;
describe('paired X posts', () => {
  it('projects a native group while preserving the whole document exactly', () => {
    const document = `Before.\n\n${source}\n\nAfter.\n`;
    const loaded = loadMdx(document, 'mdx');
    expect(Object.values(loaded.value).map((block) => block.type)).toContain(
      'XPostGrid'
    );
    expect(
      saveMdx(loaded.value, loaded.session, () => {
        throw Error('Unexpected fallback');
      })
    ).toBe(document);
  });
  it('patches only the chosen card, retaining its markup and the other slot', () => {
    const next = replaceGridCard(
      source,
      0,
      setXPostLayout(card('First'), { align: 'right' }).source
    );
    expect(next.cards[0].post.align).toBe('right');
    expect(next.cards[1].source).toBe(card('Second'));
    expect(next.source.replace(' align="right"', '')).toBe(source);
    expect(
      parseXPostGrid(source).cards.map((item: any) => item.source)
    ).toEqual([card('First'), card('Second')]);
  });
  it('keeps unknown or dynamic group syntax as source instead of losing content', () => {
    for (const input of [
      source.replace('<XPostGrid>', '<XPostGrid columns={count}>'),
      source.replace(card('Second'), 'Commentary'),
      `import X from "x";\n\n${source}`,
    ]) {
      const loaded = loadMdx(input, 'mdx');
      expect(
        Object.values(loaded.value).some((block) => block.type === 'XPostGrid')
      ).toBe(false);
      expect(saveMdx(loaded.value, loaded.session, () => '')).toBe(input);
    }
  });
});
