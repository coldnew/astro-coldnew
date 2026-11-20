/**
 * Databases in MDX: a page whose frontmatter holds `database.properties`
 * (the schema) and `database.views`; each row is a child page whose
 * frontmatter `properties` maps property names to values. Everything here
 * is pure so the server, the editor and tests share one meaning.
 */
export const PROPERTY_TYPES = {
  text: '文字',
  number: '數字',
  select: '單選',
  multi_select: '多選',
  status: '狀態',
  date: '日期',
  checkbox: '核取方塊',
  url: '網址',
  email: '電子郵件',
  relation: '關聯',
  rollup: '彙總',
  formula: '公式',
} as const;
export type PropertyType = keyof typeof PROPERTY_TYPES;
export type Property = {
  name: string;
  type: PropertyType;
  /** Choices for select, multi_select and status. */
  options?: string[];
  /** Related database (page ID) for relation. */
  database?: string;
  /** Relation: the property in the related database that links back. */
  reverse?: string;
  /** Rollup: which relation to follow, which property to read, and how. */
  relation?: string;
  target?: string;
  fn?: RollupFn;
  /** Formula: the expression, e.g. `prop("價格") * prop("數量")`. */
  expression?: string;
};
export const ROLLUP_FNS = {
  count: '筆數',
  sum: '加總',
  avg: '平均',
  min: '最小',
  max: '最大',
  show: '列出',
} as const;
export type RollupFn = keyof typeof ROLLUP_FNS;
export type ViewType =
  | 'table'
  | 'board'
  | 'calendar'
  | 'list'
  | 'gallery'
  | 'timeline'
  | 'chart';
export type Filter = {
  property: string;
  op:
    | 'is'
    | 'is_not'
    | 'contains'
    | 'empty'
    | 'not_empty'
    | 'before'
    | 'after'
    | 'checked'
    | 'unchecked';
  value?: string;
};
export type View = {
  name: string;
  type: ViewType;
  sort?: { property: string; direction: 'asc' | 'desc' }[];
  filter?: Filter[];
  /** `all`: every filter must match (default); `any`: one is enough. */
  match?: 'all' | 'any';
  groupBy?: string;
  date?: string;
  /** Timeline: the property where a row's span ends (optional). */
  end?: string;
  /** Chart: bars per value of `groupBy`, counting rows or summing `sum`. */
  sum?: string;
  hidden?: string[];
};
export type DatabaseRowTemplate = {
  id: string;
  name: string;
  icon?: string;
  templateTitle?: string;
  isDefault?: boolean;
  properties?: Record<string, Value>;
  markdown?: string;
};

export type Schema = {
  properties: Property[];
  views: View[];
  /** Values a new row starts with. */
  defaults?: Record<string, Value>;
  /** Template page whose body new rows start from. */
  rowTemplate?: string;
  /** Multi-templates for rows. */
  templates?: DatabaseRowTemplate[];
};
export type Value = string | number | boolean | string[] | null;

/** `templateId` for a row that starts blank, skipping every row template. */
export const BLANK_ROW = '__blank__';

/** The column every row has: its page title. */
export const TITLE = '名稱';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isPropertyType = (value: unknown): value is PropertyType =>
  typeof value === 'string' && Object.hasOwn(PROPERTY_TYPES, value);

