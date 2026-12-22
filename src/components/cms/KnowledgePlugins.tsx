import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ChevronRight,
  Code2,
  Columns2,
  FileCode2,
  Maximize2,
  MessageSquare,
  MoreHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { Transforms } from 'slate';
import {
  ALERT_STYLES,
  ALERT_TYPES,
  parseKnowledge,
} from '../../lib/knowledge-syntax';
import { CalloutIcon } from '../CalloutIcon';
import { CodeBlockTabsPreview } from '../CodeBlockTabs';
import { captionIncludesCredit, InlineLinks } from '../InlineLinks';
import { uniqueId } from './browser-utils';
import { CodeEditor } from './CodeEditor';
import { deleteEditorBlocks } from './editor-deletion';
import { replaceCodeBody } from './mdx-adapter';
import { noteImageUrl, PagePathContext } from './page-context';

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
        {props.kind === 'raw' && source.trim().startsWith('<CodeBlockTabs') && (
          <CodeBlockTabsPreview source={source} />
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
function ColumnImageEditor({
  element,
  attributes,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const props = element.props ?? {};
  const pagePath = useContext(PagePathContext) ?? '';
  const resolved = props.src ? noteImageUrl(String(props.src), pagePath) : null;
  const src = resolved || '';
  const [failed, setFailed] = useState(false);
  const [showCaption, setShowCaption] = useState(Boolean(props.caption));
  const [fields, setFields] = useState({
    src: String(props.src || ''),
    alt: String(props.alt || ''),
    title: String(props.title || ''),
    caption: String(props.caption || ''),
    credit: String(props.credit || ''),
    creditUrl: String(props.creditUrl || ''),
    width: props.width === undefined ? '' : String(props.width),
    align: String(props.align || 'center'),
  });
  const viewer = useRef<HTMLDialogElement>(null);
  const align = String(props.align || 'center');
  const width =
    props.width === undefined || props.width === null
      ? undefined
      : Number(props.width);
  const size =
    width !== undefined && Number.isFinite(width) && width >= 10 && width <= 100
      ? `${width}%`
      : 'fit-content';
  const update = (patch: Record<string, unknown>) =>
    editor.updateElement({
      blockId,
      type: element.type,
      match: (candidate: any) => candidate.id === element.id,
      props: { ...props, ...patch },
    });
  const remove = () => {
    const slate = editor.blockEditorsMap[blockId];
    if (slate)
      Transforms.removeNodes(slate, {
        match: (node: any) => node.id === element.id,
      });
  };
  const applySettings = (event: React.FormEvent) => {
    event.preventDefault();
    const nextWidth =
      fields.width.trim() === '' ? undefined : Number(fields.width);
    if (
      nextWidth !== undefined &&
      (!Number.isFinite(nextWidth) || nextWidth < 10 || nextWidth > 100)
    )
      return;
    update({
      src: fields.src.trim(),
      alt: fields.alt,
      title: fields.title,
      caption: fields.caption,
      credit: fields.credit.trim(),
      creditUrl: fields.creditUrl.trim(),
      width: nextWidth,
      align: fields.align,
    });
    setShowCaption(Boolean(fields.caption));
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset load state when the resolved image URL changes.
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const figureStyle: React.CSSProperties = {
    width: size,
    maxWidth: '100%',
    margin:
      align === 'left'
        ? '1.5em auto 1.5em 0'
        : align === 'right'
          ? '1.5em 0 1.5em auto'
          : '1.5em auto',
  };

  return (
    <figure
      {...attributes}
      data-knowledge="column-image"
      className="cms-column-image"
      style={figureStyle}
      contentEditable={false}
    >
      {src && !failed ? (
        <button
          type="button"
          className="cms-column-image-open"
          aria-label="放大檢視圖片"
          onClick={() => {
            requestAnimationFrame(() => viewer.current?.showModal());
          }}
        >
          <img
            src={src}
            alt={props.alt || ''}
            title={props.title || undefined}
            loading="lazy"
            onError={() => setFailed(true)}
            style={{ display: 'block', width: '100%', height: 'auto' }}
          />
        </button>
      ) : (
        <div className="cms-column-image-placeholder">圖片</div>
      )}
      {props.caption || props.credit ? (
        <figcaption style={{ marginTop: 8, fontSize: 13, lineHeight: 1.6 }}>
          {props.caption ? (
            <InlineLinks
              text={String(props.caption)}
              credit={String(props.credit ?? '')}
              creditUrl={String(props.creditUrl ?? '')}
            />
          ) : null}
          {props.credit &&
          !captionIncludesCredit(
            String(props.caption ?? ''),
            String(props.credit)
          ) ? (
            <>
              圖片來源：
              {props.creditUrl &&
              /^https?:\/\//i.test(String(props.creditUrl)) ? (
                <a
                  href={String(props.creditUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {props.credit}
                </a>
              ) : (
                props.credit
              )}
            </>
          ) : null}
        </figcaption>
      ) : null}
      <div
        className="cms-column-image-toolbar"
        role="toolbar"
        aria-label="圖片操作"
        contentEditable={false}
        style={{ flexWrap: 'wrap' }}
      >
        <button
          type="button"
          title="放大檢視"
          aria-label="放大檢視"
          disabled={!src || failed}
          onClick={() => {
            requestAnimationFrame(() => viewer.current?.showModal());
          }}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          title="靠左"
          aria-label="靠左"
          aria-pressed={align === 'left'}
          onClick={() => update({ align: 'left' })}
        >
          <AlignLeft size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          title="置中"
          aria-label="置中"
          aria-pressed={align === 'center'}
          onClick={() => update({ align: 'center' })}
        >
          <AlignCenter size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          title="靠右"
          aria-label="靠右"
          aria-pressed={align === 'right'}
          onClick={() => update({ align: 'right' })}
        >
          <AlignRight size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          title="圖片說明"
          aria-label="圖片說明"
          onClick={() => {
            setShowCaption(true);
            update({ caption: props.caption || '' });
          }}
        >
          <X size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          title="刪除圖片"
          aria-label="刪除圖片"
          onClick={remove}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
        <details className="cms-column-image-settings">
          <summary title="圖片設定" aria-label="圖片設定">
            <MoreHorizontal size={14} aria-hidden="true" />
          </summary>
          <form onSubmit={applySettings} className="cms-column-image-form">
            <label>
              來源{' '}
              <input
                aria-label="圖片來源"
                value={fields.src}
                onChange={(e) =>
                  setFields((f) => ({ ...f, src: e.target.value }))
                }
              />
            </label>
            <label>
              Alt{' '}
              <input
                aria-label="圖片 Alt"
                value={fields.alt}
                onChange={(e) =>
                  setFields((f) => ({ ...f, alt: e.target.value }))
                }
              />
            </label>
            <label>
              標題{' '}
              <input
                aria-label="圖片標題"
                value={fields.title}
                onChange={(e) =>
                  setFields((f) => ({ ...f, title: e.target.value }))
                }
              />
            </label>
            <label>
              說明{' '}
              <input
                aria-label="圖片說明"
                value={fields.caption}
                onChange={(e) =>
                  setFields((f) => ({ ...f, caption: e.target.value }))
                }
              />
            </label>
            <label>
              圖片來源{' '}
              <input
                aria-label="圖片來源名稱"
                value={fields.credit}
                onChange={(e) =>
                  setFields((f) => ({ ...f, credit: e.target.value }))
                }
              />
            </label>
            <label>
              來源網址{' '}
              <input
                type="url"
                aria-label="圖片來源網址"
                value={fields.creditUrl}
                onChange={(e) =>
                  setFields((f) => ({ ...f, creditUrl: e.target.value }))
                }
              />
            </label>
            <label>
              寬度 %{' '}
              <input
                type="number"
                min={10}
                max={100}
                aria-label="圖片寬度"
                value={fields.width}
                onChange={(e) =>
                  setFields((f) => ({ ...f, width: e.target.value }))
                }
              />
            </label>
            <label>
              對齊{' '}
              <select
                aria-label="圖片對齊"
                value={fields.align}
                onChange={(e) =>
                  setFields((f) => ({ ...f, align: e.target.value }))
                }
              >
                <option value="left">靠左</option>
                <option value="center">置中</option>
                <option value="right">靠右</option>
              </select>
            </label>
            <button type="submit">套用</button>
          </form>
        </details>
      </div>
      {showCaption && !props.caption ? (
        <figcaption style={{ marginTop: 8, fontSize: 13, lineHeight: 1.6 }}>
          <input
            aria-label="圖片說明"
            placeholder="圖片說明"
            value={fields.caption}
            onChange={(e) => {
              setFields((f) => ({ ...f, caption: e.target.value }));
              update({ caption: e.target.value });
            }}
            onBlur={() => setShowCaption(Boolean(props.caption))}
          />
        </figcaption>
      ) : null}
      <dialog ref={viewer} className="cms-column-image-viewer">
        {src ? (
          <img
            src={src}
            alt={props.alt || ''}
            style={{ maxWidth: '90vw', maxHeight: '90vh', height: 'auto' }}
          />
        ) : null}
        <button
          type="button"
          aria-label="關閉"
          onClick={() => viewer.current?.close()}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </dialog>
    </figure>
  );
}

export const KnowledgeColumns = new YooptaPlugin<{
  'knowledge-columns': SlateElement;
  'knowledge-column': SlateElement;
  'knowledge-paragraph': SlateElement;
  'knowledge-image': SlateElement;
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
      render: ({ attributes, children, element, blockId }) => {
        const editor = useYooptaEditor();
        const props = element.props ?? {};
        const align = String(props.align || 'left');
        return (
          <div
            {...attributes}
            className="cms-column"
            style={{ textAlign: align as any }}
            data-column-align={align}
          >
            <div
              contentEditable={false}
              className="cms-column-toolbar"
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                marginBottom: 4,
              }}
            >
              <details className="cms-column-settings">
                <summary title="欄位設定" aria-label="欄位設定">
                  <MoreHorizontal size={14} aria-hidden="true" />
                </summary>
                <div className="cms-column-settings-panel">
                  <label>
                    文字對齊{' '}
                    <select
                      aria-label="文字對齊"
                      value={align}
                      onChange={(event) =>
                        editor.updateElement({
                          blockId,
                          type: element.type,
                          match: (c: any) => c.id === element.id,
                          props: { ...props, align: event.target.value },
                        })
                      }
                    >
                      <option value="left">靠左</option>
                      <option value="center">置中</option>
                      <option value="right">靠右</option>
                    </select>
                  </label>
                </div>
              </details>
            </div>
            {children}
          </div>
        );
      },
      children: ['knowledge-paragraph', 'knowledge-image'],
    },
    'knowledge-paragraph': {
      render: ({ attributes, children }) => <p {...attributes}>{children}</p>,
    },
    'knowledge-image': {
      render: (props) => <ColumnImageEditor {...props} />,
      props: {
        nodeType: 'void',
        src: '',
        alt: '',
        title: '',
        caption: '',
        credit: '',
        creditUrl: '',
        width: undefined,
        height: undefined,
        source: '',
      },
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
