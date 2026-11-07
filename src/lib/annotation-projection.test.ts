import { expect, test } from 'vitest';
import {
  createTextTarget,
  projectAnnotationText,
  resolveAnnotationTarget,
  targetFromEditorRange,
  targetFromSourceRange,
} from './annotation-projection.mjs';

const cp = (text: string, needle: string) =>
  Array.from(text.slice(0, text.indexOf(needle))).length;
test('projection reads formatted Chinese and emoji with source positions without changing MDX', () => {
  const source =
    '# 標題 😀\n\n中文 **粗體**、[連結](https://example.com)與 `x + y`。';
  const projection = projectAnnotationText(source);
  expect(projection.valid).toBe(true);
  expect(projection.text).toBe('標題 😀\n中文 粗體、連結與 x + y。');
  const start = source.indexOf('粗體'),
    end = source.indexOf('與');
  const target = targetFromSourceRange(projection, start, end);
  expect(target.quote.exact).toBe('粗體、連結');
  expect(
    resolveAnnotationTarget(projectAnnotationText(source), target).state
  ).toBe('linked');
  expect(source).toContain('**粗體**');
});
test('entity and escape selections map whole characters and reject partial raw tokens', () => {
  const source = String.raw`A \*literal\* &amp; &#x1F600; &NotEqualTilde; Z`;
  const projection = projectAnnotationText(source);
  expect(projection.text).toBe('A *literal* & 😀 ≂̸ Z');
  const start = source.indexOf('&amp;');
  expect(targetFromSourceRange(projection, start, start + 5).quote.exact).toBe(
    '&'
  );
  expect(() => targetFromSourceRange(projection, start + 1, start + 3)).toThrow(
    '完整字元'
  );
  const emoji = source.indexOf('&#x1F600;');
  expect(targetFromSourceRange(projection, emoji, emoji + 9).quote.exact).toBe(
    '😀'
  );
});
test('position uses code points while editor offsets use UTF-16', () => {
  const source = '一😀二 **三**';
  const projection = projectAnnotationText(source);
  const block = projection.blocks[0];
  const target = targetFromEditorRange(projection, {
    sourceStart: block.sourceStart,
    sourceEnd: block.sourceEnd,
    text: '一😀二 三',
    start: 1,
    end: 3,
  });
  expect(target.position).toEqual({ start: 1, end: 2 });
  expect(target.quote.exact).toBe('😀');
  expect(() =>
    targetFromEditorRange(projection, {
      sourceStart: 0,
      sourceEnd: source.length,
      text: '一😀二 三',
      start: 1,
      end: 2,
    })
  ).toThrow('完整');
});
test('whitespace, hard breaks and padded inline code have deterministic mappings', () => {
  const source = 'A  B\nC  \nD `  x  ` and `` a`b ``';
  const projection = projectAnnotationText(source);
  expect(projection.text).toBe('A B C D x and a`b');
  expect(
    targetFromSourceRange(
      projection,
      source.indexOf('x'),
      source.indexOf('x') + 1
    ).quote.exact
  ).toBe('x');
});
test('unrelated paragraphs can change or move without using transient block IDs', () => {
  const source = 'Before\n\nImportant **claim** remains.\n\nAfter';
  const p = projectAnnotationText(source);
  const target = createTextTarget(
    p,
    cp(p.text, 'claim'),
    cp(p.text, 'claim') + 5
  );
  expect(
    resolveAnnotationTarget(
      projectAnnotationText(
        'New paragraph\n\nAfter\n\nImportant **claim** remains.'
      ),
      target
    ).state
  ).toBe('linked');
  expect(
    resolveAnnotationTarget(
      projectAnnotationText('Before\n\nDifferent text.\n\nAfter'),
      target
    ).state
  ).toBe('missing');
});
test('duplicate quotes require context; removing one identical occurrence never guesses the survivor', () => {
  const p = projectAnnotationText('Repeated.\n\nRepeated.');
  const target = createTextTarget(p, 0, 9);
  expect(target.occurrences).toBe(2);
  expect(resolveAnnotationTarget(p, target)).toMatchObject({
    state: 'linked',
    start: 0,
  });
  expect(
    resolveAnnotationTarget(projectAnnotationText('Repeated.'), target).state
  ).toBe('ambiguous');
  const distinct = projectAnnotationText(
    'First claim here.\n\nSecond claim there.'
  );
  const first = createTextTarget(
    distinct,
    cp(distinct.text, 'claim'),
    cp(distinct.text, 'claim') + 5
  );
  expect(
    resolveAnnotationTarget(projectAnnotationText('Second claim there.'), first)
      .state
  ).toBe('missing');
});
test('overlapping annotations are independent ranges rather than nested markup', () => {
  const p = projectAnnotationText('ABCDE');
  const a = createTextTarget(p, 0, 3),
    b = createTextTarget(p, 1, 4);
  expect(resolveAnnotationTarget(p, a)).toMatchObject({
    state: 'linked',
    start: 0,
    end: 3,
  });
  expect(resolveAnnotationTarget(p, b)).toMatchObject({
    state: 'linked',
    start: 1,
    end: 4,
  });
  expect(p.text).toBe('ABCDE');
});
test('unsupported MDX, components, code and cross-block selections cannot become guessed targets', () => {
  const source =
    'Normal.\n\n<Unknown value={secret}>Dynamic</Unknown>\n\n```js\nconst x=1\n```\n\nLater.';
  const p = projectAnnotationText(source);
  expect(p.text).toBe('Normal.\nLater.');
  expect(() => createTextTarget(p, 0, Array.from(p.text).length)).toThrow(
    '同一段落'
  );
  expect(projectAnnotationText('<Broken {').valid).toBe(false);
  expect(() =>
    targetFromSourceRange(
      p,
      source.indexOf('Dynamic'),
      source.indexOf('Dynamic') + 7
    )
  ).toThrow();
});
test('a changed inline context is retained as unanchored rather than moved to an unrelated phrase', () => {
  const p = projectAnnotationText('Private context claim original.');
  const target = createTextTarget(
    p,
    cp(p.text, 'claim'),
    cp(p.text, 'claim') + 5
  );
  expect(
    resolveAnnotationTarget(
      projectAnnotationText('Completely different claim elsewhere.'),
      target
    ).state
  ).toBe('missing');
});
