import { CURRENCIES } from './finance-currencies.mjs';
import { createFinanceAccounts } from './finance-store/accounts.mjs';
import { createFinanceBudgets } from './finance-store/budgets.mjs';
import { createFinanceCategories } from './finance-store/categories.mjs';
import { createFinanceImports } from './finance-store/imports.mjs';
import { createFinanceInvestments } from './finance-store/investments.mjs';
import { createFinanceRates } from './finance-store/rates.mjs';
import { createFinanceReceipts } from './finance-store/receipts.mjs';
import { createFinanceReconcile } from './finance-store/reconcile.mjs';
import { createFinanceReports } from './finance-store/reports.mjs';
import { createFinanceRules } from './finance-store/rules.mjs';
import { createFinanceSchedules } from './finance-store/schedules.mjs';
import { openFinanceDatabase } from './finance-store/schema.mjs';
import { createFinanceTransactions } from './finance-store/transactions.mjs';
import { fail, financeMonth, safe, today } from './finance-store/values.mjs';

export { RATE_SOURCE } from './finance-store/rates.mjs';
export { FINANCE_SCHEMA_VERSION } from './finance-store/schema.mjs';
export { financeMonth, moneyMinor } from './finance-store/values.mjs';

export { CURRENCIES };

export async function createFinanceStore(root) {
  const { db, atomic, source, backupCurrent } = await openFinanceDatabase(root);
  const {
    account,
    transaction,
    flag,
    order,
    createAccount,
    updateAccount,
    deleteAccount,
  } = createFinanceAccounts({ atomic, db });
  const {
    tagList,
    ensureCategories,
    rehash,
    createTransaction,
    insertTransaction,
    updateTransaction,
    setStatus,
    setDeleted,
    entry,
    query,
  } = createFinanceTransactions({
    account,
    atomic,
    db,
    tradeOf: (transactionId) => tradeOf(transactionId),
    transaction,
  });
  const { categoryPath, createCategory, updateCategory, deleteCategory } =
    createFinanceCategories({ atomic, db, flag, order, rehash });
  const { monthText, shiftMonth, setBudget, deleteBudget, budgetReport } =
    createFinanceBudgets({ atomic, db, flag });
  const {
    baseOf,
    setBaseCurrency,
    setRate,
    deleteRate,
    ratesOn,
    convert,
    fetchRates,
    rateList,
  } = createFinanceRates({ atomic, db });
  const {
    tradeOf,
    fixedText,
    holdingsAt,
    createTrade,
    deleteTrade,
    setPrice,
    investments,
  } = createFinanceInvestments({ account, atomic, db, insertTransaction });
  const { reports } = createFinanceReports({
    db,
    holdingsAt,
    monthText,
    shiftMonth,
  });
  const { ruleList, ruleFor, createRule, deleteRule, applyRules } =
    createFinanceRules({ atomic, db, ensureCategories, rehash });
  const { addReceipt, removeReceipt, receiptIn } = createFinanceReceipts({
    atomic,
    db,
    entry,
    transaction,
  });
  const { previewImport, commitImport, undoImport, importList } =
    createFinanceImports({
      account,
      atomic,
      db,
      insertTransaction,
      ruleFor,
      ruleList,
    });
  const { reconcileSummary, finishReconcile } = createFinanceReconcile({
    account,
    atomic,
    db,
    entry,
  });
  const {
    createSchedule,
    updateSchedule,
    deleteSchedule,
    upcoming,
    schedules,
    postOccurrence,
    runSchedules,
    settleOccurrence,
    reopenOccurrence,
  } = createFinanceSchedules({
    account,
    atomic,
    db,
    insertTransaction,
    tagList,
    transaction,
  });

  /** Accounts with balances, categories, payees and tags: the app's lists. */
  function overview(workspace) {
    const accounts = db
      .prepare(
        `SELECT a.*, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0) AS balance, (SELECT COUNT(*) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0 AND t.status='uncleared') AS uncleared FROM accounts a WHERE workspace=? ORDER BY archived,sort,name`
      )
      .all(workspace);
    for (const row of accounts) safe(row.balance);
    // Investment accounts: market value of what they hold, next to cash.
    const held = new Map();
    for (const item of holdingsAt(workspace, today()))
      held.set(
        item.accountId,
        safe((held.get(item.accountId) ?? 0) + item.value)
      );
    for (const row of accounts) row.invested = held.get(row.id) ?? 0;
    const categories = db
      .prepare(
        'SELECT * FROM categories WHERE workspace=? ORDER BY kind,sort,name'
      )
      .all(workspace)
      .map((row) => ({ ...row, path: categoryPath(row) }));
    const payees = db
      .prepare(
        `SELECT payee, COUNT(*) AS uses, MAX(date) AS last FROM transactions WHERE workspace=? AND deleted=0 AND payee!='' AND kind!='trade' GROUP BY payee ORDER BY last DESC LIMIT 500`
      )
      .all(workspace)
      .map((row) => {
        // What this payee was used with last time, for quick entry.
        const last = db
          .prepare(
            'SELECT id FROM transactions WHERE workspace=? AND deleted=0 AND payee=? ORDER BY date DESC,createdAt DESC LIMIT 1'
          )
          .get(workspace, row.payee);
        const item = entry(workspace, last.id);
        return {
          ...row,
          kind: item.kind,
          category: item.category,
          accountId: item.accountId,
        };
      });
    const tags = [
      ...new Set(
        db
          .prepare(
            "SELECT tags FROM transactions WHERE workspace=? AND deleted=0 AND tags!=''"
          )
          .all(workspace)
          .flatMap((row) => row.tags.split(','))
      ),
    ].sort();
    const base = baseOf(workspace);
    const rates = ratesOn(workspace);
    let assets = 0;
    let liabilities = 0;
    const missing = new Set();
    for (const row of accounts) {
      if (row.archived) continue;
      const value = convert(
        safe(row.balance + row.invested),
        row.currency,
        base,
        rates
      );
      if (value === null) {
        missing.add(row.currency);
        continue;
      }
      if (row.type === 'credit' || row.type === 'loan')
        liabilities = safe(liabilities + value);
      else assets = safe(assets + value);
    }
    return {
      accounts,
      categories,
      payees,
      tags,
      baseCurrency: base,
      rates,
      rules: ruleList(workspace),
      total: {
        assets,
        liabilities,
        net: safe(assets + liabilities),
        missing: [...missing],
      },
    };
  }
  function snapshot(workspace, month) {
    financeMonth(month);
    const accounts = db
      .prepare(
        `SELECT a.*, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0) AS balance FROM accounts a WHERE workspace=? ORDER BY name`
      )
      .all(workspace);
    for (const row of accounts) safe(row.balance);
    const rows = db
      .prepare(
        'SELECT * FROM transactions WHERE workspace=? AND date LIKE ? ORDER BY date DESC,createdAt DESC LIMIT 200'
      )
      .all(workspace, `${month}-%`);
    const entries = rows.map((row) => ({
      ...row,
      postings: db
        .prepare(
          'SELECT p.*,a.name,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=? ORDER BY amount'
        )
        .all(row.id),
    }));
    const totals = db
      .prepare(
        `SELECT a.currency,t.kind,t.category,SUM(p.amount) AS amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.date LIKE ? AND t.deleted=0 AND t.kind IN ('income','expense') GROUP BY a.currency,t.kind,t.category`
      )
      .all(workspace, `${month}-%`);
    for (const row of totals) safe(row.amount);
    for (const unit of Object.keys(CURRENCIES))
      for (const kind of ['income', 'expense'])
        safe(
          totals
            .filter((row) => row.currency === unit && row.kind === kind)
            .reduce((sum, row) => sum + row.amount, 0)
        );
    return {
      month,
      accounts,
      entries,
      totals,
      watchlist: db
        .prepare(
          'SELECT * FROM watchlist WHERE workspace=? AND active=1 ORDER BY symbol'
        )
        .all(workspace),
      sync:
        db
          .prepare('SELECT * FROM market_sync WHERE workspace=?')
          .get(workspace) ?? null,
    };
  }
  function exportData(workspace) {
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      workspace,
      accounts: db
        .prepare('SELECT * FROM accounts WHERE workspace=? ORDER BY id')
        .all(workspace),
      transactions: db
        .prepare('SELECT * FROM transactions WHERE workspace=? ORDER BY id')
        .all(workspace),
      categories: db
        .prepare('SELECT * FROM categories WHERE workspace=? ORDER BY id')
        .all(workspace),
      splits: db
        .prepare(
          'SELECT s.* FROM splits s JOIN transactions t ON t.id=s.transactionId WHERE t.workspace=? ORDER BY s.transactionId,s.line'
        )
        .all(workspace),
      postings: db
        .prepare(
          'SELECT p.* FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE t.workspace=? ORDER BY p.transactionId,p.accountId'
        )
        .all(workspace),
      watchlist: db
        .prepare('SELECT * FROM watchlist WHERE workspace=? ORDER BY symbol')
        .all(workspace),
      sync:
        db
          .prepare('SELECT * FROM market_sync WHERE workspace=?')
          .get(workspace) ?? null,
    };
  }
  const addSymbol = (workspace, value) =>
    atomic(() => {
      if (typeof value !== 'string' || !/^[0-9][A-Z0-9]{3,5}$/.test(value))
        fail('請輸入四至六位 TWSE 上市代號，例如 2330 或 00400A');
      if (
        !db
          .prepare(
            'SELECT 1 FROM watchlist WHERE workspace=? AND symbol=? AND active=1'
          )
          .get(workspace, value) &&
        db
          .prepare(
            'SELECT count(*) AS count FROM watchlist WHERE workspace=? AND active=1'
          )
          .get(workspace).count >= 100
      )
        fail('第一版觀察清單最多 100 檔');
      db.prepare(
        'INSERT INTO watchlist(workspace,symbol) VALUES(?,?) ON CONFLICT(workspace,symbol) DO UPDATE SET active=1'
      ).run(workspace, value);
    });
  function saveQuotes(workspace, quotes, error = null) {
    atomic(() => {
      const now = new Date().toISOString();
      if (!error)
        for (const quote of quotes)
          db.prepare(
            'UPDATE watchlist SET name=?,priceMinor=?,tradeDate=?,fetchedAt=? WHERE workspace=? AND symbol=?'
          ).run(
            quote.name,
            quote.priceMinor,
            quote.tradeDate,
            now,
            workspace,
            quote.symbol
          );
      // Each close also joins the price history (month-end net worth).
      if (!error)
        for (const quote of quotes)
          db.prepare(
            'INSERT INTO prices(workspace,symbol,date,price,source) VALUES(?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET price=excluded.price,source=excluded.source'
          ).run(
            workspace,
            quote.symbol,
            quote.tradeDate,
            fixedText(BigInt(quote.priceMinor), 2),
            'TWSE'
          );
      db.prepare(
        `INSERT INTO market_sync VALUES(?,?,?,?) ON CONFLICT(workspace) DO UPDATE SET attemptedAt=excluded.attemptedAt,error=excluded.error,succeededAt=COALESCE(excluded.succeededAt,market_sync.succeededAt)`
      ).run(workspace, now, error, error ? null : now);
    });
  }
  /** Workspaces with an active watchlist and when they last synced. */
  const syncCandidates = () =>
    atomic(
      () =>
        db
          .prepare(
            'SELECT w.workspace, s.succeededAt, s.attemptedAt FROM (SELECT DISTINCT workspace FROM watchlist WHERE active=1) w LEFT JOIN market_sync s ON s.workspace=w.workspace'
          )
          .all(),
      false
    );
  return {
    syncCandidates,
    createAccount,
    updateAccount,
    deleteAccount,
    createCategory,
    updateCategory,
    deleteCategory,
    createTransaction,
    updateTransaction,
    setStatus,
    setDeleted,
    entry: (...args) => atomic(() => entry(...args), false),
    query: (...args) => atomic(() => query(...args), false),
    overview: (...args) => atomic(() => overview(...args), false),
    setBudget,
    deleteBudget,
    budgetReport: (...args) => atomic(() => budgetReport(...args), false),
    reports: (...args) => atomic(() => reports(...args), false),
    setBaseCurrency,
    reconcileSummary: (...args) =>
      atomic(() => reconcileSummary(...args), false),
    previewImport: (...args) => atomic(() => previewImport(...args), false),
    createRule,
    deleteRule,
    applyRules,
    addReceipt,
    removeReceipt,
    receiptIn,
    commitImport,
    undoImport,
    importList: (...args) => atomic(() => importList(...args), false),
    finishReconcile,
    createTrade,
    deleteTrade,
    setPrice,
    investments: (...args) => atomic(() => investments(...args), false),
    setRate,
    deleteRate,
    rateList: (...args) => atomic(() => rateList(...args), false),
    fetchRates,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    schedules: (...args) => atomic(() => schedules(...args), false),
    upcoming: (...args) => atomic(() => upcoming(...args), false),
    postOccurrence: (workspace, payload, on) =>
      atomic(() => postOccurrence(workspace, payload, on)),
    settleOccurrence,
    reopenOccurrence,
    runSchedules,
    snapshot: (...args) => atomic(() => snapshot(...args), false),
    exportData: (...args) => atomic(() => exportData(...args), false),
    rebuild() {
      return atomic(() => {
        source.refresh(db, true);
        return {
          source: source.file,
          accounts: db.prepare('SELECT count(*) AS count FROM accounts').get()
            .count,
          transactions: db
            .prepare('SELECT count(*) AS count FROM transactions')
            .get().count,
        };
      }, false);
    },
    sourceFile: source.file,
    addSymbol,
    removeSymbol(workspace, symbol) {
      return atomic(() => {
        if (typeof symbol !== 'string' || !/^[0-9][A-Z0-9]{3,5}$/.test(symbol))
          fail('股票代號無效');
        db.prepare(
          'UPDATE watchlist SET active=0 WHERE workspace=? AND symbol=?'
        ).run(workspace, symbol);
      });
    },
    saveQuotes,
    close: () => db.close(),
    async backup() {
      atomic(() => undefined, false);
      return backupCurrent();
    },
  };
}
