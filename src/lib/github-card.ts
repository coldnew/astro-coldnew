/** A repository root only; issues, profiles and arbitrary fetch targets are not cards. */
export function githubRepository(value: string) {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error('請輸入 GitHub repository 完整網址。');
  }
  const parts = url.pathname.replace(/\/+$/, '').split('/').slice(1);
  const owner = parts[0],
    repo = parts[1]?.replace(/\.git$/, '');
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    !['github.com', 'www.github.com'].includes(url.hostname) ||
    url.port ||
    url.username ||
    url.password ||
    parts.length !== 2 ||
    !/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(owner ?? '') ||
    !/^[\w.-]{1,100}$/.test(repo ?? '') ||
    ['.', '..'].includes(repo)
  )
    throw new Error(
      '請使用 https://github.com/owner/repository；個人頁、issue 與檔案網址不支援。'
    );
  return { owner, repo, url: `https://github.com/${owner}/${repo}` };
}

export type GitHubCardData = {
  url: string;
  description: string;
  stars: string;
  forks: string;
  language: string;
  license: string;
  avatar: string;
  fetchedAt: string;
  archived: boolean;
};

/** Local snapshots and copied published assets only; never remote avatar requests. */
export function githubAvatar(value: string) {
  if (/^\/blog\/(?:_github|_assets)\/[a-f0-9]{64}\.webp$/.test(value))
    return value;
  if (!value.startsWith('/') || value.startsWith('//')) return undefined;
  try {
    const url = new URL(value, 'https://notes.invalid');
    if (
      url.origin === 'https://notes.invalid' &&
      url.pathname === '/api/workspace/assets' &&
      /^_github\/[a-f0-9]{64}\.webp$/.test(url.searchParams.get('path') ?? '')
    )
      return value;
    if (
      url.origin === 'https://notes.invalid' &&
      url.pathname === '/api/workspace/publication-asset' &&
      /^[a-f0-9]{64}$/.test(url.searchParams.get('snapshot') ?? '') &&
      /^_assets\/[a-f0-9]{64}\.webp$/.test(url.searchParams.get('asset') ?? '')
    )
      return value;
  } catch {}
  return undefined;
}
