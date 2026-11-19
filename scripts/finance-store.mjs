import { randomUUID } from 'node:crypto';
import { CURRENCIES } from './finance-currencies.mjs';
import { createFinanceAccounts } from './finance-store/accounts.mjs';
import { createFinanceBudgets } from './finance-store/budgets.mjs';
import { createFinanceCategories } from './finance-store/categories.mjs';
import { createFinanceInvestments } from './finance-store/investments.mjs';
import { createFinanceRates } from './finance-store/rates.mjs';
import { createFinanceReports } from './finance-store/reports.mjs';
import { openFinanceDatabase } from './finance-store/schema.mjs';
import { createFinanceTransactions } from './finance-store/transactions.mjs';
import {
  date,
  fail,
  financeMonth,
  moneyMinor,
  safe,
  text,
  today,
  uuid,
} from './finance-store/values.mjs';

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

  // ---- Categorization rules ----
  const ruleList = (workspace) =>
    db
      .prepare('SELECT * FROM rules WHERE workspace=? ORDER BY createdAt')
      .all(workspace);
  /** The first rule whose keyword is in the payee or memo (case-insensitive). */
  function ruleFor(rules, kind, payee, memo) {
    const haystack = `${payee ?? ''}\n${memo ?? ''}`.toLowerCase();
    return (
      rules.find(
        (rule) =>
          (!rule.kind || rule.kind === kind) &&
          haystack.includes(rule.keyword.toLowerCase())
      )?.category ?? ''
    );
  }
  function createRule(workspace, payload) {
    const keyword = text(payload.keyword ?? '', 100, '關鍵字');
    const category = text(payload.category ?? '', 161, '分類');
    const kind = ['', 'income', 'expense'].includes(payload.kind ?? '')
      ? (payload.kind ?? '')
      : fail('類型無效');
    if (!keyword || !category) fail('請填寫關鍵字與分類');
    return atomic(() => {
      const id = randomUUID();
      db.prepare(
        'INSERT INTO rules(id,workspace,keyword,kind,category,createdAt) VALUES(?,?,?,?,?,?)'
      ).run(id, workspace, keyword, kind, category, new Date().toISOString());
      return db.prepare('SELECT * FROM rules WHERE id=?').get(id);
    });
  }
  function deleteRule(workspace, id) {
    return atomic(() => {
      const row =
        db
          .prepare('SELECT * FROM rules WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這條規則', 404);
      db.prepare('DELETE FROM rules WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  /** Categorizes uncategorized income and expenses by the rules. */
  function applyRules(workspace) {
    return atomic(() => {
      const rules = ruleList(workspace);
      if (!rules.length) return { updated: 0 };
      const rows = db
        .prepare(
          "SELECT * FROM transactions WHERE workspace=? AND deleted=0 AND kind IN ('income','expense') AND category IN ('','未分類') AND status!='reconciled'"
        )
        .all(workspace);
      let updated = 0;
      const now = new Date().toISOString();
      for (const row of rows) {
        if (
          db.prepare('SELECT 1 FROM splits WHERE transactionId=?').get(row.id)
        )
          continue;
        const category = ruleFor(rules, row.kind, row.payee, row.memo);
        if (!category) continue;
        db.prepare(
          'UPDATE transactions SET category=?,revision=revision+1,updatedAt=? WHERE id=?'
        ).run(category, now, row.id);
        rehash(row.id);
        ensureCategories(workspace, { kind: row.kind, category });
        updated++;
      }
      return { updated };
    });
  }

  // ---- Receipts ----
  function addReceipt(workspace, { transactionId, file, name, size }) {
    return atomic(() => {
      const tx = transaction(workspace, transactionId);
      db.prepare(
        'INSERT INTO receipts(transactionId,file,name,size,createdAt) VALUES(?,?,?,?,?) ON CONFLICT(transactionId,file) DO UPDATE SET name=excluded.name'
      ).run(
        tx.id,
        file,
        text(name, 200, '檔名') || file,
        size,
        new Date().toISOString()
      );
      return entry(workspace, tx.id);
    });
  }
  /** Removes a receipt; says whether its file is still used elsewhere. */
  function removeReceipt(workspace, { transactionId, file }) {
    return atomic(() => {
      const tx = transaction(workspace, transactionId);
      db.prepare('DELETE FROM receipts WHERE transactionId=? AND file=?').run(
        tx.id,
        file
      );
      const used = Boolean(
        db.prepare('SELECT 1 FROM receipts WHERE file=?').get(file)
      );
      return { used };
    });
  }
  /** Whether a receipt file belongs to this workspace. */
  const receiptIn = (workspace, file) =>
    atomic(
      () =>
        Boolean(
          db
            .prepare(
              'SELECT 1 FROM receipts r JOIN transactions t ON t.id=r.transactionId WHERE t.workspace=? AND r.file=?'
            )
            .get(workspace, file)
        ),
      false
    );

  // ---- Statement imports ----
  /**
   * Marks rows that already exist in the account (same date, signed amount
   * and payee) so an import never records them twice.
   */
  function previewImport(workspace, { accountId, rows }) {
    const target = account(workspace, text(accountId ?? '', 80, '帳戶'));
    const scale = CURRENCIES[target.currency];
    const existing = db
      .prepare(
        'SELECT t.date,t.payee,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0'
      )
      .all(target.id);
    const keys = new Map();
    for (const row of existing) {
      const key = `${row.date}|${row.amount}|${row.payee.trim()}`;
      keys.set(key, (keys.get(key) ?? 0) + 1);
    }
    const seen = new Map();
    return (Array.isArray(rows) ? rows : []).map((row) => {
      if (row.error) return { ...row, status: 'error' };
      let minor;
      try {
        minor = moneyMinor(String(row.amount), target.currency);
      } catch {
        return {
          ...row,
          status: 'error',
          error: `金額超過 ${target.currency} 的小數位數（${scale}）`,
        };
      }
      const signed = row.kind === 'expense' ? -minor : minor;
      const key = `${row.date}|${signed}|${String(row.payee ?? '').trim()}`;
      // A file can hold two identical rows; only copies beyond what the
      // account already has are new.
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      return {
        ...row,
        status: count <= (keys.get(key) ?? 0) ? 'duplicate' : 'new',
      };
    });
  }
  /** Records the new rows of a preview in one go (all or nothing). */
  function commitImport(workspace, { accountId, rows, fileName = '' }) {
    return atomic(() => {
      const target = account(workspace, text(accountId ?? '', 80, '帳戶'));
      const checked = previewImport(workspace, { accountId: target.id, rows });
      const bad = checked.find((row) => row.status === 'error');
      if (bad) fail(`第 ${bad.line} 列：${bad.error}，沒有匯入任何資料`);
      const fresh = checked.filter((row) => row.status === 'new');
      const rules = ruleList(workspace);
      if (!fresh.length) fail('沒有新的交易可以匯入（都已存在）');
      if (fresh.length > 5000) fail('一次最多匯入 5000 筆');
      const id = randomUUID();
      db.prepare(
        'INSERT INTO imports(id,workspace,accountId,fileName,createdAt) VALUES(?,?,?,?,?)'
      ).run(
        id,
        workspace,
        target.id,
        text(fileName, 200, '檔名'),
        new Date().toISOString()
      );
      for (const row of fresh) {
        const tx = insertTransaction(workspace, {
          id: randomUUID(),
          kind: row.kind,
          accountId: target.id,
          amount: String(row.amount),
          date: row.date,
          payee: row.payee ?? '',
          category:
            row.category ||
            ruleFor(rules, row.kind, row.payee, row.memo) ||
            '未分類',
          memo: row.memo ?? '',
          tags: row.tags ?? '',
        });
        db.prepare(
          'INSERT INTO import_rows(importId,transactionId) VALUES(?,?)'
        ).run(id, tx.id);
      }
      return {
        id,
        imported: fresh.length,
        skipped: checked.length - fresh.length,
      };
    });
  }
  /** Removes an import's transactions, unless some were reconciled or linked. */
  function undoImport(workspace, id) {
    return atomic(() => {
      const batch =
        db
          .prepare('SELECT * FROM imports WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這次匯入', 404);
      const ids = db
        .prepare('SELECT transactionId FROM import_rows WHERE importId=?')
        .all(batch.id)
        .map((row) => row.transactionId);
      for (const txId of ids) {
        const tx = db
          .prepare('SELECT * FROM transactions WHERE id=?')
          .get(txId);
        if (tx?.status === 'reconciled')
          fail('這次匯入有已核對的交易，請先改回已結清再撤銷', 409);
        if (
          db
            .prepare('SELECT 1 FROM schedule_posts WHERE transactionId=?')
            .get(txId)
        )
          fail('這次匯入有交易已對應到帳單，請先取消對應', 409);
      }
      for (const txId of ids) {
        db.prepare('DELETE FROM import_rows WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM receipts WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM splits WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM postings WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM transactions WHERE id=?').run(txId);
      }
      db.prepare('DELETE FROM imports WHERE id=?').run(batch.id);
      return { removed: ids.length };
    });
  }
  function importList(workspace) {
    return db
      .prepare(
        'SELECT i.*, (SELECT COUNT(*) FROM import_rows r WHERE r.importId=i.id) AS count FROM imports i WHERE workspace=? ORDER BY createdAt DESC LIMIT 50'
      )
      .all(workspace);
  }

  // ---- Reconciliation against a statement ----
  /**
   * For an account up to a statement date: the cleared balance (opening +
   * cleared and reconciled transactions), the transactions still open, and
   * past reconciliations.
   */
  function reconcileSummary(workspace, accountId, on) {
    const target = account(workspace, accountId);
    const day = date(on);
    const rows = db
      .prepare(
        `SELECT t.id,t.status,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0 AND t.date<=?`
      )
      .all(target.id, day);
    let cleared = target.opening;
    for (const row of rows)
      if (row.status !== 'uncleared') cleared = safe(cleared + row.amount);
    const open = db
      .prepare(
        `SELECT t.id FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0 AND t.date<=? AND t.status!='reconciled' ORDER BY t.date,t.createdAt`
      )
      .all(target.id, day)
      .map((row) => entry(workspace, row.id));
    return {
      account: target,
      date: day,
      cleared,
      entries: open,
      history: db
        .prepare(
          'SELECT * FROM reconciliations WHERE workspace=? AND accountId=? ORDER BY date DESC,createdAt DESC LIMIT 20'
        )
        .all(workspace, target.id),
    };
  }
  /** Locks the cleared transactions once they match the statement balance. */
  function finishReconcile(workspace, payload) {
    return atomic(() => {
      const target = account(
        workspace,
        text(payload.accountId ?? '', 80, '帳戶')
      );
      const day = date(payload.date);
      const balance = moneyMinor(
        String(payload.balance ?? ''),
        target.currency,
        true
      );
      const summary = reconcileSummary(workspace, target.id, day);
      if (summary.cleared !== balance)
        fail('已結清餘額與對帳單不一致，請再核對', 409);
      const now = new Date().toISOString();
      let count = 0;
      for (const item of summary.entries)
        if (item.status === 'cleared') {
          db.prepare(
            "UPDATE transactions SET status='reconciled',revision=revision+1,updatedAt=? WHERE id=?"
          ).run(now, item.id);
          count++;
        }
      db.prepare(
        'INSERT INTO reconciliations(id,workspace,accountId,date,balance,createdAt) VALUES(?,?,?,?,?,?)'
      ).run(randomUUID(), workspace, target.id, day, balance, now);
      return { reconciled: count };
    });
  }

  // ---- Scheduled transactions (bills, salary, subscriptions) ----
  const addDays = (value, days) => {
    const at = new Date(`${value}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() + days);
    return at.toISOString().slice(0, 10);
  };
  /** The n-th occurrence date; months keep the start day or the month's last day. */
  function occurrenceAt(schedule, n) {
    const step = n * schedule.interval;
    if (schedule.frequency === 'day') return addDays(schedule.startDate, step);
    if (schedule.frequency === 'week')
      return addDays(schedule.startDate, step * 7);
    const [y, m, d] = schedule.startDate.split('-').map(Number);
    const months = schedule.frequency === 'month' ? step : step * 12;
    const first = new Date(Date.UTC(y, m - 1 + months, 1));
    const last = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)
    ).getUTCDate();
    first.setUTCDate(Math.min(d, last));
    return first.toISOString().slice(0, 10);
  }
  /** Occurrence dates within [from, to] (both inclusive), at most `limit`. */
  function occurrences(schedule, from, to, limit = 400) {
    const dates = [];
    for (let n = 0; n < 100000 && dates.length < limit; n++) {
      const value = occurrenceAt(schedule, n);
      if (value > to || (schedule.endDate && value > schedule.endDate)) break;
      if (value >= from) dates.push(value);
    }
    return dates;
  }
  const schedule = (workspace, id) =>
    db
      .prepare('SELECT * FROM schedules WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個排程', 404);
  function scheduleFields(workspace, payload, current = {}) {
    const merged = { ...current, ...payload };
    const first = account(workspace, text(merged.accountId ?? '', 80, '帳戶'));
    const kind = ['income', 'expense', 'transfer'].includes(merged.kind)
      ? merged.kind
      : fail('交易類型無效');
    const other =
      kind === 'transfer'
        ? account(workspace, text(merged.toAccountId ?? '', 80, '轉入帳戶'))
        : null;
    if (other && (other.id === first.id || other.currency !== first.currency))
      fail('轉帳必須使用兩個不同的同幣帳戶');
    const amount =
      typeof merged.amount === 'number'
        ? merged.amount
        : moneyMinor(merged.amount, first.currency);
    if (amount <= 0) fail('金額必須大於零');
    const frequency = ['day', 'week', 'month', 'year'].includes(
      merged.frequency
    )
      ? merged.frequency
      : fail('週期無效');
    const interval = Number(merged.interval ?? 1);
    if (!Number.isInteger(interval) || interval < 1 || interval > 999)
      fail('間隔必須是 1–999');
    const startDate = date(merged.startDate);
    const endDate = merged.endDate ? date(merged.endDate) : '';
    if (endDate && endDate < startDate) fail('結束日期不可早於開始日期');
    return {
      kind,
      payee: text(merged.payee ?? '', 200, '對象'),
      category:
        kind === 'transfer'
          ? ''
          : text(merged.category ?? '', 161, '分類') || '未分類',
      memo: text(merged.memo ?? '', 2000, '說明'),
      tags: tagList(merged.tags),
      accountId: first.id,
      toAccountId: other?.id ?? null,
      amount,
      frequency,
      interval,
      startDate,
      endDate,
      autoPost:
        merged.autoPost === undefined ? 0 : Number(Boolean(merged.autoPost)),
      active: merged.active === undefined ? 1 : Number(Boolean(merged.active)),
    };
  }
  function createSchedule(workspace, payload) {
    return atomic(() => {
      const id = uuid(payload.id);
      if (db.prepare('SELECT 1 FROM schedules WHERE id=?').get(id))
        return schedule(workspace, id);
      const row = scheduleFields(workspace, payload);
      db.prepare(
        'INSERT INTO schedules(id,workspace,kind,payee,category,memo,tags,accountId,toAccountId,amount,frequency,interval,startDate,endDate,autoPost,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        workspace,
        row.kind,
        row.payee,
        row.category,
        row.memo,
        row.tags,
        row.accountId,
        row.toAccountId,
        row.amount,
        row.frequency,
        row.interval,
        row.startDate,
        row.endDate,
        row.autoPost,
        row.active
      );
      return schedule(workspace, id);
    });
  }
  function updateSchedule(workspace, payload) {
    return atomic(() => {
      const current = schedule(workspace, payload.id);
      const row = scheduleFields(workspace, payload, current);
      db.prepare(
        'UPDATE schedules SET kind=?,payee=?,category=?,memo=?,tags=?,accountId=?,toAccountId=?,amount=?,frequency=?,interval=?,startDate=?,endDate=?,autoPost=?,active=? WHERE id=?'
      ).run(
        row.kind,
        row.payee,
        row.category,
        row.memo,
        row.tags,
        row.accountId,
        row.toAccountId,
        row.amount,
        row.frequency,
        row.interval,
        row.startDate,
        row.endDate,
        row.autoPost,
        row.active,
        current.id
      );
      return schedule(workspace, current.id);
    });
  }
  /** Removes a schedule; transactions it recorded stay. */
  function deleteSchedule(workspace, id) {
    return atomic(() => {
      const row = schedule(workspace, id);
      db.prepare('DELETE FROM schedule_posts WHERE scheduleId=?').run(row.id);
      db.prepare('DELETE FROM schedules WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  const posted = (scheduleId) =>
    new Map(
      db
        .prepare(
          'SELECT date,transactionId FROM schedule_posts WHERE scheduleId=?'
        )
        .all(scheduleId)
        .map((row) => [row.date, row.transactionId])
    );
  /**
   * Occurrences not yet recorded or skipped: overdue ones (up to a year
   * back) and the ones due within `days`.
   */
  function upcoming(workspace, { days = 30, on = today() } = {}) {
    const until = addDays(on, Math.min(Math.max(Number(days) || 30, 1), 366));
    const since = addDays(on, -366);
    const items = [];
    for (const row of db
      .prepare('SELECT * FROM schedules WHERE workspace=? AND active=1')
      .all(workspace)) {
      const done = posted(row.id);
      const unit = account(workspace, row.accountId).currency;
      for (const value of occurrences(row, since, until))
        if (!done.has(value))
          items.push({
            scheduleId: row.id,
            date: value,
            status: value < on ? 'overdue' : value === on ? 'due' : 'upcoming',
            kind: row.kind,
            payee: row.payee,
            category: row.category,
            accountId: row.accountId,
            toAccountId: row.toAccountId,
            amount: row.amount,
            currency: unit,
            autoPost: row.autoPost,
          });
    }
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }
  /** Schedules with their next open occurrence. */
  function schedules(workspace) {
    const on = today();
    return db
      .prepare('SELECT * FROM schedules WHERE workspace=? ORDER BY payee')
      .all(workspace)
      .map((row) => {
        const done = posted(row.id);
        const next = occurrences(
          row,
          addDays(on, -366),
          addDays(on, 3660)
        ).find((value) => !done.has(value));
        return {
          ...row,
          currency: account(workspace, row.accountId).currency,
          next: next ?? null,
          recorded: [...done.values()].filter(Boolean).length,
        };
      });
  }
  const isOccurrence = (row, value) =>
    occurrences(row, value, value, 1).length === 1;
  /** Records one occurrence as a real transaction (once per date). */
  function postOccurrence(workspace, payload, on = today()) {
    const row = schedule(workspace, payload.scheduleId);
    const value = date(payload.date);
    if (!isOccurrence(row, value)) fail('這不是排程的到期日');
    if (
      db
        .prepare('SELECT 1 FROM schedule_posts WHERE scheduleId=? AND date=?')
        .get(row.id, value)
    )
      fail('這一期已經記錄或略過', 409);
    const unit = account(
      workspace,
      payload.accountId ?? row.accountId
    ).currency;
    const tx = insertTransaction(workspace, {
      id: payload.transactionId ?? randomUUID(),
      kind: row.kind,
      accountId: payload.accountId ?? row.accountId,
      toAccountId: row.toAccountId ?? undefined,
      amount:
        payload.amount === undefined
          ? (() => {
              const scale = CURRENCIES[unit];
              return scale
                ? (row.amount / 10 ** scale).toFixed(scale)
                : String(row.amount);
            })()
          : payload.amount,
      date: payload.paidOn ? date(payload.paidOn) : value <= on ? value : on,
      payee: row.payee,
      category: row.category,
      memo: row.memo,
      tags: row.tags,
    });
    db.prepare(
      'INSERT INTO schedule_posts(scheduleId,date,transactionId) VALUES(?,?,?)'
    ).run(row.id, value, tx.id);
    return tx;
  }
  /** Each open occurrence of auto-post schedules up to today is recorded. */
  function runSchedules(workspace, on = today()) {
    return atomic(() => {
      let count = 0;
      for (const item of upcoming(workspace, { days: 1, on }))
        if (item.autoPost && item.date <= on) {
          postOccurrence(
            workspace,
            { scheduleId: item.scheduleId, date: item.date },
            on
          );
          count++;
        }
      return { posted: count };
    }, true);
  }
  /** Marks an occurrence skipped, or paid by an existing transaction. */
  function settleOccurrence(workspace, payload) {
    return atomic(() => {
      const row = schedule(workspace, payload.scheduleId);
      const value = date(payload.date);
      if (!isOccurrence(row, value)) fail('這不是排程的到期日');
      if (
        db
          .prepare('SELECT 1 FROM schedule_posts WHERE scheduleId=? AND date=?')
          .get(row.id, value)
      )
        fail('這一期已經記錄或略過', 409);
      let transactionId = '';
      if (payload.transactionId) {
        transactionId = transaction(workspace, payload.transactionId).id;
        if (
          db
            .prepare('SELECT 1 FROM schedule_posts WHERE transactionId=?')
            .get(transactionId)
        )
          fail('這筆交易已經對應到另一期', 409);
      }
      db.prepare(
        'INSERT INTO schedule_posts(scheduleId,date,transactionId) VALUES(?,?,?)'
      ).run(row.id, value, transactionId);
      return { scheduleId: row.id, date: value, transactionId };
    });
  }
  /** Reopens an occurrence (the transaction it recorded is kept). */
  function reopenOccurrence(workspace, payload) {
    return atomic(() => {
      const row = schedule(workspace, payload.scheduleId);
      db.prepare(
        'DELETE FROM schedule_posts WHERE scheduleId=? AND date=?'
      ).run(row.id, date(payload.date));
      return { ok: true };
    });
  }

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
