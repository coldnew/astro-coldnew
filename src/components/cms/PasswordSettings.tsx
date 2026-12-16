import { type FormEvent, useEffect, useState } from 'react';
import { errorText, fetchJson } from './request-utils';

type Status = { enabled: boolean; signedIn: boolean; thisMachine: boolean };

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
      {status.enabled && status.signedIn && !status.thisMachine && (
        <button type="button" onClick={() => void signOut()}>
          登出此裝置
        </button>
      )}
      <p role="status">{message}</p>
    </div>
  );
}
