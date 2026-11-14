import type { SlateElement } from '@yoopta/editor';
import { assert, expect, it } from 'vitest';
import { planIncrementalMdx } from './incremental-mdx';
import { loadMdx, saveMdx } from './mdx-adapter';

it('keeps every block ID and unchanged block objects, parsing just the changed paragraph', () => {
  const before = 'First.\n\nSecond.\n\n<Unknown keep={{ value: true }} />\n';
  const loaded = loadMdx(before);
  const blocks = Object.values(loaded.value);
  const target = before.replace('Second.', 'Updated second.');
  const plan = planIncrementalMdx(loaded.value, loaded.session, target);
  assert(plan);
  expect(plan).toBeDefined();
  expect(plan.changed).toEqual([blocks[1].id]);
  expect(Object.keys(plan.value)).toEqual(Object.keys(loaded.value));
  expect(plan.value[blocks[0].id]).toBe(blocks[0]);
  expect(plan.value[blocks[2].id]).toBe(blocks[2]);
  expect(saveMdx(plan.value, plan.session)).toBe(target);
  expect(saveMdx(loaded.value, loaded.session)).toBe(before);
});
it('retains local edits and raw source on successive remote updates', () => {
  const loaded = loadMdx('Local.\n\nRemote.\n');
  const local = Object.values(loaded.value)[0];
  (local.value[0] as SlateElement).children = [{ text: 'Local editing.' }];
  const target = 'Local editing.\n\nRemote editing.\n';
  const plan = planIncrementalMdx(loaded.value, loaded.session, target);
  assert(plan);
  expect(saveMdx(plan.value, plan.session)).toBe(target);
  const again = planIncrementalMdx(
    plan.value,
    plan.session,
    target.replace('Remote editing.', 'Remote again.')
  );
  assert(again);
  expect(Object.keys(again.value)).toEqual(Object.keys(loaded.value));
  expect(saveMdx(again.value, again.session)).toBe(
    target.replace('Remote editing.', 'Remote again.')
  );
});
it('preserves code metadata and unchanged ESM/JSX through full fallback', () => {
  const source = '```ts title="Keep"\nconst x = 1;\n```\n\nText.\n';
  const loaded = loadMdx(source);
  const plan = planIncrementalMdx(
    loaded.value,
    loaded.session,
    source.replace('x = 1', 'x = 2')
  );
  assert(plan);
  expect(saveMdx(plan.value, plan.session)).toBe(
    source.replace('x = 1', 'x = 2')
  );
  const context = loadMdx('import X from "x";\n\nText.\n');
  expect(
    planIncrementalMdx(
      context.value,
      context.session,
      'import X from "x";\n\nNew text.\n'
    )
  ).toBeUndefined();
});
it('falls back for split/merge, links, lists, definitions and invalid syntax without mutating the document', () => {
  for (const [before, after] of [
    ['One.\n', 'One.\n\nTwo.\n'],
    ['First.\n\nSecond.\n', 'First. Second.\n'],
    ['Text.\n', '[Link](https://example.com)\n'],
    ['- First\n- Second\n', '- Changed\n- Second\n'],
    [
      '[x]: https://example.com\n\nText.\n',
      '[x]: https://example.org\n\nText.\n',
    ],
  ]) {
    const loaded = loadMdx(before);
    expect(
      planIncrementalMdx(loaded.value, loaded.session, after)
    ).toBeUndefined();
    expect(saveMdx(loaded.value, loaded.session)).toBe(before);
  }
});
