import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  type PagePublication,
  PUBLICATION_LABELS,
  pagePublicationState,
} from './publication-status';

type Chapter = { id: string; path: string; title: string };

/** "Zybo 開發記錄: 硬體介紹" under "Zybo 開發記錄" reads as "硬體介紹". */
export function chapterName(title: string, series: string) {
  if (!series || !title.toLowerCase().startsWith(series.toLowerCase()))
    return title;
  return title.slice(series.length).replace(/^[\s:：\-–—|]+/, '') || title;
}

/**
 * The chapter list on a series page: the child pages in tree order, each
 * with its number and where it stands on the blog, plus "next chapter".
 */
export function SeriesView({
  title: seriesTitle,
  chapters,
  publication,
  onOpen,
  onAdd,
}: {
  title: string;
  chapters: Chapter[];
  publication: Record<string, PagePublication>;
  onOpen: (path: string) => void;
  onAdd: (title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await onAdd(title.trim() || `第 ${chapters.length + 1} 篇`);
      setTitle('');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="cms-series" aria-label="系列章節">
      <header>
        <strong>系列章節</strong>
        <span>{chapters.length} 篇 · 順序跟著頁面樹</span>
      </header>
      {chapters.length ? (
        <ol>
          {chapters.map((chapter, index) => {
            const state = pagePublicationState(chapter.id, publication, true);
            return (
              <li key={chapter.id}>
                <button type="button" onClick={() => onOpen(chapter.path)}>
                  <span className="cms-series-number">{index + 1}</span>
                  <span className="cms-series-title">
                    {chapterName(chapter.title, seriesTitle)}
                  </span>
                  <span className={`cms-series-state is-${state}`}>
                    {PUBLICATION_LABELS[state]}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : (
        <p>還沒有章節。新增第一篇，或把現有文章拖到這一頁底下。</p>
      )}
      <form
        className="cms-series-add"
        onSubmit={(event) => {
          event.preventDefault();
          void add();
        }}
      >
        <input
          aria-label="下一篇標題"
          placeholder={`第 ${chapters.length + 1} 篇標題`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <button type="submit" disabled={busy}>
          <Plus size={16} aria-hidden="true" />
          {busy ? '建立中…' : '新增下一篇'}
        </button>
      </form>
    </section>
  );
}
