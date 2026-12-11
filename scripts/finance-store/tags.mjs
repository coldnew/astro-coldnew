// @ts-check
import { fail, text } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * Tags: how often each is used, and renaming one (which merges it into a
 * tag of the same name) or removing it everywhere.
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db' | 'rehash' | 'tagList'>} deps
 */
export function createFinanceTags({ atomic, db, rehash, tagList }) {
  /**
   * Tags on live transactions, most used first.
   *
   * @param {string} workspace
   */
  function tagUsage(workspace) {
    /** @type {Map<string, { tag: string, uses: number, last: string }>} */
    const tags = new Map();
    for (const row of db
      .prepare(
        "SELECT tags, date FROM transactions WHERE workspace=? AND deleted=0 AND tags!=''"
      )
      .all(workspace))
      for (const tag of String(row.tags).split(',')) {
        if (!tag) continue;
        const item = tags.get(tag) ?? { tag, uses: 0, last: '' };
        item.uses += 1;
        if (row.date > item.last) item.last = row.date;
        tags.set(tag, item);
      }
    return [...tags.values()].sort(
      (a, b) => b.uses - a.uses || a.tag.localeCompare(b.tag)
    );
  }
  /**
   * Renames a tag on every transaction (deleted ones too) and schedule; an
   * empty `to` removes it. A transaction that already has `to` keeps one.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload `from` and `to`
   */
  function renameTag(workspace, payload) {
    const from = text(payload.from ?? '', 40, '標籤');
    const to = text(payload.to ?? '', 40, '新標籤').trim();
    if (!from) fail('請選擇標籤');
    if (to.includes(',')) fail('標籤不能包含逗號');
    if (from === to) fail('新名稱與原本相同');
    /** @param {string} tags */
    const replaced = (tags) =>
      tagList(tags.split(',').map((tag) => (tag === from ? to : tag)));
    /** @param {string} tags */
    const has = (tags) => tags.split(',').includes(from);
    return atomic(() => {
      /** @type {FinanceRow[]} */
      const rows = db
        .prepare(
          "SELECT id, tags FROM transactions WHERE workspace=? AND tags!=''"
        )
        .all(workspace)
        .filter((row) => has(row.tags));
      if (!rows.length) fail('找不到這個標籤', 404);
      const merged = Boolean(
        to &&
          db
            .prepare(
              "SELECT tags FROM transactions WHERE workspace=? AND tags!=''"
            )
            .all(workspace)
            .some((row) => String(row.tags).split(',').includes(to))
      );
      const now = new Date().toISOString();
      const update = db.prepare(
        'UPDATE transactions SET tags=?,revision=revision+1,updatedAt=? WHERE id=?'
      );
      for (const row of rows) {
        update.run(replaced(row.tags), now, row.id);
        rehash(row.id);
      }
      let schedules = 0;
      const schedule = db.prepare('UPDATE schedules SET tags=? WHERE id=?');
      for (const row of db
        .prepare(
          "SELECT id, tags FROM schedules WHERE workspace=? AND tags!=''"
        )
        .all(workspace))
        if (has(row.tags)) {
          schedule.run(replaced(row.tags), row.id);
          schedules += 1;
        }
      return { updated: rows.length, schedules, merged };
    });
  }
  return { tagUsage, renameTag };
}
