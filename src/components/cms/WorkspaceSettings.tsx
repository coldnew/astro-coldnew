import { useEffect, useRef, useState } from 'react';
import {
  effectivePageDefaults,
  type NotePreferences,
  PAGE_FONTS,
  type PageDefaults,
  SIDEBAR_SECTIONS,
  type SidebarSection,
} from '../../lib/note-preferences';
import {
  isPrivateWorkspace,
  WORKSPACE_FEATURES,
  type WorkspaceFeature,
  workspaceFeatures,
} from '../../lib/workspace-features';
import { PreferenceRow } from './PreferencesSettings';
import { aiRequest } from './ServerSettings';
import '../../styles/cms-settings.css';

export type WorkspaceRecord = {
  id: string;
  name: string;
  features?: string[];
  publication?: string | null;
  private?: boolean;
  pageDefaults?: Partial<PageDefaults>;
  sidebarHidden?: SidebarSection[];
  /** This workspace's AI model and instructions (after the server's). */
  ai?: { model?: string; instructions?: string };
};

/**
 * Another model and extra instructions for AI used from this workspace:
 * chat, inline AI, tags and summaries. Empty follows the server settings.
 */
function WorkspaceAi({
  workspace,
  busy,
  save,
}: {
  workspace: WorkspaceRecord;
  busy: boolean;
  save: (patch: Record<string, unknown>) => Promise<boolean>;
}) {
  const [model, setModel] = useState(workspace.ai?.model ?? '');
  const [instructions, setInstructions] = useState(
    workspace.ai?.instructions ?? ''
  );
  const [serverModel, setServerModel] = useState('');
  useEffect(() => {
    void aiRequest<{ model?: string }>('settings')
      .then((settings) => setServerModel(settings.model ?? ''))
      .catch(() => {});
  }, []);
  const changed =
    model.trim() !== (workspace.ai?.model ?? '') ||
    instructions.trim() !== (workspace.ai?.instructions ?? '');
  return (
    <>
      <h2>AI</h2>
      <PreferenceRow
        title="模型"
        hint="對話與行內 AI 使用；空白時跟隨伺服器設定（標籤與摘要仍用快速模型）"
      >
        <input
          aria-label="此工作區的 AI 模型"
          value={model}
          maxLength={200}
          placeholder={
            serverModel ? `跟隨伺服器（${serverModel}）` : '跟隨伺服器'
          }
          onChange={(event) => setModel(event.target.value)}
        />
      </PreferenceRow>
      <label className="notes-workspace-ai-instructions">
        <span>此工作區的指示</span>
        <small>
          加在伺服器的系統指令之後，例如「金額一律用新台幣，回答附上計算過程」。
        </small>
        <textarea
          aria-label="此工作區的 AI 指示"
          value={instructions}
          maxLength={4000}
          rows={4}
          onChange={(event) => setInstructions(event.target.value)}
        />
      </label>
      <div className="notes-workspace-ai-actions">
        <button
          type="button"
          disabled={busy || !changed}
          onClick={() => void save({ ai: { model, instructions } })}
        >
          儲存 AI 設定
        </button>
        <button
          type="button"
          disabled={busy || !workspace.ai}
          onClick={async () => {
            if (await save({ ai: null })) {
              setModel('');
              setInstructions('');
            }
          }}
        >
          跟隨伺服器設定
        </button>
      </div>
    </>
  );
}

export type WorkspaceSettingsPage = 'general' | 'features';

/** Sends one change to a workspace's settings; the server returns it whole. */
function useWorkspaceSave(
  workspace: WorkspaceRecord,
  onSaved: (workspace: WorkspaceRecord) => void
) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const save = async (patch: Record<string, unknown>) => {
    setBusy(true);
    setMessage('');
    try {
      const result = await aiRequest<{ workspace: WorkspaceRecord }>(
        'workspaces/settings',
        { id: workspace.id, ...patch }
      );
      onSaved(result.workspace);
      setMessage('設定已儲存');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, message, save };
}

