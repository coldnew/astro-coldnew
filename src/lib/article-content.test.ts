import { expect, test } from 'vitest';
import {
  articleDates,
  articleSummary,
  articleSummaryDetails,
  clipSnippet,
  metaDescription,
  snippetText,
} from './article-content';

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

test('automatic summaries stop at the first standalone excerpt boundary and respect manual metadata', () => {
  const body =
    '摘要的 **重點**與 [連結](https://example.com)。\r\n\r\n{/* more */}\r\n\r\n完整文章不應出現在摘要。\r\n\r\n{/* more */}\r\n\n後文';
  expect(articleSummary({}, body)).toBe('摘要的 重點與 連結。');
  expect(articleSummary({}, 'Intro\n\n<!-- more -->\n\nBody')).toBe('Intro');
  expect(articleSummary({}, '{/* more */}\n\nBody')).toBe('');
  expect(articleSummary({ description: '手動摘要' }, body)).toBe('手動摘要');
  expect(articleSummary({ description: 'Generated from Org-mode' }, body)).toBe(
    '摘要的 重點與 連結。'
  );
});

test('comments inside code, inline expressions and unrelated MDX are not excerpt boundaries', () => {
  expect(
    articleSummary({}, 'Before\n\n```mdx\n{/* more */}\n```\n\nAfter')
  ).toBe('Before After');
  expect(articleSummary({}, 'Before {/* more */} after')).toBe('Before after');
  expect(
    articleSummary({}, 'Before\n\n{/* ordinary comment */}\n\nAfter')
  ).toBe('Before After');
});

test('public summary previews expose the same source and text as the RSS resolver', () => {
  for (const [data, body, source] of [
    [{ aiSummary: 'AI', excerpt: 'manual' }, 'body', '手動 excerpt'],
    [{ aiSummary: 'AI', description: 'mine' }, 'body', '文章描述'],
    [{ aiSummary: 'AI' }, 'Before\n\n{/* more */}\n\nAfter', 'AI 摘要'],
    [
      { aiSummary: 'AI', description: 'Generated from Org-mode' },
      'body',
      'AI 摘要',
    ],
    [{ aiSummary: ' ', excerpt: 'manual' }, 'body', '手動 excerpt'],
    [{ description: 'description' }, 'body', '文章描述'],
    [{}, 'Before\n\n{/* more */}\n\nAfter', '摘要分界'],
    [{}, '{/* more */}\n\nAfter', '摘要分界'],
    [{}, 'body', '正文'],
  ] as const) {
    const preview = articleSummaryDetails(data, body);
    expect(preview.source).toBe(source);
    expect(preview.text).toBe(articleSummary(data, body));
  }
});

test('meta descriptions skip headings, join CJK lines and stop at a sentence', () => {
  const body = `第一段的內容
接在下一行，講 AI 工具。

## 撰寫計畫

| 欄 | 值 |
| - | - |
| a | b |

${'很長的句子'.repeat(30)}。`;
  expect(metaDescription({}, body, 30)).toBe(
    '第一段的內容接在下一行，講 AI 工具。'
  );
  expect(metaDescription({ description: '手動描述' }, body)).toBe('手動描述');
  expect(
    metaDescription({}, 'Intro text.\n\n{/* more */}\n\n## Heading\n\nBody')
  ).toBe('Intro text. Body');
});

test('a short automatic teaser continues with the body; written ones do not', () => {
  const body = `欸，妳知道要弄碎一個人，最簡單的方法是什麼嗎？

{/* more */}

我想了很久，答案其實很簡單。${'後面還有很多說明文字'.repeat(10)}。`;
  const text = metaDescription({}, body);
  expect(
    text.startsWith('欸，妳知道要弄碎一個人，最簡單的方法是什麼嗎？我想了很久')
  ).toBe(true);
  expect([...text].length).toBeGreaterThanOrEqual(60);
  expect([...text].length).toBeLessThanOrEqual(111);
  expect(metaDescription({ description: '手動描述' }, body)).toBe('手動描述');
});

test('paragraph breaks get a comma only where the text has none', () => {
  expect(
    snippetText('變化很多\n\n以前身為研發人員。\n\n然後\n分配給組員')
  ).toBe('變化很多，以前身為研發人員。然後分配給組員');
  expect(snippetText('Use AI\n\nto write')).toBe('Use AI to write');
  expect(snippetText('就好了\n\n：有這麼容易嗎？')).toBe(
    '就好了：有這麼容易嗎？'
  );
});

test('snippets fall back to a clause boundary or a hard cut', () => {
  expect(clipSnippet('甲乙丙丁，戊己庚辛壬癸', 8)).toBe('甲乙丙丁…');
  expect(clipSnippet('一二三四五六七八九十', 5)).toBe('一二三四五…');
  expect(clipSnippet('短句', 5)).toBe('短句');
});
