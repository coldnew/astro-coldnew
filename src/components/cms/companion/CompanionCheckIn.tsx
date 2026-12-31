import { useState } from 'react';
import { nativeApp } from '../offline-photos';

const KEY = 'companion-checkin';
/** One companion checks in each day, at one time, on this device. */
export type CheckIn = { id: string; time: string };

export const savedCheckIn = (): CheckIn | undefined => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
};

/**
 * 每天找你聊天 (COMP20): a daily local notification from this companion; a tap
 * opens her thread and she starts. Only in the App, which can notify.
 */
export function CompanionCheckIn({ id, name }: { id: string; name: string }) {
  const [saved, setSaved] = useState(savedCheckIn);
  const [problem, setProblem] = useState('');
  const app = nativeApp();
  if (!app) return null;
  const mine = saved?.id === id;
  const apply = async (next?: CheckIn) => {
    setProblem('');
    try {
      const [hour, minute] = (next?.time ?? '0:0').split(':').map(Number);
      const scheduled = await app.postMessage({
        type: 'checkIn',
        enabled: Boolean(next),
        title: name,
        body: '今天過得怎麼樣？來跟我說說吧。',
        path: `/companion?checkin=${encodeURIComponent(id)}`,
        hour,
        minute,
      });
      if (next && !scheduled) {
        setProblem('沒有通知權限：到 iPhone 的「設定」› App › 通知打開');
        return;
      }
      if (next) localStorage.setItem(KEY, JSON.stringify(next));
      else localStorage.removeItem(KEY);
      setSaved(next);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    }
  };
  return (
    <>
      <h2 className="companion-group-title">每天找你聊天</h2>
      <div className="companion-checkin">
        <label>
          <input
            type="checkbox"
            checked={mine}
            onChange={(event) =>
              void apply(
                event.target.checked
                  ? { id, time: saved?.time ?? '21:00' }
                  : undefined
              )
            }
          />
          {name}每天傳通知問你今天過得如何
        </label>
        {mine && (
          <input
            type="time"
            aria-label="通知時間"
            value={saved.time}
            onChange={(event) =>
              event.target.value && void apply({ id, time: event.target.value })
            }
          />
        )}
      </div>
      {saved && !mine && (
        <p className="companion-hint">
          目前是其他伴侶在找你；打開這裡會換成{name}。
        </p>
      )}
      {problem && (
        <p className="companion-hint" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
