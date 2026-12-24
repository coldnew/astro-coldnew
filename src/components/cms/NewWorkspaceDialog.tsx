import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BUILTIN_BLUEPRINTS,
  type WorkspaceBlueprint,
} from '../../lib/workspace-blueprints';
import {
  summarizeBlueprint,
  validateWorkspaceName,
} from './new-workspace-model';

export function NewWorkspaceDialog({
  isOpen,
  finance = false,
  diary = false,
  existingNames,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  /** 帳本: only finance blueprints, so a new workspace shows up in 帳本. */
  finance?: boolean;
  /** 日記: only diary blueprints. */
  diary?: boolean;
  existingNames: string[];
  onClose: () => void;
  onCreated: (workspaceId: string) => Promise<void> | void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [allBlueprints, setBlueprints] =
    useState<WorkspaceBlueprint[]>(BUILTIN_BLUEPRINTS);
  const own = finance ? 'finance' : diary ? 'diary' : undefined;
  const blueprints = own
    ? allBlueprints.filter((item) => item.features?.includes(own))
    : allBlueprints;
  const start = own ?? 'blank';
  const [selectedId, setSelectedId] = useState<string>(start);
  const [name, setName] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  // Synchronize modal state with isOpen prop
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
        nameInputRef.current?.focus();
      }
      // Every new workspace starts blank (帳本: the finance blueprint) with no name.
      setSelectedId(start);
      // 帳本 and 日記 offer one blueprint: its name is the likely choice.
      setName(
        own
          ? (BUILTIN_BLUEPRINTS.find((item) => item.id === own)?.name ?? '')
          : ''
      );
      setError('');
      setBusy(false);
      // Fetch blueprints from API (falls back to builtin)
      fetch('/api/workspace/blueprints')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.blueprints && Array.isArray(data.blueprints)) {
            setBlueprints(data.blueprints);
          }
        })
        .catch(() => {});
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, start, own]);

  const selectedBlueprint =
    blueprints.find((b) => b.id === selectedId) || blueprints[0];
  const summary = selectedBlueprint
    ? summarizeBlueprint(selectedBlueprint)
    : null;

  const handleSelectBlueprint = (bp: WorkspaceBlueprint) => {
    setSelectedId(bp.id);
    setName(bp.name);
    setError('');
  };

  const handleSubmit = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (busy) return;

    const validation = validateWorkspaceName(name, existingNames);
    if (!validation.valid) {
      setError(validation.error || '無效的工作區名稱');
      nameInputRef.current?.focus();
      return;
    }

    setBusy(true);
    setError('');

    try {
      // 1. Plan blueprint
      const planRes = await fetch('/api/workspace/blueprints/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          blueprintId: selectedId,
          blueprint: selectedBlueprint,
          workspaceName: name.trim(),
        }),
      });

      if (!planRes.ok) {
        const data = await planRes.json().catch(() => ({}));
        throw new Error(data.error || '藍圖規劃失敗');
      }

      const { plan } = await planRes.json();

      // 2. Apply blueprint
      const applyRes = await fetch('/api/workspace/blueprints/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });

      if (!applyRes.ok) {
        const data = await applyRes.json().catch(() => ({}));
        throw new Error(data.error || '工作區建立失敗');
      }

      const { workspace } = await applyRes.json();
      await onCreated(workspace.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="cms-blueprint-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="cms-blueprint-header">
        <h2 id={titleId}>建立新工作區</h2>
        <button
          type="button"
          aria-label="關閉彈窗"
          disabled={busy}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <form onSubmit={handleSubmit} className="cms-blueprint-body">
        <div className="cms-blueprint-section">
          <div className="cms-blueprint-label">
            1. 選擇範本藍圖（Blueprint）
          </div>
          <div
            className="cms-blueprint-grid"
            role="group"
            aria-label="藍圖選擇"
          >
            {blueprints.map((bp) => {
              const isSelected = bp.id === selectedId;
              return (
                <button
                  type="button"
                  key={bp.id}
                  className="cms-blueprint-card"
                  aria-pressed={isSelected}
                  onClick={() => handleSelectBlueprint(bp)}
                  disabled={busy}
                >
                  <div className="cms-blueprint-card-icon">{bp.icon}</div>
                  <strong className="cms-blueprint-card-title">
                    {bp.name}
                  </strong>
                  <span className="cms-blueprint-card-desc">
                    {bp.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="cms-blueprint-section">
          <label htmlFor="ws-name-input" className="cms-blueprint-label">
            2. 設定工作區名稱
          </label>
          <input
            id="ws-name-input"
            ref={nameInputRef}
            type="text"
            className="cms-blueprint-input"
            placeholder="例如：演算法筆記"
            maxLength={80}
            required
            value={name}
            disabled={busy}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
          />
        </div>

        {summary && (
          <div className="cms-blueprint-preview">
            <strong>包含項目預覽：</strong>
            <ul>
              {summary.hasHome && (
                <li>
                  🏠 <strong>自訂首頁</strong>
                  {summary.pages.length > 0 &&
                    `（${summary.pages.map((p) => p.title).join('、')}）`}
                </li>
              )}
              {summary.databases.map((db) => (
                <li key={db.title}>
                  📊 <strong>{db.title}</strong>
                  {db.views.length > 0 && `（檢視：${db.views.join('、')}）`}
                </li>
              ))}
              {summary.templates.map((tpl) => (
                <li key={tpl.title}>
                  📝 <strong>{tpl.title}</strong>
                </li>
              ))}
              {summary.importers.map((imp) => (
                <li key={imp.id}>
                  🚀 <strong>{imp.label}</strong>
                </li>
              ))}
              {summary.databasesCount === 0 &&
                summary.templatesCount === 0 &&
                summary.pagesCount === 0 && (
                  <li>✨ 乾淨的空白筆記結構，無預設資料庫</li>
                )}
            </ul>
          </div>
        )}

        {error && (
          <p role="alert" className="cms-error">
            {error}
          </p>
        )}

        <footer className="cms-blueprint-actions">
          <button
            type="button"
            className="cms-blueprint-cancel-btn"
            disabled={busy}
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="submit"
            className="cms-blueprint-submit-btn"
            disabled={busy || !name.trim()}
          >
            {busy ? '建立中…' : '確認建立工作區'}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body
  );
}
