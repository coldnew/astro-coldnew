import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();
const phases = new Set([
  'queue',
  'validation',
  'checkpoint',
  'write',
  'receipt',
  'serialization',
]);

export function addNoteTiming(phase, duration) {
  const timing = storage.getStore();
  if (timing && phases.has(phase) && Number.isFinite(duration) && duration >= 0)
    timing[phase] = (timing[phase] ?? 0) + duration;
}
export async function timeNotePhase(phase, operation) {
  if (!storage.getStore()) return operation();
  const started = performance.now();
  try {
    return await operation();
  } finally {
    addNoteTiming(phase, performance.now() - started);
  }
}
export function timeNotePhaseSync(phase, operation) {
  if (!storage.getStore()) return operation();
  const started = performance.now();
  try {
    return operation();
  } finally {
    addNoteTiming(phase, performance.now() - started);
  }
}
export async function timeNoteSave(operation) {
  const durations = {};
  const started = performance.now();
  const value = await storage.run(durations, operation);
  return {
    value,
    durations: { total: performance.now() - started, ...durations },
  };
}
export function noteTimingHeader(durations) {
  return ['total', ...phases]
    .filter((phase) => Number.isFinite(durations[phase]))
    .map(
      (phase) =>
        `${phase === 'total' ? 'note-save' : `note-${phase}`};dur=${durations[phase].toFixed(3)}`
    )
    .join(', ');
}