/** Three-way choice for one layout field: follow the preferences, on, off. */
function Inherit({
  label,
  value,
  inherited,
  onChange,
}: {
  label: string;
  value: boolean | undefined;
  inherited: boolean;
  onChange: (value: boolean | undefined) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value === undefined ? '' : String(value)}
      onChange={(event) =>
        onChange(
          event.target.value === '' ? undefined : event.target.value === 'true'
        )
      }
    >
      <option value="">跟隨偏好設定（{inherited ? '開' : '關'}）</option>
      <option value="true">開</option>
      <option value="false">關</option>
    </select>
  );
}

/**
 * The workspace's name, and the new-page layout and sidebar items when
 * they should differ from the shared preferences.
 */
export function WorkspaceGeneralPanel({
  workspace,
  preferences,
  onSaved,
}: {
  workspace: WorkspaceRecord;
  preferences: NotePreferences;
  onSaved: (workspace: WorkspaceRecord) => void;
}) {
  const { busy, message, save } = useWorkspaceSave(workspace, onSaved);
  const [name, setName] = useState(workspace.name);
  useEffect(() => setName(workspace.name), [workspace.name]);
  const own = workspace.pageDefaults ?? {};
  const inherited = preferences.pageDefaults;
  const setLayout = (field: keyof PageDefaults, value: unknown) => {
    const next: Record<string, unknown> = { ...own, [field]: value };
    if (value === undefined) delete next[field];
    void save({ pageDefaults: Object.keys(next).length ? next : null });
  };
  const hidden = workspace.sidebarHidden;
  const effective = effectivePageDefaults(preferences, workspace);
  return (
    <div className="notes-prefs">
      <p>
        只套用到這個工作區。選「跟隨偏好設定」的項目會隨偏好設定改變。目前新頁面：
        {effective.fullWidth ? '全寬' : '標準寬度'}、
        {effective.smallText ? '小字' : '一般字級'}、
        {PAGE_FONTS.find((font) => font.id === effective.font)?.label}字型。
      </p>
      <fieldset disabled={busy}>
        <h2>基本資料</h2>
        <form
          className="notes-pref-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && name.trim() !== workspace.name)
              void save({ name: name.trim() });
          }}
        >
          <div>
            <strong>名稱</strong>
            <small>顯示在側欄與工作區選單</small>
          </div>
          <div className="notes-pref-control">
            <input
              aria-label="工作區名稱"
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
            <button
              type="submit"
              disabled={!name.trim() || name.trim() === workspace.name}
            >
              重新命名
            </button>
          </div>
        </form>
        <div className="notes-pref-row">
          <div>
            <strong>私人工作區</strong>
            <small>
              {workspace.publication
                ? '發布用的工作區不能設為私人。'
                : isPrivateWorkspace(workspace)
                  ? '這個工作區是私人的：永遠不會發布，筆記只能移到其他私人工作區，其他工作區的 AI 對話也看不到。設定後不能改回。'
                  : '設為私人後永遠不會發布：筆記只能移到其他私人工作區，其他工作區的 AI 對話也看不到。設定後不能改回。'}
            </small>
          </div>
          <div className="notes-pref-control">
            <input
              type="checkbox"
              aria-label="私人工作區"
              checked={isPrivateWorkspace(workspace)}
              disabled={
                isPrivateWorkspace(workspace) || Boolean(workspace.publication)
              }
              onChange={(event) => {
                if (
                  event.target.checked &&
                  window.confirm(
                    `將「${workspace.name}」設為私人工作區？設定後不能改回。`
                  )
                )
                  void save({ private: true });
              }}
            />
          </div>
        </div>
        <h2>新頁面預設版面</h2>
        <PreferenceRow title="全寬">
          <Inherit
            label="此工作區新頁面全寬"
            value={own.fullWidth}
            inherited={inherited.fullWidth}
            onChange={(value) => setLayout('fullWidth', value)}
          />
        </PreferenceRow>
        <PreferenceRow title="小字">
          <Inherit
            label="此工作區新頁面小字"
            value={own.smallText}
            inherited={inherited.smallText}
            onChange={(value) => setLayout('smallText', value)}
          />
        </PreferenceRow>
        <PreferenceRow title="字型">
          <select
            aria-label="此工作區新頁面字型"
            value={own.font === undefined ? 'inherit' : own.font}
            onChange={(event) =>
              setLayout(
                'font',
                event.target.value === 'inherit'
                  ? undefined
                  : event.target.value
              )
            }
          >
            <option value="inherit">
              跟隨偏好設定（
              {PAGE_FONTS.find((font) => font.id === inherited.font)?.label}）
            </option>
            {PAGE_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
        </PreferenceRow>
        <h2>側欄</h2>
        <PreferenceRow
          title="使用偏好設定的側欄項目"
          hint="關閉後可為這個工作區另外選擇"
        >
          <input
            type="checkbox"
            role="switch"
            aria-label="此工作區使用偏好設定的側欄項目"
            checked={hidden === undefined}
            aria-checked={hidden === undefined}
            onChange={(event) =>
              void save({
                sidebarHidden: event.target.checked
                  ? null
                  : preferences.sidebarHidden,
              })
            }
          />
        </PreferenceRow>
        {hidden !== undefined &&
          SIDEBAR_SECTIONS.map((section) => (
            <PreferenceRow key={section.id} title={section.label}>
              <input
                type="checkbox"
                role="switch"
                aria-label={`此工作區側欄顯示${section.label}`}
                checked={!hidden.includes(section.id)}
                aria-checked={!hidden.includes(section.id)}
                onChange={(event) =>
                  void save({
                    sidebarHidden: event.target.checked
                      ? hidden.filter((id) => id !== section.id)
                      : [...hidden, section.id],
                  })
                }
              />
            </PreferenceRow>
          ))}
        <WorkspaceAi workspace={workspace} busy={busy} save={save} />
      </fieldset>
      <p role="status">{message}</p>
    </div>
  );
}

