import { type FormEvent, useEffect, useState } from 'react';
import { PreferenceRow } from './PreferencesSettings';
import { errorText, fetchJson } from './request-utils';
import { type CaptureToken, ShortcutTokens } from './ShortcutTokens';

type Status = {
  enabled: boolean;
  signedIn: boolean;
  thisMachine: boolean;
  passkeys: number;
  /** Face ID keys of the iPhone app (it cannot use passkeys). */
  appKeys?: number;
  lockMinutes?: number;
  tokens: CaptureToken[];
};

const toB64 = (buffer: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
const fromB64 = (text: string) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0)
  ).buffer;
// Passkeys need HTTPS on a host name (the DuckDNS address), not an IP address.
// The iPhone app (ios/): passkeys do not work in its web view; its own Face ID does.
const inApp =
  typeof window !== 'undefined' &&
  Boolean(
    (window as { webkit?: { messageHandlers?: { native?: unknown } } }).webkit
      ?.messageHandlers?.native
  );
const passkeysAvailable = () =>
  window.isSecureContext &&
  'PublicKeyCredential' in window &&
  !/^[\d.]+$|^\[/.test(window.location.hostname) &&
  window.location.hostname !== 'localhost';
const post = <T,>(url: string, body: unknown) =>
  fetchJson<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

/** Sets or changes the notes server's password (設定 → 伺服器 → 密碼). */
export function PasswordSettings() {
  const [status, setStatus] = useState<Status>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchJson<Status>('/api/auth/status')
      .then(setStatus)
      .catch((error) => setMessage(errorText(error)));
  }, []);
  if (!status) return <p role="status">{message || '載入中…'}</p>;
  const faceIdDevices = status.passkeys + (status.appKeys ?? 0);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const next = String(fields.get('next') ?? '');
    if (next !== fields.get('confirm'))
      return setMessage('兩次輸入的新密碼不一致');
    setBusy(true);
    setMessage('');
    try {
      await fetchJson('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current: fields.get('current'), next }),
      });
      form.reset();
      setMessage(
        status.enabled
          ? '密碼已變更，其他裝置需要重新登入'
          : '密碼已設定，其他裝置需要登入一次'
      );
      setStatus({ ...status, enabled: true, signedIn: true });
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const addPasskey = async () => {
    setBusy(true);
    setMessage('');
    try {
      const options = await post<{
        challenge: string;
        rpId: string;
        userId: string;
        exclude: string[];
      }>('/api/auth/passkey/options', { purpose: 'register' });
      const credential = (await navigator.credentials.create({
        publicKey: {
          challenge: fromB64(options.challenge),
          rp: { id: options.rpId, name: '筆記' },
          user: {
            id: fromB64(options.userId),
            name: 'notes',
            displayName: '筆記',
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            residentKey: 'required',
            userVerification: 'required',
          },
          excludeCredentials: options.exclude.map((id) => ({
            type: 'public-key',
            id: fromB64(id),
          })),
          attestation: 'none',
          timeout: 60_000,
        },
      })) as PublicKeyCredential | null;
      const response = credential?.response as
        | AuthenticatorAttestationResponse
        | undefined;
      const publicKey = response?.getPublicKey();
      if (!credential || !response || !publicKey)
        throw new Error('此瀏覽器無法加入 Face ID 登入');
      const result = await post<{ passkeys: number }>(
        '/api/auth/passkey/register',
        {
          id: credential.id,
          publicKey: toB64(publicKey),
          algorithm: response.getPublicKeyAlgorithm(),
          clientDataJSON: toB64(response.clientDataJSON),
          authenticatorData: toB64(response.getAuthenticatorData()),
        }
      );
      setStatus({ ...status, passkeys: result.passkeys });
      setMessage('已加入 Face ID 登入；登入頁會出現「使用 Face ID 登入」');
    } catch (error) {
      setMessage(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? '已取消'
          : error instanceof DOMException && error.name === 'InvalidStateError'
            ? '這台裝置已加入 Face ID 登入'
            : errorText(error)
      );
    } finally {
      setBusy(false);
    }
  };
  const removePasskeys = async () => {
    setBusy(true);
    try {
      await post('/api/auth/passkey/remove', {});
      await post('/api/auth/app-key/remove', {});
      setStatus({ ...status, passkeys: 0, appKeys: 0 });
      setMessage(
        '已移除所有 Face ID 登入；裝置鑰匙圈中的通行密鑰可在 iPhone 設定 → 密碼中刪除'
      );
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const setLock = async (minutes: number) => {
    setBusy(true);
    try {
      const result = await post<{ lockMinutes: number }>('/api/auth/lock', {
        minutes,
      });
      setStatus({ ...status, lockMinutes: result.lockMinutes });
      setMessage(
        result.lockMinutes
          ? `其他裝置閒置 ${result.lockMinutes} 分鐘後，需要 Face ID 或密碼才能再打開`
          : '已關閉 App 鎖定'
      );
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    await fetchJson('/api/auth/logout', { method: 'POST' }).catch(() => {});
    window.location.assign('/login');
  };
  return (
    <div className="notes-prefs">
      <p>
        {status.enabled
          ? '已啟用密碼。每台裝置登入一次後會保持登入；變更密碼會登出其他所有裝置。這台伺服器本機不需要登入。忘記密碼時，在伺服器上刪除 workspace/auth.json 並重新啟動伺服器即可重設。'
          : '目前沒有密碼：能連上這台伺服器的裝置都能讀寫所有筆記與理財資料。設定密碼後，其他裝置要先登入一次；這台伺服器本機不需要。'}
      </p>
      <form className="notes-password-form" onSubmit={submit}>
        <input
          type="text"
          name="username"
          autoComplete="username"
          defaultValue="notes"
          hidden
          readOnly
        />
        {status.enabled && (
          <label>
            目前密碼
            <input
              type="password"
              name="current"
              autoComplete="current-password"
              required
            />
          </label>
        )}
        <label>
          新密碼
          <input
            type="password"
            name="next"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
        <label>
          再輸入一次新密碼
          <input
            type="password"
            name="confirm"
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
        <button type="submit" disabled={busy}>
          {status.enabled ? '變更密碼' : '設定密碼'}
        </button>
      </form>
      {status.enabled && passkeysAvailable() && (
        <section className="notes-passkeys" aria-label="Face ID 登入">
          <h2>Face ID 登入</h2>
          <p>
            {faceIdDevices
              ? `已加入 ${faceIdDevices} 個裝置。登入頁可用 Face ID／Touch ID 登入，密碼仍可使用。`
              : '在這台裝置加入後，登入時可用 Face ID／Touch ID 取代輸入密碼。'}
            {inApp && ' iPhone App 用密碼登入一次後會自動加入。'}
          </p>
          {!inApp && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void addPasskey()}
            >
              在此裝置加入 Face ID 登入
            </button>
          )}
          {faceIdDevices > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void removePasskeys()}
            >
              移除所有 Face ID 登入
            </button>
          )}
        </section>
      )}
      {status.enabled && (
        <section className="notes-passkeys" aria-label="App 鎖定">
          <h2>App 鎖定</h2>
          <PreferenceRow
            title="需要 Face ID 解鎖"
            hint="iPhone 等其他裝置閒置後，再打開筆記、帳本或日記要先用 Face ID（或密碼）解鎖；切到背景時畫面會模糊。這台 Mac 不受影響。"
          >
            <input
              type="checkbox"
              role="switch"
              aria-label="需要 Face ID 解鎖"
              checked={Boolean(status.lockMinutes)}
              aria-checked={Boolean(status.lockMinutes)}
              disabled={busy}
              onChange={(event) => void setLock(event.target.checked ? 5 : 0)}
            />
          </PreferenceRow>
          {Boolean(status.lockMinutes) && (
            <PreferenceRow title="鎖定時間">
              <select
                aria-label="鎖定時間"
                value={status.lockMinutes}
                disabled={busy}
                onChange={(event) => void setLock(Number(event.target.value))}
              >
                <option value={1}>閒置 1 分鐘</option>
                <option value={5}>閒置 5 分鐘</option>
                <option value={15}>閒置 15 分鐘</option>
                <option value={30}>閒置 30 分鐘</option>
                <option value={60}>閒置 1 小時</option>
              </select>
            </PreferenceRow>
          )}
        </section>
      )}
      {status.enabled && (
        <ShortcutTokens
          tokens={status.tokens ?? []}
          onChange={(tokens) => setStatus({ ...status, tokens })}
        />
      )}
      {status.enabled && status.signedIn && !status.thisMachine && (
        <button type="button" onClick={() => void signOut()}>
          登出此裝置
        </button>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
