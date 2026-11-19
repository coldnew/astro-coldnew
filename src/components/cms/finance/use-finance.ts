import { useCallback } from 'react';

/** Finance API calls for one workspace; errors carry the server message. */
export function useFinance(workspace: string) {
  return useCallback(
    async <T>(
      route: string,
      payload?: Record<string, unknown>,
      params: Record<string, string> = {}
    ): Promise<T> => {
      const query = new URLSearchParams({ workspace, ...params });
      const response = await fetch(
        `/api/workspace/finance${route}${payload ? '' : `?${query}`}`,
        {
          method: payload ? 'POST' : 'GET',
          headers: payload ? { 'Content-Type': 'application/json' } : undefined,
          body: payload ? JSON.stringify({ ...payload, workspace }) : undefined,
          cache: 'no-store',
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '理財資料暫時無法使用');
      return data as T;
    },
    [workspace]
  );
}
export const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
