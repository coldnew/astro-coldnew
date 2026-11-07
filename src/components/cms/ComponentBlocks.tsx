import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  type YooEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import {
  Bookmark as BookmarkIcon,
  ListTree,
  RefreshCw,
  Table2,
} from 'lucide-react';
import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { LinkButtons } from '../LinkButtons';
import { TableOfContents } from '../TableOfContents';
import {
  COMPONENTS,
  type ComponentProps,
  type ComponentSpec,
  componentProps,
} from './component-registry';
import { DatabaseHost, DatabaseView } from './DatabaseView';
import { noteImageUrl } from './page-context';

type Renderer = (props: {
  props: ComponentProps;
  update: (next: Partial<ComponentProps>) => void;
  editor: YooEditor;
  blockId: string;
}) => ReactNode;

const HEADING_DEPTH: Record<string, number> = {
  HeadingOne: 1,
  HeadingTwo: 2,
  HeadingThree: 3,
};
const text = (node: unknown): string =>
  node && typeof node === 'object'
    ? 'text' in node
      ? String((node as { text: unknown }).text)
      : ((node as { children?: unknown[] }).children ?? []).map(text).join('')
    : '';

const readHeadings = (editor: YooEditor) =>
  Object.values(editor.getEditorValue())
    .sort((a, b) => a.meta.order - b.meta.order)
    .filter((block) => HEADING_DEPTH[block.type])
    .map((block) => ({
      id: block.id,
      depth: HEADING_DEPTH[block.type],
      text: text(block.value[0]).trim() || '未命名標題',
      slug: block.id,
    }));

/** Headings in the editor right now, kept current as the page changes. */
function useEditorHeadings(editor: YooEditor) {
  const [items, setItems] = useState(() => readHeadings(editor));
  useEffect(() => {
    const update = () => setItems(readHeadings(editor));
    update();
    editor.on('change', update);
    return () => editor.off('change', update);
  }, [editor]);
  return items;
}

function TocBlock({ props, editor }: Parameters<Renderer>[0]) {
  const items = useEditorHeadings(editor);
  return (
    <TableOfContents
      title={String(props.title)}
      depth={String(props.depth)}
      items={items}
      onSelect={(_item, index) => {
        const target = items[index];
        document
          .querySelector(`[data-yoopta-block-id="${target.id}"]`)
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }}
    />
  );
}

function LinkButtonsBlock({ props, update }: Parameters<Renderer>[0]) {
  return (
    <div>
      <LinkButtons
        leftLabel={String(props.leftLabel)}
        leftHref={String(props.leftHref)}
        rightLabel={String(props.rightLabel)}
        rightHref={String(props.rightHref)}
      />
      <details>
        <summary>編輯按鈕連結</summary>
        {(['leftLabel', 'leftHref', 'rightLabel', 'rightHref'] as const).map(
          (key, index) => (
            <label key={key} style={{ display: 'block' }}>
              {['左側文字', '左側網址', '右側文字', '右側網址'][index]}
              <input
                aria-label={
                  ['左側文字', '左側網址', '右側文字', '右側網址'][index]
                }
                key={String(props[key] ?? '')}
                defaultValue={String(props[key] ?? '')}
                onBlur={(event) => update({ [key]: event.target.value })}
              />
            </label>
          )
        )}
      </details>
    </div>
  );
}

