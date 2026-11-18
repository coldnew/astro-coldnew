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
