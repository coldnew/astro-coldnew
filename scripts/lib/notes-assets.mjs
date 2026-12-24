import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, realpath } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { withWriterLock } from '../workspace/writer-lock.mjs';

export const notesProjectRoot = fileURLToPath(
  new URL('../../', import.meta.url)
);

/** Build and snapshot share an OS lock; killed owners cannot leave stale PID locks. */
export async function withNotesAssetGate(
  operation,
  { projectRoot = notesProjectRoot, timeoutMs = 60000 } = {}
) {
  const canonical = await realpath(projectRoot);
  const key = createHash('sha256').update(canonical).digest('hex').slice(0, 24);
  const root = path.join(os.tmpdir(), 'notes-asset-gates', key);
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    try {
      return await withWriterLock(root, operation, {
        name: '.assets.sqlite',
        label: '筆記驗收建置',
        codePrefix: 'NOTES_ASSETS',
        busyStatus: 503,
      });
    } catch (error) {
      if (error.code !== 'NOTES_ASSETS_BUSY' || performance.now() >= deadline)
        throw error;
      await delay(100);
    }
  }
}

/** Hold a callback-style lock across Vite's buildStart/closeBundle lifecycle. */
export async function acquireNotesAssetLease(options) {
  let unlock;
  let acquired;
  const ready = new Promise((resolve) => {
    acquired = resolve;
  });
  const held = new Promise((resolve) => {
    unlock = resolve;
  });
  const finished = withNotesAssetGate(async () => {
    acquired();
    await held;
  }, options);
  await Promise.race([
    ready,
    finished.then(() => {
      throw new Error('Asset lease ended before acquisition');
    }),
  ]);
  let released = false;
  return async () => {
    if (!released) {
      released = true;
      unlock();
    }
    await finished;
  };
}

export async function snapshotNotesAssets(
  destination,
  {
    source = path.join(notesProjectRoot, 'dist-notes'),
    projectRoot = notesProjectRoot,
  } = {}
) {
  return withNotesAssetGate(
    async () => {
      const raw = await readFile(
        path.join(source, '.vite/manifest.json'),
        'utf8'
      );
      const manifest = JSON.parse(raw);
      if (!manifest['notes/preview.ts']?.file)
        throw new Error(
          'Run rtk npm run notes:build before browser verification'
        );
      await mkdir(destination, { recursive: true });
      await cp(source, destination, { recursive: true });
      await readFile(path.join(destination, 'notes/index.html'));
      for (const entry of Object.values(manifest))
        for (const file of [
          entry.file,
          ...(entry.css ?? []),
          ...(entry.assets ?? []),
        ]) {
          const resolved = path.resolve(destination, file);
          if (!resolved.startsWith(`${path.resolve(destination)}${path.sep}`))
            throw new Error('Invalid build manifest path');
          await readFile(resolved);
        }
      return createHash('sha256').update(raw).digest('hex');
    },
    { projectRoot }
  );
}
