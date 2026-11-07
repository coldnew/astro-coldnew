import { ExternalLink, Maximize2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

/**
 * A linked page beside the current one, rendered by the private preview, so
 * reading it never leaves (or risks) the page being edited.
 */
export function SidePeek({
  page,
  appUrl,
  onOpen,
  onClose,
}: {
  page: { id: string; title: string; icon?: string };
  appUrl: string;
  onOpen: () => void;
  onClose: () => void;
}) {
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <aside className="cms-side-peek" aria-label={`側邊預覽：${page.title}`}>
      <header>
        <strong>
          {page.icon && <span aria-hidden="true">{page.icon} </span>}
          {page.title || '未命名筆記'}
        </strong>
        <button
          type="button"
          title="在主畫面開啟"
          aria-label="在主畫面開啟"
          onClick={onOpen}
        >
          <Maximize2 size={15} aria-hidden="true" />
        </button>
        <a
          href={appUrl}
          target="_blank"
          rel="noreferrer"
          title="在新分頁開啟"
          aria-label="在新分頁開啟"
        >
          <ExternalLink size={15} aria-hidden="true" />
        </a>
        <button
          ref={closeButton}
          type="button"
          title="關閉（Esc）"
          aria-label="關閉側邊預覽"
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <iframe
        key={page.id}
        title={`預覽：${page.title}`}
        src={`/preview?page=${encodeURIComponent(page.id)}`}
      />
    </aside>
  );
}
