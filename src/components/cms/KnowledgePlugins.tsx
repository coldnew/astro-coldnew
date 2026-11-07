import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import {
  ChevronRight,
  Code2,
  Columns2,
  FileCode2,
  MessageSquare,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  ALERT_STYLES,
  ALERT_TYPES,
  parseKnowledge,
} from '../../lib/knowledge-syntax';
import { CalloutIcon } from '../CalloutIcon';
import { uniqueId } from './browser-utils';
import { CodeEditor } from './CodeEditor';
import { deleteEditorBlocks } from './editor-deletion';
import { replaceCodeBody } from './mdx-adapter';

function CalloutEditor({
  element,
  attributes,
  children,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const props = element.props ?? {};
  const update = (patch: Record<string, unknown>) =>
    editor.updateElement({
      blockId,
      type: element.type,
      props: { ...props, ...patch },
    });
  return (
    <aside
      {...attributes}
      className={`cms-knowledge-callout cms-callout-${props.kind} note-callout note-callout-${props.kind}`}
      data-knowledge="callout"
    >
      <span
        contentEditable={false}
        className="cms-callout-icon note-callout-icon"
        aria-hidden="true"
      >
        <CalloutIcon
          type={props.kind}
          alert={props.syntax === 'jsx' ? undefined : props.alert}
        />
      </span>
      <div className="cms-callout-content note-callout-content">
        <details contentEditable={false} className="cms-callout-settings">
          <summary aria-label="Callout 設定" title="Callout 設定">
            <MoreHorizontal size={16} aria-hidden="true" />
          </summary>
          <div className="cms-knowledge-controls">
            <label>
              類型{' '}
              <select
                aria-label="Callout 類型"
                value={props.syntax === 'jsx' ? props.kind : props.alert}
                onChange={(event) =>
                  update(
                    props.syntax === 'jsx'
                      ? { kind: event.target.value }
                      : {
                          alert: event.target.value,
                          kind: ALERT_STYLES[
                            event.target.value as keyof typeof ALERT_STYLES
                          ],
                        }
                  )
                }
              >
                {(props.syntax === 'jsx'
                  ? ['info', 'success', 'warn', 'error']
                  : ALERT_TYPES
                ).map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label>
              標題{' '}
              <input
                aria-label="Callout 標題"
                value={props.title || ''}
                onChange={(event) => update({ title: event.target.value })}
              />
            </label>
          </div>
        </details>
        {(props.title || props.syntax !== 'jsx') && (
          <p className="note-callout-title" contentEditable={false}>
            {props.title || props.alert}
          </p>
        )}
        <div className="cms-knowledge-body note-callout-body">{children}</div>
      </div>
    </aside>
  );
}

function MermaidPreview({ source }: { source: string }) {
  const [svg, setSvg] = useState('');
  const preview = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!preview.current) return;
    preview.current.replaceChildren();
    if (svg) {
      const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
      preview.current.append(document.documentElement);
    }
  }, [svg]);
  const [error, setError] = useState('');
  const renderId = useRef(`cms-mermaid-${uniqueId()}`);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const mermaid = (await import('mermaid')).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
        });
        const result = await mermaid.render(renderId.current, source);
        if (!cancelled) {
          setSvg(result.svg);
          setError('');
        }
      } catch (err) {
        if (!cancelled) {
          setSvg('');
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source]);
  // Mermaid strict mode produces the preview; SVG is never persisted as document content.
  return error ? (
    <p role="status" className="cms-error">
      圖表無法預覽：{error}
    </p>
  ) : (
    <div className="cms-mermaid-preview" ref={preview} />
  );
}

