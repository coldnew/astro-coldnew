// @ts-check
/** @import { ContentStore } from './note-types' */
import { readComponent } from '../../src/components/cms/component-registry.ts';
import { applyView, display, TITLE } from '../../src/lib/database-model.ts';
import { parseKnowledge } from '../../src/lib/knowledge-syntax.ts';
import { createDatabases } from './databases.mjs';

const quote = (/** @type {unknown} */ value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/\n/g, '&#10;');

/**
 * `<DatabaseView database view />` as a static table for rendering outside the
 * editor (Blog snapshot, private preview). Only rows `include(id)` allows
 * are shown — for the Blog, rows that are themselves published. Values,
 * rollups and formulas come from the same code the editor uses. Only the
 * component's own source span changes; everything else stays byte-for-byte.
 *
 * @param {string} markdown
 * @param {{ store: ContentStore, include: (id: string) => boolean, rowUrl?: (id: string) => string }} options
 */
export async function snapshotDatabaseViews(
  markdown,
  { store, include, rowUrl = () => '' }
) {
  let tree;
  try {
    tree = parseKnowledge(markdown, 'mdx');
  } catch {
    return markdown;
  }
  /** @type {{ node: any, props: Record<string, any> }[]} */
  const found = [];
  /** @param {any} node an mdast node */
  const walk = (node) => {
    const component =
      node.type === 'mdxJsxFlowElement' ? readComponent(node) : undefined;
    if (component?.spec.name === 'DatabaseView' && node.position)
      found.push({ node, props: component.props });
    else for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  if (!found.length) return markdown;
  const databases = createDatabases({ store, save: async () => null });
  let result = markdown;
  for (const { node, props } of found.sort(
    (a, b) => b.node.position.start.offset - a.node.position.start.offset
  )) {
    let data;
    try {
      const database = await databases.get(String(props.database));
      const view =
        database.schema.views.find((item) => item.name === props.view) ??
        database.schema.views[0];
      const columns = database.schema.properties
        .filter((property) => !(view.hidden ?? []).includes(property.name))
        .map((property) => property.name);
      const rows = applyView(
        database.rows.filter((row) => include(row.id)),
        view,
        database.schema
      ).map((row) => ({
        title: row.title,
        url: rowUrl(row.id) || undefined,
        cells: columns.map((name) => display(row.values[name] ?? null)),
      }));
      data = {
        title: database.database.title,
        view: view.name,
        columns: [TITLE, ...columns],
        rows,
      };
    } catch {
      data = { missing: true };
    }
    const tag = `<DatabaseView database="${quote(props.database)}"${props.view ? ` view="${quote(props.view)}"` : ''} data="${quote(JSON.stringify(data))}" />`;
    result =
      result.slice(0, node.position.start.offset) +
      tag +
      result.slice(node.position.end.offset);
  }
  return result;
}
