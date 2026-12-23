#!/usr/bin/env node
// Runs every step of an npm `a && b` chain (default `verify:release`; `verify:notes` uses verify-all.mjs), even
// after a failure, so one CI run reports all of them. Each failure becomes a
// GitHub Actions error annotation with the end of its output: annotations are
// readable from the public API, where the job log is not.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const TAIL_LINES = 40;

/** Escape text for a workflow command (`::error ...::message`). */
export function escapeAnnotation(text) {
  return text
    .replaceAll('%', '%25')
    .replaceAll('\r', '%0D')
    .replaceAll('\n', '%0A');
}

/** Escape a workflow command property such as `title=`. */
export function escapeProperty(text) {
  return escapeAnnotation(text).replaceAll(':', '%3A').replaceAll(',', '%2C');
}

/** The steps of an `a && b && c` npm script. */
export function chainSteps(script) {
  return script
    .split('&&')
    .map((step) => step.trim())
    .filter(Boolean);
}

/** Last lines of output, without ANSI colours or Node deprecation noise. */
export function failureTail(output, lines = TAIL_LINES) {
  return output
    .replaceAll(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '')
    .split('\n')
    .filter((line) => line.trim() && !/Warning|--trace-warnings/.test(line))
    .slice(-lines)
    .join('\n');
}

const run = (step) =>
  new Promise((resolve) => {
    const child = spawn('bash', ['-c', step], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const keep = (stream, target) =>
      stream.on('data', (chunk) => {
        output += chunk;
        target.write(chunk);
      });
    keep(child.stdout, process.stdout);
    keep(child.stderr, process.stderr);
    child.on('close', (code, signal) => resolve({ code, signal, output }));
  });

async function main() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const pkg = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'));
  const script = process.argv[2] ?? 'verify:release';
  const steps = chainSteps(pkg.scripts[script]);
  if (!steps.length) throw new Error(`No npm script ${script}`);
  process.chdir(root);
  const failed = [];
  for (const [index, step] of steps.entries()) {
    const started = Date.now();
    console.log(`::group::[${index + 1}/${steps.length}] ${step}`);
    const { code, signal, output } = await run(step);
    const seconds = Math.round((Date.now() - started) / 1000);
    console.log('::endgroup::');
    if (code === 0) {
      console.log(`ok ${seconds}s ${step}`);
      continue;
    }
    failed.push(step);
    console.log(
      `::error title=${escapeProperty(`${script} failed: ${step}`)}::${escapeAnnotation(
        `exit ${code ?? signal} after ${seconds}s\n${failureTail(output)}`
      )}`
    );
  }
  if (failed.length) {
    console.log(`${failed.length} of ${steps.length} steps failed:`);
    for (const step of failed) console.log(`- ${step}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
