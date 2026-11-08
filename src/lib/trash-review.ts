import type { TrashTarget } from './trash-results';

export type TrashReviewPage = TrashTarget & {
  workspaceId: string;
  parentTitle: string;
  snapshot: string | null;
};
export type TrashReviewGroup = {
  target: TrashTarget & { workspaceId: string };
  pages: TrashReviewPage[];
  revision: string;
  missing?: boolean;
};
export type TrashReview = {
  kind: 'move' | 'purge';
  groups: TrashReviewGroup[];
};

/** Send only the reviewed versions; titles and locations are presentation data. */
export function reviewedTrashTarget(group: TrashReviewGroup) {
  return {
    ...group.target,
    review: {
      revision: group.revision,
      pages: group.pages.map(({ id, revision }) => ({ id, revision })),
      snapshots: group.pages.map(({ id, snapshot }) => ({ id, snapshot })),
    },
  };
}
