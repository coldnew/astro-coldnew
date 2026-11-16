import {
  AlertCircle,
  Check,
  FileArchive,
  Layers,
  Table,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type NotionPlan = {
  valid: boolean;
  summary: {
    totalPages: number;
    totalDatabases: number;
    totalDatabaseRows: number;
    totalAttachments: number;
  };
  databases: Array<{
    title: string;
    rowsCount: number;
    properties: Array<{ name: string; type: string }>;
  }>;
  pages: Array<{
    title: string;
    path: string;
  }>;
  attachments: Array<{
    name: string;
    size: number;
  }>;
  warnings: string[];
};

type NotionImportResult = {
  success: boolean;
  createdPagesCount: number;
  importedDatabasesCount: number;
  importedAttachmentsCount: number;
};

export function NotionImportDialog({
  isOpen,
  workspaceId: _workspaceId,
  onClose,
  onImported,
}: {
  isOpen: boolean;
  workspaceId: string;
  onClose: () => void;
  onImported: (result: NotionImportResult) => Promise<void> | void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [file, setFile] = useState<File | null>(null);
  const [zipBase64, setZipBase64] = useState<string>('');
  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [plan, setPlan] = useState<NotionPlan | null>(null);
  const [result, setResult] = useState<NotionImportResult | null>(null);
  const [error, setError] = useState('');

  // Reset dialog state on open/close
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setFile(null);
      setZipBase64('');
      setAnalyzing(false);
      setImporting(false);
      setPlan(null);
      setResult(null);
      setError('');
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (!selected.name.toLowerCase().endsWith('.zip')) {
      setError('請選取 .zip 格式的 Notion 匯出檔');
      return;
    }

    setFile(selected);
    setError('');
    setAnalyzing(true);
    setPlan(null);
    setResult(null);

    try {
      const buffer = await selected.arrayBuffer();
      // Convert ArrayBuffer to base64
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const b64 = btoa(binary);
      setZipBase64(b64);

      // Call plan endpoint
      const response = await fetch('/api/workspace/notion/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipBase64: b64 }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || `分析失敗 (${response.status})`);
      }

      const data = await response.json();
      setPlan(data.plan);
    } catch (err) {
      setError(err instanceof Error ? err.message : '分析 ZIP 檔案時發生錯誤');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApply = async () => {
    if (!zipBase64 || !plan) return;

    setImporting(true);
    setError('');

    try {
      const response = await fetch('/api/workspace/notion/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          zipBase64,
          options: { workspaceId: _workspaceId },
        }),
      });

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || `匯入失敗 (${response.status})`);
      }

      const data = await response.json();
      setResult(data.result);
      if (onImported) {
        await onImported(data.result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '套用匯入時發生錯誤');
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  const content = (
    <dialog
      ref={dialogRef}
      className="cms-blueprint-dialog cms-notion-import-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!analyzing && !importing) onClose();
      }}
    >
      <div className="cms-blueprint-header">
        <h2 id={titleId} className="cms-blueprint-title">
          <FileArchive size={20} aria-hidden="true" />
          匯入 Notion 匯出檔 (.zip)
        </h2>
        <button
          type="button"
          className="cms-blueprint-close-btn"
          aria-label="關閉"
          onClick={onClose}
          disabled={analyzing || importing}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="cms-blueprint-form">
        {error && (
          <div className="cms-blueprint-error" role="alert">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!plan && !result && (
          <div className="cms-blueprint-field">
            <label className="cms-blueprint-label" htmlFor="notion-zip-file">
              選擇 Notion 匯出之 .zip 檔案
            </label>
            <input
              ref={fileInputRef}
              id="notion-zip-file"
              type="file"
              accept=".zip"
              className="cms-blueprint-input"
              onChange={handleFileChange}
              disabled={analyzing}
            />
            <p className="cms-blueprint-hint" style={{ marginTop: '0.5rem' }}>
              💡 在 Notion 點選「⋯」→「Export」，格式選擇「Markdown &
              CSV」，並勾選「Include subpages」。所有匯入的頁面與資料庫將
              <strong>強制設為私人（published: false）</strong>。
            </p>
            {file && (
              <p
                style={{
                  margin: '0.25rem 0',
                  fontSize: '0.85rem',
                  color: 'var(--cms-text-secondary)',
                }}
              >
                已選取：<code>{file.name}</code> (
                {(file.size / 1024).toFixed(1)} KB)
              </p>
            )}
            {analyzing && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  marginTop: '1rem',
                  color: 'var(--cms-text-secondary)',
                }}
              >
                <div className="cms-spinner" aria-hidden="true" />
                <span>正在分析 ZIP 檔案內容與結構…</span>
              </div>
            )}
          </div>
        )}

        {plan && !result && (
          <div className="cms-notion-plan-view">
            <div
              style={{
                display: 'flex',
                gap: '0.75rem',
                flexWrap: 'wrap',
                marginBottom: '1rem',
              }}
            >
              <div className="cms-bp-stat-pill">
                <Layers size={14} aria-hidden="true" />
                <span>{plan.summary.totalPages} 篇獨立頁面</span>
              </div>
              <div className="cms-bp-stat-pill">
                <Table size={14} aria-hidden="true" />
                <span>
                  {plan.summary.totalDatabases} 個資料庫（共{' '}
                  {plan.summary.totalDatabaseRows} 列）
                </span>
              </div>
              <div className="cms-bp-stat-pill">
                <FileArchive size={14} aria-hidden="true" />
                <span>{plan.summary.totalAttachments} 個附件檔案</span>
              </div>
            </div>

            <div className="cms-blueprint-preview">
              {plan.databases.length > 0 && (
                <div style={{ marginBottom: '0.75rem' }}>
                  <strong>資料庫清單：</strong>
                  <ul style={{ margin: '0.25rem 0', paddingLeft: '1.25rem' }}>
                    {plan.databases.map((db) => (
                      <li key={db.title}>
                        <strong>{db.title}</strong> — {db.rowsCount} 列
                        {db.properties.length > 0 && (
                          <span
                            style={{
                              color: 'var(--cms-text-secondary)',
                              fontSize: '0.85em',
                            }}
                          >
                            {' '}
                            (
                            {db.properties
                              .map((p) => `${p.name} [${p.type}]`)
                              .join(', ')}
                            )
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {plan.pages.length > 0 && (
                <div>
                  <strong>頁面清單：</strong>
                  <ul
                    style={{
                      margin: '0.25rem 0',
                      paddingLeft: '1.25rem',
                      maxHeight: '160px',
                      overflowY: 'auto',
                    }}
                  >
                    {plan.pages.map((p) => (
                      <li key={p.path}>{p.title}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div
              className="cms-blueprint-actions"
              style={{ marginTop: '1.25rem' }}
            >
              <button
                type="button"
                className="cms-blueprint-cancel-btn"
                onClick={() => {
                  setPlan(null);
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
                disabled={importing}
              >
                重新選擇檔案
              </button>
              <button
                type="button"
                className="cms-blueprint-submit-btn"
                onClick={handleApply}
                disabled={importing}
              >
                {importing ? '正在匯入頁面與資料庫…' : '確認匯入工作區'}
              </button>
            </div>
          </div>
        )}

        {result && (
          <div
            className="cms-export-success-panel"
            role="region"
            aria-label="匯入結果"
          >
            <div className="cms-export-success-header">
              <Check
                size={18}
                aria-hidden="true"
                style={{ color: 'var(--cms-success)' }}
              />
              <strong>Notion 內容匯入成功！</strong>
            </div>
            <p
              style={{
                margin: '0.5rem 0',
                fontSize: '0.9rem',
                color: 'var(--cms-text-secondary)',
              }}
            >
              已成功建立 {result.createdPagesCount} 篇頁面（包含{' '}
              {result.importedDatabasesCount} 個資料庫）與匯入{' '}
              {result.importedAttachmentsCount}{' '}
              個附件。所有內容皆已安全存放於本機工作區並強制維持私人。
            </p>
            <div
              className="cms-blueprint-actions"
              style={{ marginTop: '1rem' }}
            >
              <button
                type="button"
                className="cms-blueprint-submit-btn"
                onClick={onClose}
              >
                完成
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );

  return typeof document !== 'undefined'
    ? createPortal(content, document.body)
    : content;
}
