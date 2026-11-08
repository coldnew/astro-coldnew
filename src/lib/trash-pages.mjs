/** A stale/missing deletion-group owner must not make a file disappear.
 * @template {{id:string,workspaceId?:string,deletedAt?:string,frontmatter?:Record<string,unknown>}} T
 * @param {T[]} pages
 * @returns {T[]}
 */
export function trashRoots(pages) {
  const trashed = pages.filter((page) => page.deletedAt);
  const owners = new Map(
    trashed
      .filter((page) => !page.frontmatter?.deletedWith)
      .map((page) => [page.id, page])
  );
  return trashed.filter((page) => {
    const owner = owners.get(page.frontmatter?.deletedWith);
    return !owner || owner.workspaceId !== page.workspaceId;
  });
}

/** Deletion groups never include live pages or another workspace's files.
 * @template {{id:string,workspaceId?:string,deletedAt?:string,frontmatter?:Record<string,unknown>}} T
 * @param {T[]} pages
 * @param {{id:string,workspaceId?:string}} page
 * @returns {T[]}
 */
export function trashedWith(pages, page) {
  return pages.filter(
    (item) =>
      item.id !== page.id &&
      item.deletedAt &&
      item.workspaceId === page.workspaceId &&
      item.frontmatter?.deletedWith === page.id
  );
}

/** Actual live descendants, including descendants behind an old deleted node.
 * @template {{id:string,workspaceId?:string,parentId?:string,deletedAt?:string}} T
 * @param {T[]} pages
 * @param {{id:string,workspaceId?:string}} page
 * @returns {T[]}
 */
export function liveTrashDescendants(pages, page) {
  const ids = new Set([page.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of pages)
      if (
        item.workspaceId === page.workspaceId &&
        !ids.has(item.id) &&
        ids.has(item.parentId)
      ) {
        ids.add(item.id);
        changed = true;
      }
  }
  return pages.filter(
    (item) => item.id !== page.id && ids.has(item.id) && !item.deletedAt
  );
}

/** @param {{id:string,revision:string}[]} actual @param {unknown} expected */
export function matchesTrashGroup(actual, expected) {
  if (!Array.isArray(expected) || expected.length !== actual.length)
    return false;
  const versions = new Map(expected.map((item) => [item?.id, item?.revision]));
  return (
    versions.size === actual.length &&
    actual.every((item) => versions.get(item.id) === item.revision)
  );
}
