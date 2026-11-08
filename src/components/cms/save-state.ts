export type LocalDraftState = 'idle' | 'stored' | 'failed';
export type SaveStateInput = {
  dirty: boolean;
  saving: boolean;
  conflict: boolean;
  invalid: boolean;
  revision?: string;
  failed: boolean;
  local: LocalDraftState;
  draftMatches: boolean;
};

/** File confirmation and durable local recovery are facts, not operation notices. */
export function noteSaveState(input: SaveStateInput) {
  if (input.saving) return { phase: 'saving', text: '儲存中…' };
  if (input.conflict) return { phase: 'conflict', text: '版本衝突，尚未儲存' };
  if (input.invalid) return { phase: 'invalid', text: 'MDX 有誤，尚未儲存' };
  if (input.dirty || !input.revision) {
    const text =
      input.local === 'stored' && input.draftMatches
        ? '尚未儲存 · 已暫存在此裝置'
        : input.local === 'failed'
          ? '尚未儲存 · 無法暫存在此裝置'
          : '尚未儲存';
    return { phase: input.failed ? 'failed' : 'dirty', text };
  }
  return { phase: 'saved', text: '筆記已儲存' };
}

/** A successful HTTP status alone must not retire a recoverable draft. */
export function assertSaveConfirmation(
  value: unknown,
  expected: { id?: string; workspaceId: string }
): asserts value is {
  id: string;
  path: string;
  revision: string;
  workspaceId: string;
  markdown: string;
  frontmatter: Record<string, unknown>;
  previewUrl: string;
} {
  const post = value as Record<string, unknown> | null;
  if (
    !post ||
    typeof post.id !== 'string' ||
    !post.id ||
    (expected.id !== undefined && post.id !== expected.id) ||
    typeof post.path !== 'string' ||
    !/\.mdx?$/.test(post.path) ||
    typeof post.revision !== 'string' ||
    !/^[a-f0-9]{64}$/.test(post.revision) ||
    post.workspaceId !== expected.workspaceId ||
    typeof post.markdown !== 'string' ||
    !post.frontmatter ||
    typeof post.frontmatter !== 'object' ||
    Array.isArray(post.frontmatter) ||
    typeof post.previewUrl !== 'string'
  )
    throw new Error(
      '伺服器沒有回傳有效的儲存確認；完成狀態尚未確認，草稿仍保留。'
    );
}
