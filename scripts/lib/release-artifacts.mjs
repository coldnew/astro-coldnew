import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { releaseSection } from './release-changelog.mjs';
import { git, resolveBuildVersion } from './release-version.mjs';

export function verifyReleaseSource(root, tag) {
  const info = resolveBuildVersion(root, { releaseTag: tag });
  git(
    root,
    'merge-base',
    '--is-ancestor',
    info.commit,
    'refs/remotes/origin/master'
  );
  releaseSectionFor(root, info.sourceVersion);
  return { ...info, tagObject: git(root, 'rev-parse', `refs/tags/${tag}`) };
}
function releaseSectionFor(root, version) {
  return releaseSection(
    execFileSync('rtk', ['proxy', 'git', 'show', 'HEAD:CHANGELOG.md'], {
      cwd: root,
      encoding: 'utf8',
    }),
    version
  );
}
export function assertReleaseBuilds(source, blog, notes) {
  for (const info of [blog, notes])
    for (const key of [
      'version',
      'sourceVersion',
      'tag',
      'commit',
      'dirty',
      'channel',
    ])
      if (info[key] !== source[key])
        throw new Error(`Artifact provenance mismatch: ${key}`);
  if (source.channel !== 'release' || source.dirty !== false)
    throw new Error('Artifacts require clean release provenance.');
}
export const digest = (bytes) =>
  createHash('sha256').update(bytes).digest('hex');
export async function packageRelease(root, tag, output) {
  const destination = path.resolve(output);
  for (const dir of ['dist', 'dist-notes']) {
    const product = path.resolve(root, dir);
    if (
      destination === product ||
      destination.startsWith(`${product}${path.sep}`)
    )
      throw new Error(
        'Release archives must be outside build output directories.'
      );
  }
  const source = verifyReleaseSource(root, tag);
  const infos = await Promise.all(
    ['dist', 'dist-notes'].map(async (dir) =>
      JSON.parse(
        await readFile(path.join(root, dir, 'build-info.json'), 'utf8')
      )
    )
  );
  assertReleaseBuilds(source, ...infos);
  await mkdir(output, { recursive: true });
  const assets = [];
  for (const [index, dir] of ['dist', 'dist-notes'].entries()) {
    const name = `${index === 0 ? 'blog' : 'notes-ui'}-${tag}.tar.gz`;
    const file = path.resolve(output, name);
    execFileSync('rtk', [
      'proxy',
      'tar',
      '-czf',
      file,
      '-C',
      path.join(root, dir),
      '.',
    ]);
    const bytes = await readFile(file);
    assets.push({ name, size: bytes.length, sha256: digest(bytes) });
  }
  const manifest = {
    format: 1,
    tag,
    commit: source.commit,
    tagObject: source.tagObject,
    version: source.sourceVersion,
    notes: releaseSectionFor(root, source.sourceVersion).notes,
    builds: { blog: infos[0], notes: infos[1] },
    assets,
  };
  await writeFile(
    path.join(output, 'release-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  return manifest;
}
export async function verifyReleaseAssets(root, tag, output) {
  const source = verifyReleaseSource(root, tag);
  const manifest = JSON.parse(
    await readFile(path.join(output, 'release-manifest.json'), 'utf8')
  );
  if (
    manifest.format !== 1 ||
    manifest.tag !== tag ||
    manifest.commit !== source.commit ||
    manifest.tagObject !== source.tagObject ||
    manifest.version !== source.sourceVersion ||
    manifest.notes !== releaseSectionFor(root, source.sourceVersion).notes
  )
    throw new Error('Release manifest differs from the verified source.');
  assertReleaseBuilds(source, manifest.builds?.blog, manifest.builds?.notes);
  const names = [`blog-${tag}.tar.gz`, `notes-ui-${tag}.tar.gz`];
  if (manifest.assets?.length !== names.length)
    throw new Error('Expected both release archives.');
  for (const [index, name] of names.entries()) {
    const item = manifest.assets[index];
    if (item.name !== name) throw new Error('Unexpected release asset name.');
    const bytes = await readFile(path.join(output, name));
    if (bytes.length !== item.size || digest(bytes) !== item.sha256)
      throw new Error('Release archive checksum mismatch.');
    const embedded = JSON.parse(
      execFileSync(
        'rtk',
        ['proxy', 'tar', '-xzOf', path.join(output, name), './build-info.json'],
        { encoding: 'utf8' }
      )
    );
    const recorded = index === 0 ? manifest.builds.blog : manifest.builds.notes;
    if (JSON.stringify(embedded) !== JSON.stringify(recorded))
      throw new Error('Archive build-info differs from manifest.');
  }
  return manifest;
}
