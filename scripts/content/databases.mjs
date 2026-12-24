// @ts-check
/** @import { ContentStore, NotePayload, PageSummary, StoredPage } from './note-types' */
/** @import { DatabaseRowTemplate, Property, Row, Schema, Value, View } from '../../src/lib/database-model.ts' */
import { isDeepStrictEqual } from 'node:util';
import { parseCsv, toCsv, unguard } from '../../src/lib/csv.ts';
import {
  applyView,
  BLANK_ROW,
  coerce,
  defaultSchema,
  PROPERTY_TYPES,
  readSchema,
  readValues,
  renameKey,
  rollup,
  TITLE,
} from '../../src/lib/database-model.ts';
import { parseFormula, runFormula } from '../../src/lib/formula.ts';
import { instantiateTemplate, templateTitle } from '../../src/lib/templates.ts';
import { ContentError } from './content-errors.mjs';
import { createDatabaseOperations } from './database-operations.mjs';

/**
 * @typedef {{ page: PageSummary, schema: Schema, rows: PageSummary[] }} LoadedDatabase
 * @typedef {{ title?: string, values?: Record<string, unknown>, templateId?: string }} RowInput
 * @typedef {{ path: string, revision?: string, property: string, value: unknown }} CellInput
 * @typedef {Record<string, any>} SchemaAction A schema change parsed from the request body; checked here.
 */

/** @type {Record<string, string>} */
const SCHEMA_LABELS = {
  add: '新增欄位',
  rename: '欄位改名',
  delete: '刪除欄位',
  update: '更新欄位',
  settings: '資料庫設定',
  views: '變更檢視',
};
const CHOICE_TYPES = new Set(['select', 'multi_select', 'status']);
/** @param {Schema} schema */
const plain = (schema) => ({
  properties: schema.properties.map((property) => ({ ...property })),
  views: schema.views.map((view) => ({ ...view })),
  ...(schema.defaults && Object.keys(schema.defaults).length
    ? { defaults: { ...schema.defaults } }
    : {}),
  ...(schema.rowTemplate ? { rowTemplate: schema.rowTemplate } : {}),
  ...(schema.templates
    ? { templates: schema.templates.map((t) => ({ ...t })) }
    : {}),
});

/**
 * Views refer to properties by name; keep them in step with renames and deletes.
 *
 * @param {View[]} views
 * @param {string} from
 * @param {string} to
 */
function renameInViews(views, from, to) {
  /** @param {string} name */
  const swap = (name) => (name === from ? to : name);
  return views.map((view) => ({
    ...view,
    ...(view.sort
      ? { sort: view.sort.map((s) => ({ ...s, property: swap(s.property) })) }
      : {}),
    ...(view.filter
      ? {
          filter: view.filter.map((f) => ({
            ...f,
            property: swap(f.property),
          })),
        }
      : {}),
    ...(view.groupBy ? { groupBy: swap(view.groupBy) } : {}),
    ...(view.date ? { date: swap(view.date) } : {}),
    ...(view.hidden ? { hidden: view.hidden.map(swap) } : {}),
  }));
}
/**
 * @param {View[]} views
 * @param {string} name
 */
function dropFromViews(views, name) {
  return views.map((view) => {
    const next = { ...view };
    if (next.sort) next.sort = next.sort.filter((s) => s.property !== name);
    if (next.filter)
      next.filter = next.filter.filter((f) => f.property !== name);
    if (next.groupBy === name) delete next.groupBy;
    if (next.date === name) delete next.date;
    if (next.hidden) next.hidden = next.hidden.filter((h) => h !== name);
    return next;
  });
}

/**
 * A formula that parses, or a 400 naming the position of the problem.
 *
 * @param {unknown} expression
 */
function checkFormula(expression) {
  const text = String(expression ?? '').trim();
  try {
    parseFormula(text);
  } catch (error) {
    throw new ContentError(
      `公式錯誤：${/** @type {Error} */ (error).message}`,
      400
    );
  }
  return text;
}

/** Imported CSV cells: Notion-style Yes/No checkboxes, guarded formulas. */
const TRUE = /^(true|yes|y|1|✓|✔|v|x|是)$/i;
const FALSE = /^(false|no|n|0|否)?$/i;
const NUMBER = /^-?\d+(\.\d+)?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_IMPORT_ROWS = 10000;

/**
 * A property type for a new column, from its non-empty values.
 *
 * @param {string[]} values
 */
function inferType(values) {
  const filled = values.filter(Boolean);
  if (!filled.length) return 'text';
  if (filled.every((value) => NUMBER.test(value))) return 'number';
  if (filled.every((value) => DAY.test(value))) return 'date';
  if (values.every((value) => TRUE.test(value) || FALSE.test(value)))
    return 'checkbox';
  return 'text';
}

