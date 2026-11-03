export type TreePage = {
  id: string;
  parentId?: string;
  order?: number;
  title: string;
  path: string;
};
export function flattenPageTree<T extends TreePage>(
  pages: T[]
): { page: T; depth: number }[] {
  const ids = new Set(pages.map((page) => page.id));
  const children = new Map<string, T[]>();
  for (const page of pages) {
    const parent = page.parentId && ids.has(page.parentId) ? page.parentId : '';
    children.set(parent, [...(children.get(parent) ?? []), page]);
  }
  for (const group of children.values())
    group.sort(
      (a, b) =>
        (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title)
    );
  const result: { page: T; depth: number }[] = [];
  const visited = new Set<string>();
  function visit(page: T, depth: number) {
    if (visited.has(page.id)) return;
    visited.add(page.id);
    result.push({ page, depth });
    for (const child of children.get(page.id) ?? []) visit(child, depth + 1);
  }
  for (const page of children.get('') ?? []) visit(page, 0);
  // Recover externally-created cycles in the UI rather than hiding their pages.
  for (const page of pages) visit(page, 0);
  return result;
}
