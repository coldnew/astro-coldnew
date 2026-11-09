import type { NoteDraft } from './note-drafts';

export type DraftSourcePage = {
  id: string;
  path: string;
  workspaceId: string;
  revision: string;
  deletedAt?: string;
};
export type DraftSourceState =
  | 'new'
  | 'missing'
  | 'ambiguous'
  | 'trash'
  | 'moved'
  | 'renamed'
  | 'unbased'
  | 'changed'
  | 'current';
export const draftSourceLabels: Record<DraftSourceState, string> = {
  new: '未確認的新筆記',
  missing: '清單未找到來源',
  ambiguous: '來源 ID 重複',
  trash: '來源在垃圾桶',
  moved: '來源在其他工作區',
  renamed: '來源位置已變更',
  unbased: '缺少版本基準',
  changed: '來源版本與草稿不同',
  current: '來源版本與草稿基準相同',
};

/** Only describes the catalog snapshot; an action must re-read the actual stable ID. */
export function draftInventory(
  drafts: NoteDraft[],
  pages: DraftSourcePage[],
  workspace: string
) {
  return drafts
    .filter((draft) => workspace === '*' || draft.workspaceId === workspace)
    .map((draft) => {
      const matches = pages.filter((page) => page.id === draft.page);
      const source = matches.length === 1 ? matches[0] : undefined;
      let state: DraftSourceState;
      if (matches.length > 1) state = 'ambiguous';
      else if (!source)
        state =
          draft.page.startsWith('new:') && !draft.path && !draft.baseRevision
            ? 'new'
            : 'missing';
      else if (source.deletedAt) state = 'trash';
      else if (source.workspaceId !== draft.workspaceId) state = 'moved';
      else if (source.path !== draft.path) state = 'renamed';
      else if (!draft.baseRevision) state = 'unbased';
      else
        state = source.revision === draft.baseRevision ? 'current' : 'changed';
      return {
        draft,
        state,
        source,
        replacedPath: pages.some(
          (page) => page.path === draft.path && page.id !== draft.page
        ),
      };
    })
    .sort((a, b) => b.draft.updatedAt.localeCompare(a.draft.updatedAt));
}

export function sameDraftSnapshot(a: NoteDraft, b: NoteDraft) {
  return a.key === b.key && JSON.stringify(a) === JSON.stringify(b);
}
