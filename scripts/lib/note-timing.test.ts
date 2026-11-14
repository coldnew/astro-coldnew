import { expect, test } from 'vitest';
import {
  addNoteTiming,
  noteTimingHeader,
  timeNotePhase,
  timeNotePhaseSync,
  timeNoteSave,
} from './note-timing.mjs';

test('records request-local allowlisted phases without changing the result', async () => {
  const result = await timeNoteSave(async () => {
    addNoteTiming('queue', 3);
    await timeNotePhase('receipt', async () => 'written');
    timeNotePhaseSync('validation', () => 42);
    addNoteTiming('PRIVATE BODY', 100);
    return { ok: true };
  });
  expect(result.value).toEqual({ ok: true });
  expect(result.durations.queue).toBe(3);
  expect(result.durations.receipt).toBeGreaterThanOrEqual(0);
  expect(result.durations.validation).toBeGreaterThanOrEqual(0);
  expect(noteTimingHeader(result.durations)).toMatch(/^note-save;dur=/);
  expect(noteTimingHeader(result.durations)).not.toContain('PRIVATE');
  expect(noteTimingHeader({ total: 1, queue: Number.NaN, unknown: 9 })).toBe(
    'note-save;dur=1.000'
  );
});
test('isolates concurrent requests and leaves untimed operations and errors unchanged', async () => {
  const [one, two] = await Promise.all([
    timeNoteSave(async () => {
      addNoteTiming('queue', 1);
      await Promise.resolve();
      return 'one';
    }),
    timeNoteSave(async () => {
      addNoteTiming('queue', 2);
      return 'two';
    }),
  ]);
  expect(one.durations.queue).toBe(1);
  expect(two.durations.queue).toBe(2);
  expect(await timeNotePhase('write', async () => 'outside')).toBe('outside');
  const error = new Error('fixture failure');
  await expect(
    timeNoteSave(() =>
      timeNotePhase('write', () => {
        throw error;
      })
    )
  ).rejects.toBe(error);
});
