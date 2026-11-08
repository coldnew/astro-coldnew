export type TrashTarget = {
  id: string;
  path: string;
  revision: string;
  title?: string;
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
