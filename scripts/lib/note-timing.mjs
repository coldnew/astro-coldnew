// @ts-check
import { AsyncLocalStorage } from 'node:async_hooks';

/** @typedef {Record<string, number>} NoteDurations */

/** @type {AsyncLocalStorage<NoteDurations>} */
const storage = new AsyncLocalStorage();
const phases = new Set([
  'queue',
  'validation',
  'checkpoint',
  'write',
  'receipt',
  'serialization',
]);

/**
 * @param {string} phase
 * @param {number} duration
 */
export function addNoteTiming(phase, duration) {
  const timing = storage.getStore();
  if (timing && phases.has(phase) && Number.isFinite(duration) && duration >= 0)
    timing[phase] = (timing[phase] ?? 0) + duration;
}
/**
 * @template T
 * @param {string} phase
 * @param {() => T | Promise<T>} operation
 * @returns {Promise<T>}
 */
export async function timeNotePhase(phase, operation) {
  if (!storage.getStore()) return operation();
  const started = performance.now();
  try {
    return await operation();
  } finally {
    addNoteTiming(phase, performance.now() - started);
  }
}
/**
 * @template T
 * @param {string} phase
 * @param {() => T} operation
 * @returns {T}
 */
export function timeNotePhaseSync(phase, operation) {
  if (!storage.getStore()) return operation();
  const started = performance.now();
  try {
    return operation();
  } finally {
    addNoteTiming(phase, performance.now() - started);
  }
}
/**
 * @template T
 * @param {() => T | Promise<T>} operation
 */
export async function timeNoteSave(operation) {
  /** @type {NoteDurations} */
  const durations = {};
  const started = performance.now();
  const value = await storage.run(durations, operation);
  return {
    value,
    durations: { total: performance.now() - started, ...durations },
  };
}
/** @param {NoteDurations} durations */
export function noteTimingHeader(durations) {
  return ['total', ...phases]
    .filter((phase) => Number.isFinite(durations[phase]))
    .map(
      (phase) =>
        `${phase === 'total' ? 'note-save' : `note-${phase}`};dur=${durations[phase].toFixed(3)}`
    )
    .join(', ');
}
