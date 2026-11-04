import { Check, ChevronDown, Copy, WrapText } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ThemedToken } from 'shiki';
import { highlightCode, replaceCodeLanguage } from './code-highlight';
import { replaceCodeBody } from './mdx-adapter';

const languages = {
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
}: {
  source: string;
  value: string;
  language: string;
  meta?: string | null;
  onChange: (source: string) => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const overlay = useRef<HTMLPreElement>(null);
  const [wrap, setWrap] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [highlight, setHighlight] = useState<{
    value: string;
    language: string;
    tokens: ThemedToken[][];
  } | null>(null);
  const title = /title=(?:"([^"]+)"|'([^']+)'|([^\s]+))/.exec(meta || '');
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      highlightCode(value, language)
        .then((tokens) => {
          if (current && tokens) setHighlight({ value, language, tokens });
        })
        .catch(() => {
          /* Keep the exact plain text if a grammar cannot load. */
        });
    }, 80);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [value, language]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Content and wrapping change the rendered textarea scrollHeight.
  useLayoutEffect(() => {
    const resize = () => {
      if (!input.current) return;
      input.current.style.height = '0px';
      input.current.style.height = `${Math.max(68, Math.min(620, input.current.scrollHeight))}px`;
      if (overlay.current) {
        overlay.current.style.width = `${input.current.clientWidth}px`;
        overlay.current.style.height = `${input.current.clientHeight}px`;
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
  }, [value, wrap]);
  useEffect(() => {
    if (!copied && !copyFailed) return;
    const timer = setTimeout(() => {
      setCopied(false);
      setCopyFailed(false);
    }, 1800);
    return () => clearTimeout(timer);
  }, [copied, copyFailed]);
  const tokens =
    highlight?.value === value && highlight.language === language
      ? highlight.tokens
      : null;
  let lineOffset = 0;
  const lines = tokens?.map((tokens) => {
    const line = { key: lineOffset, tokens };
    lineOffset +=
      tokens.reduce((length, token) => length + token.content.length, 0) + 1;
    return line;
  });
  const insert = (text: string, start: number, end: number, caret: number) => {
    onChange(
      replaceCodeBody(source, value.slice(0, start) + text + value.slice(end))
    );
    requestAnimationFrame(() => input.current?.setSelectionRange(caret, caret));
  };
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
                await navigator.clipboard.writeText(value);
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
                      <span key={token.offset} style={{ color: token.color }}>
                        {token.content}
                      </span>
                    ))}
                    {index < lines.length - 1 ? '\n' : ''}
                  </span>
                ))
              : value}
            {'\n'}
          </code>
        </pre>
        <textarea
          ref={input}
          aria-label="程式碼內容"
          value={value}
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
          onChange={(event) =>
            onChange(replaceCodeBody(source, event.target.value))
          }
          onKeyDown={(event) => {
            if (event.key !== 'Tab') return;
            event.preventDefault();
            event.stopPropagation();
            const { selectionStart: start, selectionEnd: end } =
              event.currentTarget;
            if (event.shiftKey) {
              const lineStart = value.lastIndexOf('\n', start - 1) + 1;
              const remove =
                /^(?: {1,2}|\t)/.exec(value.slice(lineStart))?.[0].length || 0;
              if (remove)
                insert(
                  '',
                  lineStart,
                  lineStart + remove,
                  Math.max(lineStart, start - remove)
                );
            } else insert('  ', start, end, start + 2);
          }}
        />
      </div>
    </div>
  );
}
