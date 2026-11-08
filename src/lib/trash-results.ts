export type TrashTarget = {
  id: string;
  path: string;
  revision: string;
  title?: string;
  review?: {
    revision: string;
    pages: { id: string; revision: string }[];
    snapshots: { id: string; snapshot: string | null }[];
  };
};
export type TrashFailure = { status: number; message: string };
export type PublicationWithdrawal = {
  ok: boolean;
  withdrawn: string[];
  failed: (TrashFailure & { id: string })[];
};
export type PurgeResult = TrashTarget & {
  ok: boolean;
  state:
    | 'absent'
    | 'failed'
    | 'withdrawal-failed'
    | 'deleted'
    | 'unconfirmed'
    | 'partial'
    | 'included';
  message: string;
  status?: number;
  purgedIds: string[];
  retryTargets: TrashTarget[];
  publicationWithdrawal?: PublicationWithdrawal;
};
export type EmptyTrashResult = {
  ok: boolean;
  purged: number;
  results: PurgeResult[];
};
export type RestoreResult = {
  kind: 'restore-operation-v1';
  ok: boolean;
  operationId: string;
  restored: number;
  total: number;
  message: string;
  results: {
    id: string;
    title: string;
    path: string;
    state: 'restored' | 'pending' | 'missing' | 'moved' | 'changed';
  }[];
};
export type TrashMoveResult = {
  ok: boolean;
  post: {
    id: string;
    path: string;
    revision: string;
    workspaceId: string;
    markdown: string;
    frontmatter: Record<string, unknown>;
  };
  trashed: number;
  localComplete: boolean;
  localIds: string[];
  localError?: TrashFailure;
  publicationWithdrawal: PublicationWithdrawal;
};
export type TrashMoveItem = TrashTarget & {
  workspaceId: string;
  ok: boolean;
  localComplete: boolean;
  localIds: string[];
  message: string;
  publicationWithdrawal?: PublicationWithdrawal;
};

/** Keep earlier successes and attach recovered child results to their original group. */
export function mergeEmptyTrashResults(
  previous: EmptyTrashResult,
  next: EmptyTrashResult
): EmptyTrashResult {
  const consumed = new Set<string>();
  const results = previous.results.map((item): PurgeResult => {
    if (item.ok) return item;
    const targets = new Set(item.retryTargets.map((target) => target.id));
    const updates = next.results.filter((result) => targets.has(result.id));
    if (!updates.length) return item;
    for (const update of updates) consumed.add(update.id);
    const updatedIds = new Set(updates.map((update) => update.id));
    const untouched = item.retryTargets.filter(
      (target) => !updatedIds.has(target.id)
    );
    const retryTargets = [
      ...new Map(
        [...untouched, ...updates.flatMap((update) => update.retryTargets)].map(
          (target) => [target.id, target]
        )
      ).values(),
    ];
    const purgedIds = [
      ...new Set([
        ...item.purgedIds,
        ...updates.flatMap((update) => update.purgedIds),
      ]),
    ];
    const ok = !untouched.length && updates.every((update) => update.ok);
    const latest = updates
      .filter((update) => update.publicationWithdrawal)
      .map((update) => update.publicationWithdrawal as PublicationWithdrawal);
    return {
      ...item,
      ok,
      state: ok ? (purgedIds.length ? 'deleted' : 'absent') : 'partial',
      message: ok
        ? `此群組已完成，累計刪除 ${purgedIds.length} 個頁面。`
        : (updates.find((update) => !update.ok)?.message ?? item.message),
      purgedIds,
      retryTargets,
      ...(latest.length
        ? {
            publicationWithdrawal: {
              ok: latest.every((value) => value.ok),
              withdrawn: [
                ...new Set([
                  ...(item.publicationWithdrawal?.withdrawn ?? []),
                  ...latest.flatMap((value) => value.withdrawn),
                ]),
              ],
              failed: latest.flatMap((value) => value.failed),
            },
          }
        : {}),
    };
  });
  results.push(...next.results.filter((item) => !consumed.has(item.id)));
  return {
    ok: results.every((item) => item.ok),
    purged: new Set(results.flatMap((item) => item.purgedIds)).size,
    results,
  };
}
