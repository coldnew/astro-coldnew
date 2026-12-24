// @ts-check
// Loaded on first use: libvips costs the server ~20 MB it only needs for images.
const loadSharp = async () => (await import('sharp')).default;

import { githubRepository } from '../../src/lib/github-card.ts';
import { ContentError } from '../content/content-errors.mjs';

/**
 * @param {Response} response
 * @param {number} limit
 */
async function limited(response, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > limit) throw new ContentError('GitHub 回覆超過讀取上限。', 502);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const clip = (/** @type {unknown} */ value, /** @type {number} */ size) =>
  typeof value === 'string' ? value.trim().slice(0, size) : '';
const count = (/** @type {any} */ value) =>
  Number.isSafeInteger(value) && value >= 0 ? String(value) : '';

/**
 * @param {{ fetchImpl?: typeof fetch, saveAvatar: (bytes: Buffer) => Promise<string>, now?: () => Date }} options
 */
export function createGitHubService({
  fetchImpl = fetch,
  saveAvatar,
  now = () => new Date(),
}) {
  /** @param {unknown} value */
  async function preview(value) {
    let target;
    try {
      target = githubRepository(/** @type {string} */ (value));
    } catch (error) {
      throw new ContentError(/** @type {Error} */ (error).message, 400);
    }
    const signal = AbortSignal.timeout(10000);
    let response;
    try {
      response = await fetchImpl(
        `https://api.github.com/repos/${target.owner}/${target.repo}`,
        {
          signal,
          redirect: 'error',
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'notes-github-card',
            'X-GitHub-Api-Version': '2022-11-28',
          },
        }
      );
    } catch {
      throw new ContentError(
        '無法連線到 GitHub，或 repo 已搬移；請確認目前網址。',
        502
      );
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      if ([403, 429].includes(response.status))
        throw new ContentError(
          'GitHub 讀取額度已用完或暫時拒絕存取，請稍後明確重試。',
          429
        );
      if (response.status === 404)
        throw new ContentError(
          '找不到公開 GitHub repo；私人 repo 不支援。',
          404
        );
      throw new ContentError(
        `GitHub 回應 ${response.status}，未更新卡片。`,
        502
      );
    }
    let data;
    try {
      data = JSON.parse((await limited(response, 512 * 1024)).toString('utf8'));
    } catch (error) {
      if (error instanceof ContentError) throw error;
      throw new ContentError('GitHub 回覆不是有效的 repository 資料。', 502);
    }
    let repo;
    try {
      repo = githubRepository(`https://github.com/${data.full_name}`);
    } catch {
      throw new ContentError('GitHub 回傳的 repo 身分無效。', 502);
    }
    if (
      data.private !== false ||
      repo.url.toLowerCase() !== target.url.toLowerCase()
    )
      throw new ContentError('GitHub 回傳的公開 repo 身分不符。', 502);
    let avatar = '',
      warning = '';
    try {
      const source = new URL(data.owner?.avatar_url);
      if (
        source.protocol !== 'https:' ||
        source.hostname !== 'avatars.githubusercontent.com' ||
        source.port ||
        source.username ||
        source.password
      )
        throw new Error('avatar host');
      const picture = await fetchImpl(source.href, {
        signal,
        redirect: 'error',
        headers: { Accept: 'image/*' },
      });
      if (
        !picture.ok ||
        !/^image\/(?:png|jpeg|webp|gif|avif)(?:;|$)/i.test(
          picture.headers.get('content-type') ?? ''
        )
      ) {
        await picture.body?.cancel().catch(() => {});
        throw new Error('avatar unavailable');
      }
      const bytes = await (await loadSharp())(
        await limited(picture, 5 * 1024 * 1024),
        {
          limitInputPixels: 16 * 1024 * 1024,
        }
      )
        .rotate()
        .resize(96, 96, { fit: 'cover', withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer();
      avatar = await saveAvatar(bytes);
    } catch {
      warning = '作者頭像未能下載；可保留文字卡片，稍後重新讀取。';
    }
    return {
      card: {
        url: repo.url,
        description: clip(data.description, 1000),
        stars: count(data.stargazers_count),
        forks: count(data.forks_count),
        language: clip(data.language, 80),
        license: clip(
          data.license?.spdx_id === 'NOASSERTION'
            ? data.license?.name
            : data.license?.spdx_id,
          100
        ),
        avatar,
        fetchedAt: now().toISOString(),
        archived: data.archived === true,
      },
      warning,
    };
  }
  return { preview };
}
