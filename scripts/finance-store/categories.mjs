import { fail, text, uuid } from './values.mjs';

/** Categories and sub-categories, renaming the paths transactions use. */
export function createFinanceCategories({ atomic, db, flag, order, rehash }) {
  const category = (workspace, id) =>
    db
      .prepare('SELECT * FROM categories WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個分類', 404);
  /** "父/子" for a sub-category, as stored on transactions. */
  const categoryPath = (row) => {
    if (!row.parentId) return row.name;
    const parent = db
      .prepare('SELECT name FROM categories WHERE id=?')
      .get(row.parentId);
    return `${parent.name}/${row.name}`;
  };
  const categoryName = (value) => {
    const name = text(value, 80, '分類名稱');
    if (!name) fail('請填寫分類名稱');
    if (name.includes('/')) fail('分類名稱不可包含「/」');
    return name;
  };
  function createCategory(workspace, payload) {
    const id = uuid(payload.id),
      kind = ['income', 'expense'].includes(payload.kind)
        ? payload.kind
        : fail('分類類型無效'),
      name = categoryName(payload.name),
      icon = text(payload.icon ?? '', 16, '圖示');
    return atomic(() => {
      if (db.prepare('SELECT 1 FROM categories WHERE id=?').get(id))
        return category(workspace, id);
      const parent = payload.parentId
        ? category(workspace, payload.parentId)
        : null;
      if (parent && (parent.parentId || parent.kind !== kind))
        fail('子分類只能建立在同類型的第一層分類下');
      if (
        db
          .prepare(
            'SELECT 1 FROM categories WHERE workspace=? AND kind=? AND parentId IS ? AND name=?'
          )
          .get(workspace, kind, parent?.id ?? null, name)
      )
        fail('分類名稱已存在', 409);
      const sort =
        db
          .prepare(
            'SELECT MAX(sort) AS sort FROM categories WHERE workspace=? AND kind=?'
          )
          .get(workspace, kind).sort ?? 0;
      db.prepare(
        'INSERT INTO categories(id,workspace,kind,name,parentId,icon,sort,archived) VALUES(?,?,?,?,?,?,?,0)'
      ).run(id, workspace, kind, name, parent?.id ?? null, icon, sort + 1);
      return category(workspace, id);
    });
  }
  /** Rewrites the category on transactions/splits that use the old path. */
  function renamePath(workspace, kind, from, to) {
    if (from === to) return;
    const rows = db
      .prepare(
        `SELECT DISTINCT t.id FROM transactions t LEFT JOIN splits s ON s.transactionId=t.id WHERE t.workspace=? AND t.kind=? AND (t.category=? OR t.category LIKE ? OR s.category=? OR s.category LIKE ?)`
      )
      .all(workspace, kind, from, `${from}/%`, from, `${from}/%`);
    const swap = (value) =>
      value === from
        ? to
        : value.startsWith(`${from}/`)
          ? `${to}${value.slice(from.length)}`
          : value;
    for (const { id } of rows) {
      const tx = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
      db.prepare('UPDATE transactions SET category=? WHERE id=?').run(
        swap(tx.category),
        id
      );
      for (const split of db
        .prepare('SELECT * FROM splits WHERE transactionId=?')
        .all(id))
        db.prepare(
          'UPDATE splits SET category=? WHERE transactionId=? AND line=?'
        ).run(swap(split.category), id, split.line);
      rehash(id);
    }
  }
  function updateCategory(workspace, payload) {
    return atomic(() => {
      const row = category(workspace, payload.id);
      const before = categoryPath(row);
      const next = { ...row };
      if (payload.name !== undefined) next.name = categoryName(payload.name);
      if (payload.icon !== undefined)
        next.icon = text(payload.icon, 16, '圖示');
      if (payload.archived !== undefined)
        next.archived = flag(payload.archived, '封存');
      if (payload.sort !== undefined) next.sort = order(payload.sort);
      if (
        next.name !== row.name &&
        db
          .prepare(
            'SELECT 1 FROM categories WHERE workspace=? AND kind=? AND parentId IS ? AND name=? AND id!=?'
          )
          .get(workspace, row.kind, row.parentId, next.name, row.id)
      )
        fail('分類名稱已存在', 409);
      db.prepare(
        'UPDATE categories SET name=?,icon=?,archived=?,sort=? WHERE id=?'
      ).run(next.name, next.icon, next.archived, next.sort, row.id);
      renamePath(workspace, row.kind, before, categoryPath(next));
      return category(workspace, row.id);
    });
  }
  /** Removes a category; its transactions move to `moveTo` (a path) or 未分類. */
  function deleteCategory(workspace, payload) {
    return atomic(() => {
      const row = category(workspace, payload.id);
      if (db.prepare('SELECT 1 FROM categories WHERE parentId=?').get(row.id))
        fail('請先刪除或移動子分類', 409);
      const target =
        payload.moveTo === undefined
          ? '未分類'
          : text(payload.moveTo, 161, '目標分類') || '未分類';
      renamePath(workspace, row.kind, categoryPath(row), target);
      db.prepare('DELETE FROM categories WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  return { categoryPath, createCategory, updateCategory, deleteCategory };
}
