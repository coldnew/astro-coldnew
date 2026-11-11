import { AlertCircle, Check, Copy, Download, Package, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkspaceBlueprint } from '../../lib/workspace-blueprints';

export function ExportBlueprintDialog({
  isOpen,
  workspaceId,
  workspaceName,
  onClose,
}: {
  isOpen: boolean;
  workspaceId: string;
  workspaceName: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [blueprintId, setBlueprintId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('📦');
  const [exported, setExported] = useState<WorkspaceBlueprint | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  // Initialize form defaults when opened
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      const slug =
        workspaceName
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, '-')
          .replace(/^-+|-+$/g, '') || 'custom-blueprint';

      setBlueprintId(slug);
      setName(`${workspaceName} 結構藍圖`);
      setDescription(`從「${workspaceName}」匯出的結構層、資料庫與列範本。`);
      setIcon('📦');
      setExported(null);
      setError('');
      setBusy(false);
      setCopied(false);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, workspaceName]);

  const handleExport = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!workspaceId) return;

    setBusy(true);
    setError('');

    try {
      const response = await fetch('/api/workspace/blueprints/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          blueprintId: blueprintId.trim() || undefined,
          name: name.trim() || undefined,
          description: description.trim() || undefined,
          icon: icon.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.message || `匯出失敗 (${response.status})`);
      }

      const data = await response.json();
      if (!data.blueprint) {
        throw new Error('伺服器未回傳藍圖資料');
      }

      setExported(data.blueprint);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!exported) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(exported, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('無法複製到剪貼簿');
    }
  };

  const handleDownload = () => {
    if (!exported) return;
    try {
      const blob = new Blob([JSON.stringify(exported, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${exported.id || 'workspace-blueprint'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      setError('下載藍圖檔案失敗');
    }
  };

  if (!isOpen) return null;

  const content = (
    <dialog
      ref={dialogRef}
      className="cms-blueprint-dialog cms-export-blueprint-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="cms-blueprint-header">
        <h2 id={titleId}>
          <Package size={18} aria-hidden="true" style={{ marginRight: 6 }} />
          匯出現有工作區為藍圖
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉"
          title="關閉 (Esc)"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleExport} className="cms-blueprint-body">
        {error && (
          <div className="cms-leetcode-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="cms-blueprint-field">
          <label className="cms-blueprint-label" htmlFor="export-ws-name">
            來源工作區
          </label>
          <input
            id="export-ws-name"
            className="cms-blueprint-input"
            value={workspaceName}
            disabled
          />
        </div>

        <div className="cms-blueprint-field">
          <label className="cms-blueprint-label" htmlFor="export-bp-name">
            藍圖名稱
          </label>
          <input
            id="export-bp-name"
            className="cms-blueprint-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="例如：演算法刷題模板"
          />
        </div>

        <div className="cms-blueprint-options-row">
          <div className="cms-blueprint-field" style={{ flex: 1 }}>
            <label className="cms-blueprint-label" htmlFor="export-bp-id">
              藍圖代稱 (ID)
            </label>
            <input
              id="export-bp-id"
              className="cms-blueprint-input"
              value={blueprintId}
              onChange={(e) => setBlueprintId(e.target.value)}
              required
              placeholder="my-blueprint"
            />
          </div>
          <div className="cms-blueprint-field" style={{ width: 80 }}>
            <label className="cms-blueprint-label" htmlFor="export-bp-icon">
              圖示
            </label>
            <input
              id="export-bp-icon"
              className="cms-blueprint-input"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              style={{ textAlign: 'center' }}
            />
          </div>
        </div>

        <div className="cms-blueprint-field">
          <label className="cms-blueprint-label" htmlFor="export-bp-desc">
            藍圖說明
          </label>
          <input
            id="export-bp-desc"
            className="cms-blueprint-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="描述此藍圖適合的用途..."
          />
        </div>

        {!exported && (
          <div className="cms-blueprint-actions">
            <button
              type="button"
              className="cms-blueprint-cancel-btn"
              onClick={onClose}
              disabled={busy}
            >
              取消
            </button>
            <button
              type="submit"
              className="cms-blueprint-submit-btn"
              disabled={busy || !name.trim() || !blueprintId.trim()}
            >
              {busy ? '正在分析結構與匯出…' : '開始匯出藍圖'}
            </button>
          </div>
        )}

        {exported && (
          <div
            className="cms-export-success-panel"
            role="region"
            aria-label="匯出結果"
          >
            <div className="cms-export-success-header">
              <Check
                size={16}
                aria-hidden="true"
                style={{ color: 'var(--cms-success)' }}
              />
              <strong>藍圖結構匯出成功！</strong>
            </div>

            <div className="cms-blueprint-preview">
              <div>
                <strong>藍圖內容清單：</strong>
              </div>
              <ul>
                <li>
                  自訂首頁：
                  {exported.home
                    ? `模式 (${exported.home.mode})`
                    : '預設儀表板'}
                </li>
                <li>
                  包含資料庫：{exported.databases?.length || 0} 個
                  {exported.databases && exported.databases.length > 0 && (
                    <span>
                      {' '}
                      ({exported.databases.map((db) => db.title).join(', ')})
                    </span>
                  )}
                </li>
                <li>
                  包含列範本：{exported.templates?.length || 0} 個
                  {exported.templates && exported.templates.length > 0 && (
                    <span>
                      {' '}
                      ({exported.templates.map((tpl) => tpl.title).join(', ')})
                    </span>
                  )}
                </li>
                <li>自訂頁面：{exported.pages?.length || 0} 個</li>
              </ul>
              <div
                style={{
                  marginTop: 6,
                  color: 'var(--cms-text-muted)',
                  fontSize: 12,
                }}
              >
                ✓ 所有具體 ID 已自動抽象為可重用符號鍵（$key:...）
                <br />✓ 所有私人筆記與資料庫列已自動排除，僅保留結構與範本
              </div>
            </div>

            <div className="cms-export-actions-row">
              <button
                type="button"
                className="cms-export-action-btn"
                onClick={handleCopy}
              >
                {copied ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                {copied ? '已複製 JSON' : '複製藍圖 JSON'}
              </button>
              <button
                type="button"
                className="cms-export-action-btn primary"
                onClick={handleDownload}
              >
                <Download size={14} aria-hidden="true" />
                下載藍圖檔案 (.json)
              </button>
              <button
                type="button"
                className="cms-blueprint-cancel-btn"
                onClick={onClose}
                style={{ marginLeft: 'auto' }}
              >
                完成
              </button>
            </div>
          </div>
        )}
      </form>
    </dialog>
  );

  return typeof document !== 'undefined'
    ? createPortal(content, document.body)
    : content;
}
