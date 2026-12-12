import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { digest, verifyReleaseAssets } from './release-artifacts.mjs';
import { git, parseVersion } from './release-version.mjs';

/** Highest earlier vMAJOR.MINOR.PATCH tag, for GitHub's compare link. */
export function previousReleaseTag(root, tag) {
  const key = (name) => parseVersion(name.slice(1));
  const order = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const current = key(tag);
  return (
    git(root, 'tag', '--list', 'v*')
      .split('\n')
      .filter((name) => /^v\d+\.\d+\.\d+$/.test(name))
      .map((name) => ({ name, version: key(name) }))
      .filter((item) => order(item.version, current) < 0)
      .sort((a, b) => order(a.version, b.version))
      .at(-1)?.name ?? null
  );
}

const COMMIT_GROUPS = [
  ['feat', '新功能'],
  ['fix', '修正'],
  ['perf', '效能'],
  ['refactor', '重構'],
  ['docs', '文件'],
  ['test', '測試'],
  ['build', '建置'],
  ['ci', '持續整合'],
  ['style', '樣式'],
  ['revert', '還原'],
  ['chore', '雜項'],
];
const MAX_COMMITS = 400;

/**
 * Commits after the previous tag, grouped by Conventional Commit type under
 * zh-TW headings. Subjects stay as written in Git history.
 */
export function commitSection(root, tag, previous) {
  const range = previous ? `${previous}..${tag}` : tag;
  const lines = git(root, 'log', '--no-merges', '--format=%h%x09%s', range)
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, ...rest] = line.split('\t');
      return { hash, subject: rest.join('\t') };
    });
  if (!lines.length) return '';
  const groups = new Map(COMMIT_GROUPS.map(([, title]) => [title, []]));
  groups.set('其他', []);
  for (const commit of lines.slice(0, MAX_COMMITS)) {
    const [prefix, type, scope, breaking] =
      commit.subject.match(/^(\w+)(?:\(([^)]*)\))?(!)?:\s*/) ?? [];
    const title = COMMIT_GROUPS.find(([name]) => name === type)?.[1];
    // The heading already names the type; keep the scope and breaking mark.
    const text = title
      ? `${breaking ? '**破壞性變更** ' : ''}${scope ? `**${scope}**：` : ''}${commit.subject.slice(prefix.length)}`
      : commit.subject;
    groups.get(title ?? '其他').push(`- ${text}（\`${commit.hash}\`）`);
  }
  const body = [...groups]
    .filter(([, items]) => items.length)
    .map(([title, items]) => `### ${title}\n\n${items.join('\n')}`)
    .join('\n\n');
  const more =
    lines.length > MAX_COMMITS
      ? `\n\n另有 ${lines.length - MAX_COMMITS} 筆提交，請見完整變更紀錄。`
      : '';
  return `## 提交紀錄（${lines.length} 筆）\n\n${body}${more}`;
}

