import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from '../src/components/cms/mdx-adapter';
import {
  findXPostUrl,
  normalizeXPostUrl,
  writeXPostCard,
} from '../src/components/cms/x-post-model';
import { createTwitterService, parseXEmbed } from './twitter-service.mjs';

const url = 'https://x.com/example/status/12345';
const data = {
  author_name: 'Example & Author',
  author_url: 'https://x.com/example',
  html: '<blockquote class="twitter-tweet"><p>Hello &amp; 世界<br>Second &lt;line&gt; {code}<script>evil()</script></p>— Example <a href="https://x.com/example/status/12345?ref_src=x">March 21, 2006</a></blockquote>',
};
test('public snapshots decode text, ignore scripts and preserve attribution with stable UTC date', () => {
  const post = parseXEmbed(data, url, '2026-11-05T00:00:00.000Z');
  expect(post.text).toBe('Hello & 世界\nSecond <line> {code}');
  expect(post.timestamp).toBe('2006-03-21');
  expect(post.sourceUrl).toBe(url);
  const source = `${writeXPostCard(post)}\n`;
  const { value, session } = loadMdx(source);
  expect(Object.values(value)[0].type).toBe('XPostCard');
  expect(saveMdx(value, session)).toBe(source);
  expect((Object.values(value)[0].value[0] as any).props.post.text).toBe(
    post.text
  );
});
test('only known public status URLs are accepted and tracking is removed', () => {
  expect(
    normalizeXPostUrl('https://twitter.com/example/status/12345?s=20').url
  ).toBe(url);
  for (const bad of [
    'https://x.com.evil.test/example/status/12345',
    'http://127.0.0.1/status/12345',
    'https://x.com@evil.test/example/status/12345',
    'https://x.com/example',
    'https://x.com/example/article/12345',
  ])
    expect(() => normalizeXPostUrl(bad)).toThrow();
});
test('fetch uses the fixed official endpoint, omits scripts and caches snapshots without touching notes', async () => {
  let calls = 0;
  const service = createTwitterService({
    fetchImpl: async (endpoint: URL, options: RequestInit) => {
      calls++;
      expect(endpoint.origin).toBe('https://publish.x.com');
      expect(endpoint.searchParams.get('omit_script')).toBe('true');
      expect(options.redirect).toBe('error');
      return new Response(JSON.stringify(data));
    },
  });
  const first = await service.fetchPost(url);
  const second = await service.fetchPost(url);
  expect(first).toEqual(second);
  expect(calls).toBe(1);
});
test('AI receives only the post and failure does not discard the fetched original', async () => {
  const service = createTwitterService({
    fetchImpl: async () => new Response(JSON.stringify(data)),
    generate: async (payload: any) => {
      expect(payload.context).toContain('Hello & 世界');
      throw new Error('private-provider-details');
    },
  });
  const result = await service.importPost({ url, summarize: true });
  expect(result.post.author).toBe(data.author_name);
  expect(result.summary).toBe('');
  expect(result.summaryError).not.toContain('private-provider');
});
test('missing/protected posts and active HTML never become fabricated post content', async () => {
  const service = createTwitterService({
    fetchImpl: async () => new Response('private details', { status: 404 }),
  });
  await expect(service.fetchPost(url)).rejects.toMatchObject({ status: 502 });
  expect(() =>
    parseXEmbed({ ...data, html: '<script>fake()</script>' }, url)
  ).toThrow();
  const post = parseXEmbed(
    {
      ...data,
      author_name: 'A " /><Bad />',
      html: data.html.replace('Hello', 'import value from &quot;module&quot;'),
    },
    url
  );
  const source = writeXPostCard(post);
  expect(source).not.toContain('<Bad />');
  const projected = loadMdx(source);
  expect(Object.values(projected.value)[0].type).toBe('XPostCard');
});

test('URL extraction skips unrelated links and keeps a canonical selected post URL', () => {
  expect(
    findXPostUrl(
      'See https://example.com and https://twitter.com/example/status/12345?s=20.'
    )
  ).toBe(url);
  expect(findXPostUrl('https://x.com/example')).toBe('');
});

test('cancellation rejects cached snapshots before asking a model', async () => {
  let calls = 0;
  let modelCalls = 0;
  const service = createTwitterService({
    fetchImpl: async () => {
      calls++;
      return new Response(JSON.stringify(data));
    },
    generate: async () => {
      modelCalls++;
      return { text: 'unused' };
    },
  });
  await service.fetchPost(url);
  const controller = new AbortController();
  controller.abort();
  await expect(
    service.importPost({ url, summarize: true }, controller.signal)
  ).rejects.toMatchObject({ status: 499 });
  expect(calls).toBe(1);
  expect(modelCalls).toBe(0);
});
test('cancelling an in-flight fetch returns a cancellation and remains retryable', async () => {
  let retry = false;
  const service = createTwitterService({
    fetchImpl: async (_url: URL, options: RequestInit) => {
      if (retry) return new Response(JSON.stringify(data));
      return new Promise<Response>((_resolve, reject) => {
        options.signal?.addEventListener(
          'abort',
          () => reject(options.signal?.reason),
          { once: true }
        );
      });
    },
  });
  const controller = new AbortController();
  const pending = service.fetchPost(url, controller.signal);
  controller.abort();
  await expect(pending).rejects.toMatchObject({ status: 499 });
  retry = true;
  expect((await service.fetchPost(url)).author).toBe(data.author_name);
});
