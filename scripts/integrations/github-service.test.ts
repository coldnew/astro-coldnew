import sharp from 'sharp';
import { expect, test } from 'vitest';
import { githubRepository } from '../../src/lib/github-card';
import { createGitHubService } from './github-service.mjs';

const data = {
  full_name: 'coldnew/example',
  private: false,
  description: 'An example <script>literal</script>',
  stargazers_count: 1234,
  forks_count: 0,
  language: 'TypeScript',
  license: { spdx_id: 'MIT' },
  archived: false,
  owner: { avatar_url: 'https://avatars.githubusercontent.com/u/123?v=4' },
};
test('repository URLs normalize roots and refuse non-repo or foreign URLs', () => {
  expect(
    githubRepository('https://github.com/coldnew/example.git/?tab=readme#top')
      .url
  ).toBe('https://github.com/coldnew/example');
  for (const value of [
    'https://github.com/coldnew',
    'https://github.com/coldnew/example/issues/1',
    'https://github.com.evil.test/a/b',
    'https://user:pass@github.com/a/b',
    'https://github.com:444/a/b',
    'javascript:alert(1)',
    'https://github.com/a/%2e%2e',
  ])
    expect(() => githubRepository(value)).toThrow();
});
test('official API metadata and a copied resized avatar form a static snapshot without credentials', async () => {
  const calls: string[] = [],
    saved: Buffer[] = [];
  const png = await sharp({
    create: { width: 128, height: 128, channels: 3, background: '#123456' },
  })
    .png()
    .toBuffer();
  const service = createGitHubService({
    fetchImpl: async (url, options) => {
      calls.push(String(url));
      expect(options.headers.Authorization).toBeUndefined();
      expect(options.redirect).toBe('error');
      return calls.length === 1
        ? Response.json(data)
        : new Response(png, { headers: { 'content-type': 'image/png' } });
    },
    saveAvatar: async (bytes) => {
      saved.push(bytes);
      return `/blog/_github/${'a'.repeat(64)}.webp`;
    },
    now: () => new Date('2026-11-10T00:00:00Z'),
  });
  const result = await service.preview('https://github.com/coldnew/example');
  expect(result).toMatchObject({
    warning: '',
    card: {
      url: 'https://github.com/coldnew/example',
      stars: '1234',
      forks: '0',
      language: 'TypeScript',
      license: 'MIT',
      fetchedAt: '2026-11-10T00:00:00.000Z',
      archived: false,
    },
  });
  expect(await sharp(saved[0]).metadata()).toMatchObject({
    format: 'webp',
    width: 96,
    height: 96,
  });
  expect(calls).toEqual([
    'https://api.github.com/repos/coldnew/example',
    'https://avatars.githubusercontent.com/u/123?v=4',
  ]);
});
test.each([
  403, 404, 429, 500,
])('API failure %s is explicit and never saves an avatar', async (status) => {
  const service = createGitHubService({
    fetchImpl: async () => new Response('', { status }),
    saveAvatar: () => {
      throw new Error('must not write');
    },
  });
  await expect(
    service.preview('https://github.com/coldnew/example')
  ).rejects.toMatchObject({
    status: status === 404 ? 404 : [403, 429].includes(status) ? 429 : 502,
  });
});
test('a missing avatar degrades with a visible warning, never follows external image URLs', async () => {
  let calls = 0;
  const service = createGitHubService({
    fetchImpl: async () => {
      calls++;
      return Response.json({
        ...data,
        owner: { avatar_url: 'http://127.0.0.1/private' },
      });
    },
    saveAvatar: () => {
      throw new Error('must not save');
    },
  });
  const result = await service.preview('https://github.com/coldnew/example');
  expect(result.card.avatar).toBe('');
  expect(result.warning).toMatch(/頭像/);
  expect(calls).toBe(1);
});
test('private, mismatched, malformed and oversized API data are rejected', async () => {
  for (const payload of [
    { ...data, private: true },
    { ...data, full_name: 'other/repo' },
    { full_name: 'bad' },
  ]) {
    const service = createGitHubService({
      fetchImpl: async () => Response.json(payload),
      saveAvatar: async () => '',
    });
    await expect(
      service.preview('https://github.com/coldnew/example')
    ).rejects.toThrow();
  }
  for (const content of ['not json', 'x'.repeat(512 * 1024 + 1)]) {
    const service = createGitHubService({
      fetchImpl: async () => new Response(content),
      saveAvatar: async () => '',
    });
    await expect(
      service.preview('https://github.com/coldnew/example')
    ).rejects.toThrow();
  }
});
