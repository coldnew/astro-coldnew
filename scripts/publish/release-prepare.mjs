import { spawnSync } from 'node:child_process';
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareChangelog, releaseSection } from '../lib/release-changelog.mjs';
import {
  git,
  isDirty,
  parseVersion,
  readPackageVersion,
  resolveBuildVersion,
} from '../lib/release-version.mjs';

export function prepareRelease(
  root,
  { version, source, date, notes, write = false }
) {
  const target = parseVersion(version);
  const head = git(root, 'rev-parse', '--verify', 'HEAD');
  if (!/^[a-f0-9]{40}$/.test(source ?? '') || source !== head)
    throw new Error(
      'Specify --source with the current full HEAD SHA; stale sources are refused.'
    );
  if (isDirty(root))
    throw new Error(
      'Release preparation requires a clean working tree, including untracked files. Use an isolated clean checkout.'
    );
  const current = readPackageVersion(root);
  const tags = git(root, 'tag', '--list').split('\n').filter(Boolean);
  if (tags.includes(`v${version}`))
    throw new Error('Target tag already exists; tags are never moved.');
  const versions = tags
    .filter((tag) => /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag))
    .map((tag) => parseVersion(tag.slice(1)));
  if (!versions.length && version !== '0.1.0')
    throw new Error('The first baseline must be 0.1.0.');
  const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  if (
    versions.some((value) => compare(target, value) <= 0) ||
    compare(target, parseVersion(current)) < 0
  )
    throw new Error(
      'Target must be newer than existing release tags and cannot decrease the package version.'
    );
  const names = ['package.json', 'package-lock.json', 'CHANGELOG.md'];
  const originals = names.map((name) =>
    readFileSync(path.join(root, name), 'utf8')
  );
  const pkg = JSON.parse(originals[0]);
  const lock = JSON.parse(originals[1]);
  pkg.version = version;
  lock.version = version;
  lock.packages[''].version = version;
  const outputs = [
    `${JSON.stringify(pkg, null, 2)}\n`,
    `${JSON.stringify(lock, null, 2)}\n`,
    prepareChangelog(originals[2], version, date, notes),
  ];
  const changes = names.map((file, index) => ({
    file,
    before: originals[index],
    after: outputs[index],
  }));
  if (write) {
    const lockPath = path.resolve(
      root,
      git(root, 'rev-parse', '--git-path', 'release-prepare.lock')
    );
    const fd = openSync(lockPath, 'wx');
    const changed = [];
    try {
      if (git(root, 'rev-parse', 'HEAD') !== source || isDirty(root))
        throw new Error('Source changed during preparation.');
      for (const [index, name] of names.entries()) {
        const filename = path.join(root, name);
        if (readFileSync(filename, 'utf8') !== originals[index])
          throw new Error('Release input changed during preparation.');
        const temporary = `${filename}.release-${process.pid}`;
        let createdTemporary = false;
        try {
          writeFileSync(temporary, outputs[index], { flag: 'wx' });
          createdTemporary = true;
          renameSync(temporary, filename);
          changed.push(index);
        } finally {
          try {
            if (createdTemporary) unlinkSync(temporary);
          } catch (error) {
            if (error.code !== 'ENOENT')
              console.error(
                `Unable to remove temporary release file: ${error.message}`
              );
          }
        }
      }
    } catch (error) {
      for (const index of changed.reverse()) {
        const filename = path.join(root, names[index]);
        // Never overwrite a concurrent editor's later changes during rollback.
        if (readFileSync(filename, 'utf8') === outputs[index])
          writeFileSync(filename, originals[index]);
      }
      throw error;
    } finally {
      closeSync(fd);
      unlinkSync(lockPath);
    }
  }
  return { source, version, tag: `v${version}`, written: write, changes };
}

export function printPlan(plan) {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'release-diff-'));
  try {
    for (const change of plan.changes) {
      for (const side of ['before', 'after']) {
        mkdirSync(path.join(scratch, side), { recursive: true });
        writeFileSync(path.join(scratch, side, change.file), change[side]);
      }
    }
    const diff = spawnSync(
      'rtk',
      [
        'proxy',
        'git',
        'diff',
        '--no-index',
        '--no-ext-diff',
        '--no-color',
        '--',
        'before',
        'after',
      ],
      { cwd: scratch, encoding: 'utf8' }
    );
    if (diff.error || ![0, 1].includes(diff.status))
      throw new Error('Unable to render release diff.');
    console.log(
      JSON.stringify(
        {
          source: plan.source,
          version: plan.version,
          tag: plan.tag,
          written: plan.written,
          files: plan.changes.map((change) => change.file),
        },
        null,
        2
      )
    );
    console.log(diff.stdout);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function main(args = process.argv.slice(2), root = process.cwd()) {
  if (args.includes('--help')) {
    console.log(
      'release:prepare VERSION --source FULL_SHA --date YYYY-MM-DD --notes FILE [--write]\nDefaults to preview. Notes must be reviewed; files must be clean. No commit, tag, push or deployment.\nrelease:prepare --check-tag vVERSION verifies clean exact annotated tag and finalized changelog.'
    );
    return;
  }
  if (args[0] === '--check-tag' && args.length === 2) {
    const info = resolveBuildVersion(root, { releaseTag: args[1] });
    releaseSection(
      readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'),
      info.sourceVersion
    );
    console.log(JSON.stringify(info, null, 2));
    return;
  }
  const [version, ...rest] = args;
  const options = { version };
  const seen = new Set();
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (seen.has(arg)) throw new Error(`Duplicate option: ${arg}`);
    seen.add(arg);
    if (arg === '--write') options.write = true;
    else if (
      ['--source', '--date', '--notes'].includes(arg) &&
      rest[index + 1] &&
      !rest[index + 1].startsWith('--')
    )
      options[arg.slice(2)] = rest[++index];
    else throw new Error(`Unknown or incomplete option: ${arg}`);
  }
  if (!options.notes)
    throw new Error(
      'Specify --notes FILE with reviewed final release notes, stored outside the clean checkout.'
    );
  options.notes = readFileSync(path.resolve(root, options.notes), 'utf8');
  printPlan(prepareRelease(root, options));
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    main();
  } catch (error) {
    console.error(`Release preparation refused: ${error.message}`);
    process.exitCode = 1;
  }
}
