import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  type YooEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { ListTree, Table2 } from 'lucide-react';
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { TableOfContents } from '../TableOfContents';
import {
  COMPONENTS,
  type ComponentProps,
  type ComponentSpec,
  componentProps,
} from './component-registry';
import { DatabaseHost, DatabaseView } from './DatabaseView';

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

/** Editor renderers and icons for registry components. */
const EDITORS: Record<string, { render: Renderer; icon: ReactNode }> = {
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
