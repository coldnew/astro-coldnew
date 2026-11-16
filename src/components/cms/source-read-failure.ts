/** A response the server sent with an error status. */
export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/**
 * Why the open note's source could not be read:
 * - `missing`: the server answered that no note has this identity any more.
 * - `offline`: no answer arrived (network failure, timeout, aborted request).
 * - `failed`: the server answered, but not with something safe to act on.
 */
export type SourceReadFailure = 'missing' | 'offline' | 'failed';

export function sourceReadFailure(error: unknown): SourceReadFailure {
  if (error instanceof HttpError)
    return error.status === 404 || error.status === 410 ? 'missing' : 'failed';
  const name =
    typeof error === 'object' && error !== null && 'name' in error
      ? error.name
      : undefined;
  // fetch rejects with TypeError when no response arrived at all.
  return name === 'TypeError' ||
    name === 'TimeoutError' ||
    name === 'AbortError'
    ? 'offline'
    : 'failed';
}
