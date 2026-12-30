#!/usr/bin/env node
/**
 * Runs the `verify:notes` manifest. Prerequisite steps (the build) run first;
 * the checks then run `--jobs` at a time, stopping at the first failure unless
 * `--keep-going`. See docs/verification-harness.md.
 *
 *   node scripts/verify/verify-all.mjs [--group <name>]... [--only <text>]...
 *                               [--jobs <n>] [--keep-going]
 *                               [--skip-build] [--list]
 */
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyGroups, verifyNotesSteps } from '../lib/verify-manifest.mjs';
import {
  escapeAnnotation,
  escapeProperty,
  failureTail,
} from '../run-verify-notes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const usage = `Usage: node scripts/verify/verify-all.mjs [options]

  --group <name>   run only steps in this group (repeatable)
  --only <text>    run only steps whose command line contains this text (repeatable)
  --jobs <n>       run up to n checks at once (default 1); output is shown
                   only for failed checks when n > 1
  --keep-going     run every check even after a failure
  --retries <n>    run a failed check up to n more times; a pass on a rerun
                   counts, and is flagged as flaky (default 0)
  --skip-build     leave out prerequisite build steps when filtering
  --list           print the selected steps without running them
  --help           show this message`;

/** Parses CLI arguments; throws an Error with a user-facing message. */
export function parseArgs(argv) {
  const options = {
    groups: [],
    only: [],
    list: false,
    skipBuild: false,
    keepGoing: false,
    jobs: 1,
    retries: 0,
    help: false,
  };
  const valued = { '--group': options.groups, '--only': options.only };
  for (let index = 0; index < argv.length; index += 1) {
    const [flag, inline] = splitFlag(argv[index]);
    if (flag === '--jobs') {
      const value = inline ?? argv[++index];
      if (!/^[1-9]\d*$/.test(value ?? ''))
        throw new Error('--jobs needs a positive whole number.');
      options.jobs = Number(value);
    } else if (flag === '--retries') {
      const value = inline ?? argv[++index];
      if (!/^\d+$/.test(value ?? ''))
        throw new Error('--retries needs a whole number.');
      options.retries = Number(value);
    } else if (flag in valued) {
      const value = inline ?? argv[++index];
      if (!value || value.startsWith('--'))
        throw new Error(`${flag} needs a value.`);
      valued[flag].push(value);
    } else if (inline !== undefined) {
      throw new Error(`${flag} does not take a value.`);
    } else if (flag === '--list') options.list = true;
    else if (flag === '--skip-build') options.skipBuild = true;
    else if (flag === '--keep-going') options.keepGoing = true;
    else if (flag === '--help' || flag === '-h') options.help = true;
    else throw new Error(`Unknown argument: ${argv[index]}`);
  }
  return options;
}

function splitFlag(argument) {
  const equals = argument.startsWith('--') ? argument.indexOf('=') : -1;
  return equals < 0
    ? [argument, undefined]
    : [argument.slice(0, equals), argument.slice(equals + 1)];
}

/** What to spawn for a step: `{ command, args, env }` with env overrides only. */
export function stepCommand(step) {
  if (step.npmScript)
    return { command: 'npm', args: ['run', step.npmScript], env: {} };
  return { command: 'node', args: [step.script], env: { ...step.env } };
}

/** The step as the shell line it replaces, e.g. `X=firefox node scripts/a.mjs`. */
export function stepLabel(step) {
  const { command, args, env } = stepCommand(step);
  const assignments = Object.entries(env).map(
    ([key, value]) => `${key}=${value}`
  );
  return [...assignments, command, ...args].join(' ');
}

/**
 * Applies `--group` and `--only` in manifest order. Values of one option are
 * alternatives; the two options must both match. Prerequisite steps are kept
 * for a narrowed run unless `skipBuild` is set.
 */
export function selectSteps(steps, options = {}) {
  const { groups = [], only = [], skipBuild = false } = options;
  const known = verifyGroups(steps);
  const unknown = groups.filter((group) => !known.includes(group));
  if (unknown.length)
    throw new Error(
      `Unknown group: ${unknown.join(', ')}. Available: ${known.join(', ')}.`
    );
  const narrowed = groups.length > 0 || only.length > 0;
  const matches = (step) =>
    (!groups.length || groups.includes(step.group)) &&
    (!only.length || only.some((text) => stepLabel(step).includes(text)));
  const selected = steps.filter(
    (step) =>
      matches(step) || (narrowed && !skipBuild && Boolean(step.prerequisite))
  );
  if (!selected.some(matches))
    throw new Error('No verification step matches the given filters.');
  return selected;
}

export function formatList(steps) {
  const width = Math.max(...steps.map((step) => step.group.length));
  return steps
    .map(
      (step, index) =>
        `${String(index + 1).padStart(3)}  ${step.group.padEnd(width)}  ${stepLabel(step)}`
    )
    .join('\n');
}

export function formatDuration(milliseconds) {
  const seconds = milliseconds / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  return `${Math.floor(seconds / 60)}m${String(Math.round(seconds % 60)).padStart(2, '0')}s`;
}

export function formatSummary(results, total) {
  const lines = results.map(
    (result) =>
      `${result.ok ? (result.flaky ? 'FLKY' : 'PASS') : 'FAIL'}  ${formatDuration(result.durationMs).padStart(7)}  ${stepLabel(result.step)}`
  );
  const failed = results.filter((result) => !result.ok);
  const skipped = total - results.length;
  const elapsed = formatDuration(
    results.reduce((sum, result) => sum + result.durationMs, 0)
  );
  lines.push(
    failed.length
      ? `${failed.length} of ${total} steps failed (first exit ${failed[0].code}); ${skipped} not run. ${elapsed} of check time`
      : `All ${total} steps passed. ${elapsed} of check time`
  );
  return lines.join('\n');
}

/**
 * Runs prerequisite steps one by one, then the rest `jobs` at a time. Stops
 * starting new steps after a failure unless `keepGoing`. `run(command, args,
 * env)` resolves to the exit code, or `{ code, output }` when output is captured.
 * Results keep manifest order.
 */
export async function runSteps(
  steps,
  {
    run,
    log = () => {},
    now = Date.now,
    jobs = 1,
    keepGoing = false,
    retries = 0,
  }
) {
  const done = new Map();
  let stop = false;
  const runOne = async (step) => {
    const { command, args, env } = stepCommand(step);
    const index = steps.indexOf(step);
    log(`\n[${index + 1}/${steps.length}] ${stepLabel(step)}`);
    const started = now();
    let attempt = 0;
    let code;
    let output;
    for (;;) {
      const outcome = await run(command, args, env);
      ({ code, output = '' } =
        typeof outcome === 'number' ? { code: outcome } : outcome);
      // Build steps are not retried: a broken build is never flaky.
      if (code === 0 || step.prerequisite || attempt >= retries) break;
      attempt += 1;
      log(
        `\n--- ${stepLabel(step)} failed (exit ${code}); retry ${attempt}:\n${failureTail(output, 40)}`
      );
    }
    const result = {
      step,
      ok: code === 0,
      code,
      durationMs: now() - started,
      flaky: code === 0 && attempt > 0,
    };
    done.set(step, result);
    if (result.flaky && process.env.GITHUB_ACTIONS === 'true')
      log(
        `::warning title=${escapeProperty(`flaky: ${stepLabel(step)}`)}::${escapeAnnotation(`passed on retry ${attempt}`)}`
      );
    if (!result.ok) {
      if (output)
        log(`\n--- ${stepLabel(step)} failed:\n${failureTail(output, 200)}`);
      if (output && process.env.GITHUB_ACTIONS === 'true')
        log(
          `::error title=${escapeProperty(`verify failed: ${stepLabel(step)}`)}::${escapeAnnotation(`exit ${code}\n${failureTail(output)}`)}`
        );
      if (!keepGoing || step.prerequisite) stop = true;
    }
  };
  for (const step of steps.filter((item) => item.prerequisite)) {
    if (stop) break;
    await runOne(step);
  }
  const queue = steps.filter((item) => !item.prerequisite && !item.serial);
  const worker = async () => {
    while (!stop && queue.length) await runOne(queue.shift());
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  // Timing-sensitive checks run alone once the parallel ones are done.
  for (const step of steps.filter(
    (item) => item.serial && !item.prerequisite
  )) {
    if (stop) break;
    await runOne(step);
  }
  const results = steps
    .filter((step) => done.has(step))
    .map((step) => done.get(step));
  const failed = results.find((result) => !result.ok);
  return { results, exitCode: failed ? failed.code || 1 : 0 };
}

/** Spawns with captured output; resolves to `{ code, output }` (code 1 on signal or spawn error). */
export function captureStep(command, args, env) {
  return new Promise((done) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const keep = (chunk) => {
      output = `${output}${chunk}`.slice(-200000);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);
    child.on('error', (error) => done({ code: 1, output: error.message }));
    child.on('close', (code) => done({ code: code ?? 1, output }));
  });
}

/** Spawns with inherited stdio; resolves to the exit code, 1 on signal or spawn error. */
export function spawnStep(command, args, env) {
  return new Promise((done) => {
    const child = spawn(command, args, {
      cwd: root,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    });
    child.on('error', (error) => {
      console.error(`Could not start ${command}: ${error.message}`);
      done(1);
    });
    child.on('exit', (code) => done(code ?? 1));
  });
}

/** CLI entry without process side effects; resolves to the exit code. */
export async function main(argv, dependencies = {}) {
  const {
    steps = verifyNotesSteps,
    run,
    log = console.log,
    error = console.error,
    now,
  } = dependencies;
  let selected;
  let options;
  try {
    options = parseArgs(argv);
    if (options.help) {
      log(usage);
      return 0;
    }
    selected = selectSteps(steps, options);
  } catch (problem) {
    error(`${problem.message}\n\n${usage}`);
    return 2;
  }
  if (options.list) {
    log(formatList(selected));
    return 0;
  }
  const capture = options.jobs > 1 || options.keepGoing;
  const { results, exitCode } = await runSteps(selected, {
    run: run ?? (capture ? captureStep : spawnStep),
    log,
    now,
    jobs: options.jobs,
    keepGoing: options.keepGoing,
    retries: options.retries,
  });
  log(`\n${formatSummary(results, selected.length)}`);
  return exitCode;
}

const invoked = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (invoked === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
