import { Check, ChevronDown, Copy, Trash2, WrapText } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ThemedToken } from 'shiki';
import { copyText } from './browser-utils';
import {
  highlightCode,
  indentCode,
  replaceCodeLanguage,
} from './code-highlight';
import { replaceCodeBody } from './mdx-adapter';

const languages = {
  tree: '目錄樹',
  eix: 'eix 套件輸出',
  console: '終端機',
  qml: 'QML',
  verilog: 'Verilog',
  newlisp: 'newLISP',
  org: 'Org 範例',
  snippet: 'Yasnippet',
  mail: '郵件',
  text: '純文字',
  sh: 'Shell',
  bash: 'Bash',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  tsx: 'TSX',
  jsx: 'JSX',
  cpp: 'C++',
  c: 'C',
  java: 'Java',
  python: 'Python',
  clojure: 'Clojure',
  clojurescript: 'ClojureScript',
  'emacs-lisp': 'Emacs Lisp',
  json: 'JSON',
  jsonc: 'JSONC',
  yaml: 'YAML',
  html: 'HTML',
  xml: 'XML',
  css: 'CSS',
  cmake: 'CMake',
  makefile: 'Makefile',
  diff: 'Diff',
  markdown: 'Markdown',
};

export function CodeEditor({
  source,
  value,
  language,
  meta,
  onChange,
  onDelete,
}: {
  source: string;
  value: string;
  language: string;
  meta?: string | null;
  onChange: (source: string) => void;
  onDelete?: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const overlay = useRef<HTMLPreElement>(null);
  const composing = useRef(false);
  const pendingSelection = useRef<{
    value: string;
    start: number;
    end: number;
    direction?: HTMLTextAreaElement['selectionDirection'];
  } | null>(null);
  const [wrap, setWrap] = useState(false);
  const [draft, setDraft] = useState(value);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [highlight, setHighlight] = useState<{
    value: string;
    language: string;
    tokens: ThemedToken[][];
  } | null>(null);
  const title = /title=(?:"([^"]+)"|'([^']+)'|([^\s]+))/.exec(meta || '');
  useEffect(() => {
    if (!composing.current) setDraft(value);
  }, [value]);
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      highlightCode(draft, language, meta ?? '')
        .then((tokens) => {
          if (current && tokens)
            setHighlight({ value: draft, language, tokens });
        })
        .catch(() => {
          /* Keep the exact plain text if a grammar cannot load. */
        });
    }, 80);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [draft, language, meta]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Content and wrapping change the rendered textarea scrollHeight.
  useLayoutEffect(() => {
    const resize = () => {
      if (!input.current) return;
      const { scrollTop, scrollLeft } = input.current;
      // Measuring needs a collapsed textarea; the canvas keeps its height
      // meanwhile, or the shorter page makes the browser scroll it (Safari,
      // Firefox: editing a code block near the page end jumped the view).
      const canvas = input.current.parentElement;
      const heldHeight = canvas?.style.minHeight ?? '';
      if (canvas) canvas.style.minHeight = `${canvas.offsetHeight}px`;
      input.current.style.height = '0px';
      input.current.style.height = `${Math.max(68, Math.min(620, input.current.scrollHeight))}px`;
      if (canvas) canvas.style.minHeight = heldHeight;
      input.current.scrollTop = scrollTop;
      input.current.scrollLeft = scrollLeft;
      if (overlay.current) {
        overlay.current.style.width = `${input.current.clientWidth}px`;
        overlay.current.style.height = `${input.current.clientHeight}px`;
        overlay.current.scrollTop = input.current.scrollTop;
        overlay.current.scrollLeft = input.current.scrollLeft;
      }
    };
    resize();
    let lastWidth = 0;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width || 0;
      if (Math.abs(width - lastWidth) > 0.5) {
        lastWidth = width;
        resize();
      }
    });
    if (input.current?.parentElement)
      observer.observe(input.current.parentElement);
    return () => observer.disconnect();
  }, [draft, wrap]);
  useLayoutEffect(() => {
    const pending = pendingSelection.current;
    if (!composing.current && pending?.value === draft) {
      input.current?.setSelectionRange(
        pending.start,
        pending.end,
        pending.direction
      );
      pendingSelection.current = null;
    }
  }, [draft]);
  useEffect(() => {
    if (!copied && !copyFailed) return;
    const timer = setTimeout(() => {
      setCopied(false);
      setCopyFailed(false);
    }, 1800);
    return () => clearTimeout(timer);
  }, [copied, copyFailed]);
  const tokens =
    highlight?.value === draft && highlight.language === language
      ? highlight.tokens
      : null;
  let lineOffset = 0;
  const lines = tokens?.map((tokens) => {
    const line = { key: lineOffset, tokens };
    lineOffset +=
      tokens.reduce((length, token) => length + token.content.length, 0) + 1;
    return line;
  });
  return (
    <div className={`cms-code-editor${wrap ? ' wrap' : ''}`}>
      <div className="cms-code-toolbar">
        <label className="cms-code-language">
          <select
            aria-label="程式碼語言"
            value={language || 'text'}
            onChange={(event) =>
              onChange(replaceCodeLanguage(source, event.target.value))
            }
          >
            {!(language in languages) && language && (
              <option value={language}>{language}</option>
            )}
            {Object.entries(languages).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown size={12} aria-hidden="true" />
        </label>
        {title && (
          <span className="cms-code-filename">
            {title[1] || title[2] || title[3]}
          </span>
        )}
        <div className="cms-code-actions">
          {onDelete && (
            <button
              type="button"
              aria-label="刪除程式碼區塊"
              title="刪除程式碼區塊"
              onClick={onDelete}
            >
              <Trash2 size={15} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            aria-label="程式碼自動換行"
            title="自動換行"
            aria-pressed={wrap}
            onClick={() => setWrap(!wrap)}
          >
            <WrapText size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="複製程式碼"
            title={copied ? '已複製' : copyFailed ? '複製失敗' : '複製程式碼'}
            onClick={async () => {
              try {
                await copyText(draft);
                setCopied(true);
              } catch {
                setCopyFailed(true);
              }
            }}
          >
            {copied ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <Copy size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <div className="cms-code-canvas">
        <pre ref={overlay} aria-hidden="true">
          <code>
            {lines
              ? lines.map((line, index) => (
                  <span className="cms-code-line" key={line.key}>
                    {line.tokens.map((token) => (
                      <span
                        key={token.offset}
                        style={{
                          color: token.color,
                          // Used by the dark theme (cms.css).
                          ['--code-dark' as string]: (
                            token.htmlStyle as
                              | Record<string, string>
                              | undefined
                          )?.['--shiki-dark'],
                          fontWeight:
                            (token.fontStyle ?? 0) & 2 ? 600 : undefined,
                        }}
                        data-code-kind={token.htmlAttrs?.['data-code-kind']}
                      >
                        {token.content}
                      </span>
                    ))}
                    {index < lines.length - 1 ? '\n' : ''}
                  </span>
                ))
              : draft}
            {'\n'}
          </code>
        </pre>
        <textarea
          ref={input}
          aria-label="程式碼內容"
          value={draft}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap={wrap ? 'soft' : 'off'}
          onScroll={(event) => {
            if (overlay.current) {
              overlay.current.scrollTop = event.currentTarget.scrollTop;
              overlay.current.scrollLeft = event.currentTarget.scrollLeft;
            }
          }}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(event) => {
            composing.current = false;
            const element = event.currentTarget;
            setDraft(element.value);
            pendingSelection.current = {
              value: element.value,
              start: element.selectionStart,
              end: element.selectionEnd,
              direction: element.selectionDirection,
            };
            if (element.value !== value)
              onChange(replaceCodeBody(source, element.value));
          }}
          onSelect={(event) => {
            const element = event.currentTarget;
            const pending = pendingSelection.current;
            if (pending?.value === element.value) {
              pending.start = element.selectionStart;
              pending.end = element.selectionEnd;
              pending.direction = element.selectionDirection;
            }
          }}
          onChange={(event) => {
            const element = event.currentTarget;
            setDraft(element.value);
            pendingSelection.current = composing.current
              ? null
              : {
                  value: element.value,
                  start: element.selectionStart,
                  end: element.selectionEnd,
                  direction: element.selectionDirection,
                };
            if (!composing.current)
              onChange(replaceCodeBody(source, element.value));
          }}
          onKeyDown={(event) => {
            if (
              event.key !== 'Tab' ||
              composing.current ||
              event.nativeEvent.isComposing
            )
              return;
            event.preventDefault();
            event.stopPropagation();
            const { selectionStart: start, selectionEnd: end } =
              event.currentTarget;
            const next = indentCode(draft, start, end, event.shiftKey);
            if (next.value !== draft) {
              pendingSelection.current = next;
              setDraft(next.value);
              onChange(replaceCodeBody(source, next.value));
            } else input.current?.setSelectionRange(next.start, next.end);
          }}
        />
      </div>
    </div>
  );
}
