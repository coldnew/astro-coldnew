import { useEffect, useState } from 'react';
import type { AiPublicSettings } from './ai-status';
import { aiRequest } from './ServerSettings';

type CacheInfo = { count: number; bytes: number };
export type ArchifyStatus = {
  found: boolean;
  path?: string;
  version?: string;
  source?: 'setting' | 'auto';
};

const megabytes = (bytes: number) =>
  `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`;

/**
 * Which Git repositories the AI may read and where archify is (AI13).
 * Saved with the rest of the AI settings; the clone cache clears at once.
 */
export function RepoAiSettings({
  settings,
  update,
}: {
  settings: AiPublicSettings;
  update: (patch: Partial<AiPublicSettings>) => void;
}) {
  const [cache, setCache] = useState<CacheInfo>();
  const [archify, setArchify] = useState<ArchifyStatus>();
  const [note, setNote] = useState('');
  const [folders, setFolders] = useState(() =>
    (settings.repoFolders ?? []).join('\n')
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-check when the saved path changes.
  useEffect(() => {
    const abort = new AbortController();
    aiRequest<CacheInfo>('ai/repo-cache', undefined, abort.signal)
      .then(setCache)
      .catch(() => {});
    aiRequest<ArchifyStatus>('ai/archify', undefined, abort.signal)
      .then(setArchify)
      .catch(() => setArchify(undefined));
    return () => abort.abort();
  }, [settings.revision]);
  return (
    <details className="notes-settings-advanced">
      <summary>Git repository 與 archify 圖表</summary>
      <div className="notes-settings-advanced-body">
        <label>
          允許讀取的資料夾（一行一個）
          <textarea
            rows={3}
            aria-label="允許讀取的 repository 資料夾"
            value={folders}
            placeholder="~/Workspace"
            onChange={(event) => {
              setFolders(event.target.value);
              update({
                repoFolders: event.target.value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean),
              });
            }}
          />
          <small>
            AI 只能讀取這些資料夾內 Git repository
            已提交的內容，不會執行其中的程式碼。
          </small>
        </label>
        <label className="notes-setting-toggle">
          <input
            type="checkbox"
            checked={settings.repoRemote !== false}
            onChange={(event) => update({ repoRemote: event.target.checked })}
          />
          允許下載遠端 https Git repository（淺層複製到工作區快取）
        </label>
        <div className="notes-repo-cache">
          <span>
            {cache
              ? `快取：${cache.count} 個 repository，${megabytes(cache.bytes)}`
              : '快取：讀取中…'}
          </span>
          <button
            type="button"
            disabled={!cache?.count}
            onClick={async () => {
              try {
                setCache(await aiRequest<CacheInfo>('ai/repo-cache/clear', {}));
                setNote('已清除 repository 快取');
              } catch (error) {
                setNote(error instanceof Error ? error.message : String(error));
              }
            }}
          >
            清除快取
          </button>
        </div>
        <label>
          archify 位置（選填）
          <input
            aria-label="archify 位置"
            value={settings.archifyPath ?? ''}
            placeholder="自動偵測 ~/.claude/skills/archify 或 ~/.agents/skills/archify"
            onChange={(event) => update({ archifyPath: event.target.value })}
          />
          <small data-testid="archify-status">
            {archify === undefined
              ? '檢查 archify 中…'
              : archify.found
                ? `已找到 archify ${archify.version ?? ''}：${archify.path}`
                : '找不到 archify：AI 會改用 Mermaid 區塊畫圖。'}
          </small>
        </label>
        {note && <small role="status">{note}</small>}
      </div>
    </details>
  );
}
