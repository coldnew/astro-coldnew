import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { resolveBuildVersion } from './release-version.mjs';

export function buildInfo(root, env = process.env) {
  return resolveBuildVersion(root, {
    releaseTag: env.RELEASE_TAG || undefined,
    deployId: env.BLOG_DEPLOY_ID || undefined,
  });
}
export async function writeBuildInfo(output, info) {
  await mkdir(output, { recursive: true });
  await writeFile(
    path.join(output, 'build-info.json'),
    `${JSON.stringify(info)}\n`
  );
}
/** Capture provenance before bundling; refuse a different source by the end. */
export function assertSameBuildSource(before, after) {
  for (const key of ['version', 'tag', 'commit', 'dirty', 'channel'])
    if (before[key] !== after[key])
      throw new Error(`Build source changed: ${key}`);
}
export function notesBuildInfoPlugin(root = process.cwd(), env = process.env) {
  let info;
  return {
    name: 'notes-build-info',
    apply: 'build',
    buildStart() {
      info = buildInfo(root, env);
    },
    generateBundle() {
      assertSameBuildSource(info, buildInfo(root, env));
      this.emitFile({
        type: 'asset',
        fileName: 'build-info.json',
        source: `${JSON.stringify(info)}\n`,
      });
    },
  };
}
