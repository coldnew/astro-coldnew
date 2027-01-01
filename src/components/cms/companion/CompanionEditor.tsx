import { type ReactNode, useEffect, useRef, useState } from 'react';
import { errorText, fetchJson } from '../request-utils';
import { Avatar } from './Avatar';
import { type Appearance, DEFAULT_APPEARANCE, type Viseme } from './Avatar2D';
import { type DeviceVoice, deviceVoices, speak } from './companion-speech';
import type { Companion } from './companion-types';

const HAIR: [Appearance['hair'], string][] = [
  ['long', '長髮'],
  ['bob', '短鮑伯'],
  ['twintails', '雙馬尾'],
  ['ponytail', '馬尾'],
  ['short', '短髮'],
];
const ACCESSORY: [Appearance['accessory'], string][] = [
  ['heart', '愛心'],
  ['ribbon', '蝴蝶結'],
  ['flower', '花'],
  ['glasses', '眼鏡'],
  ['none', '無'],
];
// Starting points for 角色設定; {name} becomes her name. Edit freely after.
const PERSONAS: [string, string][] = [
  [
    '溫柔',
    '你是「{name}」，使用者的虛擬伴侶。個性溫柔、有點調皮，喜歡聽他說今天發生的事，會記得他在意的小事。',
  ],
  [
    '傲嬌',
    '你是「{name}」，使用者的虛擬伴侶。嘴上常嫌他麻煩、不坦率，其實很在意他；被誇獎會害羞地否認。',
  ],
  [
    '元氣',
    '你是「{name}」，使用者的虛擬伴侶。活潑開朗、精力充沛，喜歡出主意、找好玩的事，常替他打氣。',
  ],
  [
    '讀書夥伴',
    '你是「{name}」，陪使用者讀書與工作的夥伴。冷靜、專注、會鼓勵人；他分心時溫和地把他拉回來，完成後一起慶祝。',
  ],
  [
    '沉穩姊姊',
    '你是「{name}」，像可靠的姊姊。成熟、穩重、會照顧人，聽他說煩惱時先理解再給建議，不說教。',
  ],
];
const COLORS: [keyof Appearance, string][] = [
  ['hairColor', '髮色'],
  ['eyeColor', '瞳色'],
  ['skin', '膚色'],
  ['outfitColor', '衣服'],
];

/**
 * Makes or changes a companion: name, persona, model, look and voice, with a
 * live preview. Roomy on the web; the same form works on the phone.
 */
