// @ts-check
import { CURRENCIES } from './finance-currencies.mjs';
import { guessLogoSite } from './finance-logos.mjs';
import { createFinanceAccounts } from './finance-store/accounts.mjs';
import { createFinanceBudgets } from './finance-store/budgets.mjs';
import { createFinanceCategories } from './finance-store/categories.mjs';
import { createFinanceGoals } from './finance-store/goals.mjs';
import { createFinanceImports } from './finance-store/imports.mjs';
import { createFinanceInvestments } from './finance-store/investments.mjs';
import { createFinanceMarket } from './finance-store/market.mjs';
import { createFinanceOverview } from './finance-store/overview.mjs';
import { createFinancePayees } from './finance-store/payees.mjs';
import { createFinanceRates } from './finance-store/rates.mjs';
import { createFinanceReceipts } from './finance-store/receipts.mjs';
import { createFinanceReconcile } from './finance-store/reconcile.mjs';
import { createFinanceReports } from './finance-store/reports.mjs';
import { createFinanceRules } from './finance-store/rules.mjs';
import { createFinanceSchedules } from './finance-store/schedules.mjs';
import { openFinanceDatabase } from './finance-store/schema.mjs';
import { createFinanceTags } from './finance-store/tags.mjs';
import { createFinanceTransactions } from './finance-store/transactions.mjs';
import { fail } from './finance-store/values.mjs';

export { RATE_SOURCE } from './finance-store/rates.mjs';
export { FINANCE_SCHEMA_VERSION } from './finance-store/schema.mjs';
export { financeMonth, moneyMinor } from './finance-store/values.mjs';

export { CURRENCIES };

/** @import { FinanceRow } from './finance-types' */

/**
 * Opens the finance index under `root` and assembles the store from the
 * `finance-store/` modules.
 *
 * @param {string} root
 */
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
    performance,
    priceHistory,
  } = createFinanceInvestments({ account, atomic, db, insertTransaction });
  const { reports, review } = createFinanceReports({
    db,
    holdingsAt,
    monthText,
    shiftMonth,
  });
  const { ruleList, ruleFor, createRule, deleteRule, applyRules } =
    createFinanceRules({ atomic, db, ensureCategories, rehash });
  const { tagUsage, renameTag } = createFinanceTags({
    atomic,
    db,
    rehash,
    tagList,
  });
  const { payeeList, renamePayee } = createFinancePayees({
    atomic,
    db,
    rehash,
  });
  const { goalList, createGoal, updateGoal, deleteGoal } = createFinanceGoals({
    account,
    atomic,
    db,
    flag,
  });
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
    calendar,
  } = createFinanceSchedules({
    account,
    atomic,
    db,
    insertTransaction,
    tagList,
    transaction,
  });
  const { overview, snapshot, exportData } = createFinanceOverview({
    baseOf,
    categoryPath,
    convert,
    db,
    entry,
    holdingsAt,
    ratesOn,
    ruleList,
  });
  const { addSymbol, saveQuotes, syncCandidates, historyNeeds, savePrices } =
    createFinanceMarket({
      atomic,
      db,
      fixedText,
    });

  return {
    syncCandidates,
    historyNeeds,
    savePrices,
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
    /** @type {typeof entry} */
    entry: (...args) => atomic(() => entry(...args), false),
    /** @type {typeof query} */
    query: (...args) => atomic(() => query(...args), false),
    /** @type {typeof overview} */
    overview: (...args) => atomic(() => overview(...args), false),
    setBudget,
    deleteBudget,
    /** @type {typeof budgetReport} */
    budgetReport: (...args) => atomic(() => budgetReport(...args), false),
    /** @type {typeof reports} */
    reports: (...args) => atomic(() => reports(...args), false),
    /** @type {typeof review} */
    review: (...args) => atomic(() => review(...args), false),
    setBaseCurrency,
    /** @type {typeof reconcileSummary} */
    reconcileSummary: (...args) =>
      atomic(() => reconcileSummary(...args), false),
    /** @type {typeof previewImport} */
    previewImport: (...args) => atomic(() => previewImport(...args), false),
    createRule,
    deleteRule,
    applyRules,
    /** @type {typeof goalList} */
    goals: (...args) => atomic(() => goalList(...args), false),
    createGoal,
    updateGoal,
    deleteGoal,
    /** @type {typeof payeeList} */
    payees: (...args) => atomic(() => payeeList(...args), false),
    renamePayee,
    /** @type {typeof tagUsage} */
    tags: (...args) => atomic(() => tagUsage(...args), false),
    renameTag,
    addReceipt,
    removeReceipt,
    receiptIn,
    /**
     * Where an account's logo comes from: as set, else guessed from its name.
     *
     * @param {string} workspace
     * @param {string} id
     */
    accountLogo: (workspace, id) =>
      atomic(() => {
        const row = account(workspace, id);
        return String(row.logo || guessLogoSite(String(row.name)));
      }, false),
    commitImport,
    undoImport,
    /** @type {typeof importList} */
    importList: (...args) => atomic(() => importList(...args), false),
    finishReconcile,
    createTrade,
    deleteTrade,
    setPrice,
    /** @type {typeof investments} */
    investments: (...args) => atomic(() => investments(...args), false),
    /** @type {typeof performance} */
    performance: (...args) => atomic(() => performance(...args), false),
    /** @type {typeof priceHistory} */
    priceHistory: (...args) => atomic(() => priceHistory(...args), false),
    setRate,
    deleteRate,
    /** @type {typeof rateList} */
    rateList: (...args) => atomic(() => rateList(...args), false),
    fetchRates,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    /** @type {typeof schedules} */
    schedules: (...args) => atomic(() => schedules(...args), false),
    /** @type {typeof upcoming} */
    upcoming: (...args) => atomic(() => upcoming(...args), false),
    /** @type {typeof postOccurrence} */
    postOccurrence: (workspace, payload, on) =>
      atomic(() => postOccurrence(workspace, payload, on)),
    settleOccurrence,
    reopenOccurrence,
    /** @type {typeof calendar} */
    calendar: (...args) => atomic(() => calendar(...args), false),
    runSchedules,
    /** @type {typeof snapshot} */
    snapshot: (...args) => atomic(() => snapshot(...args), false),
    /** @type {typeof exportData} */
    exportData: (...args) => atomic(() => exportData(...args), false),
    rebuild() {
      return atomic(() => {
        source.refresh(db, true);
        return {
          source: source.file,
          // count(*) always returns one row.
          accounts: /** @type {FinanceRow} */ (
            db.prepare('SELECT count(*) AS count FROM accounts').get()
          ).count,
          transactions: /** @type {FinanceRow} */ (
            db.prepare('SELECT count(*) AS count FROM transactions').get()
          ).count,
        };
      }, false);
    },
    /** Where the ledger lives now (finance:split can move it while running). */
    get sourceFile() {
      return source.file;
    },
    addSymbol,
    /**
     * Active watchlist symbols with their last saved close.
     * @param {string} workspace
     */
    watchlist(workspace) {
      return atomic(
        () =>
          db
            .prepare(
              'SELECT symbol,name,priceMinor,tradeDate FROM watchlist WHERE workspace=? AND active=1 ORDER BY symbol'
            )
            .all(workspace),
        false
      );
    },
    /**
     * @param {string} workspace
     * @param {unknown} symbol checked here
     */
    removeSymbol(workspace, symbol) {
      return atomic(() => {
        if (
          typeof symbol !== 'string' ||
          !/^(?:[0-9][A-Z0-9]{3,5}|[A-Z][A-Z0-9.-]{0,9})$/.test(symbol)
        )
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
