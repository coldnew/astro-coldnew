import { ListTree, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { sourceEditorFor } from './source-editor';
export type OutlineHeading = {
  id: string;
  depth: number;
  label: string;
  offset: number;
};
const plain = (node: any): string =>
  ['text', 'inlineCode'].includes(node.type)
    ? node.value
    : node.type === 'image'
      ? node.alt || ''
      : (node.children || []).map(plain).join('');
export function documentHeadings(markdown: string): OutlineHeading[] {
  let tree: ReturnType<typeof parseKnowledge>;
  try {
    tree = parseKnowledge(markdown);
  } catch {
    tree = parseKnowledge(markdown, 'md');
  }
  const result: OutlineHeading[] = [];
  const walk = (node: any) => {
    if (node.type === 'heading')
      result.push({
        id: `outline-${node.position.start.offset}`,
        depth: node.depth,
        label: plain(node).trim() || '未命名標題',
        offset: node.position.start.offset,
      });
    else for (const child of node.children || []) walk(child);
  };
  walk(tree);
  return result;
}
const normalize = (value: string) =>
  value
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
export function DocumentOutline({
  markdown,
  mode,
  onSourceJump,
  open: controlledOpen,
  onOpenChange,
  suppressed = false,
  tools,
}: {
  markdown: string;
  mode: string;
  onSourceJump: (offset: number) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  suppressed?: boolean;
  tools?: React.ReactNode;
}) {
  const navId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const focusOnOpen = useRef(false);
  const headings = useMemo(() => documentHeadings(markdown), [markdown]);
  const [active, setActive] = useState('');
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = useCallback(
    (value: boolean) => {
      setLocalOpen(value);
      onOpenChange?.(value);
    },
    [onOpenChange]
  );
  const elementFor = useCallback(
    (heading: OutlineHeading) => {
      const matches = headings.filter(
        (item) =>
          item.depth === heading.depth &&
          normalize(item.label) === normalize(heading.label)
      );
      const index = matches.findIndex((item) => item.id === heading.id);
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>(
          `.cms-editor.visible [data-element-type="${['heading-one', 'heading-two', 'heading-three'][heading.depth - 1]}"]`
        )
      ).filter(
        (element) =>
          normalize(element.textContent || '') === normalize(heading.label)
      );
      return elements[index];
    },
    [headings]
  );
  useEffect(() => {
    let frame = 0;
    const update = () => {
      if (mode === 'markdown') {
        const textarea = sourceEditorFor(
          document.querySelector('.cms-mdx-source')
        );
        if (textarea) {
          const prior = headings.filter(
            (heading) => heading.offset <= textarea.selectionStart
          );
          setActive((prior.at(-1) || headings[0])?.id || '');
        }
        return;
      }
      const selection = window.getSelection();
      const anchor = selection?.anchorNode;
      const container =
        anchor instanceof Element ? anchor : anchor?.parentElement;
      const block = container?.closest(
        '.cms-editor.visible [data-yoopta-block-id]'
      );
      let current: OutlineHeading | undefined;
      for (const heading of headings) {
        const element = elementFor(heading);
        if (!element) continue;
        if (block && document.activeElement?.closest('.yoopta-editor')) {
          if (
            element.contains(anchor ?? null) ||
            element.closest('[data-yoopta-block-id]') === block ||
            element.compareDocumentPosition(block) &
              Node.DOCUMENT_POSITION_FOLLOWING
          )
            current = heading;
        } else if (
          element.getBoundingClientRect().top <=
          (window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 8
            ? window.innerHeight
            : 140)
        )
          current = heading;
      }
      setActive((current || headings[0])?.id || '');
    };
    const scroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // Scrolling follows the viewport, independently of a retained caret.
        if (mode === 'visual') {
          let current: OutlineHeading | undefined;
          for (const heading of headings) {
            const element = elementFor(heading);
            if (
              element &&
              element.getBoundingClientRect().top <=
                (window.scrollY + window.innerHeight >=
                document.documentElement.scrollHeight - 8
                  ? window.innerHeight
                  : 140)
            )
              current = heading;
          }
          setActive((current || headings[0])?.id || '');
        } else update();
      });
    };
    document.addEventListener('selectionchange', update);
    document.addEventListener('mdx-selectionchange', update);
    document.addEventListener('keyup', update);
    document.addEventListener('click', update);
    window.addEventListener('scroll', scroll, { passive: true });
    update();
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('mdx-selectionchange', update);
      document.removeEventListener('keyup', update);
      document.removeEventListener('click', update);
      window.removeEventListener('scroll', scroll);
    };
  }, [headings, mode, elementFor]);
  useEffect(() => {
    if (!active || (!open && !window.matchMedia('(min-width: 1100px)').matches))
      return;
    const container = nav.current;
    const current = container?.querySelector<HTMLElement>('[aria-current]');
    if (!container || !current || !container.getClientRects().length) return;
    // Adjust only the outline scroll; scrollIntoView would also move the note.
    const bounds = container.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.top < bounds.top) container.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom)
      container.scrollTop += item.bottom - bounds.bottom;
  }, [active, open]);
  useEffect(() => {
    if (!open) return;
    if (focusOnOpen.current) {
      (
        nav.current?.querySelector<HTMLElement>('[aria-current]') ||
        nav.current?.querySelector<HTMLElement>(':scope > button')
      )?.focus();
      focusOnOpen.current = false;
    }
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus({ preventScroll: true });
      }
    };
    const outside = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !nav.current?.contains(target) &&
        !trigger.current?.contains(target)
      )
        setOpen(false);
    };
    const blur = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !nav.current?.contains(target) &&
        !trigger.current?.contains(target)
      )
        setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', blur);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', blur);
    };
  }, [open, setOpen]);
  const base = Math.min(...headings.map((heading) => heading.depth), 6);
  return (
    <div className="cms-outline" data-open={open}>
      <button
        type="button"
        ref={trigger}
        className="cms-outline-toggle"
        aria-label="文件目錄"
        aria-controls={navId}
        aria-expanded={open}
        onClick={(event) => {
          focusOnOpen.current = event.detail === 0;
          setOpen(!open);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            focusOnOpen.current = true;
            setOpen(true);
          }
        }}
      >
        <ListTree size={17} />
        <span className="cms-outline-current">
          {headings.find((heading) => heading.id === active)?.label ||
            '本頁目錄'}
        </span>
      </button>
      {!suppressed &&
        createPortal(
          <nav
            id={navId}
            ref={nav}
            aria-label="文件目錄"
            className="cms-outline-nav cms-workspace-surface"
            data-open={open}
          >
            {tools}
            <header>
              <strong>本頁目錄</strong>
              <button
                type="button"
                aria-label="關閉文件目錄"
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus({ preventScroll: true });
                }}
              >
                <X size={15} />
              </button>
            </header>
            {!headings.length && (
              <p>尚無章節標題。輸入 # 或新增標題區塊以建立文件結構。</p>
            )}
            {headings.map((heading) => (
              <button
                type="button"
                key={heading.id}
                data-level={heading.depth - base}
                style={{
                  paddingInlineStart:
                    Math.max(0, heading.depth - base) * 12 + 10,
                }}
                aria-current={active === heading.id ? 'location' : undefined}
                onClick={() => {
                  const element =
                    mode === 'visual' ? elementFor(heading) : undefined;
                  if (element)
                    element.scrollIntoView({
                      block: 'start',
                      behavior: window.matchMedia(
                        '(prefers-reduced-motion: reduce)'
                      ).matches
                        ? 'auto'
                        : 'smooth',
                    });
                  else onSourceJump(heading.offset);
                  setActive(heading.id);
                  setOpen(false);
                }}
              >
                {heading.label}
              </button>
            ))}
          </nav>,
          document.body
        )}
    </div>
  );
}
