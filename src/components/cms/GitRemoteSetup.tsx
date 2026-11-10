import { useState } from 'react';
import { requestRemote } from './GitRemoteControls';

type Preview = {
  root: string;
  token: string;
  name?: string;
  url?: string;
  ref?: string;
  current?: string;
  target?: string;
};

export function GitRemoteSetup({ onChanged }: { onChanged: () => void }) {
  return (
    <details className="cms-git-fetch">
      <summary>遠端與上游設定</summary>
      <SetupForm kind="setup" onChanged={onChanged} />
      <SetupForm kind="upstream" onChanged={onChanged} />
    </details>
  );
}

function SetupForm({
  kind,
  onChanged,
}: {
  kind: 'setup' | 'upstream';
  onChanged: () => void;
}) {
  const setup = kind === 'setup';
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const input = setup
    ? { name: name.trim(), url: target.trim() }
    : { remote: name.trim(), branch: target.trim() };
  const run = async () => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (preview) {
        await requestRemote(kind, { ...input, token: preview.token });
        setPreview(undefined);
        setMessage(setup ? '已登記遠端。' : '已設定上游。');
        onChanged();
      } else {
        setPreview(await requestRemote<Preview>(`${kind}-preview`, input));
      }
    } catch (reason) {
      setPreview(undefined);
      setError(reason instanceof Error ? reason.message : '無法核對設定結果。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="cms-git-fetch-record"
      aria-label={setup ? '登記遠端' : '設定上游'}
    >
      <h4>{setup ? '登記遠端' : '設定上游'}</h4>
      <p>
        {setup
          ? '輸入遠端位置，登入資訊請使用 Git 憑證管理。'
          : '先取得指定遠端分支，再將它設定為目前分支的上游。'}
      </p>
      <div className="cms-git-remote-fields">
        <label>
          遠端名稱
          <input
            value={name}
            disabled={busy || Boolean(preview)}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          {setup ? '遠端位置' : '遠端分支'}
          <input
            value={target}
            disabled={busy || Boolean(preview)}
            onChange={(event) => setTarget(event.target.value)}
          />
        </label>
      </div>
      {preview && (
        <div>
          <p>
            Repository：<code>{preview.root}</code>
          </p>
          {setup ? (
            <p>
              <code>{preview.name}</code> · <code>{preview.url}</code>
            </p>
          ) : (
            <p>
              <code>{preview.ref}</code> ·{' '}
              <code>{preview.current || '尚無上游'}</code> →{' '}
              <code>{preview.target}</code>
            </p>
          )}
        </div>
      )}
      <div className="cms-git-fetch-actions">
        <button
          type="button"
          disabled={busy || !name.trim() || !target.trim()}
          onClick={() => void run()}
        >
          {preview
            ? setup
              ? '確認登記遠端'
              : '確認設定上游'
            : setup
              ? '預覽登記遠端'
              : '預覽設定上游'}
        </button>
        {preview && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setPreview(undefined)}
          >
            取消預覽
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
