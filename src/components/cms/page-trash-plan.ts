type Page = {
  id: string;
  parentId?: string;
  workspaceId: string;
  deletedAt?: string;
};

/** One plan for all deletion entry points; selected children travel with parents. */
export function planPageTrash<T extends Page>(pages: T[], selected: T[]) {
  const live = pages.filter((page) => !page.deletedAt);
  const byId = new Map(live.map((page) => [page.id, page]));
  const chosen = new Set(
    selected.filter((page) => !page.deletedAt).map((page) => page.id)
  );
  const roots = live.filter((page) => {
    if (!chosen.has(page.id)) return false;
    const seen = new Set([page.id]);
    let covered = false;
    let parent = page.parentId;
    while (parent) {
      if (seen.has(parent)) throw new Error('頁面階層有循環，請先修復再刪除。');
      seen.add(parent);
      const owner = byId.get(parent);
      if (!owner || owner.workspaceId !== page.workspaceId) break;
      if (chosen.has(parent)) covered = true;
      parent = owner.parentId;
    }
    return !covered;
  });
  const affected = new Map(roots.map((page) => [page.id, page]));
  const queue = [...roots];
  for (let i = 0; i < queue.length; i++) {
    for (const page of live) {
      if (
        page.parentId === queue[i].id &&
        page.workspaceId === queue[i].workspaceId &&
        !affected.has(page.id)
      ) {
        affected.set(page.id, page);
        queue.push(page);
      }
    }
  }
  return { roots, affected: [...affected.values()] };
}
