// @ts-check
import { randomUUID } from 'node:crypto';
import { CURRENCIES } from '../finance-currencies.mjs';
import {
  date,
  fail,
  financeMonth,
  moneyMinor,
  text,
  today,
  uuid,
} from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * An open occurrence of a schedule (amount in minor units of `currency`).
 *
 * @typedef {object} FinanceOccurrence
 * @property {string} scheduleId
 * @property {string} date `YYYY-MM-DD`
 * @property {'overdue' | 'due' | 'upcoming'} status
 * @property {string} kind
 * @property {string} payee
 * @property {string} category
 * @property {string} accountId
 * @property {string | null} toAccountId
 * @property {number} amount
 * @property {string} currency
 * @property {number} autoPost 0 or 1
 */

/**
 * Scheduled transactions (bills, salary, subscriptions) and their occurrences.
 *
 * @param {Pick<FinanceDeps, 'account' | 'atomic' | 'db' | 'insertTransaction' | 'tagList' | 'transaction'>} deps
 */
export function createFinanceSchedules({
  account,
  atomic,
  db,
  insertTransaction,
  tagList,
  transaction,
}) {
  // ---- Scheduled transactions (bills, salary, subscriptions) ----
  /**
   * @param {string} value `YYYY-MM-DD`
   * @param {number} days
   * @returns {string}
   */
  const addDays = (value, days) => {
    const at = new Date(`${value}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() + days);
    return at.toISOString().slice(0, 10);
  };
  /**
   * The n-th occurrence date; months keep the start day or the month's last day.
   *
   * @param {FinanceRow} schedule
   * @param {number} n
   * @returns {string}
   */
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
  /**
   * Occurrence dates within [from, to] (both inclusive), at most `limit`.
   *
   * @param {FinanceRow} schedule
   * @param {string} from
   * @param {string} to
   * @param {number} [limit]
   * @returns {string[]}
   */
  function occurrences(schedule, from, to, limit = 400) {
    /** @type {string[]} */
    const dates = [];
    for (let n = 0; n < 100000 && dates.length < limit; n++) {
      const value = occurrenceAt(schedule, n);
      if (value > to || (schedule.endDate && value > schedule.endDate)) break;
      if (value >= from) dates.push(value);
    }
    return dates;
  }
  /**
   * @param {string} workspace
   * @param {string} id
   * @returns {FinanceRow}
   */
  const schedule = (workspace, id) =>
    db
      .prepare('SELECT * FROM schedules WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個排程', 404);
  /**
   * The checked columns of a schedule: the payload over `current`.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @param {FinanceRow} [current]
   */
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
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceRow}
   */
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
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceRow}
   */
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
  /**
   * Removes a schedule; transactions it recorded stay.
   *
   * @param {string} workspace
   * @param {string} id
   * @returns {{ id: string }}
   */
  function deleteSchedule(workspace, id) {
    return atomic(() => {
      const row = schedule(workspace, id);
      db.prepare('DELETE FROM schedule_posts WHERE scheduleId=?').run(row.id);
      db.prepare('DELETE FROM schedules WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  /**
   * Occurrence date → the transaction recorded for it ('' when skipped).
   *
   * @param {string} scheduleId
   * @returns {Map<string, string>}
   */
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
   *
   * @param {string} workspace
   * @param {{ days?: number, on?: string }} [range] `on` is `YYYY-MM-DD`
   */
  function upcoming(workspace, { days = 30, on = today() } = {}) {
    const until = addDays(on, Math.min(Math.max(Number(days) || 30, 1), 366));
    const since = addDays(on, -366);
    /** @type {FinanceOccurrence[]} */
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
  /**
   * Schedules with their next open occurrence.
   *
   * @param {string} workspace
   */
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
  /**
   * @param {FinanceRow} row a schedule
   * @param {string} value `YYYY-MM-DD`
   * @returns {boolean}
   */
  const isOccurrence = (row, value) =>
    occurrences(row, value, value, 1).length === 1;
  /**
   * Records one occurrence as a real transaction (once per date).
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @param {string} [on] today, `YYYY-MM-DD`
   */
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
  /**
   * Each open occurrence of auto-post schedules up to today is recorded.
   *
   * @param {string} workspace
   * @param {string} [on] today, `YYYY-MM-DD`
   * @returns {{ posted: number }}
   */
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
  /**
   * Marks an occurrence skipped, or paid by an existing transaction.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {{ scheduleId: string, date: string, transactionId: string }}
   */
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
  /**
   * Every occurrence in a month for a calendar: open ones as in `upcoming`
   * (paused schedules left out), recorded ones as `paid` with the recorded
   * transaction's amount, and skipped ones as `skipped`.
   *
   * @param {string} workspace
   * @param {unknown} month `YYYY-MM`
   * @param {string} [on] today, `YYYY-MM-DD`
   */
  function calendar(workspace, month, on = today()) {
    const from = `${financeMonth(month)}-01`;
    const last = new Date(`${from}T00:00:00Z`);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    const to = last.toISOString().slice(0, 10);
    const paidAmount = db.prepare(
      'SELECT ABS(amount) AS amount FROM postings WHERE transactionId=? AND accountId=?'
    );
    /** @type {(Omit<FinanceOccurrence, 'status'> & { status: string, transactionId: string })[]} */
    const items = [];
    for (const row of db
      .prepare('SELECT * FROM schedules WHERE workspace=?')
      .all(workspace)) {
      const done = posted(row.id);
      const unit = account(workspace, row.accountId).currency;
      for (const value of occurrences(row, from, to)) {
        const transactionId = done.get(value);
        if (transactionId === undefined && !row.active) continue;
        const status =
          transactionId === undefined
            ? value < on
              ? 'overdue'
              : value === on
                ? 'due'
                : 'upcoming'
            : transactionId
              ? 'paid'
              : 'skipped';
        items.push({
          scheduleId: row.id,
          date: value,
          status,
          kind: row.kind,
          payee: row.payee,
          category: row.category,
          accountId: row.accountId,
          toAccountId: row.toAccountId,
          amount: transactionId
            ? (paidAmount.get(transactionId, row.accountId)?.amount ??
              row.amount)
            : row.amount,
          currency: unit,
          autoPost: row.autoPost,
          transactionId: transactionId ?? '',
        });
      }
    }
    return items.sort(
      (a, b) => a.date.localeCompare(b.date) || a.payee.localeCompare(b.payee)
    );
  }
  /**
   * Reopens an occurrence (the transaction it recorded is kept).
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {{ ok: boolean }}
   */
  function reopenOccurrence(workspace, payload) {
    return atomic(() => {
      const row = schedule(workspace, payload.scheduleId);
      db.prepare(
        'DELETE FROM schedule_posts WHERE scheduleId=? AND date=?'
      ).run(row.id, date(payload.date));
      return { ok: true };
    });
  }
  return {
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
  };
}
