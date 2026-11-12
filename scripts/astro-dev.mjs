#!/usr/bin/env node
/**
 * `astro dev`, restarted as a fresh process whenever Astro would restart
 * itself in place.
 *
 * When package.json or the Astro config changes, Astro reloads its config
 * inside the running process ("Configuration file updated. Restarting...").
 * After that, the same process fails to serve the editor's large
 * code-highlighting bundle with "Maximum call stack size exceeded" (inside
 * Vite's transform filters), and keeps failing until the process is
 * restarted. A fresh process serves it fine, so this wrapper replaces the
 * in-place restart with a real one. If the error still shows up, it
 * restarts once more (at most once a minute, so a real bug cannot loop).
 *
 * Usage: node scripts/astro-dev.mjs [astro dev options]
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
/** Tests run a stand-in instead of Astro. */
const command = process.env.ASTRO_DEV_COMMAND
  ? JSON.parse(process.env.ASTRO_DEV_COMMAND)
  : [
      process.execPath,
      path.join(root, 'node_modules', 'astro', 'bin', 'astro.mjs'),
      'dev',
    ];
const args = process.argv.slice(2);

const CONFIG_RESTART = /Configuration file updated\. Restarting/;
const STACK_OVERFLOW = /Maximum call stack size exceeded/;
const RECOVERY_INTERVAL = Number(process.env.ASTRO_DEV_RECOVERY_MS || 60000);

let child;
let restarting = false;
let stopping = false;
let lastRecovery = 0;
let restarts = 0;

const note = (message) => process.stderr.write(`[astro-dev] ${message}\n`);

function stopChild() {
  const current = child;
  if (!current || current.exitCode !== null || current.signalCode !== null)
    return Promise.resolve();
  return new Promise((resolve) => {
    const force = setTimeout(() => current.kill('SIGKILL'), 5000);
    current.once('exit', () => {
      clearTimeout(force);
      resolve();
    });
    current.kill('SIGTERM');
  });
}

async function restart(reason) {
  if (restarting || stopping) return;
  restarting = true;
  note(`${reason}; starting Astro again as a new process`);
  await stopChild();
  restarts++;
  restarting = false;
  if (!stopping) start();
}

function watch(stream, output) {
  let pending = '';
  stream.on('data', (chunk) => {
    output.write(chunk);
    pending += chunk.toString('utf8');
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) {
      if (CONFIG_RESTART.test(line)) void restart('Astro config changed');
      else if (
        STACK_OVERFLOW.test(line) &&
        Date.now() - lastRecovery > RECOVERY_INTERVAL
      ) {
        lastRecovery = Date.now();
        void restart('Vite hit "Maximum call stack size exceeded"');
      }
    }
  });
}

function start() {
  child = spawn(command[0], [...command.slice(1), ...args], {
    cwd: root,
    env: { ...process.env, ASTRO_DEV_RESTARTS: String(restarts) },
    stdio: ['inherit', 'pipe', 'pipe'],
  });
  watch(child.stdout, process.stdout);
  watch(child.stderr, process.stderr);
  const current = child;
  current.on('exit', (code, signal) => {
    // Our own restarts and shutdown are expected; anything else ends here.
    if (restarting || stopping || current !== child) return;
    process.exit(code ?? (signal ? 1 : 0));
  });
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.on(signal, async () => {
    stopping = true;
    await stopChild();
    process.exit(0);
  });

start();
