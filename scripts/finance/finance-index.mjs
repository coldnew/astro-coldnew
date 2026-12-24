import { access, mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { workspaceDir } from '../workspace/workspace-paths.mjs';
import { createFinanceSource } from './finance-source.mjs';
import { createFinanceStore } from './finance-store.mjs';

const mode = process.argv[2];
if (
  !['--init', '--check', '--rebuild'].includes(mode) ||
  process.argv.length !== 3
)
  throw Error('Usage: finance-index.mjs --init | --check | --rebuild');
if (mode === '--init') await mkdir(workspaceDir(), { recursive: true });
const root = await realpath(workspaceDir());
// ledger.json is gone once the ledger lives in each workspace (finance:split).
if (mode !== '--init') await access(path.join(root, 'finance/manifest.json'));
if (mode === '--check') {
  const source = createFinanceSource(root);
  const { value } = source.read();
  console.log(
    JSON.stringify(
      {
        source: source.file,
        format: value.format,
        version: value.version,
        accounts: value.accounts.length,
        transactions: value.transactions.length,
        postings: value.postings.length,
        watchlist: value.watchlist.length,
      },
      null,
      2
    )
  );
} else {
  const store = await createFinanceStore(root);
  try {
    console.log(JSON.stringify(store.rebuild(), null, 2));
  } finally {
    store.close();
  }
}
