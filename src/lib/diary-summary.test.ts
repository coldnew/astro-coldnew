import { expect, test } from 'vitest';
import { diaryWords, diaryWordsHash, parseDiarySummary } from './diary-summary';

test('the model reads words only, and the fingerprint ignores photos and the 補寫 note', () => {
  const day =
    '> [!WARNING]\n> 這是事後回顧補寫的日記。\n\n21:05 吃了拉麵\n\n![湯頭](./a.jpg)\n\n![](./b.jpg)\n';
  expect(diaryWords(day)).toBe('21:05 吃了拉麵\n\n（照片：湯頭）');
  expect(diaryWordsHash(day)).toBe(
    diaryWordsHash('21:05 吃了拉麵\n\n![湯頭](./c.jpg)')
  );
  expect(diaryWordsHash(day)).not.toBe(diaryWordsHash('21:05 吃了拉麵。'));
});

test('a reply is parsed from around a fence, and a made-up quote is dropped', () => {
  const words = '21:05 吃了拉麵，湯頭很濃';
  const reply = (quote: string) =>
    `\`\`\`json\n{"summary":"晚上吃了拉麵。","title":"一碗很濃的拉麵，真的很好吃","quote":"${quote}","followUp":""}\n\`\`\``;
  expect(parseDiarySummary(reply('湯頭很濃'), words)).toEqual({
    summary: '晚上吃了拉麵。',
    title: '一碗很濃的拉麵，真的很好',
    quote: '湯頭很濃',
    followUp: '',
  });
  expect(parseDiarySummary(reply('湯頭超級濃'), words).quote).toBe('');
  expect(parseDiarySummary('抱歉，我無法', words).summary).toBe('');
});

test('written days carry their saved summary', async () => {
  const { writtenEntries } = await import('./diary-queries');
  const [entry] = writtenEntries(
    [
      {
        id: '1',
        path: '2026-12-20.mdx',
        workspaceId: 'w',
        markdown: '散步',
        frontmatter: {
          daily: '2026-12-20',
          summary: '散步了。',
          summaryTitle: '散步',
          summaryQuote: '',
        },
      },
    ],
    'w'
  );
  expect(entry).toMatchObject({ summary: '散步了。', summaryTitle: '散步' });
  expect(entry).not.toHaveProperty('summaryQuote');
});
