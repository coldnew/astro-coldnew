/** Sends errors in the app to the server's 錯誤紀錄 (no console on iPhone). */
const sent = new Set<string>();

export function reportError(error: unknown) {
  const message =
    error instanceof Error ? error.message : String(error ?? 'unknown');
  // Browser noise, not a failure of the app.
  if (/ResizeObserver loop|^Script error\.?$/.test(message)) return;
  if (sent.has(message) || sent.size >= 20) return;
  sent.add(message);
  void fetch('/api/workspace/error-log', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    keepalive: true,
    body: JSON.stringify({
      message,
      stack: error instanceof Error ? error.stack : undefined,
      page: location.pathname + location.search,
    }),
  }).catch(() => {});
}
