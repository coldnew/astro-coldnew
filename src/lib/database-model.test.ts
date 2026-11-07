import matter from 'gray-matter';
import { expect, test } from 'vitest';
import {
  applyView,
  chartBars,
  coerce,
  groupRows,
  type Row,
  readSchema,
  readValues,
  renameKey,
} from './database-model';

const schema = readSchema({
  properties: [
    {
      name: '狀態',
      type: 'status',
      options: ['想讀', '閱讀中', '讀完', '讀完'],
    },
    { name: '評分', type: 'number' },
    { name: '標籤', type: 'multi_select', options: ['技術', '小說'] },
    { name: '讀完日期', type: 'date' },
    { name: '推薦', type: 'checkbox' },
    { name: '名稱', type: 'text' },
    { name: '壞的', type: 'nope' },
    { name: '評分', type: 'text' },
  ],
  views: [
    { name: '全部', type: 'table' },
    { name: 'bad', type: 'pie' },
  ],
});
if (!schema) throw new Error('schema');

test('schemas drop invalid, duplicate and reserved properties', () => {
  expect(schema.properties.map((p) => p.name)).toEqual([
    '狀態',
    '評分',
    '標籤',
    '讀完日期',
    '推薦',
  ]);
  expect(schema.properties[0].options).toEqual(['想讀', '閱讀中', '讀完']);
  expect(schema.views).toEqual([{ name: '全部', type: 'table' }]);
  expect(readSchema(null)).toBeNull();
  expect(readSchema({})?.views).toEqual([{ name: '表格', type: 'table' }]);
});

test('values are coerced per type, including YAML dates', () => {
  const yaml = matter(
    '---\nproperties:\n  讀完日期: 2026-11-07\n  評分: "4.5"\n  標籤: 技術, 小說\n  推薦: true\n---\n'
  );
  expect(readValues(schema, yaml.data.properties)).toEqual({
    狀態: null,
    評分: 4.5,
    標籤: ['技術', '小說'],
    讀完日期: '2026-11-07',
    推薦: true,
  });
  const number = schema.properties[1];
  expect(coerce(number, 'abc')).toBeNull();
  expect(coerce(schema.properties[3], '明天')).toBeNull();
  expect(coerce(schema.properties[2], ['a', 'a', ' '])).toEqual(['a']);
});

const rows: Row[] = [
  {
    id: 'a',
    title: 'B 書',
    values: {
      狀態: '讀完',
      評分: 5,
      標籤: ['技術'],
      讀完日期: '2026-10-01',
      推薦: true,
    },
  },
  {
    id: 'b',
    title: 'A 書',
    values: {
      狀態: '閱讀中',
      評分: 3,
      標籤: ['小說', '技術'],
      讀完日期: null,
      推薦: false,
    },
  },
  {
    id: 'c',
    title: 'C 書',
    values: {
      狀態: null,
      評分: null,
      標籤: null,
      讀完日期: '2026-11-05',
      推薦: false,
    },
  },
];
const ids = (list: Row[]) => list.map((row) => row.id);

test('views filter (all/any) and sort with empties last', () => {
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          sort: [{ property: '評分', direction: 'desc' }],
        },
        schema
      )
    )
  ).toEqual(['a', 'b', 'c']);
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          sort: [{ property: '評分', direction: 'asc' }],
        },
        schema
      )
    )
  ).toEqual(['b', 'a', 'c']);
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          sort: [{ property: '名稱', direction: 'asc' }],
        },
        schema
      )
    )
  ).toEqual(['b', 'a', 'c']);
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          filter: [{ property: '標籤', op: 'is', value: '技術' }],
        },
        schema
      )
    )
  ).toEqual(['a', 'b']);
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          filter: [{ property: '評分', op: 'after', value: '3' }],
        },
        schema
      )
    )
  ).toEqual(['a']);
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          filter: [{ property: '狀態', op: 'empty' }],
        },
        schema
      )
    )
  ).toEqual(['c']);
  expect(
    ids(
      applyView(
        rows,
        {
          name: 'v',
          type: 'table',
          match: 'any',
          filter: [
            { property: '推薦', op: 'checked' },
            { property: '讀完日期', op: 'after', value: '2026-11-01' },
          ],
        },
        schema
      )
    )
  ).toEqual(['a', 'c']);
});

test('groups follow option order, multi-select rows appear in each group, empties last', () => {
  expect(
    groupRows(rows, schema, '狀態').map((g) => [g.key, ids(g.rows)])
  ).toEqual([
    ['想讀', []],
    ['閱讀中', ['b']],
    ['讀完', ['a']],
    ['', ['c']],
  ]);
  expect(
    groupRows(rows, schema, '標籤').map((g) => [g.key, ids(g.rows)])
  ).toEqual([
    ['技術', ['a', 'b']],
    ['小說', ['b']],
    ['', ['c']],
  ]);
});

test('renaming a key keeps the others and their order', () => {
  expect(
    Object.keys(renameKey({ a: 1, b: 2, c: 3 }, 'b', 'x') as object)
  ).toEqual(['a', 'x', 'c']);
});

test('chart bars count rows or sum a number per group', () => {
  expect(chartBars(rows, schema, '狀態')).toEqual([
    { label: '想讀', value: 0 },
    { label: '閱讀中', value: 1 },
    { label: '讀完', value: 1 },
    { label: '', value: 1 },
  ]);
  expect(chartBars(rows, schema, '標籤', '評分')).toEqual([
    { label: '技術', value: 8 },
    { label: '小說', value: 3 },
    { label: '', value: 0 },
  ]);
});