/** A `database` frontmatter value as a schema, dropping anything invalid. */
export function readSchema(raw: unknown): Schema | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as { properties?: unknown; views?: unknown };
  const seen = new Set<string>([TITLE]);
  const properties: Property[] = [];
  for (const item of Array.isArray(data.properties) ? data.properties : []) {
    if (!item || typeof item !== 'object') continue;
    const { name, type, options, database } = item as Record<string, unknown>;
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      seen.has(name) ||
      !isPropertyType(type)
    )
      continue;
    seen.add(name);
    const property: Property = { name, type };
    if (['select', 'multi_select', 'status'].includes(type))
      property.options = (Array.isArray(options) ? options : [])
        .filter(
          (option): option is string =>
            typeof option === 'string' && option !== ''
        )
        .filter((option, index, list) => list.indexOf(option) === index);
    const extra = item as Record<string, unknown>;
    if (type === 'relation') {
      if (typeof database === 'string') property.database = database;
      if (typeof extra.reverse === 'string') property.reverse = extra.reverse;
    }
    if (type === 'formula')
      property.expression =
        typeof extra.expression === 'string' ? extra.expression : '';
    if (type === 'rollup') {
      if (typeof extra.relation === 'string')
        property.relation = extra.relation;
      if (typeof extra.target === 'string') property.target = extra.target;
      property.fn = Object.hasOwn(ROLLUP_FNS, String(extra.fn))
        ? (extra.fn as RollupFn)
        : 'count';
    }
    properties.push(property);
  }
  const views: View[] = [];
  for (const item of Array.isArray(data.views) ? data.views : []) {
    if (!item || typeof item !== 'object') continue;
    const view = item as View;
    if (
      typeof view.name !== 'string' ||
      ![
        'table',
        'board',
        'calendar',
        'list',
        'gallery',
        'timeline',
        'chart',
      ].includes(view.type)
    )
      continue;
    views.push(view);
  }
  if (!views.length) views.push({ name: '表格', type: 'table' });
  const schema: Schema = { properties, views };
  const more = raw as {
    defaults?: unknown;
    rowTemplate?: unknown;
    templates?: unknown;
  };
  if (more.defaults && typeof more.defaults === 'object') {
    const defaults: Record<string, Value> = {};
    for (const property of properties) {
      const value = coerce(
        property,
        (more.defaults as Record<string, unknown>)[property.name]
      );
      if (value !== null) defaults[property.name] = value;
    }
    if (Object.keys(defaults).length) schema.defaults = defaults;
  }
  if (Array.isArray(more.templates)) {
    const templates: DatabaseRowTemplate[] = [];
    for (const item of more.templates) {
      if (!item || typeof item !== 'object') continue;
      const {
        id,
        name,
        icon,
        templateTitle,
        isDefault,
        properties: tProps,
        markdown,
      } = item as Record<string, unknown>;
      if (typeof name !== 'string' || !name.trim()) continue;
      const validProps: Record<string, Value> = {};
      if (tProps && typeof tProps === 'object') {
        for (const property of properties) {
          const val = coerce(
            property,
            (tProps as Record<string, unknown>)[property.name]
          );
          if (val !== null) validProps[property.name] = val;
        }
      }
      templates.push({
        id:
          typeof id === 'string' && id.trim()
            ? id.trim()
            : (globalThis.crypto?.randomUUID?.() ??
              Math.random().toString(36).slice(2, 10)),
        name: name.trim(),
        ...(typeof icon === 'string' && icon.trim()
          ? { icon: icon.trim() }
          : {}),
        ...(typeof templateTitle === 'string' && templateTitle.trim()
          ? { templateTitle: templateTitle.trim() }
          : {}),
        ...(typeof isDefault === 'boolean' ? { isDefault } : {}),
        ...(Object.keys(validProps).length ? { properties: validProps } : {}),
        ...(typeof markdown === 'string' ? { markdown } : {}),
      });
    }
    if (templates.length) schema.templates = templates;
  }
  if (typeof more.rowTemplate === 'string' && more.rowTemplate)
    schema.rowTemplate = more.rowTemplate;
  return schema;
}

/** A new database's schema. */
export function defaultSchema(): Schema {
  return {
    properties: [
      { name: '狀態', type: 'status', options: ['未開始', '進行中', '完成'] },
      { name: '標籤', type: 'multi_select', options: [] },
      { name: '日期', type: 'date' },
    ],
    views: [{ name: '表格', type: 'table' }],
  };
}

/**
 * A value as the type wants it, or null when it cannot be one. Dates
 * written by hand in YAML arrive as Date objects and become `YYYY-MM-DD`.
 */
export function coerce(property: Property, value: unknown): Value {
  if (value === null || value === undefined || value === '') return null;
  switch (property.type) {
    case 'rollup':
    case 'formula':
      // Computed when read; never stored.
      return null;
    case 'number': {
      const number =
        typeof value === 'number' ? value : Number(String(value).trim());
      return Number.isFinite(number) ? number : null;
    }
    case 'checkbox':
      return value === true || value === 'true';
    case 'date': {
      if (value instanceof Date && !Number.isNaN(value.getTime()))
        return value.toISOString().slice(0, 10);
      const text = String(value).trim().slice(0, 10);
      return DAY.test(text) ? text : null;
    }
    case 'multi_select':
    case 'relation': {
      const list = (Array.isArray(value) ? value : String(value).split(','))
        .map((item) => String(item).trim())
        .filter(Boolean);
      return list.length ? [...new Set(list)] : null;
    }
    case 'select':
    case 'status':
    case 'text':
    case 'url':
    case 'email':
      return String(value).trim() || null;
  }
}

/** The row's `properties`, coerced to the schema; unknown keys are kept as-is. */
export function readValues(
  schema: Schema,
  raw: unknown
): Record<string, Value> {
  const data =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const values: Record<string, Value> = {};
  for (const property of schema.properties)
    values[property.name] = coerce(property, data[property.name]);
  return values;
}

/** Plain text of a value, for search, sorting and the table. */
export function display(value: Value) {
  if (value === null) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? '✓' : '';
  return String(value);
}

export type Row = {
  id: string;
  title: string;
  values: Record<string, Value>;
};

const cellValue = (row: Row, name: string): Value =>
  name === TITLE ? row.title : (row.values[name] ?? null);

