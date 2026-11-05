import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from '../components/cms/mdx-adapter';
import { migrateImageGrids } from './migrate-image-grids';

const legacy =
  '<div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-6 my-6"><div>\n\n**First & label**\n\n![one](a%20b.png "title")\n\n</div><div>\n\n**Second**\n\n![two](c.png)\n\n</div></div>';
test('migration keeps image syntax, labels and unrelated source and is idempotent', () => {
  const source = `Before\n\n${legacy}\n\nAfter\n`;
  const result = migrateImageGrids(source);
  expect(result.count).toBe(1);
  expect(result.markdown).toContain('<ImageGrid columns="2">');
  expect(result.markdown).toContain('title="First &amp; label"');
  expect(result.markdown).toContain('![one](a%20b.png "title")');
  expect(result.markdown.startsWith('Before\n\n')).toBe(true);
  expect(result.markdown.endsWith('\n\nAfter\n')).toBe(true);
  expect(migrateImageGrids(result.markdown).count).toBe(0);
  const projected = loadMdx(result.markdown);
  expect(
    Object.values(projected.value).some(
      (block) => block.type === 'ImageGallery'
    )
  ).toBe(true);
  expect(saveMdx(projected.value, projected.session)).toBe(result.markdown);
});
test('only a changed image slot is rewritten in the shared grid', () => {
  const source = migrateImageGrids(legacy).markdown;
  const { value, session } = loadMdx(source);
  const root = Object.values(value)[0].value[0] as any;
  root.children[0].children[0].props.alt = 'Changed';
  const saved = saveMdx(value, session);
  expect(saved).toContain('![Changed](a%20b.png "title")');
  expect(saved).toContain('title="First &amp; label"');
  expect(saved).toContain('![two](c.png)');
});
test('dynamic grid props and mixed code layouts are preserved as source', () => {
  for (const source of [
    '<ImageGrid columns={settings.columns}><ImageGridItem>\n\n![x](a.png)\n\n</ImageGridItem></ImageGrid>',
    legacy.replace('![two](c.png)', '```js\nconst x = 1;\n```'),
  ]) {
    expect(migrateImageGrids(source).count).toBe(0);
    const projected = loadMdx(source);
    expect(saveMdx(projected.value, projected.session)).toBe(source);
  }
});

test.each([
  legacy,
  migrateImageGrids(legacy).markdown,
])('removing one image preserves other slots and removes only its empty cell', (source) => {
  const { value, session } = loadMdx(source);
  const root = Object.values(value)[0].value[0] as any;
  const original = structuredClone(root.children);
  root.children.splice(0, 1);
  const saved = saveMdx(value, session);
  expect(saved).not.toContain('![one]');
  expect(saved).not.toContain('First &');
  expect(saved).toContain('![two](c.png)');
  expect(saved).toContain('Second');
  const projected = loadMdx(saved);
  expect(Object.values(projected.value)[0].type).toBe('ImageGallery');
  expect(saveMdx(projected.value, projected.session)).toBe(saved);
  root.children = original;
  expect(saveMdx(value, session)).toBe(source);
});
