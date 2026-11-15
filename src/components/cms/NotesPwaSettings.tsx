import { useEffect, useRef, useState } from 'react';
import {
  isNotesRegistration,
  type NotesPwaReadiness,
  notesPwaReadiness,
} from './pwa-readiness';
import '../../styles/notes-pwa.css';

const descriptions: Record<NotesPwaReadiness, string> = {
  insecure:
    '此連線尚未啟用離線啟動提示。遠端裝置需要受信任的 HTTPS；目前仍可線上編輯與加入主畫面。',
  unsupported: '此瀏覽器不支援離線啟動提示，仍可線上編輯。',
  missing: '離線啟動提示尚未就緒，請保持連線並稍後重新檢查。',
  installing: '正在準備介面，請保持連線。編輯中的視窗不會重新載入。',
  ready: '離線啟動已啟用。可閱讀明確下載的離線副本；未下載的筆記仍需連線。',
  waiting:
    '新版介面已準備好。請先確認儲存完成，再關閉所有工作區視窗並重新開啟。',
  unavailable:
    '無法確認離線啟動狀態。請檢查連線與瀏覽器儲存空間後重試；線上編輯仍可使用。',
};
export function NotesPwaSettings() {
  const [state, setState] = useState<NotesPwaReadiness>('missing');
  const [standalone, setStandalone] = useState(false);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = useRef<(update: boolean) => Promise<void>>(async () => {});
  useEffect(() => {
    let active = true;
    let running = false;
    let registration: ServiceWorkerRegistration | undefined;
    const workers = new Map<ServiceWorker, () => void>();
    const secure = window.isSecureContext;
    const supported = 'serviceWorker' in navigator;
    const mode = matchMedia('(display-mode: standalone)');
    const updateMode = () =>
      setStandalone(
        mode.matches ||
          Boolean(
            (navigator as Navigator & { standalone?: boolean }).standalone
          )
      );
    const inspect = () => {
      if (!active) return;
      setState(
        notesPwaReadiness(secure, supported, registration, location.origin)
      );
      for (const worker of [
        registration?.active,
        registration?.waiting,
        registration?.installing,
      ]) {
        if (!worker || workers.has(worker)) continue;
        workers.set(worker, inspect);
        worker.addEventListener('statechange', inspect);
      }
    };
    const read = async (update: boolean) => {
      if (!active || running) return;
      running = true;
      setChecking(true);
      setMessage('');
      try {
        const found =
          secure && supported
            ? await navigator.serviceWorker.getRegistration('/app')
            : undefined;
        if (!active) return;
        registration?.removeEventListener('updatefound', inspect);
        registration = isNotesRegistration(found, location.origin)
          ? found
          : undefined;
        registration?.addEventListener('updatefound', inspect);
        if (update && registration) {
          await registration.update();
          if (active)
            setMessage('已檢查更新。若有新版，會先準備完成並等待舊視窗關閉。');
        }
        inspect();
      } catch {
        if (active) setState('unavailable');
      } finally {
        running = false;
        if (active) setChecking(false);
      }
    };
    refresh.current = read;
    updateMode();
    mode.addEventListener('change', updateMode);
    void read(false);
    return () => {
      active = false;
      refresh.current = async () => {};
      mode.removeEventListener('change', updateMode);
      registration?.removeEventListener('updatefound', inspect);
      for (const [worker, callback] of workers)
        worker.removeEventListener('statechange', callback);
    };
  }, []);
  return (
    <section className="notes-pwa-settings" aria-label="主畫面與離線啟動">
      <p>這些狀態只適用於此裝置、此瀏覽器及目前網址。</p>
      <dl>
        <dt>目前網址</dt>
        <dd>{location.origin}</dd>
        <dt>開啟方式</dt>
        <dd>{standalone ? '獨立 App 視窗' : '瀏覽器分頁'}</dd>
        <dt>離線啟動</dt>
        <dd role="status" data-pwa-state={state}>
          {descriptions[state]}
        </dd>
      </dl>
      <button
        type="button"
        disabled={checking || state === 'insecure' || state === 'unsupported'}
        onClick={() => void refresh.current(true)}
      >
        {checking ? '檢查中…' : '檢查介面更新'}
      </button>
      {message && <p role="status">{message}</p>}
      <p>
        <a href="/notes-offline.html">閱讀與管理此裝置的離線筆記</a>
      </p>
      <h2>加入主畫面</h2>
      {standalone ? (
        <p>目前已從獨立 App 視窗開啟，可繼續使用原有主畫面入口。</p>
      ) : (
        <>
          <p>
            iPhone／iPad：在 Safari
            開啟目前網址，點「分享」→「加入主畫面」→「加入」。若有「以網頁 App
            開啟」選項，請啟用。
          </p>
          <p>
            其他瀏覽器：在瀏覽器選單尋找「安裝應用程式」或「加入主畫面」；是否提供由瀏覽器決定。
          </p>
        </>
      )}
      <p>
        加入主畫面不代表筆記已下載。請在筆記的頁面設定選擇「供此裝置離線使用」。閱讀副本唯讀；可另建離線
        MDX 草稿，連線核對後同步。本機草稿也不是備份。
      </p>
      <p>
        切換 HTTP／HTTPS
        或網址前，先確認原視窗的儲存與本機草稿。不同網址的裝置資料不會自動搬移。
      </p>
    </section>
  );
}
