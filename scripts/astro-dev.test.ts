import { spawn } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';

/** A stand-in for `astro dev` that reports its run and what it was told. */
const fake = `
const run = Number(process.env.ASTRO_DEV_RESTARTS);
console.log('ready ' + run + ' ' + process.argv.slice(2).join(' '));
const script = JSON.parse(process.env.FAKE_SCRIPT)[run] ?? 'stay';
if (script === 'config') setTimeout(() => console.log('12:00:00 Configuration file updated. Restarting...'), 50);
if (script === 'overflow') setTimeout(() => console.error('[ERROR] [vite] Internal server error: Maximum call stack size exceeded'), 50);
if (script === 'exit') setTimeout(() => process.exit(3), 50);
process.on('SIGTERM', () => { console.log('stopped ' + run); process.exit(0); });
setInterval(() => {}, 1000);
`;

async function runWrapper(script: string[], until: RegExp) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'astro-dev-'));
  const bin = path.join(dir, 'fake-astro.mjs');
  await writeFile(bin, fake);
  const wrapper = spawn(
    process.execPath,
    ['scripts/astro-dev.mjs', '--port', '4999'],
    {
      env: {
        ...process.env,
        ASTRO_DEV_COMMAND: JSON.stringify([process.execPath, bin]),
        FAKE_SCRIPT: JSON.stringify(script),
      },
    }
  );
  let output = '';
  wrapper.stdout.on('data', (chunk) => (output += chunk));
  wrapper.stderr.on('data', (chunk) => (output += chunk));
  const exit = new Promise<number | null>((resolve) =>
    wrapper.on('exit', (code) => resolve(code))
  );
  for (let i = 0; !until.test(output); i++) {
    if (i > 100) throw new Error(output);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return { wrapper, exit, output: () => output };
}

test('an Astro config restart becomes a fresh process with the same options', async () => {
  const run = await runWrapper(['config', 'stay'], /ready 1/);
  expect(run.output()).toMatch(/ready 0 --port 4999/);
  expect(run.output()).toMatch(/stopped 0/);
  expect(run.output()).toMatch(/ready 1 --port 4999/);
  expect(run.output()).toMatch(/\[astro-dev\] Astro config changed/);
  run.wrapper.kill('SIGTERM');
  expect(await run.exit).toBe(0);
  expect(run.output()).toMatch(/stopped 1/);
});

test('the stack overflow restarts once, not in a loop', async () => {
  const run = await runWrapper(['overflow', 'overflow', 'stay'], /ready 1/);
  await new Promise((resolve) => setTimeout(resolve, 400));
  expect(run.output()).toMatch(/Maximum call stack size exceeded/);
  // The second overflow comes within a minute: no third process.
  expect(run.output()).not.toMatch(/ready 2/);
  run.wrapper.kill('SIGTERM');
  expect(await run.exit).toBe(0);
});

test('Astro exiting on its own ends the wrapper with its exit code', async () => {
  const run = await runWrapper(['exit'], /ready 0/);
  expect(await run.exit).toBe(3);
  expect(run.output()).not.toMatch(/ready 1/);
});
