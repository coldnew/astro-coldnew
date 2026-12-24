import { mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { workspaceDir } from '../workspace/workspace-paths.mjs';
import {
  createFinanceStore,
  FINANCE_SCHEMA_VERSION,
} from './finance-store.mjs';

if (process.argv[2] === '--verify' && process.argv[3]) {
  const db = new DatabaseSync(await realpath(path.resolve(process.argv[3])), {
    readOnly: true,
  });
  try {
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version < 1 || version > FINANCE_SCHEMA_VERSION)
      throw new Error('不支援的財務備份版本');
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((row) => row.name);
    if (
      ![
        'accounts',
        'transactions',
        'postings',
        'watchlist',
        'market_sync',
      ].every((table) => tables.includes(table))
    )
      throw new Error('不是完整的財務資料庫備份');
    const integrity = db.prepare('PRAGMA integrity_check').all();
    const foreignKeys = db.prepare('PRAGMA foreign_key_check').all();
    if (
      integrity.length !== 1 ||
      integrity[0].integrity_check !== 'ok' ||
      foreignKeys.length
    )
      throw new Error('財務備份完整性驗證失敗');
    console.log('SQLite integrity and foreign keys: OK');
  } finally {
    db.close();
  }
} else if (process.argv.length === 2) {
  await mkdir(workspaceDir(), { recursive: true });
  const store = await createFinanceStore(workspaceDir());
  try {
    console.log(await store.backup());
  } finally {
    store.close();
  }
} else {
  throw new Error(
    'Usage: npm run finance:backup, or node scripts/finance/finance-backup.mjs --verify <backup.sqlite>'
  );
}
