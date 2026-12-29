import { isNotePatch, type NotePatch } from '../../lib/note-patch';
import {
  compareNoteConflict,
  projectConflictFrontmatter,
} from './note-conflicts';
import { isServingOffline, setServingOffline } from './offline-api';
import { signIn } from './request-utils';
import { assertSaveConfirmation } from './save-state';
import { traceSync } from './sync-timing';

export type PendingNoteSave = {
  version: 2;
  requestId: string;
  page: string;
  documentId?: string;
  form: Record<string, unknown>;
  input: {
    path?: string;
    revision?: string;
    markdown: string;
    patch?: NotePatch;
    frontmatter: Record<string, unknown>;
    preserveEmptyFields?: string[];
  };
};

const record = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** Unknown future receipts stay in the draft; they are never guessed or resent. */
export function isPendingNoteSave(value: unknown): value is PendingNoteSave {
  if (!record(value) || !record(value.input) || !record(value.form))
    return false;
  return (
    value.version === 2 &&
    typeof value.requestId === 'string' &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
      value.requestId
    ) &&
    typeof value.page === 'string' &&
    Boolean(value.page) &&
    (value.documentId === undefined || typeof value.documentId === 'string') &&
    typeof value.form.workspaceId === 'string' &&
    (value.input.path === undefined || typeof value.input.path === 'string') &&
    (value.input.revision === undefined ||
      typeof value.input.revision === 'string') &&
    typeof value.input.markdown === 'string' &&
    (value.input.patch === undefined ||
      (isNotePatch(value.input.patch) &&
        value.input.patch.pageId === value.documentId &&
        value.input.patch.baseRevision === value.input.revision)) &&
    (value.input.preserveEmptyFields === undefined ||
      (Array.isArray(value.input.preserveEmptyFields) &&
        value.input.preserveEmptyFields.every(
          (key) => typeof key === 'string'
        ))) &&
    record(value.input.frontmatter)
  );
}

export function matchesPendingSave(
  markdown: string,
  form: unknown,
  pending: PendingNoteSave
) {
  return (
    markdown === pending.input.markdown &&
    JSON.stringify(form) === JSON.stringify(pending.form)
  );
}

export const OFFLINE_SAVE_MESSAGE = '離線中：已暫存在此裝置，連線後自動儲存。';

export class NoteSaveError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly retryable = false,
    readonly code?: string
  ) {
    super(message);
  }
}

export async function retainDraftBeforeSave(
  write: Promise<void> | undefined,
  timeoutMs = 5000
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      write,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(
              new NoteSaveError(
                '本機草稿保存逾時，這次尚未送出；請先複製目前內容備份。',
                -1
              )
            ),
          timeoutMs
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function sha256(text: string) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(bytes), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

/** Timeout stops waiting, not the server write; every retry keeps its original UUID. */
export async function sendPendingNoteSave<T>(
  pending: PendingNoteSave,
  timeoutMs = 30000
): Promise<{ requestId: string; post: T }> {
  // Known offline: keep the draft on the device now instead of a 30 s wait.
  if (isServingOffline())
    throw new NoteSaveError(OFFLINE_SAVE_MESSAGE, 0, true, 'OFFLINE');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { markdown, patch, ...input } = pending.input;
    traceSync('request', { requestId: pending.requestId });
    const response = await fetch('/api/workspace/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: pending.requestId,
        ...input,
        ...(patch ? { patch } : { markdown }),
        // Hashing needs a secure context; over plain HTTP ask for the full text.
        ...(globalThis.crypto?.subtle ? { confirm: 'digest-v1' } : {}),
      }),
      signal: controller.signal,
    }).catch(async (error) => {
      if (controller.signal.aborted) throw error;
      // A reachable server lost the reply: unconfirmed. An unreachable one is offline (the retry keeps requestId).
      const reachable = await fetch('/api/workspace/workspaces', {
        cache: 'no-store',
        signal: AbortSignal.timeout(3000),
      }).then(
        () => true,
        () => false
      );
      if (reachable) throw error;
      setServingOffline(true);
      throw new NoteSaveError(OFFLINE_SAVE_MESSAGE, 0, true, 'OFFLINE');
    });
    let payload: Record<string, unknown>;
    try {
      const body: unknown = await response.json();
      if (!record(body)) throw new Error('Invalid save response');
      payload = body;
    } catch {
      throw new NoteSaveError(
        '伺服器沒有回傳可解析的儲存確認，原請求與草稿仍保留。',
        response.status
      );
    }
    traceSync('response', { requestId: pending.requestId });
    // The draft and pending request stay on this device and resume after sign-in.
    if (response.status === 401 && payload.code === 'AUTH') signIn();
    if (!response.ok)
      throw new NoteSaveError(
        `${response.status}: ${payload.error ?? '儲存未完成，原請求與草稿仍保留。'}`,
        response.status,
        false,
        typeof payload.code === 'string' ? payload.code : undefined
      );
    // A compact receipt carries the hash of what the server wrote, not the
    // text: accept it only if it matches the exact text this request sent.
    if (
      record(payload.post) &&
      payload.post.markdown === undefined &&
      typeof payload.markdownDigest === 'string'
    ) {
      if (payload.markdownDigest !== (await sha256(markdown)))
        throw new NoteSaveError('儲存的確認正文與本機請求不符，草稿仍保留。');
      payload.post = { ...payload.post, markdown };
    }
    try {
      assertSaveConfirmation(payload.post, {
        id: pending.documentId,
        workspaceId: String(pending.form.workspaceId),
      });
    } catch (error) {
      throw new NoteSaveError(
        error instanceof Error ? error.message : '儲存確認無效，草稿仍保留。'
      );
    }
    if (payload.post.markdown !== markdown)
      throw new NoteSaveError('儲存的確認正文與本機請求不符，草稿仍保留。');
    const acknowledged = payload.post;
    const expected = projectConflictFrontmatter(
      {},
      input.frontmatter,
      input.preserveEmptyFields
    );
    const actual = Object.fromEntries(
      Object.keys(input.frontmatter).flatMap((key) =>
        Object.hasOwn(acknowledged.frontmatter, key)
          ? [[key, acknowledged.frontmatter[key]]]
          : []
      )
    );
    if (
      compareNoteConflict(
        undefined,
        { revision: '', markdown: '', frontmatter: expected },
        { revision: '', markdown: '', frontmatter: actual }
      ).fields.some((field) => field.change !== 'unchanged')
    )
      throw new NoteSaveError('儲存的確認欄位與本機請求不符，草稿仍保留。');
    // Check the post first so malformed save confirmations retain the same actionable error.
    if (payload.requestId !== pending.requestId)
      throw new NoteSaveError(
        '伺服器未確認這次儲存識別碼；完成狀態尚未確認，草稿仍保留。'
      );
    traceSync('confirmed', {
      requestId: pending.requestId,
      revision: payload.post.revision,
    });
    return payload as { requestId: string; post: T };
  } catch (error) {
    if (controller.signal.aborted)
      throw new NoteSaveError(
        '儲存等待逾時，伺服器可能已寫入；請用原請求重試確認，草稿仍保留。',
        0,
        true
      );
    if (error instanceof NoteSaveError) throw error;
    throw new NoteSaveError(
      '無法連線到筆記服務，完成狀態尚未確認；原請求與草稿仍保留。',
      0,
      true
    );
  } finally {
    clearTimeout(timer);
  }
}
