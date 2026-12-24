// @ts-check
import { ContentError } from '../content/content-errors.mjs';

const states = new Set(['viewing', 'editing', 'closed']);
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
/** @returns {value is string} */
const pageIdValid = (/** @type {unknown} */ value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 200 &&
  ![...value].some(
    (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
  );

/**
 * @typedef {{ sessionId: string, pageId: string, state: string, sequence: number, seenAt: number }} PresenceSession
 * @typedef {{ pageId: string, sessions: { sessionId: string, state: string }[] }} PresenceSnapshot
 */

/**
 * Ephemeral metadata only. Each API instance owns its sessions and timer.
 *
 * @param {{ now?: () => number, ttlMs?: number, sweepMs?: number, capacity?: number }} [options]
 */
export function createWorkspacePresence({
  now = Date.now,
  ttlMs = 45000,
  sweepMs = 5000,
  capacity = 200,
} = {}) {
  if (
    !Number.isFinite(ttlMs) ||
    ttlMs <= 0 ||
    !Number.isFinite(sweepMs) ||
    sweepMs <= 0 ||
    !Number.isSafeInteger(capacity) ||
    capacity < 1
  )
    throw new Error('Invalid presence limits');
  /** @type {Map<string, PresenceSession>} */
  const sessions = new Map();
  /** @type {Map<string, Set<(snapshot: PresenceSnapshot) => void>>} */
  const listeners = new Map();
  let closed = false;
  let subscribers = 0;
  const snapshot = (/** @type {string} */ pageId) => ({
    pageId,
    sessions: [...sessions.values()]
      .filter(
        (session) => session.pageId === pageId && session.state !== 'closed'
      )
      .map(({ sessionId, state }) => ({ sessionId, state })),
  });
  const notify = (/** @type {string[]} */ pageIds) => {
    for (const pageId of new Set(pageIds)) {
      for (const callback of listeners.get(pageId) ?? []) {
        try {
          callback(snapshot(pageId));
        } catch {
          // A disconnected subscriber cannot reject another session's heartbeat.
        }
      }
    }
  };
  const sweep = () => {
    const expired = [];
    for (const [id, session] of sessions) {
      if (now() - session.seenAt >= ttlMs) {
        expired.push(session.pageId);
        sessions.delete(id);
      }
    }
    notify(expired);
  };
  const timer = setInterval(sweep, sweepMs);
  timer.unref?.();
  return {
    /** @param {any} input an untrusted request body, validated here */
    heartbeat(input) {
      if (closed) throw new ContentError('工作區狀態服務已關閉。', 503);
      if (
        !input ||
        typeof input !== 'object' ||
        Array.isArray(input) ||
        Object.keys(input).some(
          (key) => !['sessionId', 'pageId', 'state', 'sequence'].includes(key)
        ) ||
        !uuid.test(input.sessionId ?? '') ||
        !pageIdValid(input.pageId) ||
        !states.has(input.state) ||
        !Number.isSafeInteger(input.sequence) ||
        input.sequence < 0
      )
        throw new ContentError('無效的同頁狀態要求。');
      sweep();
      const previous = sessions.get(input.sessionId);
      if (
        previous &&
        (input.sequence < previous.sequence ||
          (input.sequence === previous.sequence &&
            (input.pageId !== previous.pageId ||
              input.state !== previous.state)))
      )
        return { accepted: false };
      if (!previous && sessions.size >= capacity)
        throw new ContentError('同頁狀態連線已達上限。', 429);
      sessions.set(input.sessionId, { ...input, seenAt: now() });
      if (
        !previous ||
        previous.pageId !== input.pageId ||
        previous.state !== input.state
      )
        notify([previous?.pageId, input.pageId].filter(Boolean));
      return { accepted: true };
    },
    /**
     * The chat AI is changing `pageId` during answer `turnId`. Server-side
     * only: browsers cannot claim this state. Refreshed on each write and
     * cleared by `aiDone`, or expires like any other session.
     *
     * @param {string} turnId
     * @param {unknown} pageId
     */
    aiWriting(turnId, pageId) {
      if (closed || !pageIdValid(pageId)) return;
      const key = `ai:${turnId}:${pageId}`;
      const previous = sessions.get(key);
      sessions.set(key, {
        sessionId: `ai:${turnId}`,
        pageId,
        state: 'ai',
        sequence: 0,
        seenAt: now(),
      });
      if (!previous) notify([pageId]);
    },
    /** @param {string} turnId */
    aiDone(turnId) {
      const pages = [];
      for (const [key, session] of sessions)
        if (key.startsWith(`ai:${turnId}:`)) {
          sessions.delete(key);
          pages.push(session.pageId);
        }
      notify(pages);
    },
    /**
     * @param {unknown} pageId
     * @param {(snapshot: PresenceSnapshot) => void} callback
     */
    subscribe(pageId, callback) {
      if (closed) throw new ContentError('工作區狀態服務已關閉。', 503);
      if (!pageIdValid(pageId)) throw new ContentError('無效的筆記 ID。');
      if (subscribers >= capacity)
        throw new ContentError('同頁狀態連線已達上限。', 429);
      sweep();
      if (!listeners.has(pageId)) listeners.set(pageId, new Set());
      // Set just above when missing.
      const group = /** @type {Set<(snapshot: PresenceSnapshot) => void>} */ (
        listeners.get(pageId)
      );
      group.add(callback);
      subscribers++;
      let active = true;
      const unsubscribe = () => {
        if (!active) return;
        active = false;
        subscribers--;
        group.delete(callback);
        if (!group.size) listeners.delete(pageId);
      };
      try {
        callback(snapshot(pageId));
      } catch (error) {
        unsubscribe();
        throw error;
      }
      return unsubscribe;
    },
    close() {
      closed = true;
      clearInterval(timer);
      sessions.clear();
      listeners.clear();
    },
  };
}
