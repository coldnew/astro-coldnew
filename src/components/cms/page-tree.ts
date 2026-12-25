import { comparePages } from '../../../scripts/content/page-position.mjs';

export type TreePage = {
  id: string;
  parentId?: string;
  order?: number;
  position?: string;
  title: string;
  path: string;
  frontmatter?: Record<string, unknown>;
};
export function flattenPageTree<T extends TreePage>(
  pages: T[],
  collapsed: ReadonlySet<string> = new Set(),
  manual = true,
  /** A diary workspace: its days show at the top, without the 每日筆記 page they sit under. */
  liftDaily = false
): { page: T; depth: number; hasChildren: boolean }[] {
  if (liftDaily) {
    const root = pages.find((page) => page.frontmatter?.dailyRoot === true);
    if (root)
      return flattenPageTree(
        pages
          .filter((page) => page !== root)
          .map((page) =>
            page.parentId === root.id ? { ...page, parentId: '' } : page
          ),
        collapsed,
        manual
      );
  }
  const ids = new Set(pages.map((page) => page.id));
  const children = new Map<string, T[]>();
  for (const page of pages) {
    const parent = page.parentId && ids.has(page.parentId) ? page.parentId : '';
    children.set(parent, [...(children.get(parent) ?? []), page]);
  }
  // A series keeps its chapter order whatever the list is sorted by.
  const series = new Set(
    pages.filter((page) => page.frontmatter?.seriesSlug).map((page) => page.id)
  );
  for (const [parent, group] of children)
    if (manual || series.has(parent)) group.sort(comparePages);
  const result: { page: T; depth: number; hasChildren: boolean }[] = [];
  const visited = new Set<string>();
  function visit(page: T, depth: number, hidden = false) {
    if (visited.has(page.id)) return;
    visited.add(page.id);
    const descendants = children.get(page.id) ?? [];
    if (!hidden)
      result.push({ page, depth, hasChildren: descendants.length > 0 });
    for (const child of descendants)
      visit(child, depth + 1, hidden || collapsed.has(page.id));
  }
  for (const page of children.get('') ?? []) visit(page, 0);
  // Recover externally-created cycles in the UI rather than hiding their pages.
  for (const page of pages) visit(page, 0);
  return result;
}
