import { useEffect, useState } from 'react';
import { errorText, fetchJson } from './request-utils';

export type CaptureToken = { id: string; name: string; createdAt: string };

/**
 * Tokens for an iOS Shortcut that adds to 快速記錄 (share sheet, Siri, the
 * Action button). A token can do nothing else; it is shown once.
 */
export function ShortcutTokens({
  tokens,
  onChange,
}: {
  tokens: CaptureToken[];
  onChange: (tokens: CaptureToken[]) => void;
}) {
  const [workspaces, setWorkspaces] = useState<{ id: string; name: string }[]>(
    []
  );
  const [workspaceId, setWorkspaceId] = useState('');
  const [made, setMade] = useState<{ token: string; name: string }>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetchJson<{ workspaces: { id: string; name: string }[] }>(
      '/api/workspace/workspaces'
    )
      .then(({ workspaces }) => {
        setWorkspaces(workspaces);
        setWorkspaceId((current) => current || workspaces[0]?.id || '');
      })
      .catch(() => {});
  }, []);
  const create = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await fetchJson<{
        token: string;
        id: string;
        name: string;
      }>('/api/auth/token/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'iOS 捷徑' }),
      });
      setMade(result);
      onChange([
        ...tokens,
        {
          id: result.id,
          name: result.name,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    setBusy(true);
    try {
      await fetchJson('/api/auth/token/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      onChange(tokens.filter((token) => token.id !== id));
      setMessage('已撤銷，使用它的捷徑將無法再加入');
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const copy = (text: string) =>
    navigator.clipboard
      ?.writeText(text)
      .then(() => setMessage('已複製'))
      .catch(() => setMessage('無法複製，請長按選取'));
  const url = `${window.location.origin}/api/workspace/inbox`;
  const fileUrl = `${url}/file?workspaceId=${encodeURIComponent(workspaceId)}`;
  return (
    <section className="notes-shortcut-tokens" aria-label="捷徑權杖">
      <h2>iOS 捷徑：快速記錄</h2>
      <p>
        建立權杖後，在「捷徑」App 用「取得 URL
        的內容」把文字送到快速記錄，可從分享選單、Siri
        或動作按鈕使用。權杖只能加入快速記錄，無法讀取筆記或理財資料。
      </p>
      {workspaces.length > 1 && (
        <label>
          加入到
          <select
            value={workspaceId}
            onChange={(event) => setWorkspaceId(event.target.value)}
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <button type="button" disabled={busy} onClick={() => void create()}>
        建立捷徑權杖
      </button>
      {made && (
        <div className="notes-shortcut-setup">
          <p>
            <strong>只會顯示這一次</strong>，請現在設定捷徑：
          </p>
          <ol>
            <li>
              網址：<code>{url}</code>{' '}
              <button type="button" onClick={() => void copy(url)}>
                複製
              </button>
            </li>
            <li>方法：POST；要求內文：JSON</li>
            <li>
              標頭 <code>Authorization</code>：<code>Bearer {made.token}</code>{' '}
              <button
                type="button"
                onClick={() => void copy(`Bearer ${made.token}`)}
              >
                複製
              </button>
            </li>
            <li>
              JSON 欄位：<code>workspaceId</code> = <code>{workspaceId}</code>，
              <code>text</code> = 捷徑輸入（或「要求輸入」）
            </li>
          </ol>
          <p>
            <strong>照片與檔案</strong>
            ：另建一個捷徑（接受分享的影像與檔案），用同樣的標頭：
          </p>
          <ol>
            <li>
              網址：<code>{fileUrl}</code>{' '}
              <button type="button" onClick={() => void copy(fileUrl)}>
                複製
              </button>
            </li>
            <li>方法：POST；要求內文：檔案，選捷徑輸入</li>
            <li>
              照片先加「轉換影像」為 JPEG（iPhone 預設的 HEIC 不支援）；單檔 50
              MB 以內
            </li>
            <li>
              要附註文字時，在網址後加 <code>&amp;text=</code> 與文字
            </li>
          </ol>
        </div>
      )}
      {tokens.length > 0 && (
        <ul>
          {tokens.map((token) => (
            <li key={token.id}>
              {token.name}（建立於{' '}
              {new Date(token.createdAt).toLocaleDateString('zh-TW')}）
              <button
                type="button"
                disabled={busy}
                onClick={() => void revoke(token.id)}
              >
                撤銷
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
