import { ImageUp, Link2, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { errorText } from './request-utils';

const EMOJI = [
  '📝',
  '📘',
  '📒',
  '📚',
  '📌',
  '📎',
  '🗂️',
  '🗃️',
  '💡',
  '🧠',
  '🎯',
  '✅',
  '⭐',
  '🔥',
  '🚀',
  '🛠️',
  '💻',
  '🖥️',
  '📱',
  '🧪',
  '🔬',
  '📊',
  '📈',
  '💰',
  '🏠',
  '✈️',
  '🍜',
  '☕',
  '🎮',
  '🎵',
  '📷',
  '🎨',
  '❤️',
  '🌱',
  '🌙',
  '☀️',
  '🐛',
  '⚙️',
  '🔒',
  '🗓️',
];

/** Short emoji or symbol; anything longer is not an icon. */
export function normalizeIcon(value: string) {
  const icon = value.trim();
  if (!icon || /[\r\n]/.test(icon)) return '';
  const graphemes =
    typeof Intl.Segmenter === 'function'
      ? [...new Intl.Segmenter().segment(icon)].length
      : [...icon].length;
  return graphemes <= 2 ? icon : '';
}

export function IconPicker({
  value,
  onPick,
  onClose,
}: {
  value: string;
  onPick: (icon: string) => void;
  onClose: () => void;
}) {
  const [custom, setCustom] = useState('');
  return (
    <div
      className="cms-decor-picker"
      role="dialog"
      aria-label="頁面圖示"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <div className="cms-emoji-grid" role="group" aria-label="常用圖示">
        {EMOJI.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`使用 ${emoji}`}
            aria-pressed={emoji === value}
            onClick={() => onPick(emoji)}
          >
            {emoji}
          </button>
        ))}
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const icon = normalizeIcon(custom);
          if (icon) onPick(icon);
        }}
      >
        <input
          aria-label="自訂圖示"
          placeholder="輸入或貼上 emoji"
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
        />
        <button type="submit" disabled={!normalizeIcon(custom)}>
          使用
        </button>
      </form>
      {value && (
        <button
          type="button"
          className="cms-decor-remove"
          onClick={() => onPick('')}
        >
          <Trash2 size={14} aria-hidden="true" /> 移除圖示
        </button>
      )}
    </div>
  );
}

export function CoverPicker({
  value,
  canUpload,
  onPick,
  onUpload,
  onClose,
}: {
  value: string;
  canUpload: boolean;
  onPick: (cover: string) => void;
  onUpload: (file: File) => Promise<void>;
  onClose: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = /^https:\/\/\S+$/i.test(url.trim());
  return (
    <div
      className="cms-decor-picker"
      role="dialog"
      aria-label="頁面封面"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        aria-label="選擇封面圖片"
        onChange={async (event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          if (!chosen) return;
          setBusy(true);
          setError('');
          try {
            await onUpload(chosen);
          } catch (cause) {
            setError(errorText(cause));
          } finally {
            setBusy(false);
          }
        }}
      />
      <button
        type="button"
        disabled={!canUpload || busy}
        onClick={() => file.current?.click()}
      >
        <ImageUp size={16} aria-hidden="true" />
        {busy ? '上傳中…' : '上傳圖片'}
      </button>
      {!canUpload && <p>新頁面儲存後才能上傳封面。</p>}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) onPick(url.trim());
        }}
      >
        <input
          aria-label="封面圖片網址"
          placeholder="https://…"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <button type="submit" disabled={!valid}>
          <Link2 size={14} aria-hidden="true" /> 使用
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {value && (
        <button
          type="button"
          className="cms-decor-remove"
          onClick={() => onPick('')}
        >
          <Trash2 size={14} aria-hidden="true" /> 移除封面
        </button>
      )}
    </div>
  );
}
