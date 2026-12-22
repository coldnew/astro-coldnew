import { Calendar, ExternalLink, Loader2, Search, X } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  DIFFICULTY_COLORS,
  type LeetCodeDifficulty,
  PRACTICE_STATUSES,
  type PracticeStatus,
  SUPPORTED_LANGUAGES,
  validateLeetCodeInput,
} from './leetcode-import-model';

type QuestionPreview = {
  lcId: string;
  title: string;
  titleSlug: string;
  difficulty: LeetCodeDifficulty;
  tags: string[];
  markdown: string;
  url: string;
};

export function LeetCodeImportDialog({
  isOpen,
  workspaceId,
  targetDatabaseId,
  onClose,
  onImported,
}: {
  isOpen: boolean;
  workspaceId: string;
  targetDatabaseId?: string;
  onClose: () => void;
  onImported: (notePath: string) => Promise<void> | void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [input, setInput] = useState('');
  const [status, setStatus] = useState<PracticeStatus>('練習中');
  const [preferredLang, setPreferredLang] = useState('C++');
  const [preview, setPreview] = useState<QuestionPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [loadingDaily, setLoadingDaily] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
        inputRef.current?.focus();
      }
      setError('');
      setPreview(null);
      setPreviewing(false);
      setSubmitting(false);
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const fetchPreview = useCallback(async (raw: string) => {
    const validation = validateLeetCodeInput(raw);
    if (!validation.valid) {
      setError(validation.error || '無效的題目輸入');
      setPreview(null);
      return;
    }

    setPreviewing(true);
    setError('');

    try {
      const res = await fetch('/api/workspace/leetcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw.trim() }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '無法擷取 LeetCode 題目');
      }

      const { question } = await res.json();
      setPreview(question);
      // Keep the canonical slug/URL in the input for a clean import.
      if (question?.url) setInput(question.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPreview(null);
    } finally {
      setPreviewing(false);
    }
  }, []);

  // Debounced auto-preview: reduces the number of manual clicks.
  useEffect(() => {
    if (!isOpen) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);

    const trimmed = input.trim();
    if (!trimmed) {
      setPreview(null);
      setError('');
      return;
    }

    const validation = validateLeetCodeInput(trimmed);
    if (!validation.valid) return;

    debounceRef.current = setTimeout(() => {
      void fetchPreview(trimmed);
    }, 450);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [input, isOpen, fetchPreview]);

  const handleFetchPreview = () => {
    const trimmed = input.trim();
    if (!trimmed) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    void fetchPreview(trimmed);
  };

  const handleFetchDaily = async () => {
    setLoadingDaily(true);
    setError('');
    try {
      const res = await fetch('/api/workspace/leetcode/daily');
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '無法擷取今日每日一題');
      }
      const data = await res.json();
      if (data.question) {
        setInput(data.question.url || data.link || data.question.titleSlug);
        setPreview(data.question);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingDaily(false);
    }
  };

  const handleImport = async (event: React.SyntheticEvent) => {
    event.preventDefault();
    if (submitting) return;

    const validation = validateLeetCodeInput(input);
    if (!validation.valid) {
      setError(validation.error || '無效的題目輸入');
      inputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    setError('');

    try {
      const res = await fetch('/api/workspace/leetcode/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          targetDatabaseId,
          url: input.trim(),
          status,
          preferredLang,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '匯入 LeetCode 題目失敗');
      }

      const { post } = await res.json();
      await onImported(post.path);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const difficultyStyle = preview
    ? DIFFICULTY_COLORS[preview.difficulty] || DIFFICULTY_COLORS.Medium
    : DIFFICULTY_COLORS.Medium;

  const excerpt =
    preview?.markdown
      ?.replace(/[#*`]/g, '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(' ') || '';

  return createPortal(
    <dialog
      ref={dialogRef}
      className="cms-blueprint-dialog cms-leetcode-dialog"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!submitting) onClose();
      }}
    >
      <header className="cms-blueprint-header">
        <h2 id={titleId}>⚡ 匯入 LeetCode 題目</h2>
        <button
          type="button"
          aria-label="關閉彈窗"
          disabled={submitting}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <form onSubmit={handleImport} className="cms-blueprint-body">
        <div className="cms-blueprint-section">
          <div className="cms-leetcode-label-row">
            <label htmlFor="lc-url-input" className="cms-blueprint-label">
              題目網址、代稱或每日一題
            </label>
            <button
              type="button"
              className="cms-leetcode-daily-btn"
              disabled={submitting || previewing || loadingDaily}
              onClick={() => void handleFetchDaily()}
            >
              <Calendar size={13} aria-hidden="true" />
              {loadingDaily ? '載入中…' : '📅 今日每日一題'}
            </button>
          </div>
          <div className="cms-leetcode-input-row">
            <input
              id="lc-url-input"
              ref={inputRef}
              type="text"
              className="cms-blueprint-input"
              placeholder="貼上 LeetCode 連結，或輸入 two-sum"
              required
              disabled={submitting}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFetchPreview();
                }
              }}
            />
            <button
              type="button"
              className="cms-leetcode-preview-btn"
              disabled={submitting || previewing || !input.trim()}
              onClick={handleFetchPreview}
            >
              {previewing ? (
                <>
                  <Loader2
                    size={13}
                    style={{ animation: 'cms-diagram-spin 1s linear infinite' }}
                    aria-hidden="true"
                  />
                  擷取中…
                </>
              ) : (
                <>
                  <Search size={13} aria-hidden="true" />
                  預覽
                </>
              )}
            </button>
          </div>
          <p className="cms-leetcode-hint">
            貼上連結後會自動擷取題目；也可按 Enter 或「預覽」立即載入。
          </p>
        </div>

        <div className="cms-leetcode-options-row">
          <div className="cms-leetcode-option">
            <label htmlFor="lc-status-select" className="cms-blueprint-label">
              初始練習狀態
            </label>
            <select
              id="lc-status-select"
              className="cms-blueprint-input"
              value={status}
              disabled={submitting}
              onChange={(e) => setStatus(e.target.value as PracticeStatus)}
            >
              {PRACTICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="cms-leetcode-option">
            <label htmlFor="lc-lang-select" className="cms-blueprint-label">
              預設解題語言模板
            </label>
            <select
              id="lc-lang-select"
              className="cms-blueprint-input"
              value={preferredLang}
              disabled={submitting}
              onChange={(e) => setPreferredLang(e.target.value)}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {preview && (
          <div className="cms-leetcode-preview-card">
            <div className="cms-leetcode-preview-header">
              <span className="cms-leetcode-preview-id">#{preview.lcId}</span>
              <strong className="cms-leetcode-preview-title">
                {preview.title}
              </strong>
              <span
                className="cms-leetcode-diff-badge"
                style={{
                  backgroundColor: difficultyStyle.bg,
                  color: difficultyStyle.text,
                }}
              >
                {preview.difficulty}
              </span>
              <a
                href={preview.url}
                target="_blank"
                rel="noreferrer"
                className="cms-leetcode-ext-link"
                title="在 LeetCode 開啟題目"
              >
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>

            {preview.tags.length > 0 && (
              <div className="cms-leetcode-tags">
                {preview.tags.map((tag) => (
                  <span key={tag} className="cms-leetcode-tag-pill">
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {excerpt && (
              <p className="cms-leetcode-preview-excerpt">{excerpt}</p>
            )}
          </div>
        )}

        {previewing && !preview && (
          <div className="cms-leetcode-loading-card" role="status">
            <Loader2
              size={16}
              style={{ animation: 'cms-diagram-spin 1s linear infinite' }}
              aria-hidden="true"
            />
            <span>正在擷取 LeetCode 題目與程式碼模板…</span>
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
            disabled={submitting}
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="submit"
            className="cms-blueprint-submit-btn"
            disabled={submitting || !input.trim()}
          >
            {submitting ? '匯入中…' : '確認匯入並開始解題'}
          </button>
        </footer>
      </form>
    </dialog>,
    document.body
  );
}
