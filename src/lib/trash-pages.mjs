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
