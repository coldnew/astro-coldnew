import { AiRequestError } from './ServerSettings';

/** One `data:` event from the notes server's AI streams. */
export type SseEvent = {
  type?: string;
  label?: string;
  text?: string;
  error?: string;
  code?: string;
  [key: string]: unknown;
};

/** Splits buffered stream text into complete `data:` events and the rest. */
export function parseSseChunk(buffer: string): {
  events: SseEvent[];
  rest: string;
} {
  const events: SseEvent[] = [];
  let rest = buffer;
  let newline = rest.indexOf('\n');
  while (newline >= 0) {
    const line = rest.slice(0, newline).trim();
    rest = rest.slice(newline + 1);
    newline = rest.indexOf('\n');
    if (!line.startsWith('data:')) continue;
    try {
      const event = JSON.parse(line.slice(5).trim());
      if (event && typeof event === 'object') events.push(event);
    } catch {
      /* A partial or foreign line is skipped. */
    }
  }
  return { events, rest };
}

/**
 * POSTs JSON and reports each server-sent event. An `error` event becomes an
 * AiRequestError with the server's structured code.
 */
export async function postSse(
  url: string,
  body: unknown,
  signal: AbortSignal,
  onEvent: (event: SseEvent) => void
) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
    cache: 'no-store',
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => ({}));
    throw new AiRequestError(
      data.error || '請求失敗',
      response.status,
      data.code
    );
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseChunk(buffer);
    buffer = parsed.rest;
    for (const event of parsed.events) {
      if (event.type === 'error')
        throw new AiRequestError(event.error || 'AI 請求失敗', 502, event.code);
      onEvent(event);
    }
  }
}
