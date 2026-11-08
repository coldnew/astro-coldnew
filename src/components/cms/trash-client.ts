/** A partial-result envelope is useful even when the HTTP status is not success. */
export async function requestTrash<T>(
  route: string,
  body: unknown,
  kind = 'trash-operation-v1'
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  try {
    const response = await fetch(`/api/workspace/${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const payload = await response.json();
    if (payload.kind !== kind)
      throw new Error(
        `${response.status}: ${payload.error ?? '伺服器回收介面版本不同，請重新整理後再試。'}`
      );
    return payload as T;
  } catch (error) {
    if (controller.signal.aborted)
      throw new Error('連線逾時，完成狀態尚未確認；請檢查結果後重試。');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
