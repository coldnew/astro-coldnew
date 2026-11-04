import { expect, test } from 'vitest';
import { articleDates, articleSummary } from './article-content';

test('MDX summaries preserve inline code and links without code or JSX expressions', () => {
  expect(
    articleSummary(
      {},
      'import X from "x";\n\n我們寫 `main()` 作為 [入口](https://example.com)。\n\n```js\nsecret()\n```\n\n<Callout>保留文字 {secret}</Callout>'
    )
  ).toBe('我們寫 main() 作為 入口。 保留文字');
});
test('summary precedence and conversion placeholder fallback', () => {
  expect(
    articleSummary({ description: 'Generated from Org-mode' }, '正文')
  ).toBe('正文');
  expect(articleSummary({ excerpt: '摘要', description: '描述' }, '正文')).toBe(
    '摘要'
  );
});
test('publication and modification dates are distinct and normalized', () => {
  expect(
    articleDates({ date: '2020-01-01', updated: '2021-01-01' }).modified
  ).toBe('2021-01-01T00:00:00.000Z');
  expect(
    articleDates({ date: '2020-01-01', updatedDate: '2019-01-01' }).modified
  ).toBeUndefined();
});
