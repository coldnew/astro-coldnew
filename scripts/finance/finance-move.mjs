// @ts-check
/**
 * Moves the ledger between `finance/ledger.json` and each workspace's
 * `pages/<workspace>/.finance/` (docs/finance-plain-text-plan.md).
 *
 *   node scripts/finance/finance-move.mjs --split   into the workspaces (backs up first)
 *   node scripts/finance/finance-move.mjs --join    back into ledger.json
 *
 * Safe while the notes server runs: the move holds the ledger's write lock,
 * and the files must join back to the same ledger before anything switches.
 */
import { copyFile, mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { workspaceDir } from '../workspace/workspace-paths.mjs';
import { openFinanceDatabase } from './finance-store/schema.mjs';

const mode = process.argv[2];
if (!['--split', '--join'].includes(mode) || process.argv.length !== 3)
  throw Error('Usage: finance-move.mjs --split | --join');
const root = await realpath(workspaceDir());
const { db, atomic, source, backupCurrent } = await openFinanceDatabase(root);
try {
  if (!source) throw Error('帳本來源未初始化');
  const database = await backupCurrent();
  const folder = path.join(root, 'backups');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await mkdir(folder, { recursive: true });
  for (const name of ['ledger.json', 'manifest.json'])
    await copyFile(
      path.join(root, 'finance', name),
      path.join(folder, `finance-${stamp}-${name}`)
    ).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  const result = atomic(() => source.convert(db, mode === '--split'));
  console.log(
    JSON.stringify(
      {
        moved: mode.slice(2),
        ...result,
        backup: database,
        source: source.file,
      },
      null,
      2
    )
  );
} finally {
  db.close();
}