/** A database shown inside a page; with no database yet, a picker. */
function LinkedDatabase({ props, update }: Parameters<Renderer>[0]) {
  const host = useContext(DatabaseHost);
  if (!host) return null;
  const id = String(props.database ?? '');
  if (!id || !host.databases.some((item) => item.id === id))
    return (
      <div className="cms-linked-db-picker">
        <Table2 size={16} aria-hidden="true" />
        <select
          aria-label="選擇要顯示的資料庫"
          value=""
          onChange={(event) => update({ database: event.target.value })}
        >
          <option value="">
            {id ? '找不到這個資料庫，請重新選擇…' : '選擇要顯示的資料庫…'}
          </option>
          {host.databases.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </div>
    );
  return (
    <DatabaseView
      databaseId={id}
      version={host.version}
      onOpenRow={host.onOpenRow}
      coverUrl={host.coverUrl}
      databases={host.databases}
      templates={host.templates}
      initialView={String(props.view || '') || undefined}
      onViewSelect={(name) => update({ view: name })}
    />
  );
}

type BookmarkData = {
  url: string;
  title: string;
  description: string;
  site: string;
  image?: string;
};

/** A link card: the server reads the page once and copies its image. */
function BookmarkBlock({ props, update }: Parameters<Renderer>[0]) {
  const url = String(props.url ?? '');
  const [draft, setDraft] = useState(url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);
  // A new card asks for its address right away (after the editor has
  // finished focusing the inserted block).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when first shown
  useEffect(() => {
    if (url) return;
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, []);
  const fetchCard = async (target: string) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/workspace/bookmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '無法建立書籤');
      const card = payload.bookmark as BookmarkData;
      update({
        url: card.url,
        title: card.title,
        description: card.description,
        site: card.site,
        image: card.image ?? '',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  if (!url)
    return (
      <form
        className="cms-bookmark-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) void fetchCard(draft.trim());
        }}
      >
        <BookmarkIcon size={16} aria-hidden="true" />
        <input
          ref={field}
          type="url"
          aria-label="書籤網址"
          placeholder="貼上網址，按 Enter 建立書籤…"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={busy || !draft.trim()}>
          {busy ? '讀取中…' : '建立書籤'}
        </button>
        {error && (
          <span className="cms-error" role="alert">
            {error}
          </span>
        )}
      </form>
    );
  const image = props.image ? noteImageUrl(String(props.image), '') : null;
  return (
    <div className="cms-bookmark">
      <a
        className="note-bookmark"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`書籤：${String(props.title || url)}`}
      >
        <span className="note-bookmark-text">
          <strong>{String(props.title || url)}</strong>
          {props.description && <span>{String(props.description)}</span>}
          <small>{String(props.site || url)}</small>
        </span>
        {image && <img src={image} alt="" />}
      </a>
      <button
        type="button"
        className="cms-bookmark-refresh"
        aria-label="重新讀取書籤"
        title="重新讀取標題、摘要與圖片"
        disabled={busy}
        onClick={() => void fetchCard(url)}
      >
        <RefreshCw size={14} aria-hidden="true" />
      </button>
      {error && (
        <span className="cms-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Editor renderers and icons for registry components. */
const EDITORS: Record<string, { render: Renderer; icon: ReactNode }> = {
  LinkButtons: {
    render: LinkButtonsBlock,
    icon: <BookmarkIcon size={18} aria-hidden="true" />,
  },
  Bookmark: {
    render: BookmarkBlock,
    icon: <BookmarkIcon size={18} aria-hidden="true" />,
  },
  DatabaseView: {
    render: LinkedDatabase,
    icon: <Table2 size={18} aria-hidden="true" />,
  },
  TableOfContents: {
    render: TocBlock,
    icon: <ListTree size={18} aria-hidden="true" />,
  },
};

export const componentIcon = (spec: ComponentSpec) => EDITORS[spec.name]?.icon;

function componentPlugin(spec: ComponentSpec) {
  const view = EDITORS[spec.name];
  function Block({
    attributes,
    element,
    children,
    blockId,
  }: PluginElementRenderProps) {
    const editor = useYooptaEditor();
    const props = componentProps(spec, element.props ?? {});
    const update = (next: Partial<ComponentProps>) =>
      editor.updateElement({
        blockId,
        type: element.type,
        props: { ...element.props, ...next },
      });
    return (
      <div
        {...attributes}
        className="cms-component-block"
        data-knowledge={spec.element}
      >
        <div contentEditable={false}>
          {view?.render({ props, update, editor, blockId })}
        </div>
        {children}
      </div>
    );
  }
  const defaults = Object.fromEntries(
    Object.entries(spec.props).map(([name, prop]) => [
      name,
      prop.type === 'boolean' ? false : (prop.default ?? ''),
    ])
  );
  return new YooptaPlugin<Record<string, SlateElement>>({
    type: spec.block,
    elements: {
      [spec.element]: {
        asRoot: true,
        render: Block,
        props: { nodeType: 'void', ...defaults },
      },
    },
    options: {
      display: {
        title: spec.slash.title,
        description: spec.slash.description,
        icon: view?.icon,
      },
    },
  });
}

export const COMPONENT_PLUGINS = COMPONENTS.map(componentPlugin);
