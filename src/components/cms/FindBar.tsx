import type { YooEditor } from '@yoopta/editor';
import { ChevronDown, ChevronRight, ChevronUp, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Editor, type Range as SlateRange, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';

/** Case-insensitive matches of `query` in `text`, as [start, end) pairs. */
export function findMatches(text: string, query: string): [number, number][] {
  if (!query) return [];
  const pattern = new RegExp(
    query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    'giu'
  );
  return [...text.matchAll(pattern)].map((match) => [
    match.index,
    match.index + match[0].length,
  ]);
}

type Match = { blockId: string; range: Range };

/** Visible editor text per block, mapped back to DOM text nodes. */
function collectMatches(root: HTMLElement, query: string): Match[] {
  const matches: Match[] = [];
  for (const block of root.querySelectorAll<HTMLElement>(
    '[data-yoopta-block-id]'
  )) {
    // Nested blocks are searched on their own.
    if (block.parentElement?.closest('[data-yoopta-block-id]')) continue;
    const blockId = block.dataset.yooptaBlockId ?? '';
    const nodes: { node: Text; start: number }[] = [];
    let text = '';
    for (const leaf of block.querySelectorAll('[data-slate-string="true"]'))
      for (const node of leaf.childNodes)
        if (node instanceof Text) {
          nodes.push({ node, start: text.length });
          text += node.data;
        }
    const at = (offset: number, end: boolean) => {
      const entry =
        nodes.findLast((item) =>
          end ? item.start < offset : item.start <= offset
        ) ?? nodes[0];
      return { node: entry.node, offset: offset - entry.start };
    };
    for (const [start, end] of findMatches(text, query)) {
      const range = document.createRange();
      const from = at(start, false);
      const to = at(end, true);
      range.setStart(from.node, from.offset);
      range.setEnd(to.node, to.offset);
      matches.push({ blockId, range });
    }
  }
  return matches;
}

const highlights = () =>
  (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS
    ?.highlights;
const Highlight = (globalThis as { Highlight?: new (...r: Range[]) => unknown })
  .Highlight;

/**
 * Find (⌘F) and replace (⌘⇧H) in the visual editor. Matches are highlighted
 * with the CSS Custom Highlight API, so the document DOM is never changed;
 * replacements are Slate edits and save like any other typing.
 */
export function FindBar({
  editor,
  root,
  initialQuery,
  replaceOpen: initialReplace,
  onClose,
}: {
  editor: YooEditor;
  root: () => HTMLElement | null;
  initialQuery: string;
  replaceOpen: boolean;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [replacement, setReplacement] = useState('');
  const [showReplace, setShowReplace] = useState(initialReplace);
  const [matches, setMatches] = useState<Match[]>([]);
  const [current, setCurrent] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Esc closes the bar from its fields and also from the page text (after
  // clicking back into it, or when the editor takes focus back), before the
  // editor's own Esc. Menus and dialogs keep their Esc.
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      const target = document.activeElement;
      if (
        !target ||
        // Nothing focused counts too: the editor drops focus to the body for
        // a moment when Backspace removes a line.
        !(
          target === document.body ||
          bar.current?.contains(target) ||
          root()?.contains(target)
        ) ||
        target.closest('[role="menu"],[role="dialog"],[role="listbox"]') ||
        // The / and page-link menus keep focus in the text; Esc is theirs.
        document.querySelector('.cms-slash-menu')
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [root]);
  // ⌘⇧H while the bar is open reveals the replace row.
  useEffect(() => {
    if (initialReplace) setShowReplace(true);
  }, [initialReplace]);

  const refresh = useCallback(() => {
    const element = root();
    setMatches(element && query ? collectMatches(element, query) : []);
  }, [query, root]);
  useEffect(() => {
    refresh();
    const update = () => requestAnimationFrame(refresh);
    editor.on('change', update);
    return () => editor.off('change', update);
  }, [editor, refresh]);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  useEffect(() => {
    setCurrent((index) =>
      matches.length ? Math.min(index, matches.length - 1) : 0
    );
  }, [matches]);

  // Paint matches; the current one gets its own highlight.
  useEffect(() => {
    const registry = highlights();
    if (!registry || !Highlight) return;
    registry.set(
      'note-find',
      new Highlight(...matches.map((match) => match.range))
    );
    const active = matches[current];
    if (active) {
      registry.set('note-find-current', new Highlight(active.range));
      const box = active.range.getBoundingClientRect();
      if (box.top < 80 || box.bottom > window.innerHeight - 40)
        window.scrollBy({
          top: box.top - window.innerHeight / 3,
          behavior: 'smooth',
        });
    } else registry.delete('note-find-current');
    return () => {
      registry.delete('note-find');
      registry.delete('note-find-current');
    };
  }, [matches, current]);

  const move = (step: number) =>
    matches.length &&
    setCurrent((index) => (index + step + matches.length) % matches.length);

  const slateRange = (match: Match) => {
    const slate = editor.blockEditorsMap[match.blockId];
    if (!slate) return null;
    const range = ReactEditor.toSlateRange(slate as ReactEditor, match.range, {
      exactMatch: false,
      suppressThrow: true,
    }) as SlateRange | null;
    return range ? { slate, range } : null;
  };
  const replaceOne = () => {
    const match = matches[current];
    const target = match && slateRange(match);
    if (!target) return;
    Transforms.select(target.slate, target.range);
    Transforms.insertText(target.slate, replacement);
  };
  const replaceAll = () => {
    // Back to front, so earlier ranges in the same block stay valid.
    const targets = matches.map(slateRange).filter(Boolean).reverse() as {
      slate: Editor;
      range: SlateRange;
    }[];
    for (const { slate, range } of targets)
      Editor.withoutNormalizing(slate, () => {
        Transforms.select(slate, range);
        Transforms.insertText(slate, replacement);
      });
  };

  return (
    <div ref={bar} className="cms-find" role="search" aria-label="在此頁尋找">
      <button
        type="button"
        className="cms-find-toggle"
        aria-label={showReplace ? '隱藏取代' : '顯示取代'}
        aria-expanded={showReplace}
        onClick={() => setShowReplace((open) => !open)}
      >
        {showReplace ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
      <div className="cms-find-fields">
        <div className="cms-find-row">
          <input
            ref={input}
            aria-label="尋找"
            placeholder="在此頁尋找"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setCurrent(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                move(event.shiftKey ? -1 : 1);
              }
            }}
          />
          <output className="cms-find-count" aria-live="polite">
            {query
              ? matches.length
                ? `${current + 1}／${matches.length}`
                : '沒有結果'
              : ''}
          </output>
          <button
            type="button"
            aria-label="上一個"
            disabled={!matches.length}
            onClick={() => move(-1)}
          >
            <ChevronUp size={15} />
          </button>
          <button
            type="button"
            aria-label="下一個"
            disabled={!matches.length}
            onClick={() => move(1)}
          >
            <ChevronDown size={15} />
          </button>
          <button type="button" aria-label="關閉尋找" onClick={onClose}>
            <X size={15} />
          </button>
        </div>
        {showReplace && (
          <div className="cms-find-row">
            <input
              aria-label="取代為"
              placeholder="取代為"
              value={replacement}
              onChange={(event) => setReplacement(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  replaceOne();
                }
              }}
            />
            <button
              type="button"
              disabled={!matches.length}
              onClick={replaceOne}
            >
              取代
            </button>
            <button
              type="button"
              disabled={!matches.length}
              onClick={replaceAll}
            >
              全部取代
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