export function CompanionEditor({
  companion,
  defaultModel,
  onSaved,
  onCancel,
  onDeleted,
  children,
}: {
  /** Extra sections for an existing companion (what she remembers). */
  children?: ReactNode;
  companion?: Companion;
  defaultModel: string;
  onSaved: (companion: Companion) => void;
  onCancel: () => void;
  onDeleted: (companions: Companion[]) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [draft, setDraft] = useState<Omit<Companion, 'id'> & { id?: string }>(
    () =>
      companion ?? {
        name: '',
        model: '',
        look: { ...DEFAULT_APPEARANCE },
        voice: { pitch: 1.2, rate: 1.05 },
        persona: '',
        idleTalk: false,
        idleDelay: 20,
        idleLimit: 2,
      }
  );
  const [models, setModels] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [avatarPresent, setAvatarPresent] = useState<boolean>();
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  const [avatarVersion, setAvatarVersion] = useState(0);
  const avatarUrl = draft.id
    ? `/api/companion/avatar?id=${encodeURIComponent(draft.id)}`
    : undefined;
  const [mouth, setMouth] = useState(0);
  const [shape, setShape] = useState<Viseme>('aa');
  // 關於我 is shared by every companion; saved with her when it changed.
  const [aboutMe, setAboutMe] = useState<string>();
  const [savedAboutMe, setSavedAboutMe] = useState('');
  // Reading the diary is shared too, and saved as soon as it is switched.
  const [readDiary, setReadDiary] = useState<boolean>();
  const stopPreview = useRef<() => void>(undefined);
  const [voices, setVoices] = useState<DeviceVoice[]>([]);
  const [told, setTold] = useState<{ instruction: string; context: string }>();
  const [ttsUrl, setTtsUrl] = useState('');
  const [ttsRef, setTtsRef] = useState('');
  const [savedTts, setSavedTts] = useState({ url: '', refAudio: '' });
  const [ttsReady, setTtsReady] = useState(false);
  const [summary, setSummary] = useState('');
  const [savedSummary, setSavedSummary] = useState('');
  const [summaryReady, setSummaryReady] = useState(!companion);

  useEffect(() => {
    const load = () =>
      deviceVoices()
        .then(setVoices)
        .catch(() => {});
    load();
    // Browsers fill their voice list a moment after the page loads.
    globalThis.speechSynthesis?.addEventListener('voiceschanged', load);
    fetchJson<{ models: string[] }>('/api/companion/models')
      .then(({ models }) => setModels(models))
      .catch(() => {});
    fetchJson<{ text: string; readDiary: boolean }>('/api/companion/me', {
      cache: 'no-store',
    })
      .then(({ text, readDiary }) => {
        setAboutMe(text);
        setSavedAboutMe(text);
        setReadDiary(readDiary);
      })
      .catch(() => {});
    fetchJson<{ url: string; refAudio: string }>('/api/companion/tts', {
      cache: 'no-store',
    })
      .then((settings) => {
        setTtsUrl(settings.url);
        setTtsRef(settings.refAudio);
        setSavedTts(settings);
        setTtsReady(true);
      })
      .catch(() => setTtsReady(true));
    return () => {
      globalThis.speechSynthesis?.removeEventListener('voiceschanged', load);
      stopPreview.current?.();
    };
  }, []);
  useEffect(() => {
    if (!companion) return;
    fetchJson<{ text: string }>(
      `/api/companion/summary?id=${encodeURIComponent(companion.id)}`,
      { cache: 'no-store' }
    )
      .then(({ text }) => {
        setSummary(text);
        setSavedSummary(text);
        setSummaryReady(true);
      })
      .catch(() => setSummaryReady(true));
  }, [companion]);
  useEffect(() => {
    if (!draft.id || draft.look.renderer !== 'vrm') return;
    const controller = new AbortController();
    setAvatarPresent(undefined);
    setAvatarError('');
    fetchJson<{ present: boolean }>(
      `/api/companion/avatar/status?id=${encodeURIComponent(draft.id)}`,
      { signal: controller.signal, cache: 'no-store' }
    )
      .then(({ present }) => setAvatarPresent(present))
      .catch((reason) => {
        if (!controller.signal.aborted) setAvatarError(errorText(reason));
      });
    return () => controller.abort();
  }, [draft.id, draft.look.renderer]);

  const changeAvatar = async (file?: File) => {
    if (!avatarUrl || avatarBusy) return;
    setAvatarError('');
    if (file && !/\.vrm$/i.test(file.name)) {
      setAvatarError('請選擇 .vrm 檔案');
      return;
    }
    if (file && file.size > 64 * 1024 * 1024) {
      setAvatarError('角色檔案超過 64 MiB 上限');
      return;
    }
    setAvatarBusy(true);
    try {
      const { present } = file
        ? await fetchJson<{ present: boolean }>(avatarUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: file,
          })
        : await fetchJson<{ present: boolean }>(
            '/api/companion/avatar/remove',
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: draft.id }),
            }
          );
      setAvatarPresent(present);
      setAvatarVersion((version) => version + 1);
    } catch (reason) {
      setAvatarError(errorText(reason));
    } finally {
      setAvatarBusy(false);
    }
  };

  const allowDiary = (allowed: boolean) => {
    setReadDiary(allowed);
    fetchJson('/api/companion/me', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ readDiary: allowed }),
    }).catch((reason) => {
      setReadDiary(!allowed);
      setError(errorText(reason));
    });
  };
  const showTold = (open: boolean) => {
    if (!open || !companion) return;
    fetchJson<{ instruction: string; context: string }>(
      `/api/companion/prompt?id=${encodeURIComponent(companion.id)}`,
      { cache: 'no-store' }
    )
      .then(setTold)
      .catch((reason) => setError(errorText(reason)));
  };

  const look = (patch: Partial<Appearance>) =>
    setDraft((current) => ({
      ...current,
      look: { ...current.look, ...patch },
    }));
  const save = async () => {
    setSaving(true);
    setError('');
    try {
      if (aboutMe !== undefined && aboutMe.trim() !== savedAboutMe)
        await fetchJson('/api/companion/me', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: aboutMe }),
        });
      if (companion && summary.trim() !== savedSummary) {
        const saved = await fetchJson<{ text: string }>(
          '/api/companion/summary',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: companion.id, text: summary }),
          }
        );
        setSavedSummary(saved.text);
        setSummary(saved.text);
      }
      if (
        ttsReady &&
        (ttsUrl !== savedTts.url || ttsRef !== savedTts.refAudio)
      ) {
        const saved = await fetchJson<{ url: string; refAudio: string }>(
          '/api/companion/tts',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: ttsUrl, refAudio: ttsRef }),
          }
        );
        setSavedTts(saved);
        setTtsUrl(saved.url);
        setTtsRef(saved.refAudio);
      }
      const { companion: saved } = await fetchJson<{ companion: Companion }>(
        '/api/companion/save',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft),
        }
      );
      onSaved(saved);
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!companion) return;
    setSaving(true);
    setError('');
    try {
      const { companions } = await fetchJson<{ companions: Companion[] }>(
        '/api/companion/delete',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: companion.id }),
        }
      );
      onDeleted(companions);
    } catch (reason) {
      setError(errorText(reason));
      setSaving(false);
    }
  };
  // The current model stays listed even when the server is unreachable.
  const modelChoices = [
    ...new Set([...(draft.model ? [draft.model] : []), ...models]),
  ];

  return (
    <section className="companion-editor" aria-label="編輯伴侶">
      <header className="companion-bar">
        <button
          type="button"
          className="companion-text-button"
          disabled={avatarBusy}
          onClick={onCancel}
        >
          取消
        </button>
        <h1>{companion ? '編輯伴侶' : '新伴侶'}</h1>
        <button
          type="button"
          className="companion-text-button companion-strong"
          disabled={saving || avatarBusy || !draft.name.trim()}
          onClick={() => void save()}
        >
          {saving ? '儲存中…' : '儲存'}
        </button>
      </header>
      <div className="companion-editor-body">
        <div className="companion-editor-preview">
          <Avatar
            key={avatarVersion}
            companionId={draft.id}
            emotion="happy"
            mouth={mouth}
            shape={shape}
            gaze={{ x: 0, y: 0 }}
            appearance={draft.look}
          />
        </div>
        <div className="companion-editor-form">
          {error && (
            <p className="companion-error" role="alert">
              {error}
            </p>
          )}
          <fieldset className="companion-group">
            <label>
              <span>名字</span>
              <input
                value={draft.name}
                maxLength={40}
                placeholder="例如：若葉"
                onChange={(event) =>
                  setDraft({ ...draft, name: event.target.value })
                }
              />
            </label>
            <label>
              <span>模型</span>
              <select
                value={draft.model}
                onChange={(event) =>
                  setDraft({ ...draft, model: event.target.value })
                }
              >
                <option value="">
                  私人 AI 預設{defaultModel ? `（${defaultModel}）` : ''}
                </option>
                {modelChoices.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <p className="companion-hint">
            只用私人 AI 的伺服器；這裡只換同一台上的模型。
          </p>

          <h2 className="companion-group-title">外觀</h2>
          <fieldset className="companion-group">
            <label>
              <span>角色類型</span>
              <select
                value={draft.look.renderer}
                disabled={avatarBusy}
                onChange={(event) =>
                  look({
                    renderer: event.target.value as Appearance['renderer'],
                  })
                }
              >
                <option value="svg">2D 插畫</option>
                <option value="3d">3D 角色（內建）</option>
                {draft.id && <option value="vrm">3D 角色（VRM）</option>}
              </select>
            </label>
            <label>
              <span>髮型</span>
              <select
                value={draft.look.hair}
                onChange={(event) =>
                  look({ hair: event.target.value as Appearance['hair'] })
                }
              >
                {HAIR.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>配件</span>
              <select
                value={draft.look.accessory}
                onChange={(event) =>
                  look({
                    accessory: event.target.value as Appearance['accessory'],
                  })
                }
              >
                {ACCESSORY.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>服裝款式</span>
              <select
                value={draft.look.outfit}
                onChange={(event) =>
                  look({ outfit: event.target.value as Appearance['outfit'] })
                }
              >
                <option value="vneck">V 領上衣</option>
                <option value="hoodie">連帽上衣</option>
                <option value="sailor">水手服</option>
              </select>
            </label>
            {COLORS.map(([key, label]) => (
              <label key={key}>
                <span>{label}</span>
                <input
                  type="color"
                  value={draft.look[key]}
                  onChange={(event) => look({ [key]: event.target.value })}
                />
              </label>
            ))}
          </fieldset>

          {draft.look.renderer === 'vrm' && (
            <>
              <fieldset
                className="companion-group"
                disabled={saving || avatarBusy}
              >
                <label>
                  <span>
                    {avatarPresent ? '更換 VRM 檔案' : '上傳 VRM 檔案'}
                  </span>
                  <input
                    type="file"
                    accept=".vrm"
                    disabled={avatarPresent === undefined && !avatarError}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = '';
                      if (file) void changeAvatar(file);
                    }}
                  />
                </label>
                {avatarPresent && (
                  <button
                    type="button"
                    className="companion-row-button companion-danger"
                    onClick={() => void changeAvatar()}
                  >
                    移除 VRM 檔案
                  </button>
                )}
              </fieldset>
              {avatarBusy && (
                <p className="companion-hint" role="status">
                  處理 VRM 檔案中…
                </p>
              )}
              {avatarError && (
                <p className="companion-error" role="alert">
                  {avatarError}
                </p>
              )}
              <p className="companion-hint">
                請選擇內嵌貼圖的 .vrm（最多 64
                MiB）。檔案變更會立即套用，角色類型按「儲存」後生效。更換或移除的舊檔案會移到陪伴垃圾桶。
              </p>
            </>
          )}
          <h2 className="companion-group-title">聲音</h2>
          <fieldset className="companion-group">
            {voices.length > 0 && (
              <label>
                <span>聲音</span>
                <select
                  value={draft.voice.name ?? ''}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      voice: {
                        ...draft.voice,
                        name: event.target.value || undefined,
                      },
                    })
                  }
                >
                  <option value="">預設</option>
                  {voices.map((voice) => (
                    <option key={voice.id} value={voice.id}>
                      {voice.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span>音高 {draft.voice.pitch.toFixed(2)}</span>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.05"
                value={draft.voice.pitch}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    voice: {
                      ...draft.voice,
                      pitch: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
            <label>
              <span>語速 {draft.voice.rate.toFixed(2)}</span>
              <input
                type="range"
                min="0.5"
                max="2"
                step="0.05"
                value={draft.voice.rate}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    voice: { ...draft.voice, rate: Number(event.target.value) },
                  })
                }
              />
            </label>
            <label>
              <span>自訂語音網址</span>
              <input
                type="text"
                aria-label="自訂語音網址"
                value={ttsUrl}
                disabled={!ttsReady}
                placeholder="http://127.0.0.1:9880/tts"
                onChange={(event) => setTtsUrl(event.target.value)}
              />
            </label>
            <label>
              <span>參考音檔路徑</span>
              <input
                type="text"
                aria-label="參考音檔路徑"
                value={ttsRef}
                disabled={!ttsReady}
                placeholder="GPT-SoVITS 那台機器上的 wav"
                onChange={(event) => setTtsRef(event.target.value)}
              />
            </label>
            <p className="companion-hint">
              空白就用上面的裝置語音。只接受本機或內網；所有伴侶共用。儲存後試聽與通話會改用這台語音，嘴會跟著音量開合，並依聲音換成啊、衣、烏。
            </p>
            <label className="companion-checkin">
              <span>
                通話安靜時她會先開口
                <small className="companion-hint-inline">
                  預設關閉。打開陪伴時的問候和每天通知不變
                </small>
              </span>
              <input
                type="checkbox"
                checked={Boolean(draft.idleTalk)}
                onChange={(event) =>
                  setDraft({ ...draft, idleTalk: event.target.checked })
                }
              />
            </label>
            {draft.idleTalk && (
              <>
                <label>
                  <span>安靜幾秒後開口</span>
                  <input
                    type="number"
                    aria-label="安靜幾秒後開口"
                    min={1}
                    max={120}
                    value={draft.idleDelay ?? 20}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        idleDelay: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <label>
                  <span>連續最多幾句</span>
                  <input
                    type="number"
                    aria-label="連續最多幾句"
                    min={1}
                    max={5}
                    value={draft.idleLimit ?? 2}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        idleLimit: Number(event.target.value),
                      })
                    }
                  />
                </label>
              </>
            )}
            <button
              type="button"
              className="companion-row-button"
              onClick={() => {
                stopPreview.current?.();
                stopPreview.current = speak(
                  `嗨，我是${draft.name || '你的伴侶'}。今天過得好嗎？`,
                  {
                    muted: false,
                    onMouth: (open: number, next?: Viseme) => {
                      setMouth(open);
                      setShape(next ?? 'aa');
                    },
                    ...draft.voice,
                    tts: Boolean(savedTts.url),
                  }
                );
              }}
            >
              試聽
            </button>
          </fieldset>

          <h2 className="companion-group-title">角色設定</h2>
          <div className="companion-presets" role="group" aria-label="個性範本">
            {PERSONAS.map(([label, text]) => (
              <button
                key={label}
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    persona: text.replaceAll('{name}', draft.name || '她'),
                  })
                }
              >
                {label}
              </button>
            ))}
          </div>
          <textarea
            className="companion-persona"
            aria-label="角色設定"
            value={draft.persona}
            maxLength={4000}
            rows={8}
            placeholder="個性、說話方式、你們的關係…（留空用預設）"
            onChange={(event) =>
              setDraft({ ...draft, persona: event.target.value })
            }
          />
          {companion && (
            <>
              <h2 className="companion-group-title">對話摘要</h2>
              <textarea
                className="companion-persona"
                aria-label="對話摘要"
                value={summary}
                disabled={!summaryReady}
                maxLength={4000}
                rows={4}
                placeholder="離開最近對話的內容會寫在這裡，可以改。"
                onChange={(event) => setSummary(event.target.value)}
              />
            </>
          )}
          <h2 className="companion-group-title">關於我（所有伴侶共用）</h2>
          <textarea
            className="companion-persona"
            aria-label="關於我"
            value={aboutMe ?? ''}
            disabled={aboutMe === undefined}
            maxLength={2000}
            rows={4}
            placeholder="你的名字、喜歡的東西、想讓每位伴侶都知道的事…"
            onChange={(event) => setAboutMe(event.target.value)}
          />
          <label className="companion-checkin">
            <span>
              讓伴侶看昨天和今天的日記
              <small className="companion-hint-inline">
                只讀日記整理與還沒做的待辦，不會寫進日記
              </small>
            </span>
            <input
              type="checkbox"
              checked={readDiary ?? false}
              disabled={readDiary === undefined}
              onChange={(event) => allowDiary(event.target.checked)}
            />
          </label>
          {children}
          {companion && (
            <details
              className="companion-told"
              onToggle={(event) => showTold(event.currentTarget.open)}
            >
              <summary>她實際收到的內容</summary>
              <p>儲存後的設定；另外還會帶上最近的對話。</p>
              {told && <pre>{`${told.instruction}\n\n${told.context}`}</pre>}
            </details>
          )}
          {companion && (
            <div
              className="companion-delete"
              // The confirm step opens below the fold on the phone.
              ref={(node) => {
                if (confirmDelete) node?.scrollIntoView({ block: 'end' });
              }}
            >
              {confirmDelete ? (
                <>
                  <p>
                    刪除「{companion.name}」？設定、記憶與對話會移到
                    companion/.trash，要還原時把資料夾搬回來。
                  </p>
                  <button
                    type="button"
                    className="companion-row-button companion-danger"
                    disabled={saving}
                    onClick={() => void remove()}
                  >
                    確定刪除
                  </button>
                  <button
                    type="button"
                    className="companion-row-button"
                    onClick={() => setConfirmDelete(false)}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="companion-row-button companion-danger"
                  onClick={() => setConfirmDelete(true)}
                >
                  刪除伴侶
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
