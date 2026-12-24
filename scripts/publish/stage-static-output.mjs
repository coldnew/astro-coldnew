import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const git = (target, args, options = {}) =>
  execFileSync('git', ['-C', target, ...args], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    ...options,
  });

/** Enumerate actual directory entries, never case-insensitive exists/access checks. */
export async function staticFiles(root, relative = '') {
  const files = [];
  for (const entry of await readdir(path.join(root, relative), {
    withFileTypes: true,
  })) {
    assert(
      !/[\r\n\0]/.test(entry.name) && entry.name !== '.git',
      'Invalid static output path'
    );
    const file = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...(await staticFiles(root, file)));
    else {
      assert(entry.isFile(), `Static output cannot contain symlinks: ${file}`);
      files.push(file);
    }
  }
  return files.sort();
}

/** Rebuild the deployment index from exact artifact paths, including case-only changes.
 * The old checkout may be on case-insensitive APFS; git add -A cannot be trusted here.
 * Retain old case-only article addresses as canonicalized copies of the new HTML.
 */
export async function stageStaticOutput(source, target) {
  source = path.resolve(source);
  target = path.resolve(target);
  const files = await staticFiles(source);
  assert(
    files.includes('index.html') && files.includes('.nojekyll'),
    'Incomplete static artifact'
  );
  const normalized = files.map((file) => file.normalize('NFC'));
  assert.equal(
    new Set(normalized).size,
    files.length,
    'Unicode path collision'
  );
  const head = git(target, ['rev-parse', 'HEAD']).trim();
  const index = path.resolve(
    target,
    git(target, ['rev-parse', '--git-path', 'index']).trim()
  );
  const previousIndex = await readFile(index);
  const previous = git(target, ['ls-tree', '-rz', '--name-only', head])
    .split('\0')
    .filter(Boolean);
  const hashes = git(
    target,
    ['hash-object', '-w', '--no-filters', '--stdin-paths'],
    {
      input: `${files.map((file) => JSON.stringify(path.join(source, file))).join('\n')}\n`,
    }
  )
    .trim()
    .split('\n');
  assert.equal(hashes.length, files.length);
  const records = new Map(normalized.map((file, i) => [file, hashes[i]]));
  const folded = new Map();
  for (const file of normalized) {
    const key = file.toLowerCase();
    // Never guess between genuinely different artifact paths on a Linux builder.
    folded.set(key, folded.has(key) ? null : file);
  }
  const aliases = [];
  for (const old of previous) {
    if (records.has(old) || !/^blog\/[^/]+\/index\.html$/.test(old)) continue;
    const canonical = folded.get(old.toLowerCase());
    if (!canonical) continue;
    records.set(old, records.get(canonical));
    aliases.push({ from: old, canonical });
  }
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'blog-deploy-index-'));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(temporary, 'index') };
  const lock = `${index}.lock`;
  let ownsLock = false;
  try {
    git(target, ['read-tree', '--empty'], { env });
    git(target, ['update-index', '-z', '--index-info'], {
      env,
      input: [...records]
        .map(([file, hash]) => `100644 ${hash}\t${file}\0`)
        .join(''),
    });
    const tree = git(target, ['write-tree'], { env }).trim();
    const actual = new Set(
      git(target, ['ls-tree', '-rz', '--name-only', tree])
        .split('\0')
        .filter(Boolean)
    );
    assert.equal(actual.size, records.size);
    for (const file of records.keys())
      assert(actual.has(file), `Missing exact Git path: ${file}`);
    // Use Git's standard lock and only replace the live index after preparing/verifying it.
    await writeFile(lock, await readFile(env.GIT_INDEX_FILE), {
      flag: 'wx',
      mode: 0o600,
    });
    ownsLock = true;
    assert.equal(
      git(target, ['rev-parse', 'HEAD']).trim(),
      head,
      'Deployment HEAD changed'
    );
    assert.equal(
      digest(await readFile(index)),
      digest(previousIndex),
      'Deployment index changed'
    );
    await rename(lock, index);
    ownsLock = false;
    return { tree, files: files.length, aliases };
  } finally {
    if (ownsLock) await rm(lock, { force: true });
    await rm(temporary, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  assert(
    process.argv.length === 4,
    'Usage: node scripts/publish/stage-static-output.mjs <dist> <deploy-repo>'
  );
  console.log(
    JSON.stringify(
      await stageStaticOutput(process.argv[2], process.argv[3]),
      null,
      2
    )
  );
}
