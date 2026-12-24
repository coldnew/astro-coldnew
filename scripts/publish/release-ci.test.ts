import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import {
  assertSameBuildSource,
  buildInfo,
  notesBuildInfoPlugin,
  writeBuildInfo,
} from '../lib/build-info.mjs';
import {
  commitSection,
  localizeGeneratedNotes,
  previousReleaseTag,
  publishGitHubRelease,
} from '../lib/github-release.mjs';
import {
  assertReleaseBuilds,
  packageRelease,
  verifyReleaseAssets,
  verifyReleaseSource,
} from '../lib/release-artifacts.mjs';
import { git } from '../lib/release-version.mjs';

const roots: string[] = [];
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'release-ci-'));
  roots.push(root);
  const output = await mkdtemp(path.join(os.tmpdir(), 'release-assets-'));
  roots.push(output);
  await writeFile(path.join(root, '.gitignore'), 'dist/\ndist-notes/\n');
  await writeFile(path.join(root, 'package.json'), '{"version":"0.1.0"}\n');
  await writeFile(
    path.join(root, 'package-lock.json'),
    '{"version":"0.1.0","packages":{"":{"version":"0.1.0"}}}\n'
  );
  await writeFile(
    path.join(root, 'CHANGELOG.md'),
    '# Changes\n\n## Unreleased\n\n## v0.1.0 — 2026-11-16\n\n- Reliable notes.\n'
  );
  git(root, 'init', '-q');
  git(root, 'config', 'user.name', 'Release CI');
  git(root, 'config', 'user.email', 'ci@example.invalid');
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'test: source');
  git(root, 'tag', '-a', 'v0.1.0', '-m', 'Release');
  git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  const info = buildInfo(root, { RELEASE_TAG: 'v0.1.0' });
  for (const dir of ['dist', 'dist-notes']) {
    await writeBuildInfo(path.join(root, dir), info);
    await writeFile(path.join(root, dir, 'index.html'), '<p>Public UI</p>');
  }
  const manifest = await packageRelease(root, 'v0.1.0', output);
  return { root, output, info, manifest };
}
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true });
});

function api(manifest) {
  let release: any = null;
  const assets: any[] = [];
  const bytes = new Map<number, Buffer>();
  const writes: string[] = [];
  const generateRequests: Record<string, unknown>[] = [];
  let failUpload = false;
  let tagObject = manifest.tagObject;
  let ancestry = 'identical';
  const json = (value, status = 200) =>
    new Response(JSON.stringify(value), { status });
  const fetchImpl = async (url, options) => {
    const parsed = new URL(url);
    const endpoint = parsed.pathname;
    const method = options.method;
    if (method !== 'GET') writes.push(`${method} ${endpoint}`);
    if (endpoint.includes('/git/ref/tags/'))
      return json({ object: { type: 'tag', sha: tagObject } });
    if (endpoint.includes('/git/tags/'))
      return json({ object: { type: 'commit', sha: manifest.commit } });
    if (endpoint.endsWith('/git/ref/heads/master'))
      return json({ object: { sha: manifest.commit } });
    if (endpoint.includes('/compare/'))
      return json({
        status: ancestry,
        merge_base_commit: { sha: manifest.commit },
      });
    if (endpoint.includes('/releases/tags/'))
      return release && !release.draft ? json(release) : json({}, 404);
    if (endpoint.endsWith('/releases') && method === 'GET')
      return json(release ? [release] : []);
    if (endpoint.endsWith('/releases/generate-notes') && method === 'POST') {
      generateRequests.push(JSON.parse(options.body));
      return json({
        name: 'v0.1.0',
        body: '**Full Changelog**: https://github.com/example/blog/commits/v0.1.0',
      });
    }
    if (endpoint.endsWith('/releases') && method === 'POST') {
      release = {
        ...JSON.parse(options.body),
        id: 1,
        html_url: 'https://github.com/example/blog/releases/tag/v0.1.0',
      };
      return json(release);
    }
    if (endpoint.endsWith('/releases/1/assets') && method === 'GET')
      return json(assets);
    const accept = options.headers?.Accept;
    // Like GitHub: asset bytes only with a binary Accept, and the upload
    // endpoint answers JSON, refusing a binary Accept with 415.
    if (endpoint.includes('/releases/assets/') && method === 'GET')
      return accept === 'application/octet-stream'
        ? new Response(bytes.get(Number(endpoint.split('/').at(-1))))
        : json({ id: Number(endpoint.split('/').at(-1)) });
    if (parsed.hostname === 'uploads.github.com' && method === 'POST') {
      if (accept !== 'application/vnd.github+json') return json({}, 415);
      if (options.headers?.['Content-Type'] !== 'application/octet-stream')
        return json({}, 415);
      const name = parsed.searchParams.get('name');
      if (failUpload && name !== 'release-manifest.json') {
        failUpload = false;
        return json({}, 503);
      }
      const asset = { id: assets.length + 1, name };
      assets.push(asset);
      bytes.set(asset.id, Buffer.from(options.body));
      return json(asset);
    }
    if (endpoint.endsWith('/releases/1') && method === 'PATCH') {
      release.draft = false;
      return json(release);
    }
    throw new Error(`Unexpected mock API request ${method} ${endpoint}`);
  };
  return {
    fetchImpl,
    assets,
    bytes,
    writes,
    generateRequests,
    get release() {
      return release;
    },
    set failUpload(value: boolean) {
      failUpload = value;
    },
    set tagObject(value: string) {
      tagObject = value;
    },
    set ancestry(value: string) {
      ancestry = value;
    },
  };
}
const publish = (value, remote) =>
  publishGitHubRelease({
    root: value.root,
    tag: 'v0.1.0',
    directory: value.output,
    repository: 'example/blog',
    token: 'test-token',
    fetchImpl: remote.fetchImpl,
  });