/** GitHub's generated notes with their fixed English wording in zh-TW. */
export function localizeGeneratedNotes(generated = '') {
  return generated
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^## What's Changed$/m, '## 合併的 Pull Request')
    .replace(/^## New Contributors$/m, '## 新貢獻者')
    .replace(
      /^\* (.+) by (@[\w-]+(?:\[bot\])?) in (https:\/\/\S+)$/gm,
      '* $1（$2，$3）'
    )
    .replace(
      /^\* (@[\w-]+(?:\[bot\])?) made their first contribution in (https:\/\/\S+)$/gm,
      '* $1 首次貢獻：$2'
    )
    .replace(/^\*\*Full Changelog\*\*: (\S+)$/m, '**完整變更紀錄**：$1')
    .trim();
}

/** The changelog section, then the commit list and GitHub's generated notes, all in zh-TW. */
export const releaseBody = (notes, generated, commits = '') => {
  const extra = [commits, localizeGeneratedNotes(generated)]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join('\n\n');
  return extra ? `${notes}\n\n${extra}\n` : notes;
};

/** No tag creation, tag mutation, asset replacement or website deployment. */
export async function publishGitHubRelease({
  root,
  tag,
  directory,
  repository,
  token,
  fetchImpl = fetch,
}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !token)
    throw new Error('Expected repository and release token.');
  const local = await verifyReleaseAssets(root, tag, directory);
  const base = `https://api.github.com/repos/${repository}`;
  const request = async (
    url,
    { method = 'GET', body, raw = false, upload = false, optional = false } = {}
  ) => {
    // `raw`: download asset bytes (binary Accept). `upload`: send bytes; the
    // upload endpoint answers JSON and refuses a binary Accept with 415.
    const response = await fetchImpl(url, {
      method,
      signal: AbortSignal.timeout(120_000),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: raw
          ? 'application/octet-stream'
          : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body
          ? {
              'Content-Type': upload
                ? 'application/octet-stream'
                : 'application/json',
            }
          : {}),
      },
      ...(body ? { body: upload ? body : JSON.stringify(body) } : {}),
    });
    if (optional && response.status === 404) return null;
    if (!response.ok)
      throw new Error(
        `GitHub release API ${method} failed (${response.status}).`
      );
    return raw ? Buffer.from(await response.arrayBuffer()) : response.json();
  };
  const verifyRemote = async () => {
    const ref = await request(
      `${base}/git/ref/tags/${encodeURIComponent(tag)}`
    );
    if (ref.object?.type !== 'tag' || ref.object.sha !== local.tagObject)
      throw new Error('Remote annotated tag changed or differs from source.');
    const object = await request(`${base}/git/tags/${ref.object.sha}`);
    if (object.object?.type !== 'commit' || object.object.sha !== local.commit)
      throw new Error('Remote tag commit differs from source.');
    const master = await request(`${base}/git/ref/heads/master`);
    const comparison = await request(
      `${base}/compare/${local.commit}...${master.object.sha}`
    );
    if (
      !['ahead', 'identical'].includes(comparison.status) ||
      comparison.merge_base_commit?.sha !== local.commit
    )
      throw new Error('Release commit is not in remote master history.');
  };
  await verifyRemote();
  let release = await request(
    `${base}/releases/tags/${encodeURIComponent(tag)}`,
    { optional: true }
  );
  if (!release) {
    for (let page = 1; ; page++) {
      const entries = await request(
        `${base}/releases?per_page=100&page=${page}`
      );
      const matches = entries.filter((item) => item.tag_name === tag);
      if (matches.length > 1 || (release && matches.length))
        throw new Error('Duplicate draft releases for this tag.');
      if (matches.length) release = matches[0];
      if (entries.length < 100) break;
    }
  }
  const reused = Boolean(release && !release.draft);
  if (!release) {
    const previous = previousReleaseTag(root, tag);
    const generated = await request(`${base}/releases/generate-notes`, {
      method: 'POST',
      body: {
        tag_name: tag,
        target_commitish: local.commit,
        ...(previous ? { previous_tag_name: previous } : {}),
        configuration_file_path: '.github/release.yml',
      },
    });
    release = await request(`${base}/releases`, {
      method: 'POST',
      body: {
        tag_name: tag,
        target_commitish: local.commit,
        name: tag,
        body: releaseBody(
          local.notes,
          generated.body,
          commitSection(root, tag, previous)
        ),
        draft: true,
        prerelease: false,
      },
    });
  }
  if (
    release.tag_name !== tag ||
    release.name !== tag ||
    release.target_commitish !== local.commit ||
    // The changelog section must be unchanged; GitHub's generated part may follow it.
    !(
      release.body === local.notes ||
      release.body?.startsWith(`${local.notes}\n\n`)
    ) ||
    release.prerelease
  )
    throw new Error(
      'Existing Release name, source or notes differ; nothing was overwritten.'
    );
  const assets = await request(
    `${base}/releases/${release.id}/assets?per_page=100`
  );
  const expectedNames = [
    'release-manifest.json',
    ...local.assets.map((item) => item.name),
  ];
  if (
    assets.length > expectedNames.length ||
    new Set(assets.map((item) => item.name)).size !== assets.length ||
    assets.some((item) => !expectedNames.includes(item.name))
  )
    throw new Error('Unexpected or duplicate existing release assets.');
  const download = (asset) =>
    request(`${base}/releases/assets/${asset.id}`, { raw: true });
  let original = local;
  const remoteManifest = assets.find(
    (asset) => asset.name === 'release-manifest.json'
  );
  if (remoteManifest) {
    original = JSON.parse((await download(remoteManifest)).toString('utf8'));
    // Rebuild timestamps may differ; accept a previously verified build of this exact source.
    for (const key of [
      'format',
      'version',
      'tag',
      'commit',
      'tagObject',
      'notes',
    ])
      if (original[key] !== local[key])
        throw new Error('Existing release manifest source differs.');
    for (const kind of ['blog', 'notes'])
      for (const key of [
        'version',
        'sourceVersion',
        'tag',
        'commit',
        'dirty',
        'channel',
      ])
        if (original.builds?.[kind]?.[key] !== local.builds[kind][key])
          throw new Error('Existing artifact provenance differs.');
    if (
      original.assets?.length !== 2 ||
      original.assets.some(
        (item, index) =>
          item.name !== local.assets[index].name ||
          !/^[a-f0-9]{64}$/.test(item.sha256)
      )
    )
      throw new Error('Invalid existing release asset manifest.');
  } else if (!release.draft || assets.length)
    throw new Error(
      'Existing Release has assets without a provenance manifest.'
    );
  const uploads = [
    {
      name: 'release-manifest.json',
      bytes: await readFile(path.join(directory, 'release-manifest.json')),
    },
    ...(await Promise.all(
      local.assets.map(async (item) => ({
        name: item.name,
        bytes: await readFile(path.join(directory, item.name)),
      }))
    )),
  ];
  for (const upload of uploads) {
    const existing = assets.find((item) => item.name === upload.name);
    const expected = original.assets.find((item) => item.name === upload.name);
    if (existing) {
      if (expected) {
        const bytes = await download(existing);
        if (bytes.length !== expected.size || digest(bytes) !== expected.sha256)
          throw new Error(
            'Existing release asset differs from recorded checksum.'
          );
      }
      continue;
    }
    if (!release.draft)
      throw new Error('Published Release is missing required assets.');
    if (
      expected &&
      (upload.bytes.length !== expected.size ||
        digest(upload.bytes) !== expected.sha256)
    )
      throw new Error(
        'Draft requires its original build artifacts; rerun the failed Release job without rebuilding.'
      );
    // Use our fixed repository URL, never a response-provided upload URL.
    await request(
      `https://uploads.github.com/repos/${repository}/releases/${release.id}/assets?name=${encodeURIComponent(upload.name)}`,
      { method: 'POST', body: upload.bytes, upload: true }
    );
  }
  await verifyRemote();
  if (release.draft) {
    // All expected assets are present before making the draft public.
    release = await request(`${base}/releases/${release.id}`, {
      method: 'PATCH',
      body: { draft: false },
    });
  }
  return { tag, commit: local.commit, url: release.html_url, reused };
}
