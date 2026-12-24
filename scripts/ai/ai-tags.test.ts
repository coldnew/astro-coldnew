import { expect, test, vi } from 'vitest';
import { suggestPageTags } from './ai-tags.mjs';

const payload = {
  title: 'Astro 筆記',
  markdown: '使用 React 建立互動元件。',
  tags: ['Astro'],
  existingTags: ['Astro', 'React', 'TypeScript'],
};
test('suggestions reuse canonical workspace tags first, remove selected and duplicates, and never write', async () => {
  const generate = vi.fn().mockResolvedValue({
    text: JSON.stringify({
      tags: ['新標籤', 'react', 'React', '#Astro', 'TypeScript', '', 'a,b', 42],
    }),
  });
  const result = await suggestPageTags(generate, payload);
  expect(result.suggestions).toEqual([
    { tag: 'React', existing: true },
    { tag: 'TypeScript', existing: true },
    { tag: '新標籤', existing: false },
  ]);
  const sent = JSON.parse(generate.mock.calls[0][0].context);
  expect(sent).toEqual({
    title: payload.title,
    body: payload.markdown,
    currentTags: payload.tags,
    existingTags: payload.existingTags,
  });
  expect(payload.tags).toEqual(['Astro']);
});
test('accepts fenced JSON, caps results, and supports no suggestions', async () => {
  expect(
    (
      await suggestPageTags(
        async () => ({ text: '```json\n{"tags":[]}\n```' }),
        payload
      )
    ).suggestions
  ).toEqual([]);
  const suggestions = Array.from({ length: 10 }, (_, index) => `Tag${index}`);
  expect(
    (
      await suggestPageTags(
        async () => ({ text: JSON.stringify({ tags: suggestions }) }),
        payload
      )
    ).suggestions
  ).toHaveLength(6);
});
test('invalid input and malformed model output fail without exposing the answer', async () => {
  const generate = vi.fn();
  await expect(
    suggestPageTags(generate, { ...payload, markdown: 'x'.repeat(60001) })
  ).rejects.toThrow('過長');
  await expect(
    suggestPageTags(generate, { ...payload, existingTags: 'bad' })
  ).rejects.toThrow('清單');
  expect(generate).not.toHaveBeenCalled();
  await expect(
    suggestPageTags(async () => ({ text: 'PRIVATE_BAD_REPLY' }), payload)
  ).rejects.toThrow('有效的標籤');
});
test('provider failures propagate and cancellation discards results', async () => {
  await expect(
    suggestPageTags(async () => {
      throw new Error('provider unavailable');
    }, payload)
  ).rejects.toThrow('provider unavailable');
  const controller = new AbortController();
  await expect(
    suggestPageTags(
      async () => {
        controller.abort();
        return { text: '{"tags":["React"]}' };
      },
      payload,
      controller.signal
    )
  ).rejects.toThrow();
});

test('each invalid field is named in its own message', async () => {
  const generate = vi.fn();
  const { title: _title, ...noTitle } = payload;
  const { markdown: _markdown, ...noMarkdown } = payload;
  const { tags: _tags, ...noTags } = payload;
  const { existingTags: _existing, ...noExisting } = payload;
  const messages: Record<string, string> = {};
  for (const [name, input] of Object.entries({
    'no title': noTitle,
    'no markdown': noMarkdown,
    'long title': { ...payload, title: 'x'.repeat(501) },
    'long markdown': { ...payload, markdown: 'x'.repeat(60001) },
    'no tags': noTags,
    'no existing tags': noExisting,
    'too many tags': { ...payload, tags: Array(51).fill('a') },
    'bad tag': { ...payload, existingTags: ['x'.repeat(81)] },
  }))
    messages[name] = await suggestPageTags(generate, input).then(
      () => 'resolved',
      (error: Error) => error.message
    );
  expect(messages).toEqual({
    'no title': '缺少筆記標題欄位 title，無法建議標籤',
    'no markdown': '缺少筆記正文欄位 markdown，無法建議標籤',
    'long title': '筆記標題過長，請先縮短標題再建議標籤（最多 500 字元）',
    'long markdown': '筆記內容過長，請先縮短內容再建議標籤（最多 60,000 字元）',
    'no tags': '缺少目前標籤欄位 tags，或其格式不是字串清單',
    'no existing tags': '缺少既有標籤欄位 existingTags，或其格式不是字串清單',
    'too many tags': '目前標籤欄位 tags 的標籤清單過長（最多 50 個）',
    'bad tag':
      '既有標籤欄位 existingTags 含有無效或過長的標籤（每個最多 80 字元）',
  });
  expect(generate).not.toHaveBeenCalled();
});
