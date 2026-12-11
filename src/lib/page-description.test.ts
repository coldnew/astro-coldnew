import { expect, test } from 'vitest';
import { describeWithTitles } from './page-description';

test('lists whole titles within the limit and marks the rest', () => {
  expect(
    describeWithTitles('標籤「Emacs」的 3 篇文章', ['甲', '乙', '丙'])
  ).toBe('標籤「Emacs」的 3 篇文章：〈甲〉、〈乙〉、〈丙〉。');
  const text = describeWithTitles(
    '前綴',
    Array.from({ length: 50 }, (_, i) => `第 ${i} 篇很長的文章標題`),
    60
  );
  expect([...text].length).toBeLessThanOrEqual(60);
  expect(text.endsWith('等。')).toBe(true);
  expect(text).not.toMatch(/〈[^〉]*$/);
  expect(describeWithTitles('沒有文章', [])).toBe('沒有文章。');
  expect(describeWithTitles('前綴', ['太長'.repeat(100)], 20)).toBe('前綴。');
  expect(
    describeWithTitles('標籤', ['Emacs（3 篇）'], undefined, { quoted: false })
  ).toBe('標籤：Emacs（3 篇）。');
  expect(describeWithTitles('前綴', [undefined, ' 甲 '])).toBe(
    '前綴：〈甲〉。'
  );
  expect(
    describeWithTitles('短', ['甲'], undefined, { context: '補充說明。' })
  ).toBe('短：〈甲〉。補充說明。');
  const long = '很長'.repeat(40);
  expect(describeWithTitles(long, [], undefined, { context: '補充' })).toBe(
    `${long}。`
  );
});
