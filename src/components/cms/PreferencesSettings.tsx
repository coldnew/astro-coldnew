import { type ReactNode, useState } from 'react';
import {
  type NotePreferences,
  PAGE_FONTS,
  type PageFont,
  SIDEBAR_SECTIONS,
} from '../../lib/note-preferences';
import type { ThemePreference } from './theme';
import '../../styles/cms-settings.css';

/** A Notion-style settings row: what it is on the left, the control on the right. */
export function PreferenceRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="notes-pref-row">
      <div>
        <strong>{title}</strong>
        {hint && <small>{hint}</small>}
      </div>
      <div className="notes-pref-control">{children}</div>
    </div>
  );
}

/**
 * Preferences shared by this notes server's browsers, plus this device's
 * appearance. Each change saves at once.
 */
export function PreferencesSettings({
  preferences,
  onSave,
  theme,
  onTheme,
}: {
  preferences: NotePreferences;
  onSave: (patch: Partial<NotePreferences>) => Promise<unknown>;
  theme: ThemePreference;
  onTheme: (theme: ThemePreference) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const save = async (patch: Partial<NotePreferences>) => {
    setBusy(true);
    setMessage('');
    try {
      await onSave(patch);
      setMessage('設定已儲存');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  const layout = preferences.pageDefaults;
  return (
    <div className="notes-prefs">
      <p>
        儲存在這台筆記伺服器，Mac 與 iPad
        共用；外觀只套用這個裝置。工作區可在「工作區」頁面另外設定新頁面版面與側欄。
      </p>
      <h2>外觀</h2>
      <PreferenceRow title="主題" hint="淺色、深色或跟隨系統；只套用這個裝置">
        <select
          aria-label="介面外觀"
          value={theme}
          onChange={(event) => onTheme(event.target.value as ThemePreference)}
        >
          <option value="system">跟隨系統</option>
          <option value="light">淺色</option>
          <option value="dark">深色</option>
        </select>
      </PreferenceRow>
      <fieldset disabled={busy}>
        <h2>開啟與日曆</h2>
        <PreferenceRow title="開啟筆記時" hint="網址沒有指定頁面時先顯示的內容">
          <select
            aria-label="開啟時顯示"
            value={preferences.startPage}
            onChange={(event) =>
              void save({
                startPage: event.target.value as NotePreferences['startPage'],
              })
            }
          >
            <option value="home">工作區首頁</option>
            <option value="last">上次開啟的頁面</option>
          </select>
        </PreferenceRow>
        <PreferenceRow title="週的第一天" hint="每日筆記日曆">
          <select
            aria-label="週的第一天"
            value={preferences.weekStart}
            onChange={(event) =>
              void save({
                weekStart: Number(
                  event.target.value
                ) as NotePreferences['weekStart'],
              })
            }
          >
            <option value={0}>週日</option>
            <option value={1}>週一</option>
          </select>
        </PreferenceRow>
        <h2>編輯</h2>
        <PreferenceRow
          title="拼字檢查"
          hint="以瀏覽器字典標示標題與內文的拼字錯誤"
        >
          <input
            type="checkbox"
            role="switch"
            aria-label="拼字檢查"
            checked={preferences.spellcheck}
            aria-checked={preferences.spellcheck}
            onChange={(event) =>
              void save({ spellcheck: event.target.checked })
            }
          />
        </PreferenceRow>
        <h2>新頁面預設版面</h2>
        <PreferenceRow title="全寬" hint="內文使用整個視窗寬度">
          <input
            type="checkbox"
            role="switch"
            aria-label="新頁面全寬"
            checked={layout.fullWidth}
            aria-checked={layout.fullWidth}
            onChange={(event) =>
              void save({
                pageDefaults: { ...layout, fullWidth: event.target.checked },
              })
            }
          />
        </PreferenceRow>
        <PreferenceRow title="小字" hint="較小的內文字級">
          <input
            type="checkbox"
            role="switch"
            aria-label="新頁面小字"
            checked={layout.smallText}
            aria-checked={layout.smallText}
            onChange={(event) =>
              void save({
                pageDefaults: { ...layout, smallText: event.target.checked },
              })
            }
          />
        </PreferenceRow>
        <PreferenceRow title="字型">
          <select
            aria-label="新頁面字型"
            value={layout.font}
            onChange={(event) =>
              void save({
                pageDefaults: {
                  ...layout,
                  font: event.target.value as PageFont,
                },
              })
            }
          >
            {PAGE_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
        </PreferenceRow>
        <h2>側欄</h2>
        {SIDEBAR_SECTIONS.map((section) => (
          <PreferenceRow key={section.id} title={section.label}>
            <input
              type="checkbox"
              role="switch"
              aria-label={`側欄顯示${section.label}`}
              checked={!preferences.sidebarHidden.includes(section.id)}
              aria-checked={!preferences.sidebarHidden.includes(section.id)}
              onChange={(event) =>
                void save({
                  sidebarHidden: event.target.checked
                    ? preferences.sidebarHidden.filter(
                        (id) => id !== section.id
                      )
                    : [...preferences.sidebarHidden, section.id],
                })
              }
            />
          </PreferenceRow>
        ))}
      </fieldset>
      <p role="status">{message}</p>
    </div>
  );
}
