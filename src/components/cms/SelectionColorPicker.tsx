import type { YooEditor } from '@yoopta/editor';
import { Check, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Editor, type Range, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';
import {
  markClass,
  NOTE_COLOR_LABELS,
  NOTE_COLORS,
  type NoteColor,
} from '../../lib/note-colors';
import { type ColorMarkName, rangeColor, setColor } from './text-format';

export type SelectionColorTarget = {
  blockId: string;
  slate: ReactEditor;
  range: Range;
  text: string;
  children: string;
  document: number;
  input: number;
  anchor: { left: number; bottom: number };
};

const labelFor = (color: string | null) =>
  color === null
    ? '混合'
    : color
      ? (NOTE_COLOR_LABELS[color as NoteColor] ?? '未知顏色')
      : '預設';

/** A remembered selection survives focusing the palette; no DOM-to-MDX edits. */
export function SelectionColorPicker({
  editor,
  target,
  isCurrent,
  onClose,
}: {
  editor: YooEditor;
  target: SelectionColorTarget;
  isCurrent: () => boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const restoreRange = useRef(target.range);
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const close = useRef(onClose);
  close.current = onClose;
  const title = useId();
  const [error, setError] = useState('');
  const [position, setPosition] = useState({
    left: 16,
    top: target.anchor.bottom + 6,
  });
  const [values] = useState(() => ({
    color: rangeColor(target.slate, target.range, 'color'),
    bg: rangeColor(target.slate, target.range, 'bg'),
  }));
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLButtonElement>('[data-initial-focus]')?.focus();
    const place = () => {
      if (!element) return;
      const bounds = element.getBoundingClientRect();
      const viewport = window.visualViewport;
      const left = viewport?.offsetLeft ?? 0;
      const top = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? innerWidth;
      const height = viewport?.height ?? innerHeight;
      setPosition({
        left: Math.max(
          left + 16,
          Math.min(target.anchor.left, left + width - bounds.width - 16)
        ),
        top: Math.max(
          top + 16,
          Math.min(target.anchor.bottom + 6, top + height - bounds.height - 16)
        ),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
      element?.close();
      requestAnimationFrame(() => {
        if (
          !current.current() ||
          editor.readOnly ||
          editor.blockEditorsMap[target.blockId] !== target.slate
        )
          return;
        try {
          ReactEditor.focus(target.slate);
          Transforms.select(target.slate, restoreRange.current);
          const range = ReactEditor.toDOMRange(
            target.slate,
            restoreRange.current
          );
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(range);
        } catch {
          // A removed or replaced block must not receive the old selection.
        }
      });
    };
  }, [editor, target]);
  const apply = (mark: ColorMarkName, color: NoteColor | '') => {
    if (
      !current.current() ||
      editor.readOnly ||
      editor.blockEditorsMap[target.blockId] !== target.slate ||
      JSON.stringify(target.slate.children) !== target.children
    ) {
      setError('原文已變更，沒有套用顏色；請關閉後重新選取。');
      return;
    }
    try {
      if (values[mark] !== color) {
        const range = Editor.rangeRef(target.slate, target.range, {
          affinity: 'inward',
        });
        try {
          editor.withoutMergingHistory(() =>
            setColor(target.slate, target.range, mark, color)
          );
        } finally {
          restoreRange.current = range.unref() ?? target.range;
        }
      }
      close.current();
    } catch {
      setError('選取範圍已失效，請關閉後重新選取文字。');
    }
  };
  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
        '[role="radio"]'
      ),
    ];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = index + 1;
        break;
      case 'ArrowLeft':
        next = index - 1;
        break;
      case 'ArrowDown':
        next = index + 5;
        break;
      case 'ArrowUp':
        next = index - 5;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = buttons.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    buttons[(next + buttons.length) % buttons.length]?.focus();
  };
  return createPortal(
    <dialog
      ref={dialog}
      className="cms-selection-colors"
      aria-labelledby={title}
      style={{ left: position.left, top: position.top }}
      onCancel={(event) => {
        event.preventDefault();
        close.current();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          close.current();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            close.current();
        }
      }}
    >
      <header>
        <h2 id={title}>文字顏色與背景</h2>
        <button type="button" aria-label="關閉顏色選單" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <p className="cms-selection-colors-quote">
        <span className="cms-sr-only">選取文字：</span>
        {target.text}
      </p>
      {(
        [
          ['color', '文字顏色'],
          ['bg', '背景顏色'],
        ] as const
      ).map(([mark, label]) => (
        <section key={mark}>
          <h3>
            {label}
            <span>{labelFor(values[mark])}</span>
          </h3>
          <div
            role="radiogroup"
            aria-label={label}
            className="cms-selection-color-grid"
            onKeyDown={navigate}
          >
            {(['', ...NOTE_COLORS] as const).map((color, index) => (
              <button
                key={color || 'default'}
                type="button"
                role="radio"
                aria-checked={values[mark] === color}
                aria-label={`${label}：${labelFor(color)}`}
                title={`${label}：${labelFor(color)}`}
                tabIndex={
                  values[mark] === color ||
                  (values[mark] === null && index === 0)
                    ? 0
                    : -1
                }
                data-initial-focus={
                  mark === 'color' &&
                  (values.color === color ||
                    (values.color === null && index === 0))
                    ? ''
                    : undefined
                }
                onClick={() => apply(mark, color)}
              >
                <span
                  className={
                    mark === 'color'
                      ? markClass(color)
                      : markClass(undefined, color)
                  }
                  aria-hidden="true"
                >
                  A
                </span>
                {values[mark] === color && (
                  <Check size={10} aria-hidden="true" />
                )}
              </button>
            ))}
          </div>
        </section>
      ))}
      {error && <p role="alert">{error}</p>}
    </dialog>,
    document.body
  );
}