/** ```math blocks: the same MathML the Blog renders, updated as you type. */
function MathPreview({ tex }: { tex: string }) {
  const [html, setHtml] = useState('');
  useEffect(() => {
    let live = true;
    import('katex')
      .then(({ default: katex }) => {
        if (live)
          setHtml(
            katex.renderToString(tex, {
              displayMode: true,
              output: 'mathml',
              throwOnError: false,
              strict: 'ignore',
            })
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [tex]);
  return (
    <div
      className="cms-math-preview"
      role="img"
      aria-label="公式預覽"
      // KaTeX output (trust disabled): MathML only, no scripts or links.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: generated by KaTeX from the block's TeX
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function SourceEditor({
  element,
  attributes,
  children,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const props = element.props ?? {};
  const source = String(props.source ?? '');
  if (props.kind === 'excerpt')
    return (
      <div
        {...attributes}
        data-knowledge="source"
        data-source-kind="excerpt"
        className="cms-knowledge-source cms-excerpt-boundary"
      >
        <div contentEditable={false}>
          <div className="cms-excerpt-label">
            <span>摘要分界</span>
          </div>
          <small>
            未設定對外摘要或手動摘要時，取第一個分界前的文字；文章仍顯示全文。
          </small>
          <button
            type="button"
            className="cms-source-delete"
            aria-label="刪除摘要分界"
            title="刪除摘要分界"
            onClick={() => deleteEditorBlocks(editor, [blockId])}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    );
  let code:
    | { value: string; lang?: string | null; meta?: string | null }
    | undefined;
  try {
    const node = parseKnowledge(source).children[0];
    if (node?.type === 'code') code = node;
  } catch {
    /* Local raw edits can temporarily be invalid. */
  }
  const isCode = props.kind !== 'raw' && Boolean(code);
  if (props.kind === 'code' && code)
    return (
      <div {...attributes} data-knowledge="source" className="cms-code-block">
        <div contentEditable={false}>
          <CodeEditor
            source={source}
            value={code.value}
            language={code.lang || 'text'}
            meta={code.meta}
            onDelete={() => deleteEditorBlocks(editor, [blockId])}
            onChange={(next) =>
              editor.updateElement({
                blockId,
                type: element.type,
                props: { ...props, source: next },
              })
            }
          />
          {code.lang === 'math' && <MathPreview tex={code.value} />}
        </div>
        {children}
      </div>
    );
  return (
    <div
      {...attributes}
      data-knowledge="source"
      className="cms-knowledge-source"
      data-source-kind={props.kind}
    >
      <div contentEditable={false}>
        <button
          type="button"
          className="cms-source-delete"
          aria-label="刪除原始碼區塊"
          title="刪除此區塊"
          onClick={() => deleteEditorBlocks(editor, [blockId])}
        >
          <Trash2 size={15} />
        </button>
        <details
          className="cms-source-content"
          open={!['mermaid', 'definition', 'excerpt'].includes(props.kind)}
        >
          <summary>{props.label || 'MDX 原始碼區塊'}</summary>
          <label>
            <textarea
              aria-label={
                props.kind === 'mermaid'
                  ? 'Mermaid 原始碼'
                  : `${props.label || 'MDX'} 原始碼區塊`
              }
              spellCheck={false}
              value={isCode ? code?.value : source}
              onChange={(event) =>
                editor.updateElement({
                  blockId,
                  type: element.type,
                  props: {
                    ...props,
                    source: isCode
                      ? replaceCodeBody(source, event.target.value)
                      : event.target.value,
                  },
                })
              }
            />
          </label>
        </details>
        {props.kind === 'mermaid' && (
          <MermaidPreview source={code?.value ?? ''} />
        )}
        {props.kind === 'raw' && (
          <small>保留原始 MDX；其他段落仍可視覺編輯。</small>
        )}
      </div>
      {children}
    </div>
  );
}

export const KnowledgeCallout = new YooptaPlugin<{
  'knowledge-callout': SlateElement;
  'knowledge-paragraph': SlateElement;
}>({
  type: 'KnowledgeCallout',
  elements: {
    'knowledge-callout': {
      render: CalloutEditor,
      asRoot: true,
      children: ['knowledge-paragraph'],
      props: { syntax: 'alert', alert: 'NOTE', kind: 'info', title: '' },
    },
    'knowledge-paragraph': {
      render: ({ attributes, children }) => <p {...attributes}>{children}</p>,
    },
  },
  options: {
    display: {
      title: 'Callout',
      icon: <MessageSquare size={18} aria-hidden="true" />,
    },
  },
});
/** <details>: the caret only folds the view; it never changes the saved MDX. */
function ToggleEditor({ attributes, children }: PluginElementRenderProps) {
  const [open, setOpen] = useState(true);
  return (
    <div
      {...attributes}
      className="cms-knowledge-toggle"
      data-knowledge="toggle"
      data-open={open ? 'true' : 'false'}
    >
      <button
        type="button"
        contentEditable={false}
        className="cms-toggle-caret"
        aria-label={open ? '收合內容' : '展開內容'}
        aria-expanded={open}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen(!open)}
      >
        <ChevronRight size={16} aria-hidden="true" />
      </button>
      <div className="cms-toggle-content">{children}</div>
    </div>
  );
}

export const KnowledgeToggle = new YooptaPlugin<{
  'knowledge-toggle': SlateElement;
  'knowledge-toggle-summary': SlateElement;
  'knowledge-paragraph': SlateElement;
}>({
  type: 'KnowledgeToggle',
  elements: {
    'knowledge-toggle': {
      render: ToggleEditor,
      asRoot: true,
      children: ['knowledge-toggle-summary', 'knowledge-paragraph'],
      props: { open: false },
    },
    'knowledge-toggle-summary': {
      render: ({ attributes, children }) => (
        <div {...attributes} className="cms-toggle-summary">
          {children}
        </div>
      ),
    },
    'knowledge-paragraph': {
      render: ({ attributes, children }) => <p {...attributes}>{children}</p>,
    },
  },
  options: {
    display: {
      title: '切換清單',
      icon: <ChevronRight size={18} aria-hidden="true" />,
    },
  },
});
/** <Columns><Column>: side by side here and on the Blog; stacked on phones. */
export const KnowledgeColumns = new YooptaPlugin<{
  'knowledge-columns': SlateElement;
  'knowledge-column': SlateElement;
  'knowledge-paragraph': SlateElement;
}>({
  type: 'KnowledgeColumns',
  elements: {
    'knowledge-columns': {
      render: ({ attributes, children, element }) => (
        <div
          {...attributes}
          className="cms-columns"
          data-knowledge="columns"
          style={{ ['--columns' as string]: element.children.length }}
        >
          {children}
        </div>
      ),
      asRoot: true,
      children: ['knowledge-column'],
    },
    'knowledge-column': {
      render: ({ attributes, children }) => (
        <div {...attributes} className="cms-column">
          {children}
        </div>
      ),
      children: ['knowledge-paragraph'],
    },
    'knowledge-paragraph': {
      render: ({ attributes, children }) => <p {...attributes}>{children}</p>,
    },
  },
  options: {
    display: {
      title: '分欄',
      icon: <Columns2 size={18} aria-hidden="true" />,
    },
  },
});
export const KnowledgeSource = new YooptaPlugin<Record<string, SlateElement>>({
  type: 'KnowledgeSource',
  elements: {
    'knowledge-source': {
      render: SourceEditor,
      asRoot: true,
      props: { nodeType: 'void', source: '', label: 'MDX', kind: 'raw' },
    },
  },
  options: {
    display: {
      title: 'MDX 原始碼區塊',
      icon: <FileCode2 size={18} aria-hidden="true" />,
    },
  },
});

const EMPTY_CODE = '```text\n\n```';
export const KnowledgeCode = new YooptaPlugin<{ code: SlateElement }>({
  type: 'Code',
  elements: {
    code: {
      render: SourceEditor,
      asRoot: true,
      props: { nodeType: 'void', kind: 'code', source: EMPTY_CODE },
    },
  },
  options: {
    display: {
      title: '程式碼',
      description: '新增程式碼區塊',
      icon: <Code2 size={18} aria-hidden="true" />,
    },
  },
  parsers: {
    markdown: {
      serialize: (element) => String(element.props?.source || EMPTY_CODE),
    },
    html: {
      deserialize: {
        nodeNames: ['PRE'],
        parse: (node) => ({
          id: uniqueId(),
          type: 'code',
          children: [{ text: '' }],
          props: {
            nodeType: 'void',
            kind: 'code',
            source: replaceCodeBody(EMPTY_CODE, node.textContent || ''),
          },
        }),
      },
    },
  },
});