it('writes matching standalone build info and rejects changed source during bundling', async () => {
  const value = await fixture();
  expect(value.info).toMatchObject({
    version: '0.1.0',
    channel: 'release',
    tag: 'v0.1.0',
    dirty: false,
  });
  const plugin = notesBuildInfoPlugin(value.root, { RELEASE_TAG: 'v0.1.0' });
  plugin.buildStart();
  const emitted: any[] = [];
  plugin.generateBundle.call({ emitFile: (asset) => emitted.push(asset) });
  const { builtAt: _builtAt, ...identity } = value.info;
  expect(JSON.parse(emitted[0].source)).toMatchObject(identity);
  expect(() =>
    assertSameBuildSource(value.info, { ...value.info, commit: 'different' })
  ).toThrow(/changed/);
  await writeFile(path.join(value.root, 'dirty'), 'changed');
  expect(() => plugin.generateBundle.call({ emitFile: () => {} })).toThrow();
});
it('packages both products, records source and verifies embedded provenance', async () => {
  const value = await fixture();
  expect(
    (await verifyReleaseAssets(value.root, 'v0.1.0', value.output)).commit
  ).toBe(value.info.commit);
  await expect(
    packageRelease(value.root, 'v0.1.0', path.join(value.root, 'dist/nested'))
  ).rejects.toThrow(/outside/);
  expect(value.manifest.assets.map((item) => item.name)).toEqual([
    'blog-v0.1.0.tar.gz',
    'notes-ui-v0.1.0.tar.gz',
  ]);
  expect(() =>
    assertReleaseBuilds(value.info, value.info, { ...value.info, dirty: true })
  ).toThrow(/provenance/);
  await writeFile(
    path.join(value.output, 'notes-ui-v0.1.0.tar.gz'),
    'tampered'
  );
  await expect(
    verifyReleaseAssets(value.root, 'v0.1.0', value.output)
  ).rejects.toThrow(/checksum/);
});
it('rejects non-master history, dirty builds and mismatched product provenance', async () => {
  const value = await fixture();
  git(value.root, 'update-ref', '-d', 'refs/remotes/origin/master');
  expect(() => verifyReleaseSource(value.root, 'v0.1.0')).toThrow();
  git(value.root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  await writeBuildInfo(path.join(value.root, 'dist-notes'), {
    ...value.info,
    commit: 'wrong',
  });
  await expect(
    packageRelease(value.root, 'v0.1.0', value.output)
  ).rejects.toThrow(/provenance/);
  await writeFile(path.join(value.root, 'untracked'), 'dirty');
  expect(() => verifyReleaseSource(value.root, 'v0.1.0')).toThrow(/clean/);
});
it('creates a draft, uploads verified assets, publishes once and reuses without writes', async () => {
  const value = await fixture();
  const remote = api(value.manifest);
  expect((await publish(value, remote)).reused).toBe(false);
  expect(remote.release.draft).toBe(false);
  expect(remote.assets).toHaveLength(3);
  // The changelog section comes first, then GitHub's generated notes.
  expect(remote.release.body).toBe(
    `${value.manifest.notes}\n\n## 提交紀錄（1 筆）\n\n### 測試\n\n- source（\`${git(value.root, 'rev-parse', '--short', 'HEAD')}\`）\n\n**完整變更紀錄**：https://github.com/example/blog/commits/v0.1.0\n`
  );
  expect(remote.generateRequests).toEqual([
    {
      tag_name: 'v0.1.0',
      target_commitish: value.manifest.commit,
      configuration_file_path: '.github/release.yml',
    },
  ]);
  const count = remote.writes.length;
  // A full workflow rebuild can differ in timestamps; an already verified release is immutable.
  for (const dir of ['dist', 'dist-notes'])
    await writeBuildInfo(path.join(value.root, dir), {
      ...value.info,
      builtAt: 'later',
    });
  await packageRelease(value.root, 'v0.1.0', value.output);
  expect((await publish(value, remote)).reused).toBe(true);
  expect(remote.writes).toHaveLength(count);
});
it('writes GitHub generated notes in Traditional Chinese', () => {
  expect(
    localizeGeneratedNotes(`<!-- Release notes generated using configuration in .github/release.yml at v1.0.1 -->

## What's Changed
### 修正
* Fix the tag check by @alice in https://github.com/o/r/pull/7
* Bump vite by @dependabot[bot] in https://github.com/o/r/pull/8

## New Contributors
* @alice made their first contribution in https://github.com/o/r/pull/7

**Full Changelog**: https://github.com/o/r/compare/v1.0.0...v1.0.1`)
  ).toBe(`## 合併的 Pull Request
### 修正
* Fix the tag check（@alice，https://github.com/o/r/pull/7）
* Bump vite（@dependabot[bot]，https://github.com/o/r/pull/8）

## 新貢獻者
* @alice 首次貢獻：https://github.com/o/r/pull/7

**完整變更紀錄**：https://github.com/o/r/compare/v1.0.0...v1.0.1`);
});
it('groups commits since the previous tag by type under zh-TW headings', async () => {
  const value = await fixture();
  for (const subject of [
    'feat(blog): add a footer link',
    'fix!: refuse lightweight tags',
    'docs: record the release',
    'Merge-free plain subject',
  ])
    git(value.root, 'commit', '-q', '--allow-empty', '-m', subject);
  git(value.root, 'tag', 'v0.2.0');
  const section = commitSection(value.root, 'v0.2.0', 'v0.1.0');
  expect(section.split('\n').filter((line) => !line.startsWith('- '))).toEqual([
    '## 提交紀錄（4 筆）',
    '',
    '### 新功能',
    '',
    '',
    '### 修正',
    '',
    '',
    '### 文件',
    '',
    '',
    '### 其他',
    '',
  ]);
  expect(section).toMatch(
    /^- \*\*破壞性變更\*\* refuse lightweight tags（`[0-9a-f]+`）$/m
  );
  expect(section).toMatch(
    /^- \*\*blog\*\*：add a footer link（`[0-9a-f]+`）$/m
  );
  expect(section).toMatch(/^- Merge-free plain subject（`[0-9a-f]+`）$/m);
  expect(section).not.toContain('test: source');
  expect(commitSection(value.root, 'v0.2.0', 'v0.2.0')).toBe('');
});
it('compares against the highest earlier version tag', async () => {
  const value = await fixture();
  for (const tag of ['v0.0.1', 'v0.0.9', 'v0.0.10', 'v0.2.0', 'not-a-version'])
    git(value.root, 'tag', tag);
  expect(previousReleaseTag(value.root, 'v0.1.0')).toBe('v0.0.10');
  expect(previousReleaseTag(value.root, 'v0.0.1')).toBeNull();
});
it('resumes a failed draft upload using the same original artifacts', async () => {
  const value = await fixture();
  const remote = api(value.manifest);
  remote.failUpload = true;
  await expect(publish(value, remote)).rejects.toThrow(/503/);
  expect(remote.release.draft).toBe(true);
  expect(remote.assets).toHaveLength(1);
  await publish(value, remote);
  expect(remote.release.draft).toBe(false);
  expect(remote.assets).toHaveLength(3);
});
it('refuses changed remote tags and divergent master before mutation', async () => {
  const value = await fixture();
  const remote = api(value.manifest);
  remote.tagObject = 'changed';
  await expect(publish(value, remote)).rejects.toThrow(/tag changed/);
  expect(remote.writes).toHaveLength(0);
  remote.tagObject = value.manifest.tagObject;
  remote.ancestry = 'diverged';
  await expect(publish(value, remote)).rejects.toThrow(/master history/);
  expect(remote.writes).toHaveLength(0);
});
it('refuses mismatching existing Release notes, checksums and missing assets without overwriting', async () => {
  const value = await fixture();
  const remote = api(value.manifest);
  await publish(value, remote);
  const count = remote.writes.length;
  remote.release.body = 'changed';
  await expect(publish(value, remote)).rejects.toThrow(/notes differ/);
  remote.release.body = value.manifest.notes;
  const asset = remote.assets[1];
  remote.bytes.set(asset.id, Buffer.from('tampered'));
  await expect(publish(value, remote)).rejects.toThrow(/checksum/);
  remote.assets.splice(1);
  await expect(publish(value, remote)).rejects.toThrow(/missing/);
  expect(remote.writes).toHaveLength(count);
});
it('keeps a partial draft when rebuilt artifacts differ from its recorded source build', async () => {
  const value = await fixture();
  const remote = api(value.manifest);
  remote.failUpload = true;
  await expect(publish(value, remote)).rejects.toThrow();
  await writeFile(path.join(value.root, 'dist/index.html'), 'new bytes');
  await packageRelease(value.root, 'v0.1.0', value.output);
  await expect(publish(value, remote)).rejects.toThrow(
    /original build artifacts/
  );
  expect(remote.release.draft).toBe(true);
});
it('refuses to publish when the remote tag moves after uploading', async () => {
  const value = await fixture();
  const remote = api(value.manifest);
  let reads = 0;
  const fetchImpl = async (url, options) => {
    if (url.includes('/git/ref/tags/') && ++reads === 2)
      remote.tagObject = 'moved';
    return remote.fetchImpl(url, options);
  };
  await expect(
    publishGitHubRelease({
      root: value.root,
      tag: 'v0.1.0',
      directory: value.output,
      repository: 'example/blog',
      token: 'test-token',
      fetchImpl,
    })
  ).rejects.toThrow(/tag changed/);
  expect(remote.release.draft).toBe(true);
  expect(remote.writes.some((entry) => entry.startsWith('PATCH'))).toBe(false);
});
it('keeps CI read-only until verified tag artifacts reach a separate release job', async () => {
  const yaml = createRequire(import.meta.url)('js-yaml');
  const workflow = yaml.load(
    await readFile('.github/workflows/ci.yml', 'utf8')
  );
  expect(workflow.on.push.branches).toEqual(['master']);
  expect(workflow.on.pull_request.branches).toEqual(['master']);
  expect(workflow.permissions.contents).toBe('read');
  expect(workflow.jobs.release.permissions.contents).toBe('write');
  expect(workflow.jobs.release.needs).toBe('ci');
  expect(workflow.jobs.browser.permissions).toBeUndefined();
  expect(workflow.jobs.browser['continue-on-error']).toBe(true);
  expect(workflow.jobs.release.if).toContain('refs/tags/');
  for (const job of Object.values(workflow.jobs) as any[]) {
    expect(
      job.steps.find((step) => step.uses?.startsWith('actions/setup-node@'))
        .with['node-version']
    ).toBe('24');
    for (const step of job.steps.filter((step) => step.run))
      for (const line of step.run.trim().split('\n'))
        expect(line.trim()).toMatch(/^rtk /);
  }
  const build = workflow.jobs.ci.steps.find(
    (step) => step.name === 'Build both products from committed Blog fixtures'
  );
  const verify = workflow.jobs.ci.steps.find(
    (step) => step.name === 'Verify public static output'
  );
  expect(build.run).toContain('rtk npm run notes:import');
  expect(build.env.WORKSPACE_DIR).toContain('runner.temp');
  expect(verify.env).toEqual(build.env);
  expect(JSON.stringify(workflow)).not.toMatch(
    /deploy\.sh|npm run deploy|--force|--tags/
  );
});
