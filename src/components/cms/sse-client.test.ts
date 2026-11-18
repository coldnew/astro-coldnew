import { expect, test } from 'vitest';
import { parseSseChunk } from './sse-client';

test('splits complete data events and keeps a partial line', () => {
  const { events, rest } = parseSseChunk(
    'data: {"type":"status","label":"思考中…"}\n\ndata: {"type":"delta","text":"你"}\n\ndata: {"type":"del'
  );
  expect(events).toEqual([
    { type: 'status', label: '思考中…' },
    { type: 'delta', text: '你' },
  ]);
  expect(rest).toBe('data: {"type":"del');
  expect(parseSseChunk(': ping\nnot json\ndata: oops\n').events).toEqual([]);
});
