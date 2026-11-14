import { syncTimingEnabled, traceSync } from './sync-timing';

/**
 * The tab's one event stream from the notes server: file changes and,
 * for the page the tab shows, presence (who else is viewing or editing).
 * Browsers allow only 6 HTTP/1.1 connections per server; one long-lived
 * stream per tab (instead of one per feature) keeps more tabs working.
 */
type Kind = 'change' | 'presence' | 'hello' | 'error';
type Listener = (data: unknown) => void;

const listeners = new Map<Kind, Set<Listener>>();
let source: EventSource | null = null;
let streamId = '';

function emit(kind: Kind, data: unknown) {
  for (const listener of listeners.get(kind) ?? []) listener(data);
}

function open() {
  if (source || typeof EventSource === 'undefined') return;
  source = new EventSource('/api/workspace/events');
  for (const kind of ['change', 'presence', 'hello'] as const)
    source.addEventListener(kind, (event) => {
      const receivedAt = performance.now();
      let data: unknown;
      try {
        data = JSON.parse((event as MessageEvent).data);
      } catch {
        return; // A malformed event is ignored; the next carries full state.
      }
      if (
        kind === 'hello' &&
        data &&
        typeof (data as { streamId?: unknown }).streamId === 'string'
      )
        streamId = (data as { streamId: string }).streamId;
      if (kind === 'change' && Array.isArray(data) && syncTimingEnabled()) {
        const bytes = new TextEncoder().encode(
          (event as MessageEvent).data
        ).byteLength;
        for (const change of data)
          traceSync('sse', {
            revision: change?.revision,
            duration: performance.now() - receivedAt,
            bytes,
          });
      }
      emit(kind, data);
    });
  source.onerror = () => {
    // The browser reconnects; the new stream says hello with a new id.
    streamId = '';
    emit('error', undefined);
  };
}

/** The current stream's id, for presence heartbeats ('' while connecting). */
export function workspaceStreamId() {
  return streamId;
}

export function subscribeWorkspaceEvents(kind: Kind, listener: Listener) {
  if (!listeners.has(kind)) listeners.set(kind, new Set());
  listeners.get(kind)?.add(listener);
  open();
  return () => {
    listeners.get(kind)?.delete(listener);
    if ([...listeners.values()].every((set) => set.size === 0)) {
      source?.close();
      source = null;
      streamId = '';
    }
  };
}
