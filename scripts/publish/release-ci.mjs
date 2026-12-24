import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { publishGitHubRelease } from '../lib/github-release.mjs';
import {
  packageRelease,
  verifyReleaseSource,
} from '../lib/release-artifacts.mjs';

export async function main(args = process.argv.slice(2), env = process.env) {
  const [command, tag, directory, ...extra] = args;
  if (
    extra.length ||
    !['source', 'package', 'publish'].includes(command) ||
    !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag ?? '') ||
    (command !== 'source' && !directory)
  )
    throw new Error(
      'Usage: release-ci.mjs source|package|publish vVERSION [ARTIFACT_DIRECTORY]'
    );
  const root = process.cwd();
  const result =
    command === 'source'
      ? verifyReleaseSource(root, tag)
      : command === 'package'
        ? await packageRelease(root, tag, path.resolve(directory))
        : await publishGitHubRelease({
            root,
            tag,
            directory: path.resolve(directory),
            repository: env.GITHUB_REPOSITORY,
            token: env.GITHUB_TOKEN,
          });
  console.log(JSON.stringify(result, null, 2));
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main();
  } catch (error) {
    console.error(`Release CI refused: ${error.message}`);
    process.exitCode = 1;
  }
}