function matches(row: Row, filter: Filter, schema: Schema) {
  const value = cellValue(row, filter.property);
  const text = display(value).toLowerCase();
  const wanted = String(filter.value ?? '').toLowerCase();
  const list = Array.isArray(value)
    ? value.map((item) => item.toLowerCase())
    : null;
  switch (filter.op) {
    case 'empty':
      return value === null || value === '' || value === false;
    case 'not_empty':
      return !(value === null || value === '' || value === false);
    case 'checked':
      return value === true;
    case 'unchecked':
      return value !== true;
    case 'is':
      return list ? list.includes(wanted) : text === wanted;
    case 'is_not':
      return list ? !list.includes(wanted) : text !== wanted;
    case 'contains':
      return text.includes(wanted);
    case 'before':
    case 'after': {
      const property = schema.properties.find(
        (item) => item.name === filter.property
      );
      if (property?.type === 'number') {
        const a = Number(value);
        const b = Number(filter.value);
        return value !== null && (filter.op === 'before' ? a < b : a > b);
      }
      return (
        Boolean(text) &&
        (filter.op === 'before' ? text < wanted : text > wanted)
      );
    }
  }
}

function compare(a: Value, b: Value) {
  // Empty values sort last whatever the direction.
  if (a === null || a === '') return b === null || b === '' ? 0 : 1;
  if (b === null || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' && typeof b === 'boolean')
    return Number(b) - Number(a);
  return display(a).localeCompare(display(b), 'zh-Hant', { numeric: true });
}

/** Rows a view shows, filtered and sorted. */
export function applyView(rows: Row[], view: View, schema: Schema) {
  const filters = view.filter ?? [];
  const kept = filters.length
    ? rows.filter((row) =>
        view.match === 'any'
          ? filters.some((filter) => matches(row, filter, schema))
          : filters.every((filter) => matches(row, filter, schema))
      )
    : [...rows];
  const sorts = view.sort ?? [];
  if (!sorts.length) return kept;
  return kept.sort((a, b) => {
    for (const { property, direction } of sorts) {
      const x = cellValue(a, property);
      const y = cellValue(b, property);
      const empty = (v: Value) => v === null || v === '';
      if (empty(x) || empty(y)) {
        const order = compare(x, y);
        if (order) return order;
        continue;
      }
      const order = compare(x, y) * (direction === 'desc' ? -1 : 1);
      if (order) return order;
    }
    return 0;
  });
}

/** Rows grouped by a select/status (or any) property, in option order. */
export function groupRows(rows: Row[], schema: Schema, property: string) {
  const definition = schema.properties.find((item) => item.name === property);
  const keys = [...(definition?.options ?? [])];
  const groups = new Map<string, Row[]>(keys.map((key) => [key, []]));
  const none: Row[] = [];
  for (const row of rows) {
    const value = cellValue(row, property);
    const list = Array.isArray(value)
      ? value
      : value === null || value === ''
        ? []
        : [display(value)];
    if (!list.length) none.push(row);
    for (const key of list) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)?.push(row);
    }
  }
  return [
    ...[...groups].map(([key, items]) => ({ key, rows: items })),
    { key: '', rows: none },
  ];
}

/** Rename a property in a row's `properties`, keeping key order. */
export function renameKey(raw: unknown, from: string, to: string) {
  if (!raw || typeof raw !== 'object') return raw;
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>).map(([key, value]) => [
      key === from ? to : key,
      value,
    ])
  );
}

/** Chart bars: one per group of `groupBy`, counting rows or summing `sum`. */
export function chartBars(
  rows: Row[],
  schema: Schema,
  groupBy: string,
  sum?: string
) {
  return groupRows(rows, schema, groupBy)
    .filter((group) => group.key || group.rows.length)
    .map((group) => ({
      label: group.key,
      value: sum
        ? group.rows.reduce((total, row) => {
            const value = row.values[sum];
            return total + (typeof value === 'number' ? value : 0);
          }, 0)
        : group.rows.length,
    }));
}

/** A rollup over the related rows' values of `target`. */
export function rollup(fn: RollupFn, values: Value[]): Value {
  if (fn === 'count') return values.length;
  if (fn === 'show') {
    const list = values.flatMap((value) =>
      Array.isArray(value) ? value : value === null ? [] : [display(value)]
    );
    return list.length ? list : null;
  }
  const numbers = values.filter(
    (value): value is number => typeof value === 'number'
  );
  if (!numbers.length) return null;
  if (fn === 'sum') return numbers.reduce((a, b) => a + b, 0);
  if (fn === 'avg')
    return (
      Math.round((numbers.reduce((a, b) => a + b, 0) / numbers.length) * 100) /
      100
    );
  if (fn === 'min') return Math.min(...numbers);
  return Math.max(...numbers);
}
