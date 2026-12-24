// @ts-check
import { ContentError } from '../content/content-errors.mjs';

/**
 * A Node filesystem error (or one relayed from a worker) carries a code such
 * as ENOENT and a message that names the server's absolute path. Those
 * messages must not reach the client.
 *
 * @param {any} error any thrown value
 * @returns {error is { code: string, status?: number }}
 */
const isFilesystemError = (error) =>
  typeof error?.code === 'string' &&
  /^E[A-Z]+$/.test(error.code) &&
  (typeof error.syscall === 'string' ||
    (typeof error.message === 'string' &&
      error.message.startsWith(`${error.code}:`)));

/**
 * The status and JSON body the shared error handler sends for a failed
 * request.
 *
 * @param {any} error any thrown value; only `code`, `status` and `message`
 *   are read
 * @returns {{ status: number, body: { error: string, code?: string } }}
 */
export function errorResponse(error) {
  const code =
    typeof error?.code === 'string' && error instanceof ContentError
      ? { code: error.code }
      : {};
  if (isFilesystemError(error))
    return error.code === 'ENOENT'
      ? { status: 404, body: { error: '找不到要求的檔案。', ...code } }
      : {
          status: error.status ?? 500,
          body: { error: `檔案操作失敗（${error.code}）。`, ...code },
        };
  return {
    status: error?.status ?? 500,
    body: {
      error: error instanceof Error ? error.message : 'CMS request failed',
      ...code,
    },
  };
}