/** Feature packs: their / commands and menu actions appear only where on. */
type TemplateCounts = Partial<
  Record<WorkspaceFeature, { total: number; missing: number }>
>;

export function WorkspaceFeaturesPanel({
  workspace,
  onSaved,
  onPagesAdded,
}: {
  workspace: WorkspaceRecord;
  onSaved: (workspace: WorkspaceRecord) => void;
  /** New template pages were written; the page list should reload. */
  onPagesAdded?: () => void;
}) {
  const { busy, message, save } = useWorkspaceSave(workspace, onSaved);
  const [templates, setTemplates] = useState<TemplateCounts>({});
  const [adding, setAdding] = useState<WorkspaceFeature>();
  const [templateMessage, setTemplateMessage] = useState('');
  useEffect(() => {
    let current = true;
    void aiRequest<{ features: TemplateCounts }>(
      `workspaces/templates?id=${encodeURIComponent(workspace.id)}`
    )
      .then((result) => current && setTemplates(result.features))
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [workspace.id]);
  const addTemplates = async (id: WorkspaceFeature) => {
    setAdding(id);
    setTemplateMessage('');
    try {
      const { created } = await aiRequest<{
        created: { id: string; title: string }[];
      }>('workspaces/templates', { id: workspace.id, feature: id });
      setTemplates((counts) => ({
        ...counts,
        [id]: { total: counts[id]?.total ?? created.length, missing: 0 },
      }));
      setTemplateMessage(
        created.length
          ? `已加入範本：${created.map((page) => page.title).join('、')}`
          : '範本都已經在這個工作區'
      );
      onPagesAdded?.();
    } catch (error) {
      setTemplateMessage(
        error instanceof Error ? error.message : String(error)
      );
    } finally {
      setAdding(undefined);
    }
  };
  const [features, setFeatures] = useState<WorkspaceFeature[]>(() =>
    workspaceFeatures(workspace.features)
  );
  const toggle = async (id: WorkspaceFeature, on: boolean) => {
    const previous = features;
    const next = workspaceFeatures(
      on ? [...features, id] : features.filter((item) => item !== id)
    );
    // The switch shows the choice at once; a failed save puts it back.
    setFeatures(next);
    if (!(await save({ features: next }))) setFeatures(previous);
  };
  return (
    <>
      <p>
        開啟後，這些功能的「/」指令與選單動作會出現在這個工作區。關閉只會隱藏指令，已經寫在筆記裡的區塊照常顯示與編輯。
      </p>
      <fieldset disabled={busy} className="notes-card-cache">
        {WORKSPACE_FEATURES.map((feature) => (
          <label key={feature.id} className="notes-setting-toggle">
            <input
              type="checkbox"
              checked={features.includes(feature.id)}
              // Finance is private (the server enforces it too): never on a
              // publishing workspace, and once on it stays on.
              disabled={
                feature.id === 'finance' &&
                (features.includes('finance') || Boolean(workspace.publication))
              }
              onChange={(event) =>
                void toggle(feature.id, event.target.checked)
              }
            />
            <span>
              {feature.label}
              <small className="notes-workspace-feature-hint">
                {feature.description}
                {feature.id === 'finance' &&
                  (workspace.publication
                    ? '。發布用的工作區不能開啟理財。'
                    : '。理財工作區是私人的：開啟後不能關閉，筆記只能移到其他理財工作區，永遠不會發布。')}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      <p role="status">{message}</p>
      <div className="notes-prefs">
        <h2>功能範本</h2>
        <p>
          功能範本只會出現在開啟該功能的工作區；空白頁面可以從「從範本開始」套用。
        </p>
        {WORKSPACE_FEATURES.filter((feature) => templates[feature.id]).map(
          (feature) => {
            const count = templates[feature.id];
            const on = features.includes(feature.id);
            const have = count ? count.total - count.missing : 0;
            return (
              <PreferenceRow
                key={feature.id}
                title={`${feature.label}範本`}
                hint={
                  on
                    ? `這個工作區有 ${have}／${count?.total ?? 0} 個`
                    : `先開啟「${feature.label}」`
                }
              >
                <button
                  type="button"
                  // Not while the switch is still saving: the server adds
                  // templates only once the feature is on.
                  disabled={
                    busy || !on || !count?.missing || adding !== undefined
                  }
                  onClick={() => void addTemplates(feature.id)}
                >
                  {adding === feature.id
                    ? '加入中…'
                    : count?.missing
                      ? `加入 ${count.missing} 個範本`
                      : '已全部加入'}
                </button>
              </PreferenceRow>
            );
          }
        )}
      </div>
      <p role="status">{templateMessage}</p>
    </>
  );
}

/** A workspace's own settings, from its ⋯ menu or a feature hint. */
export function WorkspaceSettings({
  workspace,
  preferences,
  initialPage = 'general',
  onSaved,
  onPagesAdded,
  onClose,
}: {
  workspace: WorkspaceRecord;
  preferences: NotePreferences;
  initialPage?: WorkspaceSettingsPage;
  onSaved: (workspace: WorkspaceRecord) => void;
  onPagesAdded?: () => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<WorkspaceSettingsPage>(initialPage);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="notes-settings-dialog"
      aria-labelledby="workspace-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="notes-settings-layout">
        <nav aria-label="工作區設定分類">
          <strong>{workspace.name}</strong>
          {(
            [
              ['general', '一般'],
              ['features', '功能'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="notes-settings-tab"
              aria-current={page === id ? 'page' : undefined}
              onClick={() => setPage(id)}
            >
              {label}
            </button>
          ))}
          <small>只套用到這個工作區</small>
        </nav>
        <section className="notes-settings-content">
          <header>
            <h1 id="workspace-settings-title">
              {page === 'general' ? '一般' : '功能'}
            </h1>
            <button type="button" aria-label="關閉工作區設定" onClick={onClose}>
              ✕
            </button>
          </header>
          {page === 'general' ? (
            <WorkspaceGeneralPanel
              workspace={workspace}
              preferences={preferences}
              onSaved={onSaved}
            />
          ) : (
            <WorkspaceFeaturesPanel
              workspace={workspace}
              onSaved={onSaved}
              onPagesAdded={onPagesAdded}
            />
          )}
        </section>
      </div>
    </dialog>
  );
}
