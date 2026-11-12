import { useEffect, useRef, useState } from 'react';
import {
  WORKSPACE_FEATURES,
  type WorkspaceFeature,
  workspaceFeatures,
} from '../../lib/workspace-features';
import { aiRequest } from './ServerSettings';

type WorkspaceRecord = {
  id: string;
  name: string;
  features?: string[];
};

/**
 * A workspace's own settings. 功能 turns feature packs on or off: their
 * / commands and menu actions appear only here. More pages (templates,
 * home) can join the nav as workspaces become more customizable.
 */
export function WorkspaceSettings({
  workspace,
  onSaved,
  onClose,
}: {
  workspace: WorkspaceRecord;
  onSaved: (workspace: WorkspaceRecord) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [features, setFeatures] = useState<WorkspaceFeature[]>(() =>
    workspaceFeatures(workspace.features)
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const toggle = async (id: WorkspaceFeature, on: boolean) => {
    const previous = features;
    const next = workspaceFeatures(
      on ? [...features, id] : features.filter((item) => item !== id)
    );
    // The switch shows the choice at once; a failed save puts it back.
    setFeatures(next);
    setBusy(true);
    setMessage('');
    try {
      const result = await aiRequest<{ workspace: WorkspaceRecord }>(
        'workspaces/settings',
        { id: workspace.id, features: next }
      );
      onSaved(result.workspace);
      setMessage('設定已儲存');
    } catch (error) {
      setFeatures(previous);
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="notes-settings-dialog"
      aria-labelledby="workspace-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="notes-settings-layout">
        <nav aria-label="工作區設定分類">
          <strong>{workspace.name}</strong>
          <button
            type="button"
            className="notes-settings-tab"
            aria-current="page"
          >
            功能
          </button>
          <small>只套用到這個工作區</small>
        </nav>
        <section className="notes-settings-content">
          <header>
            <h1 id="workspace-settings-title">功能</h1>
            <button
              type="button"
              aria-label="關閉工作區設定"
              disabled={busy}
              onClick={onClose}
            >
              ✕
            </button>
          </header>
          <p>
            開啟後，這些功能的「/」指令與選單動作會出現在這個工作區。關閉只會隱藏指令，已經寫在筆記裡的區塊照常顯示與編輯。
          </p>
          <fieldset disabled={busy} className="notes-card-cache">
            {WORKSPACE_FEATURES.map((feature) => (
              <label key={feature.id} className="notes-setting-toggle">
                <input
                  type="checkbox"
                  checked={features.includes(feature.id)}
                  onChange={(event) =>
                    void toggle(feature.id, event.target.checked)
                  }
                />
                <span>
                  {feature.label}
                  <small className="notes-workspace-feature-hint">
                    {feature.description}
                  </small>
                </span>
              </label>
            ))}
          </fieldset>
          <p role="status">{message}</p>
        </section>
      </div>
    </dialog>
  );
}
