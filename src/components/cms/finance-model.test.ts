import { expect, it } from 'vitest';
import { setFinanceView } from './finance-model';
import { loadMdx, saveMdx } from './mdx-adapter';

it('preserves MDX exactly and changes only finance view settings', () => {
  const source =
    'Before **bold**.\n\n<FinanceView month="2026-11" currency="TWD" />\n\nAfter.\n';
  const loaded = loadMdx(source, 'mdx');
  const block = Object.values(loaded.value).find(
    (b) => b.type === 'FinanceView'
  );
  expect(block).toBeDefined();
  expect(
    saveMdx(loaded.value, loaded.session, () => {
      throw Error('fallback');
    })
  ).toBe(source);
  if (!block) throw Error('Missing finance block');
  const element = block.value[0] as any;
  element.props = {
    ...element.props,
    ...setFinanceView(element.props.source, { month: '2026-10' }),
  };
  expect(saveMdx(loaded.value, loaded.session, () => '')).toBe(
    source.replace('2026-11', '2026-10')
  );
  expect(() =>
    setFinanceView(element.props.source, { month: '2026-13' })
  ).toThrow();
});
it('keeps dynamic and unknown finance syntax in source', () => {
  for (const source of [
    '<FinanceView month={month} />',
    '<FinanceView private="yes" />',
    'import View from "x";\n\n<FinanceView />',
  ]) {
    const loaded = loadMdx(source, 'mdx');
    expect(
      Object.values(loaded.value).some((b) => b.type === 'FinanceView')
    ).toBe(false);
    expect(saveMdx(loaded.value, loaded.session, () => '')).toBe(source);
  }
});
