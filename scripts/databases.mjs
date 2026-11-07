import {
  coerce,
  defaultSchema,
  PROPERTY_TYPES,
  readSchema,
  readValues,
  renameKey,
  TITLE,
} from '../src/lib/database-model.ts';
import { ContentError } from './content-errors.mjs';

const CHOICE_TYPES = new Set(['select', 'multi_select', 'status']);
const plain = (schema) => ({
  properties: schema.properties.map((property) => ({ ...property })),
  views: schema.views.map((view) => ({ ...view })),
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
  async function get(id) {
    const { page, schema, rows } = await load(id);
    return {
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
        values: readValues(schema, row.frontmatter.properties),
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
      markdown: '',
    });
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
      const coerced = coerce(property, value);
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
      return save({
        path: row.path,
        revision: row.revision,
        frontmatter: {
          properties: Object.keys(properties).length ? properties : null,
        },
      });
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
        schema.properties.push({
          name,
          type,
          ...(CHOICE_TYPES.has(type)
            ? { options: action.property.options ?? [] }
            : {}),
        });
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
        if (CHOICE_TYPES.has(property.type)) property.options ??= [];
        else delete property.options;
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
