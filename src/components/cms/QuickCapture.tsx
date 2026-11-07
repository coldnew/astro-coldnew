import { Inbox, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** ⌥⌘N: jot something into the inbox without leaving the page. */
export function QuickCapture({
  onSave,
  onClose,
}: {
  onSave: (text: string) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const save = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(text);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };
  return (
    <dialog
      ref={dialog}
      className="cms-quick-capture"
      aria-label="快速記錄"
      onClose={onClose}
      onCancel={onClose}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <header>
          <Inbox size={16} aria-hidden="true" />
          <strong>快速記錄到收件匣</strong>
          <button type="button" aria-label="關閉" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <textarea
          aria-label="記錄內容"
          placeholder="想到什麼就寫下來…（⌘Enter 儲存）"
          rows={4}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.metaKey || event.ctrlKey) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void save();
            }
          }}
        />
        {error && (
          <p className="cms-quick-capture-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="submit" disabled={busy || !text.trim()}>
            {busy ? '儲存中…' : '加入收件匣'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
