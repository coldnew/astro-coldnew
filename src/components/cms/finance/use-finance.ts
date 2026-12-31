import { useCallback } from 'react';
import {
  enqueue,
  keepRead,
  lastRead,
  QUEUEABLE,
  unreachable,
} from './finance-offline';

/** One finance API call for a workspace; errors carry the server message. */
export async function financeRequest<T>(
  workspace: string,
  route: string,
  payload?: Record<string, unknown>,
  params: Record<string, string> = {},
  // The outbox's own resend must fail while offline, not queue itself again.
  { queue = true } = {}
): Promise<T> {
  const query = new URLSearchParams({ workspace, ...params });
  const queueable = Boolean(queue && payload && QUEUEABLE.has(route));
  let response: Response;
  try {
    response = await fetch(
      `/api/workspace/finance${route}${payload ? '' : `?${query}`}`,
      {
        method: payload ? 'POST' : 'GET',
        headers: payload ? { 'Content-Type': 'application/json' } : undefined,
        body: payload ? JSON.stringify({ ...payload, workspace }) : undefined,
        cache: 'no-store',
        // A dead connection can hang for a minute; a read then falls back
        // to its copy, a new entry to the outbox. Other writes just fail.
        signal:
          queueable || !payload ? AbortSignal.timeout?.(20_000) : undefined,
      }
    );
  } catch (reason) {
    // No connection: a new entry waits in the outbox (FIN-OFF01).
    if (queueable && payload && unreachable(reason)) {
      enqueue(workspace, route, payload);
      return { queued: true } as T;
    }
    // No connection: a read answers with what this device saw last (FIN-OFF02).
    if (!payload && unreachable(reason)) {
      const copy = await lastRead<T>(`finance:${route}?${query}`);
      if (copy !== undefined) return copy;
    }
    // Not the browser's "Load failed": say what happened and what still works.
    // Still a TypeError, so callers' unreachable() (outbox, 帳單) keep working.
    if (unreachable(reason))
      throw new TypeError(
        payload
          ? '目前離線，這項修改要連線後才能做；記帳與確認待確認可以離線進行。'
          : '目前離線，這個畫面還沒有存在此裝置的資料；連線後開一次就能離線看。'
      );
    throw reason;
  }
  // The status first: a proxy or crashed server may answer HTML or nothing.
  const data: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const error =
      data && typeof data === 'object' && 'error' in data ? data.error : '';
    throw new Error(
      typeof error === 'string' && error
        ? error
        : `理財資料暫時無法使用（HTTP ${response.status}）`
    );
  }
  if (data === undefined) throw new Error('理財資料格式無效，請重新整理。');
  if (!payload) void keepRead(`finance:${route}?${query}`, data);
  return data as T;
}

/** Finance API calls for one workspace; errors carry the server message. */
export function useFinance(workspace: string) {
  return useCallback(
    <T>(
      route: string,
      payload?: Record<string, unknown>,
      params: Record<string, string> = {}
    ) => financeRequest<T>(workspace, route, payload, params),
    [workspace]
  );
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