/**
 * Database pages and their rows. Every write goes through `save` (revision
 * checked, checkpointed); schema changes for one database are serialized,
 * and renames/deletes rewrite each row's `properties` in turn.
 *
 * @param {{
 *   store: ContentStore,
 *   save: (payload: NotePayload) => Promise<any>,
 *   operationsDirectory?: string,
 *   saveMany?: (payloads: NotePayload[]) => Promise<any[]>,
 * }} options
 */
export function createDatabases({
  store,
  save: write,
  operationsDirectory,
  saveMany: writeMany = async (payloads) => {
    const saved = [];
    for (const payload of payloads) saved.push(await write(payload));
    return saved;
  },
}) {
  const operations = operationsDirectory
    ? createDatabaseOperations({ directory: operationsDirectory, store })
    : null;
  /** @param {NotePayload} payload */
  const save = (payload) =>
    operations ? operations.save(write, payload) : write(payload);
  const saveMany = operations
    ? /** @param {NotePayload[]} payloads */
      (payloads) => operations.saveMany(writeMany, payloads)
    : writeMany;
  /**
   * @template T
   * @param {string} id
   * @param {string} label
   * @param {() => Promise<T>} operation
   * @param {unknown} [relatedId]
   */
  const tracked = (id, label, operation, relatedId) =>
    operations ? operations.run(id, label, operation, relatedId) : operation();
  /** @type {Map<unknown, Promise<unknown>>} */
  const queues = new Map();
  /**
   * @template T
   * @param {unknown} id
   * @param {() => Promise<T>} fn
   */
  const serial = (id, fn) => {
    const run = (queues.get(id) ?? Promise.resolve()).then(fn);
    queues.set(
      id,
      run.catch(() => {})
    );
    return run;
  };
  /**
   * @param {unknown} id
   * @returns {Promise<LoadedDatabase>}
   */
  async function load(id) {
    const pages = await store.list();
    const page = pages.find((item) => item.id === id && !item.deletedAt);
    const schema = page && readSchema(page.frontmatter.database);
    if (!page || !schema) throw new ContentError('找不到這個資料庫', 404);
    const rows = pages.filter(
      (item) => item.frontmatter.parentId === id && !item.deletedAt
    );
    return { page, schema, rows };
  }
  /**
   * Rows of another database, with values, for relations and rollups.
   *
   * @param {unknown} databaseId
   * @returns {Promise<Row[]>}
   */
  async function relatedRows(databaseId) {
    try {
      const { schema, rows } = await load(databaseId);
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        values: readValues(schema, row.frontmatter.properties),
      }));
    } catch {
      return [];
    }
  }
  /** @param {unknown} id */
  async function get(id) {
    const { page, schema, rows } = await load(id);
    /** @type {Record<string, Row[]>} */
    const related = {};
    for (const property of schema.properties)
      if (
        property.type === 'relation' &&
        property.database &&
        !related[property.database]
      )
        related[property.database] = await relatedRows(property.database);
    /** @param {PageSummary} row */
    const valuesOf = (row) => {
      const values = readValues(schema, row.frontmatter.properties);
      for (const property of schema.properties) {
        if (property.type !== 'rollup') continue;
        const relation = schema.properties.find(
          (p) => p.name === property.relation && p.type === 'relation'
        );
        // The relation was deleted (or its name now belongs to another
        // type): there is nothing to roll up, not a count of zero.
        if (!relation?.database) {
          values[property.name] = null;
          continue;
        }
        const targets = related[relation.database] ?? [];
        const linked = values[relation.name];
        const ids = Array.isArray(linked) ? linked : [];
        // `filter(Boolean)` drops the ids that matched no row.
        const picked = /** @type {Row[]} */ (
          ids
            .map((linked) => targets.find((target) => target.id === linked))
            .filter(Boolean)
        ).map((target) =>
          property.target === TITLE
            ? target.title
            : (target.values[/** @type {string} */ (property.target)] ?? null)
        );
        values[property.name] = rollup(property.fn ?? 'count', picked);
      }
      // Formulas last, in schema order, so they can read rollups.
      /** @type {Record<string, string>} */
      const errors = {};
      const today = new Date().toISOString().slice(0, 10);
      for (const property of schema.properties) {
        if (property.type !== 'formula') continue;
        const result = runFormula(
          property.expression ?? '',
          (name) =>
            name === TITLE
              ? row.title
              : Object.hasOwn(values, name)
                ? values[name]
                : null,
          today
        );
        values[property.name] = result.value;
        if (result.error) errors[property.name] = result.error;
      }
      return Object.keys(errors).length ? { values, errors } : { values };
    };
    return {
      recovery: operations ? await operations.pending(id) : [],
      related: Object.fromEntries(
        Object.entries(related).map(([key, list]) => [
          key,
          list.map(({ id: rowId, title }) => ({ id: rowId, title })),
        ])
      ),
      database: {
        id: page.id,
        title: page.title,
        path: page.path,
        revision: page.revision,
        workspaceId: page.workspaceId,
        icon: page.icon,
      },
      schema,
      rows: rows.map((row) => ({
        id: row.id,
        title: row.title,
        path: row.path,
        revision: row.revision,
        icon: row.icon,
        cover: row.cover,
        order: row.order,
        position: row.position,
        modifiedAt: row.modifiedAt,
        ...valuesOf(row),
      })),
    };
  }
  /** @param {{ workspaceId?: unknown, parentId?: unknown, title?: unknown }} payload */
  async function create({ workspaceId, parentId, title }) {
    return save({
      frontmatter: {
        title: String(title || '未命名資料庫'),
        workspaceId,
        ...(parentId ? { parentId } : {}),
        database: plain(defaultSchema()),
      },
      markdown: '',
    });
  }
  /**
   * @param {{ path: string, revision: string }} page
   * @param {Schema} schema
   */
  async function writeSchema(page, schema) {
    return save({
      path: page.path,
      revision: page.revision,
      frontmatter: { database: plain(schema) },
    });
  }
  /**
   * @param {unknown} id
   * @param {RowInput} [input]
   */
  async function addRow(id, { title = '', values = {}, templateId } = {}) {
    const { page, schema } = await load(id);
    values = { ...(schema.defaults ?? {}), ...values };

    /** @type {DatabaseRowTemplate | null} */
    let matchedTemplate = null;
    let templateMarkdown = '';

    if (templateId === BLANK_ROW) {
      // Chosen in the menu: no template, only the database defaults.
    } else if (templateId) {
      const inSchema = schema.templates?.find((t) => t.id === templateId);
      if (inSchema) {
        matchedTemplate = inSchema;
      } else {
        const pageItem = (await store.list()).find(
          (item) => item.id === templateId && !item.deletedAt
        );
        if (pageItem) {
          matchedTemplate = {
            id: pageItem.id,
            name: pageItem.title,
            templateTitle: pageItem.frontmatter?.templateTitle,
            markdown: pageItem.markdown,
            properties: pageItem.frontmatter?.properties,
          };
        } else
          throw new ContentError(
            '找不到這個列範本，可能已被刪除，請重新整理',
            409
          );
      }
    } else if (schema.templates?.length) {
      matchedTemplate =
        schema.templates.find((t) => t.isDefault) ?? schema.templates[0];
    } else if (schema.rowTemplate) {
      const pageItem = (await store.list()).find(
        (item) => item.id === schema.rowTemplate && !item.deletedAt
      );
      if (pageItem) {
        matchedTemplate = {
          id: pageItem.id,
          name: pageItem.title,
          templateTitle: pageItem.frontmatter?.templateTitle,
          markdown: pageItem.markdown,
          properties: pageItem.frontmatter?.properties,
        };
      }
    }

    if (matchedTemplate) {
      if (matchedTemplate.properties) {
        values = { ...matchedTemplate.properties, ...values };
      }
      if (matchedTemplate.templateTitle && !title) {
        title = templateTitle(matchedTemplate.templateTitle, new Date());
      }
      if (matchedTemplate.markdown) {
        templateMarkdown = instantiateTemplate(matchedTemplate.markdown);
      }
    }

    /** @type {Record<string, Value>} */
    const properties = {};
    for (const property of schema.properties) {
      const value = coerce(property, values[property.name]);
      if (value !== null) properties[property.name] = value;
    }
    return save({
      frontmatter: {
        title: String(title || '未命名'),
        workspaceId: page.workspaceId,
        parentId: page.id,
        ...(Object.keys(properties).length ? { properties } : {}),
      },
      markdown: templateMarkdown,
    });
  }
  /**
   * One cell; explicit same-value writes can reconcile an interrupted inverse update.
   *
   * @param {CellInput} input
   */
  async function setCell({ path, revision, property: name, value }) {
    const entry = await store.read(path);
    const databaseId = entry.frontmatter.parentId;
    return serial(databaseId, async () => {
      const row = await store.read(entry.path);
      if (
        row.id !== entry.id ||
        row.workspaceId !== entry.workspaceId ||
        row.frontmatter.parentId !== databaseId ||
        (revision && revision !== row.revision)
      )
        throw new ContentError('這一列已變更，請重新整理', 409);
      const { page, schema } = await load(databaseId);
      if (name === TITLE)
        return save({
          path: row.path,
          revision: row.revision,
          frontmatter: { title: String(value ?? '').trim() || '未命名' },
        });
      const property = schema.properties.find((item) => item.name === name);
      if (!property) throw new ContentError('沒有這個屬性', 404);
      if (property.type === 'rollup' || property.type === 'formula')
        throw new ContentError('彙總與公式是計算值，不能直接修改', 400);
      let coerced = coerce(property, value);
      /** @type {LoadedDatabase | undefined} */
      let partner;
      /** @type {{ target: PageSummary, properties: Record<string, unknown> }[]} */
      const reverseUpdates = [];
      if (property.type === 'relation') {
        partner = property.reverse ? await load(property.database) : undefined;
        const known = new Set(
          (partner?.rows ?? (await relatedRows(property.database))).map(
            (item) => item.id
          )
        );
        // Retain unresolved IDs already in the source when the user keeps
        // them selected; editing another link must not silently erase them.
        const previous = row.frontmatter.properties?.[name];
        const existing = new Set(Array.isArray(previous) ? previous : []);
        coerced = Array.isArray(coerced)
          ? coerced.filter(
              (linked) => known.has(linked) || existing.has(linked)
            )
          : null;
        if (coerced && !coerced.length) coerced = null;
        if (partner) {
          const back = partner.schema.properties.find(
            (item) => item.name === property.reverse
          );
          if (
            partner.page.id === page.id ||
            partner.page.workspaceId !== page.workspaceId ||
            !back ||
            back.type !== 'relation' ||
            back.database !== page.id ||
            back.reverse !== name
          )
            throw new ContentError(
              '雙向關聯定義或工作區不一致，未寫入；請先核對兩側資料庫。',
              409
            );
          /** @param {unknown} raw */
          const validProperties = (raw) =>
            raw == null || (typeof raw === 'object' && !Array.isArray(raw));
          if (!validProperties(row.frontmatter.properties))
            throw new ContentError(
              '來源列的原始屬性格式無法安全更新，未寫入。',
              409
            );
          const desired = new Set(coerced ?? []);
          const ids = new Set();
          for (const target of partner.rows) {
            if (ids.has(target.id))
              throw new ContentError('關聯目標 ID 重複，未寫入。', 409);
            ids.add(target.id);
            const raw = target.frontmatter.properties;
            // A partner is loaded only when `reverse` is set.
            const inverse = raw?.[/** @type {string} */ (property.reverse)];
            if (
              !validProperties(raw) ||
              (inverse != null &&
                (!Array.isArray(inverse) ||
                  inverse.some((id) => typeof id !== 'string')))
            )
              throw new ContentError(
                `「${target.title}」的反向關聯格式無法安全核對，未寫入。`,
                409
              );
            /** @type {string[]} checked just above */
            const current = inverse ?? [];
            const wanted = desired.has(target.id);
            if (current.includes(row.id) === wanted) continue;
            const next = wanted
              ? [...current, row.id]
              : current.filter((id) => id !== row.id);
            const properties = { ...(raw ?? {}) };
            if (next.length)
              properties[/** @type {string} */ (property.reverse)] = next;
            else delete properties[/** @type {string} */ (property.reverse)];
            reverseUpdates.push({ target, properties });
          }
        }
      }
      if (CHOICE_TYPES.has(property.type) && coerced !== null) {
        // Choice values coerce to strings.
        const added = /** @type {string[]} */ (
          Array.isArray(coerced) ? coerced : [coerced]
        ).filter((option) => !property.options?.includes(option));
        if (added.length) {
          property.options = [...(property.options ?? []), ...added];
          await writeSchema(page, schema);
        }
      }
      const properties = { ...(row.frontmatter.properties ?? {}) };
      if (coerced === null) delete properties[name];
      else properties[name] = coerced;
      /** @param {{ path: string, revision: string }} source */
      const checkContext = async (source) => {
        if (!partner) return;
        const [latest, main, other] = await Promise.all([
          store.read(source.path),
          store.read(page.path),
          store.read(partner.page.path),
        ]);
        if (
          latest.id !== row.id ||
          latest.revision !== source.revision ||
          latest.workspaceId !== row.workspaceId ||
          latest.frontmatter.parentId !== databaseId ||
          main.id !== page.id ||
          main.revision !== page.revision ||
          other.id !== partner.page.id ||
          other.revision !== partner.page.revision
        )
          throw new ContentError(
            '來源列或關聯定義已變更，停止後續寫入；請重新讀取後再核對。',
            409
          );
      };
      let attempted = false;
      let confirmed = 0;
      let stage = '正向列';
      try {
        await checkContext(row);
        let saved = row;
        if (!isDeepStrictEqual(properties, row.frontmatter.properties ?? {})) {
          attempted = true;
          saved = await save({
            path: row.path,
            revision: row.revision,
            frontmatter: {
              properties: Object.keys(properties).length ? properties : null,
            },
          });
        }
        for (const update of reverseUpdates) {
          stage = `反向列「${update.target.title}」`;
          await checkContext(saved);
          const target = await store.read(update.target.path);
          if (
            target.id !== update.target.id ||
            target.revision !== update.target.revision ||
            // Reverse updates exist only when a partner was loaded.
            target.frontmatter.parentId !==
              /** @type {LoadedDatabase} */ (partner).page.id ||
            target.workspaceId !==
              /** @type {LoadedDatabase} */ (partner).page.workspaceId
          )
            throw new ContentError('反向列已變更，未覆蓋較新版本。', 409);
          attempted = true;
          await save({
            path: target.path,
            revision: target.revision,
            frontmatter: {
              properties: Object.keys(update.properties).length
                ? update.properties
                : null,
            },
          });
          confirmed++;
        }
        stage = '完成核對';
        await checkContext(saved);
        return saved;
      } catch (cause) {
        if (!partner || !attempted) throw cause;
        const error = new ContentError(
          `雙向關聯尚未全部確認：目前階段為${stage}，已確認 ${confirmed} 份反向列；失敗的寫入也可能已落盤，已完成內容會保留。請重新讀取後，使用「核對雙向關聯」依目前正向值核對，不要盲目重送舊值。${cause instanceof Error ? cause.message : String(cause)}`,
          /** @type {{ status?: number } | undefined} */ (cause)?.status ?? 500
        );
        error.code = 'DATABASE_RELATION_PARTIAL';
        throw error;
      }
    });
  }
  /**
   * Rewrites every row's `properties` with `change`, one revision-checked save each.
   *
   * @param {PageSummary[]} rows
   * @param {(properties: Record<string, unknown>) => Record<string, unknown>} change
   * @param {(row: PageSummary) => void} [onSaved]
   */
  async function rewriteRows(rows, change, onSaved = () => {}) {
    for (const row of rows) {
      const before = row.frontmatter.properties;
      if (!before || typeof before !== 'object') continue;
      const after = change(before);
      if (isDeepStrictEqual(before, after)) continue;
      await save({
        path: row.path,
        revision: row.revision,
        frontmatter: { properties: Object.keys(after).length ? after : null },
      });
      onSaved(row);
    }
  }
  /**
   * @param {string} id
   * @param {SchemaAction} action
   */
  function changeSchema(id, action) {
    return serial(id, async () => {
      const { page, schema, rows } = await load(id);
      const names = new Set([TITLE, ...schema.properties.map((p) => p.name)]);
      if (action.type === 'add') {
        const name = String(action.property?.name ?? '').trim();
        const type = action.property?.type;
        if (!name || names.has(name))
          throw new ContentError('屬性名稱已存在或是空的', 400);
        if (!Object.hasOwn(PROPERTY_TYPES, type))
          throw new ContentError('不支援的屬性類型', 400);
        /** @type {Property} */
        const property = {
          name,
          type,
          ...(CHOICE_TYPES.has(type)
            ? { options: action.property.options ?? [] }
            : {}),
        };
        if (type === 'relation') {
          const target = String(action.property.database ?? '');
          const other = target === id ? { page, schema } : await load(target);
          property.database = target;
          if (action.property.twoWay && target !== id) {
            if (other.page.workspaceId !== page.workspaceId)
              throw new ContentError(
                '跨工作區僅支援單向關聯；未寫入任一資料庫，請取消雙向選項後再操作。',
                409
              );
            // The related database gets a property linking back.
            const taken = new Set([
              TITLE,
              ...other.schema.properties.map((p) => p.name),
            ]);
            let reverse = page.title || '關聯';
            for (let n = 2; taken.has(reverse); n++)
              reverse = `${page.title} ${n}`;
            other.schema.properties.push({
              name: reverse,
              type: 'relation',
              database: id,
              reverse: name,
            });
            await writeSchema(other.page, other.schema);
            property.reverse = reverse;
          }
        }
        if (type === 'formula') {
          property.expression = checkFormula(action.property.expression);
        }
        if (type === 'rollup') {
          property.relation = String(action.property.relation ?? '');
          property.target = String(action.property.target ?? TITLE);
          property.fn = action.property.fn ?? 'count';
          if (
            !schema.properties.some(
              (p) => p.name === property.relation && p.type === 'relation'
            )
          )
            throw new ContentError('彙總需要選一個關聯屬性', 400);
        }
        schema.properties.push(property);
        return writeSchema(page, schema);
      }
      if (action.type === 'rename') {
        const to = String(action.to ?? '').trim();
        const property = schema.properties.find((p) => p.name === action.from);
        if (!property) throw new ContentError('沒有這個屬性', 404);
        if (!to || names.has(to))
          throw new ContentError('屬性名稱已存在或是空的', 400);
        // Unknown row keys are source data too. Preflight the entire set,
        // including rows without the old key, before the first write.
        for (const row of rows) {
          const values = row.frontmatter.properties;
          if (
            values != null &&
            (typeof values !== 'object' || Array.isArray(values))
          )
            throw new ContentError(
              `「${row.title}」使用無法安全改名的原始屬性格式，未寫入；請先備份並核對。`,
              409
            );
          if (
            row.frontmatter.properties &&
            Object.hasOwn(row.frontmatter.properties, to)
          )
            throw new ContentError(
              `「${row.title}」已有「${to}」資料，未改名；請先備份並核對原始屬性，不能猜測覆蓋或重試。`,
              409
            );
        }
        let partner;
        let back;
        if (
          property.type === 'relation' &&
          property.reverse &&
          property.database !== id
        ) {
          partner = await load(property.database);
          back = partner.schema.properties.find(
            (item) => item.name === property.reverse
          );
          if (
            !back ||
            back.type !== 'relation' ||
            back.database !== id ||
            back.reverse !== action.from
          )
            throw new ContentError(
              '雙向關聯的反向定義不一致，未改名；請先核對兩個資料庫。',
              409
            );
        }
        let confirmed = 0;
        let stage = '資料列';
        try {
          await rewriteRows(
            rows,
            // An object stays an object.
            (properties) =>
              /** @type {Record<string, unknown>} */ (
                renameKey(properties, action.from, to)
              ),
            () => {
              confirmed++;
            }
          );
          property.name = to;
          if (schema.defaults)
            schema.defaults = /** @type {Record<string, Value>} */ (
              renameKey(schema.defaults, action.from, to)
            );
          for (const other of schema.properties)
            if (other.type === 'rollup' && other.relation === action.from)
              other.relation = to;
          if (partner && back) {
            stage = '反向關聯 schema';
            back.reverse = to;
            await writeSchema(partner.page, partner.schema);
          }
          stage = '主資料庫 schema';
          schema.views = renameInViews(schema.views, action.from, to);
          // Keep the original revision. A fresh read must not authorize writing
          // this older schema over an external edit made during row rewrites.
          return await writeSchema(page, schema);
        } catch (cause) {
          const error = new ContentError(
            `屬性改名尚未全部確認：已確認 ${confirmed} 列，目前階段為${stage}，該次寫入也可能已落盤。已完成內容會保留；請先備份並重讀原始屬性與兩側 schema，不要盲目重送。${cause instanceof Error ? cause.message : String(cause)}`,
            /** @type {{ status?: number } | undefined} */ (cause)?.status ??
              500
          );
          error.code = 'DATABASE_SCHEMA_PARTIAL';
          throw error;
        }
      }
      if (action.type === 'delete') {
        const property = schema.properties.find((p) => p.name === action.name);
        if (!property) throw new ContentError('沒有這個屬性', 404);
        for (const row of rows) {
          const values = row.frontmatter.properties;
          if (
            values != null &&
            (typeof values !== 'object' || Array.isArray(values))
          )
            throw new ContentError(
              `「${row.title}」使用無法安全刪除的原始屬性格式，未寫入；請先備份並核對。`,
              409
            );
        }
        let partner;
        let back;
        if (property.type === 'relation' && property.reverse) {
          partner = await load(property.database);
          back = partner.schema.properties.find(
            (item) => item.name === property.reverse
          );
          if (
            partner.page.id === page.id ||
            partner.page.workspaceId !== page.workspaceId ||
            !back ||
            back.type !== 'relation' ||
            back.database !== id ||
            back.reverse !== action.name
          )
            throw new ContentError(
              '雙向關聯的反向定義不一致，未刪除；請先核對兩個資料庫。',
              409
            );
        }
        let confirmed = 0;
        let stage = '資料列';
        try {
          await rewriteRows(
            rows,
            (properties) => {
              const next = { ...properties };
              delete next[action.name];
              return next;
            },
            () => {
              confirmed++;
            }
          );
          // Deleting this column does not authorize deleting the partner's
          // values. Keep that column as a usable one-way relation instead.
          if (partner && back) {
            stage = '反向關聯 schema';
            delete back.reverse;
            await writeSchema(partner.page, partner.schema);
          }
          schema.properties = schema.properties.filter(
            (p) => p.name !== action.name
          );
          schema.views = dropFromViews(schema.views, action.name);
          if (schema.defaults) delete schema.defaults[action.name];
          stage = '主資料庫 schema';
          return await writeSchema(page, schema);
        } catch (cause) {
          const error = new ContentError(
            `屬性刪除尚未全部確認：已確認 ${confirmed} 列，目前階段為${stage}，該次寫入也可能已落盤。已完成內容會保留；請先備份並重讀原始屬性與兩側 schema，確認目前範圍後再操作，不要盲目重送。${cause instanceof Error ? cause.message : String(cause)}`,
            /** @type {{ status?: number } | undefined} */ (cause)?.status ??
              500
          );
          error.code = 'DATABASE_SCHEMA_PARTIAL';
          throw error;
        }
      }
      if (action.type === 'update') {
        const property = schema.properties.find((p) => p.name === action.name);
        if (!property) throw new ContentError('沒有這個屬性', 404);
        if (action.propertyType) {
          if (!Object.hasOwn(PROPERTY_TYPES, action.propertyType))
            throw new ContentError('不支援的屬性類型', 400);
          property.type = action.propertyType;
        }
        if (Array.isArray(action.options))
          property.options = action.options.map(String);
        if (
          typeof action.expression === 'string' &&
          property.type === 'formula'
        )
          property.expression = checkFormula(action.expression);
        if (CHOICE_TYPES.has(property.type)) property.options ??= [];
        else delete property.options;
        return writeSchema(page, schema);
      }
      if (action.type === 'settings') {
        const next = readSchema({
          ...plain(schema),
          defaults: action.defaults,
          rowTemplate: action.rowTemplate,
          templates: action.templates ?? schema.templates,
        });
        if (next?.defaults) schema.defaults = next.defaults;
        else delete schema.defaults;
        if (next?.rowTemplate) schema.rowTemplate = next.rowTemplate;
        else delete schema.rowTemplate;
        if (next?.templates) schema.templates = next.templates;
        else if (action.templates !== undefined) delete schema.templates;
        return writeSchema(page, schema);
      }
      if (action.type === 'views') {
        const next = readSchema({
          properties: schema.properties,
          views: action.views,
        });
        schema.views = next?.views ?? schema.views;
        return writeSchema(page, schema);
      }
      throw new ContentError('不支援的動作', 400);
    });
  }
  /**
   * The rows of a view (or every row) as CSV; relations by title.
   *
   * @param {unknown} id
   * @param {unknown} viewName
   */
  async function exportCsv(id, viewName) {
    const data = await get(id);
    const view = data.schema.views.find((item) => item.name === viewName);
    const rows = view ? applyView(data.rows, view, data.schema) : data.rows;
    const properties = data.schema.properties.filter(
      (property) => !view?.hidden?.includes(property.name)
    );
    const titles = new Map(
      Object.values(data.related)
        .flat()
        .map((row) => [row.id, row.title])
    );
    /**
     * @param {Property} property
     * @param {Value | undefined} value
     */
    const text = (property, value) => {
      if (value === null || value === undefined) return '';
      if (property.type === 'checkbox') return value ? 'Yes' : 'No';
      if (property.type === 'relation' && Array.isArray(value))
        return value.map((linked) => titles.get(linked) ?? linked).join(', ');
      if (typeof value === 'number') return value;
      return Array.isArray(value) ? value.join(', ') : String(value);
    };
    return {
      title: data.database.title,
      csv: toCsv(
        [TITLE, ...properties.map((property) => property.name)],
        rows.map((row) => [
          row.title,
          ...properties.map((property) =>
            text(property, row.values[property.name])
          ),
        ])
      ),
    };
  }
  /**
   * New rows from CSV. The title column is 名稱/Name/Title (else the first);
   * other columns match properties by name, and unknown ones become new
   * properties with a type inferred from their values. Computed columns are
   * skipped. Relations match related rows by title.
   *
   * @param {string} id
   * @param {unknown} csv
   */
  function importCsv(id, csv) {
    return serial(id, async () => {
      const { page, schema } = await load(id);
      const [header = [], ...records] = parseCsv(String(csv ?? ''));
      const names = header.map((name) => name.trim());
      if (!names.some(Boolean)) throw new ContentError('CSV 沒有標題列', 400);
      if (records.length > MAX_IMPORT_ROWS)
        throw new ContentError(
          `一次最多匯入 ${MAX_IMPORT_ROWS} 列（這個檔案有 ${records.length} 列）`,
          400
        );
      let titleAt = names.findIndex((name) =>
        [TITLE, 'name', 'title'].includes(name.toLowerCase())
      );
      if (titleAt < 0) titleAt = 0;
      /** @type {string[]} */
      const created = [];
      /** @type {string[]} */
      const skipped = [];
      /** @type {{ at: number, property: Property }[]} */
      const columns = [];
      names.forEach((name, at) => {
        if (at === titleAt || !name) return;
        let property = schema.properties.find((item) => item.name === name);
        if (property?.type === 'rollup' || property?.type === 'formula') {
          skipped.push(name);
          return;
        }
        if (columns.some((column) => column.property.name === name)) return;
        if (!property) {
          property = {
            name,
            type: inferType(records.map((record) => (record[at] ?? '').trim())),
          };
          schema.properties.push(property);
          created.push(name);
        }
        columns.push({ at, property });
      });
      /** @type {Record<string, Row[]>} */
      const related = {};
      // A relation without a target uses the key `undefined`, which stays empty.
      for (const { property } of columns)
        if (
          property.type === 'relation' &&
          !related[/** @type {string} */ (property.database)]
        )
          related[/** @type {string} */ (property.database)] =
            await relatedRows(property.database);
      /**
       * @param {Property} property
       * @param {string} raw
       * @returns {Value}
       */
      const value = (property, raw) => {
        const cell = unguard(raw.trim());
        if (property.type === 'checkbox') return TRUE.test(cell);
        if (property.type !== 'relation') return coerce(property, cell);
        const targets =
          related[/** @type {string} */ (property.database)] ?? [];
        // `filter(Boolean)` drops the titles that matched no row.
        const linked = /** @type {string[]} */ (
          cell
            .split(',')
            .map((item) => item.trim())
            .map(
              (item) =>
                targets.find((row) => row.title === item || row.id === item)?.id
            )
            .filter(Boolean)
        );
        return linked.length ? [...new Set(linked)] : null;
      };
      const payloads = records.map((record) => {
        /** @type {Record<string, Value>} */
        const properties = {};
        for (const { at, property } of columns) {
          const coerced = value(property, record[at] ?? '');
          if (coerced === null || coerced === false) continue;
          properties[property.name] = coerced;
          if (CHOICE_TYPES.has(property.type))
            for (const option of /** @type {string[]} choice values coerce to strings */ (
              Array.isArray(coerced) ? coerced : [coerced]
            ))
              if (!property.options?.includes(option))
                property.options = [...(property.options ?? []), option];
        }
        return {
          frontmatter: {
            title: unguard((record[titleAt] ?? '').trim()) || '未命名',
            workspaceId: page.workspaceId,
            parentId: page.id,
            ...(Object.keys(properties).length ? { properties } : {}),
          },
          markdown: '',
        };
      });
      /** @type {StoredPage[]} */
      const rows = payloads.length ? await saveMany(payloads) : [];
      /** @type {Map<string, string[]>} */
      const reverse = new Map();
      rows.forEach((row, index) => {
        const properties = payloads[index].frontmatter.properties ?? {};
        for (const { property } of columns)
          if (property.type === 'relation' && property.reverse)
            // Relation values are id lists.
            for (const target of /** @type {string[]} */ (
              properties[property.name] ?? []
            )) {
              const key = `${property.reverse}\n${target}`;
              reverse.set(key, [...(reverse.get(key) ?? []), row.id]);
            }
      });
      if (created.length || columns.some(({ property }) => property.options))
        await writeSchema(page, schema);
      for (const [key, rowIds] of reverse) {
        const [name, targetId] = key.split('\n');
        const target = (await store.list()).find(
          (item) => item.id === targetId
        );
        if (!target) continue;
        const properties = { ...(target.frontmatter.properties ?? {}) };
        const list = Array.isArray(properties[name]) ? properties[name] : [];
        properties[name] = [...new Set([...list, ...rowIds])];
        await save({
          path: target.path,
          revision: target.revision,
          frontmatter: { properties },
        });
      }
      return { added: rows.length, created, skipped };
    });
  }
  return {
    get,
    create,
    /**
     * @param {string} id
     * @param {RowInput} [payload]
     */
    addRow: (id, payload) =>
      tracked(id, '新增資料列', () => addRow(id, payload)),
    /** @param {CellInput} payload */
    setCell: async (payload) => {
      const row = await store.read(payload.path);
      return tracked(
        row.frontmatter.parentId,
        `更新欄位：${payload.property}`,
        () => setCell(payload)
      );
    },
    /**
     * @param {string} id
     * @param {SchemaAction} action
     */
    changeSchema: (id, action) =>
      tracked(
        id,
        `${SCHEMA_LABELS[action.type] ?? '變更結構'}：${action.from ?? action.name ?? action.property?.name ?? ''}${action.to ? ` → ${action.to}` : ''}`,
        () => changeSchema(id, action),
        action.property?.database
      ),
    /**
     * @param {string} id
     * @param {unknown} operationId
     */
    reviewOperation: (id, operationId) => {
      if (!operations) throw new ContentError('未設定操作紀錄目錄', 503);
      return operations.review(id, operationId);
    },
    exportCsv,
    /**
     * @param {string} id
     * @param {unknown} csv
     */
    importCsv: (id, csv) => tracked(id, '匯入 CSV', () => importCsv(id, csv)),
  };
}
