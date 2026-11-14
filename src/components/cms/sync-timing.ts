export type SyncPhase =
  | 'input'
  | 'scheduled'
  | 'request'
  | 'response'
  | 'confirmed'
  | 'sse'
  | 'apply-start'
  | 'apply-end'
  | 'fallback'
  | 'merge'
  | 'conflict';
export type SyncTiming = {
  phase: SyncPhase;
  at: number;
  visibility: string;
  requestId?: string;
  revision?: string;
  reason?:
    | 'reconcile'
    | 'missing-delta'
    | 'stale-base'
    | 'invalid-delta'
    | 'full-mdx';
  kind?: 'incremental' | 'full';
  duration?: number;
  bytes?: number;
};
declare global {
  interface Window {
    __notesSyncTiming?: SyncTiming[];
  }
}
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const hash = /^[a-f0-9]{64}$/;

export function syncTimingEnabled() {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem('notes:sync-timing') === '1';
  } catch {
    return false;
  }
}
/** Local opt-in, bounded and allowlisted: never include note content, paths or titles. */
export function traceSync(
  phase: SyncPhase,
  fields: Partial<Omit<SyncTiming, 'phase' | 'at' | 'visibility'>> = {}
) {
  if (!syncTimingEnabled()) return;
  const entry: SyncTiming = {
    phase,
    at: performance.now(),
    visibility: document.visibilityState,
  };
  if (uuid.test(fields.requestId ?? '')) entry.requestId = fields.requestId;
  if (hash.test(fields.revision ?? '')) entry.revision = fields.revision;
  if (
    [
      'reconcile',
      'missing-delta',
      'stale-base',
      'invalid-delta',
      'full-mdx',
    ].includes(fields.reason ?? '')
  )
    entry.reason = fields.reason;
  if (fields.kind === 'incremental' || fields.kind === 'full')
    entry.kind = fields.kind;
  if (
    typeof fields.duration === 'number' &&
    Number.isFinite(fields.duration) &&
    fields.duration >= 0
  )
    entry.duration = fields.duration;
  if (
    typeof fields.bytes === 'number' &&
    Number.isSafeInteger(fields.bytes) &&
    fields.bytes >= 0
  )
    entry.bytes = fields.bytes;
  window.__notesSyncTiming ??= [];
  const entries = window.__notesSyncTiming;
  entries.push(entry);
  if (entries.length > 256) entries.splice(0, entries.length - 256);
}
