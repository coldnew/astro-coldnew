// @ts-check
import {
  DIARY_DAY_START_HOUR,
  diaryToday,
} from '../../src/lib/date-mention.ts';

const DAY_START = DIARY_DAY_START_HOUR * 60;

/**
 * Whether `now` is past `at` (HH:MM) within the diary day, which ends at
 * 04:00: 01:00 is after 22:30, 05:00 is before it.
 * @param {Date} now
 * @param {string} at
 */
export function nightDue(now, at) {
  const [h, m] = at.split(':').map(Number);
  const since = (/** @type {number} */ minutes) =>
    (minutes - DAY_START + 1440) % 1440;
  return since(now.getHours() * 60 + now.getMinutes()) >= since(h * 60 + m);
}

/**
 * The nightly diary summary (DIARY-AI02): every 10 minutes, once the set
 * time has passed, today's diary pages get a summary from the private
 * model, once a diary day. Off without a time or a private model.
 * @param {{
 *   ai: { settings: () => Promise<Record<string, unknown>>, generate: (payload: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }> },
 *   daily: { summarizeDue: (ids: unknown[], day: string, generate: (payload: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }>, onError: (error: unknown, path: string) => void) => Promise<string[]> },
 *   workspaces: { list: () => Promise<{ id: string, features?: unknown[] }[]> },
 *   onError: (message: string, path: string) => void,
 * }} options
 */
export function createDiaryNight({ ai, daily, workspaces, onError }) {
  let lastDay = '';
  let running = false;
  /** @param {Date} [now] */
  async function tick(now = new Date()) {
    const settings = await ai.settings();
    const at = settings.diarySummaryAt;
    const day = diaryToday(now);
    if (
      running ||
      lastDay === day ||
      typeof at !== 'string' ||
      !at ||
      !settings.financeEndpoint ||
      !settings.financeModel ||
      !nightDue(now, at)
    )
      return [];
    running = true;
    // shortcut: a failed day is not retried tonight; 整理這一天 still works by hand.
    lastDay = day;
    try {
      const ids = (await workspaces.list())
        .filter((workspace) => workspace.features?.includes('diary'))
        .map((workspace) => workspace.id);
      return await daily.summarizeDue(
        ids,
        day,
        (payload, signal) => ai.generate({ ...payload, tier: 'fast' }, signal),
        (error, path) =>
          onError(error instanceof Error ? error.message : String(error), path)
      );
    } finally {
      running = false;
    }
  }
  /** @type {ReturnType<typeof setInterval> | undefined} */
  let timer;
  return {
    tick,
    start() {
      if (timer) return;
      timer = setInterval(() => void tick().catch(() => {}), 10 * 60_000);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
  };
}
