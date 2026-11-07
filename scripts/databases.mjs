import {
  coerce,
  defaultSchema,
  PROPERTY_TYPES,
  readSchema,
  readValues,
  renameKey,
  rollup,
  TITLE,
} from '../src/lib/database-model.ts';
import { parseFormula, runFormula } from '../src/lib/formula.ts';
import { instantiateTemplate } from '../src/lib/templates.ts';
import { ContentError } from './content-errors.mjs';

const CHOICE_TYPES = new Set(['select', 'multi_select', 'status']);
const plain = (schema) => ({
  properties: schema.properties.map((property) => ({ ...property })),
  views: schema.views.map((view) => ({ ...view })),
  ...(schema.defaults && Object.keys(schema.defaults).length
    ? { defaults: { ...schema.defaults } }
    : {}),
  ...(schema.rowTemplate ? { rowTemplate: schema.rowTemplate } : {}),
});

/** Views refer to properties by name; keep them in step with renames and deletes. */
function renameInViews(views, from, to) {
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

/** A formula that parses, or a 400 naming the position of the problem. */
function checkFormula(expression) {
  const text = String(expression ?? '').trim();
  try {
    parseFormula(text);
  } catch (error) {
    throw new ContentError(`公式錯誤：${error.message}`, 400);
  }
  return text;
}

/**
 * Database pages and their rows. Every write goes through `save` (revision
 * checked, checkpointed); schema changes for one database are serialized,
 * and renames/deletes rewrite each row's `properties` in turn.
 */
export function createDatabases({ store, save }) {
  const queues = new Map();
  const serial = (id, fn) => {
    const run = (queues.get(id) ?? Promise.resolve()).then(fn);
    queues.set(
      id,
      run.catch(() => {})
    );
    return run;
  };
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
  /** Rows of another database, with values, for relations and rollups. */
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
  async function get(id) {
    const { page, schema, rows } = await load(id);
    const related = {};
    for (const property of schema.properties)
      if (
        property.type === 'relation' &&
        property.database &&
        !related[property.database]
      )
        related[property.database] = await relatedRows(property.database);
    const valuesOf = (row) => {
      const values = readValues(schema, row.frontmatter.properties);
      for (const property of schema.properties) {
        if (property.type !== 'rollup') continue;
        const relation = schema.properties.find(
          (p) => p.name === property.relation
        );
        const targets = related[relation?.database] ?? [];
        const ids = Array.isArray(values[relation?.name])
          ? values[relation.name]
          : [];
        const picked = ids
          .map((linked) => targets.find((target) => target.id === linked))
          .filter(Boolean)
          .map((target) =>
            property.target === TITLE
              ? target.title
              : (target.values[property.target] ?? null)
          );
        values[property.name] = rollup(property.fn ?? 'count', picked);
      }
      // Formulas last, in schema order, so they can read rollups.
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
  async function writeSchema(page, schema) {
    return save({
      path: page.path,
      revision: page.revision,
      frontmatter: { database: plain(schema) },
    });
  }
  async function addRow(id, { title = '', values = {} } = {}) {
    const { page, schema } = await load(id);
    values = { ...(schema.defaults ?? {}), ...values };
    const template = schema.rowTemplate
      ? (await store.list()).find(
          (item) => item.id === schema.rowTemplate && !item.deletedAt
        )
      : undefined;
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
      markdown: template ? instantiateTemplate(template.markdown) : '',
    });
  }
  /** Adds or removes `rowId` in the `reverse` relation of the given rows. */
  async function syncReverse(reverse, rowId, add, remove) {
    for (const targetId of [...add, ...remove]) {
      const target = (await store.list()).find((item) => item.id === targetId);
      if (!target) continue;
      const properties = { ...(target.frontmatter.properties ?? {}) };
      const list = new Set(
        Array.isArray(properties[reverse]) ? properties[reverse] : []
      );
      if (add.includes(targetId)) list.add(rowId);
      else list.delete(rowId);
      if (list.size) properties[reverse] = [...list];
      else delete properties[reverse];
      await save({
        path: target.path,
        revision: target.revision,
        frontmatter: {
          properties: Object.keys(properties).length ? properties : null,
        },
      });
    }
  }
  /** One cell; new select options are added to the schema. */
  async function setCell({ path, revision, property: name, value }) {
    const row = await store.read(path);
    if (revision && revision !== row.revision)
      throw new ContentError('這一列已變更，請重新整理', 409);
    const databaseId = row.frontmatter.parentId;
    return serial(databaseId, async () => {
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
      let before = [];
      if (property.type === 'relation') {
        // Only rows of the related database can be linked.
        const known = new Set(
          (await relatedRows(property.database)).map((item) => item.id)
        );
        coerced = Array.isArray(coerced)
          ? coerced.filter((linked) => known.has(linked))
          : null;
        if (coerced && !coerced.length) coerced = null;
        const old = row.frontmatter.properties?.[name];
        before = Array.isArray(old) ? old : [];
      }
      if (CHOICE_TYPES.has(property.type) && coerced !== null) {
        const added = (Array.isArray(coerced) ? coerced : [coerced]).filter(
          (option) => !property.options?.includes(option)
        );
        if (added.length) {
          property.options = [...(property.options ?? []), ...added];
          await writeSchema(page, schema);
        }
      }
      const properties = { ...(row.frontmatter.properties ?? {}) };
      if (coerced === null) delete properties[name];
      else properties[name] = coerced;
      const saved = await save({
        path: row.path,
        revision: row.revision,
        frontmatter: {
          properties: Object.keys(properties).length ? properties : null,
        },
      });
      if (property.type === 'relation' && property.reverse) {
        const after = Array.isArray(coerced) ? coerced : [];
        await syncReverse(
          property.reverse,
          row.id,
          after.filter((linked) => !before.includes(linked)),
          before.filter((linked) => !after.includes(linked))
        );
      }
      return saved;
    });
  }
  /** Rewrites every row's `properties` with `change`, one revision-checked save each. */
  async function rewriteRows(rows, change) {
    for (const row of rows) {
      const before = row.frontmatter.properties;
      if (!before || typeof before !== 'object') continue;
      const after = change(before);
      await save({
        path: row.path,
        revision: row.revision,
        frontmatter: { properties: Object.keys(after).length ? after : null },
      });
    }
  }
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
        // Rows first: if one fails, the schema still names the old key.
        await rewriteRows(rows, (properties) =>
          renameKey(properties, action.from, to)
        );
        property.name = to;
        for (const other of schema.properties)
          if (other.type === 'rollup' && other.relation === action.from)
            other.relation = to;
        if (
          property.type === 'relation' &&
          property.reverse &&
          property.database !== id
        ) {
          // The partner property points back by name.
          const partner = await load(property.database).catch(() => null);
          const back = partner?.schema.properties.find(
            (p) => p.name === property.reverse
          );
          if (partner && back) {
            back.reverse = to;
            await writeSchema(partner.page, partner.schema);
          }
        }
        schema.views = renameInViews(schema.views, action.from, to);
        return writeSchema((await load(id)).page, schema);
      }
      if (action.type === 'delete') {
        if (!schema.properties.some((p) => p.name === action.name))
          throw new ContentError('沒有這個屬性', 404);
        await rewriteRows(rows, (properties) => {
          const next = { ...properties };
          delete next[action.name];
          return next;
        });
        schema.properties = schema.properties.filter(
          (p) => p.name !== action.name
        );
        schema.views = dropFromViews(schema.views, action.name);
        return writeSchema((await load(id)).page, schema);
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
        });
        if (next?.defaults) schema.defaults = next.defaults;
        else delete schema.defaults;
        if (next?.rowTemplate) schema.rowTemplate = next.rowTemplate;
        else delete schema.rowTemplate;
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
  return { get, create, addRow, setCell, changeSchema };
}
