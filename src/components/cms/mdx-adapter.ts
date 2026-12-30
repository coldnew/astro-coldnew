import type {
  SlateElement,
  YooptaBlockData,
  YooptaContentValue,
} from '@yoopta/editor';
import type { PhrasingContent, RootContent, Table } from 'mdast';
import { cleanUrl, cleanUrlsInText } from '../../lib/clean-url';
import { isValidDay } from '../../lib/date-mention';
import { isExcerptBoundary } from '../../lib/excerpt-boundary';
import { imageCarouselVariant } from '../../lib/image-carousel';
import {
  ALERT_STYLES,
  listBullet,
  parseKnowledge,
  printKnowledge as printSource,
  readAlert,
} from '../../lib/knowledge-syntax';
import { isNoteColor } from '../../lib/note-colors';
import { isTemplateValueName } from '../../lib/templates';
import { escapeMdxEsm } from './ai-text';
import { uniqueId } from './browser-utils';
import {
  componentByBlock,
  componentProps,
  readComponent,
  sameProps,
  writeComponent,
} from './component-registry';
import { readFinanceView } from './finance-model';
import {
  readImage,
  readImageCarousel,
  readImageGallery,
  writeImage,
  writeImageCarousel,
  writeImageGallery,
} from './image-model';
import { LIST_TYPES, listNodes, projectList } from './list-adapter';
import { readMailCard } from './mail-model';
import { keepTableRows } from './table-source';
import { readVideoEmbed, writeVideoEmbed } from './video-model';
import { readXPostGrid } from './x-post-grid-model';
import { readXPostCard } from './x-post-model';

function printKnowledge(
  nodes: RootContent[],
  options?: Parameters<typeof printSource>[1]
) {
  return escapeMdxEsm(printSource(nodes, options));
}
type Leaf = {
  text: string;
  bold?: boolean;
  italic?: boolean;
  strike?: boolean;
  code?: boolean;
  underline?: boolean;
  /** Notion color names from `<Mark color bg>`. */
  color?: string;
  bg?: string;
};
type Inline = Leaf | SlateElement;
type Original = {
  raw: string;
  prefix: string;
  order: number;
  fingerprint: string;
  listGroup?: string;
};
export type MdxSession = {
  format: 'md' | 'mdx';
  originals: Map<string, Original>;
  trailing: string;
  empty: string;
  lists?: Map<
    string,
    { ids: string[]; raw: string; prefix: string; order: number }
  >;
};
const headings = ['HeadingOne', 'HeadingTwo', 'HeadingThree'];
const headingElements = ['heading-one', 'heading-two', 'heading-three'];
const id = () => uniqueId();
function element(
  type: string,
  children: any[],
  props: Record<string, unknown> = {}
): SlateElement {
  return {
    id: id(),
    type,
    children: children.length ? children : [{ text: '' }],
    props,
  };
}
type Definitions = Map<string, any>;
export function hasExcerptBoundaryBlock(value: YooptaContentValue) {
  return Object.values(value).some((block) =>
    block.value.some(
      (node) =>
        (node as { props?: Record<string, unknown> }).props?.kind === 'excerpt'
    )
  );
}
function inline(
  nodes: any[],
  marks: Partial<Leaf> = {},
  definitions: Definitions = new Map()
): Inline[] {
  return nodes.flatMap((node): Inline[] => {
    if (node.type === 'text') return [{ ...marks, text: node.value }];
    if (node.type === 'inlineCode')
      return [{ ...marks, text: node.value, code: true }];
    if (node.type === 'break')
      return [{ ...marks, text: '\n', hardBreak: true } as Leaf];
    const mark = { strong: 'bold', emphasis: 'italic', delete: 'strike' }[
      node.type as string
    ];
    if (mark)
      return inline(node.children, { ...marks, [mark]: true }, definitions);
    const date = dateMention(node) ?? templatePlaceholder(node);
    if (date) return [date];
    if (node.type === 'footnoteReference')
      return [
        element('footnote-ref', [{ text: '' }], {
          nodeType: 'inlineVoid',
          identifier: node.identifier,
          label: node.label ?? node.identifier,
        }),
      ];
    const styled = styleMarks(node);
    if (styled)
      return inline(node.children, { ...marks, ...styled }, definitions);
    if (node.type === 'linkReference') {
      const definition = definitions.get(node.identifier.toUpperCase());
      if (!definition) throw new Error('Unresolved link reference');
      return [
        element('link', inline(node.children, marks, definitions), {
          nodeType: 'inline',
          url: definition.url,
          title: definition.title ?? undefined,
          reference: {
            identifier: node.identifier,
            label: node.label,
            referenceType: node.referenceType,
            url: definition.url,
            title: definition.title ?? undefined,
          },
        }),
      ];
    }
    if (node.type === 'link')
      return [
        element('link', inline(node.children, marks, definitions), {
          nodeType: 'inline',
          url: node.url,
          title: node.title ?? undefined,
        }),
      ];
    throw new Error(`Preserve inline ${node.type}`);
  });
}
/** `<Date value="2026-11-09" />` with a real calendar day and nothing else. */
function dateMention(node: any): SlateElement | undefined {
  if (
    (node.type !== 'mdxJsxTextElement' && node.type !== 'mdxJsxFlowElement') ||
    node.name !== 'Date' ||
    node.children?.length ||
    node.attributes?.length !== 1
  )
    return;
  const [attribute] = node.attributes;
  if (
    attribute.type !== 'mdxJsxAttribute' ||
    attribute.name !== 'value' ||
    !isValidDay(attribute.value)
  )
    return;
  return element('date-mention', [{ text: '' }], {
    nodeType: 'inlineVoid',
    value: attribute.value,
  });
}
/** `<TemplateValue name="date" />` in a template page. */
function templatePlaceholder(node: any): SlateElement | undefined {
  if (
    (node.type !== 'mdxJsxTextElement' && node.type !== 'mdxJsxFlowElement') ||
    node.name !== 'TemplateValue' ||
    node.children?.length ||
    node.attributes?.length !== 1
  )
    return;
  const [attribute] = node.attributes;
  if (
    attribute.type !== 'mdxJsxAttribute' ||
    attribute.name !== 'name' ||
    !isTemplateValueName(attribute.value)
  )
    return;
  return element('template-value', [{ text: '' }], {
    nodeType: 'inlineVoid',
    name: attribute.value,
  });
}
/**
 * `<u>…</u>` and `<Mark color="red" bg="yellow">…</Mark>` with known color
 * names only; anything else keeps the block as source.
 */
function styleMarks(node: any): Partial<Leaf> | undefined {
  if (node.type !== 'mdxJsxTextElement') return;
  const attributes: any[] = node.attributes ?? [];
  if (node.name === 'u' && !attributes.length) return { underline: true };
  if (node.name !== 'Mark' || !attributes.length) return;
  const result: Partial<Leaf> = {};
  for (const attribute of attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      !['color', 'bg'].includes(attribute.name) ||
      attribute.name in result ||
      !isNoteColor(attribute.value)
    )
      return;
    result[attribute.name as 'color' | 'bg'] = attribute.value;
  }
  return result;
}
const jsxText = (
  name: string,
  attributes: [string, string][],
  child: PhrasingContent
) =>
  ({
    type: 'mdxJsxTextElement',
    name,
    attributes: attributes.map(([attribute, value]) => ({
      type: 'mdxJsxAttribute',
      name: attribute,
      value,
    })),
    children: [child],
  }) as unknown as PhrasingContent;
/**
 * A paragraph or heading line. Spaces at its end mean nothing in Markdown
 * (the space typed after an inserted link or date) and would otherwise be
 * written as `&#x20;`.
 */
function lineContent(nodes: any[]): PhrasingContent[] {
  const content = phrasing(nodes);
  const last = content.at(-1);
  if (last?.type === 'text') {
    const value = last.value.replace(/[ \t]+$/, '');
    if (value) content[content.length - 1] = { ...last, value };
    else content.pop();
  }
  return content;
}
function phrasing(nodes: any[]): PhrasingContent[] {
  return nodes.flatMap((node): PhrasingContent[] => {
    if (node.type === 'template-value')
      return [
        {
          type: 'mdxJsxTextElement',
          name: 'TemplateValue',
          attributes: [
            {
              type: 'mdxJsxAttribute',
              name: 'name',
              value: String(node.props?.name ?? ''),
            },
          ],
          children: [],
        } as unknown as PhrasingContent,
      ];
    if (node.type === 'footnote-ref')
      return [
        {
          type: 'footnoteReference',
          identifier: String(node.props?.identifier ?? node.props?.label ?? ''),
          label: String(node.props?.label ?? ''),
        } as PhrasingContent,
      ];
    if (node.type === 'date-mention')
      return [
        {
          type: 'mdxJsxTextElement',
          name: 'Date',
          attributes: [
            {
              type: 'mdxJsxAttribute',
              name: 'value',
              value: String(node.props?.value ?? ''),
            },
          ],
          children: [],
        } as unknown as PhrasingContent,
      ];
    if (node.hardBreak && node.text === '\n') return [{ type: 'break' }];
    if (typeof node.text === 'string') {
      let result: PhrasingContent = {
        type: node.code ? 'inlineCode' : 'text',
        // New or edited text drops link tracking; code stays as written.
        value: node.code ? node.text : cleanUrlsInText(node.text),
      };
      for (const [mark, type] of [
        ['bold', 'strong'],
        ['italic', 'emphasis'],
        ['strike', 'delete'],
      ] as const)
        if (node[mark])
          result = { type, children: [result] } as PhrasingContent;
      if (node.underline) result = jsxText('u', [], result);
      const colors = (['color', 'bg'] as const)
        .filter((name) => isNoteColor(node[name]))
        .map((name): [string, string] => [name, node[name]]);
      if (colors.length) result = jsxText('Mark', colors, result);
      return [result];
    }
    if (
      node.type === 'link' &&
      node.props?.reference &&
      node.props.reference.url === node.props.url &&
      node.props.reference.title === node.props.title
    ) {
      const reference = node.props.reference;
      return [
        {
          type: 'linkReference',
          identifier: reference.identifier,
          label: reference.label,
          referenceType: 'full',
          children: phrasing(node.children),
        },
      ];
    }
    if (node.type === 'link')
      return [
        {
          type: 'link',
          url: cleanUrl(node.props?.url ?? ''),
          title: node.props?.title ?? null,
          children: phrasing(node.children),
        },
      ];
    throw new Error(`Unsupported inline element: ${node.type}`);
  });
}
const EMPTY_PARAGRAPH = {
  type: 'paragraph',
  children: [{ type: 'text', value: '' }],
};
/** A lone `<br />` is an empty line inside callouts, toggles and columns. */
function withBlankLines(children: any[]) {
  return children.map((node) =>
    node.type === 'mdxJsxFlowElement' &&
    node.name === 'br' &&
    !node.attributes.length &&
    !node.children.length
      ? EMPTY_PARAGRAPH
      : node
  );
}
function isEmptyLine(node: any) {
  return !(node?.children ?? []).some(
    (child: any) => child.type || String(child.text ?? '') !== ''
  );
}
/**
 * Lines inside a container. In MDX an empty line is written as `<br />` so
 * it survives; empty lines at the end are dropped. Markdown has no form for
 * them, so they are left out there.
 */
function bodyNodes(nodes: any[], format: 'md' | 'mdx'): RootContent[] {
  const lines = [...nodes];
  while (lines.length && isEmptyLine(lines.at(-1))) lines.pop();
  return lines
    .filter((node) => format === 'mdx' || !isEmptyLine(node))
    .map((node) =>
      isEmptyLine(node)
        ? ({
            type: 'mdxJsxFlowElement',
            name: 'br',
            attributes: [],
            children: [],
          } as any)
        : { type: 'paragraph', children: phrasing(node.children) }
    );
}
function paragraphNodes(nodes: any[]): RootContent[] {
  return nodes.map((node) => ({
    type: 'paragraph',
    children: phrasing(node.children),
  }));
}
function callout(
  children: any[],
  props: Record<string, unknown>,
  definitions: Definitions
) {
  children = withBlankLines(children);
  if (!children.every((node) => node.type === 'paragraph'))
    throw new Error('Preserve nested callout');
  return element(
    'knowledge-callout',
    (children.length
      ? children
      : [{ type: 'paragraph', children: [{ type: 'text', value: '' }] }]
    ).map((node) =>
      element('knowledge-paragraph', inline(node.children, {}, definitions))
    ),
    props
  );
}
function project(
  node: any,
  raw: string,
  allowJsx: boolean,
  definitions: Definitions
): { type: string; root: SlateElement } {
  const component = allowJsx ? readComponent(node) : undefined;
  if (component)
    return {
      type: component.spec.block,
      root: element(component.spec.element, [{ text: '' }], {
        ...component.props,
        nodeType: 'void',
        // Untouched blocks are written back exactly as they were.
        source: raw,
        sourceProps: component.props,
      }),
    };
  const finance = allowJsx ? readFinanceView(node) : undefined;
  if (finance)
    return {
      type: 'FinanceView',
      root: element('finance-view', [{ text: '' }], {
        nodeType: 'void',
        source: raw,
        ...finance,
      }),
    };
  const video = allowJsx ? readVideoEmbed(node) : undefined;
  if (video)
    return {
      type: 'VideoEmbed',
      root: element('video-embed', [{ text: '' }], {
        ...video,
        nodeType: 'void',
      }),
    };
  const group = allowJsx ? readXPostGrid(node, raw) : undefined;
  if (group)
    return {
      type: 'XPostGrid',
      root: element('x-post-grid', [{ text: '' }], {
        nodeType: 'void',
        ...group,
      }),
    };
  const post = allowJsx ? readXPostCard(node) : undefined;
  if (post)
    return {
      type: 'XPostCard',
      root: element('x-post', [{ text: '' }], {
        nodeType: 'void',
        source: raw,
        post,
      }),
    };
  const mail = allowJsx ? readMailCard(node) : undefined;
  if (mail)
    return {
      type: 'MailCard',
      root: element('mail', [{ text: '' }], {
        nodeType: 'void',
        source: raw,
        mail,
      }),
    };
  const image = readImage(node, allowJsx);
  if (image)
    return {
      type: 'Image',
      root: element('image', [{ text: '' }], { ...image, nodeType: 'void' }),
    };
  const carousel = readImageCarousel(node, allowJsx);
  if (carousel)
    return {
      type: 'ImageCarousel',
      root: element(
        'image-carousel',
        carousel.images.map((props) =>
          element('image', [{ text: '' }], { ...props, nodeType: 'void' })
        ),
        { variant: carousel.variant }
      ),
    };
  const gallery = readImageGallery(node, raw, allowJsx);
  if (gallery)
    return {
      type: 'ImageGallery',
      root: element(
        'image-gallery',
        gallery.cells.map((cell) =>
          element(
            'image-cell',
            cell.images.map((props) =>
              element('image', [{ text: '' }], { ...props, nodeType: 'void' })
            ),
            { label: cell.label }
          )
        ),
        {
          source: gallery.source,
          columns: gallery.columns,
          slots: gallery.slots,
        }
      ),
    };
  if (
    allowJsx &&
    node.type === 'mdxJsxFlowElement' &&
    node.name === 'br' &&
    !node.attributes.length &&
    !node.children.length
  )
    return { type: 'Paragraph', root: element('paragraph', [{ text: '' }]) };
  // `[^1]: text` with one paragraph is an editable footnote block.
  if (
    node.type === 'footnoteDefinition' &&
    node.children.length === 1 &&
    node.children[0].type === 'paragraph'
  )
    return {
      type: 'KnowledgeFootnote',
      root: element(
        'knowledge-footnote',
        inline(node.children[0].children, {}, definitions),
        {
          identifier: node.identifier,
          label: node.label ?? node.identifier,
        }
      ),
    };
  if (node.type === 'table') {
    const table = node as Table;
    return {
      type: 'Table',
      root: element(
        'table',
        table.children.map((row, rowIndex) =>
          element(
            'table-row',
            row.children.map((cell, columnIndex) =>
              element(
                'table-data-cell',
                inline(cell.children, {}, definitions),
                {
                  ...(rowIndex === 0 ? { asHeader: true } : {}),
                  ...(table.align?.[columnIndex]
                    ? { align: table.align[columnIndex] }
                    : {}),
                }
              )
            )
          )
        ),
        { headerRow: true }
      ),
    };
  }
  // A line holding only a date is parsed as a flow element; it is still text.
  const lone =
    node.type === 'mdxJsxFlowElement'
      ? (dateMention(node) ?? templatePlaceholder(node))
      : undefined;
  if (lone)
    return {
      type: 'Paragraph',
      root: element('paragraph', [{ text: '' }, lone, { text: '' }]),
    };
  if (node.type === 'paragraph')
    return {
      type: 'Paragraph',
      root: element('paragraph', inline(node.children, {}, definitions)),
    };
  if (node.type === 'heading' && node.depth <= 3)
    return {
      type: headings[node.depth - 1],
      root: element(
        headingElements[node.depth - 1],
        inline(node.children, {}, definitions)
      ),
    };
  if (node.type === 'blockquote') {
    const alert = readAlert(node);
    if (alert)
      return {
        type: 'KnowledgeCallout',
        root: callout(
          alert.children,
          {
            syntax: 'alert',
            alert: alert.alert,
            kind: ALERT_STYLES[alert.alert],
            title: alert.title,
          },
          definitions
        ),
      };
    if (node.children.length === 1 && node.children[0].type === 'paragraph')
      return {
        type: 'Blockquote',
        root: element('blockquote', inline(node.children[0].children)),
      };
  }
  if (
    allowJsx &&
    node.type === 'mdxJsxFlowElement' &&
    node.name === 'Callout'
  ) {
    const props: Record<string, unknown> = {
      syntax: 'jsx',
      kind: 'info',
      title: '',
    };
    for (const attribute of node.attributes) {
      if (
        attribute.type !== 'mdxJsxAttribute' ||
        !['type', 'title'].includes(attribute.name) ||
        typeof attribute.value !== 'string'
      )
        throw new Error('Preserve unknown props');
      props[attribute.name === 'type' ? 'kind' : 'title'] = attribute.value;
    }
    if (!['info', 'warn', 'success', 'error'].includes(String(props.kind)))
      throw new Error('Preserve unknown callout');
    return {
      type: 'KnowledgeCallout',
      root: callout(node.children, props, definitions),
    };
  }
  if (
    allowJsx &&
    node.type === 'mdxJsxFlowElement' &&
    node.name === 'Columns'
  ) {
    // 2–4 <Column>s of paragraphs and images are visual; anything richer
    // (lists, attributes, ...) stays as MDX source.
    const columns = (node.children as any[]).map((column) =>
      column.type === 'mdxJsxFlowElement'
        ? { ...column, children: withBlankLines(column.children) }
        : column
    );
    const columnChildrenToSlate = (children: any[]): any[] | null => {
      const out: any[] = [];
      for (const child of children) {
        if (child.type === 'paragraph') {
          const image = readImage(child, allowJsx);
          if (image) {
            out.push(
              element('knowledge-image', [{ text: '' }], {
                ...image,
                nodeType: 'void',
                source: printKnowledge([child]).trimEnd(),
              })
            );
            continue;
          }
          out.push(
            element(
              'knowledge-paragraph',
              inline(child.children, {}, definitions)
            )
          );
          continue;
        }
        if (
          allowJsx &&
          child.type === 'mdxJsxFlowElement' &&
          child.name === 'NoteImage'
        ) {
          const image = readImage(child, true);
          if (!image) return null;
          out.push(
            element('knowledge-image', [{ text: '' }], {
              ...image,
              nodeType: 'void',
            })
          );
          continue;
        }
        if (
          allowJsx &&
          child.type === 'mdxJsxFlowElement' &&
          child.name === 'figure'
        ) {
          // Extract a preview (src/alt/caption) from the figure; keep the
          // original figure verbatim for a lossless round trip.
          const img = (child.children as any[]).find(
            (c) => c.type === 'mdxJsxFlowElement' && c.name === 'img'
          );
          const figcaption = (child.children as any[]).find(
            (c) => c.type === 'mdxJsxFlowElement' && c.name === 'figcaption'
          );
          const attr = (name: string) => {
            const a = (img?.attributes ?? []).find(
              (x: any) => x.type === 'mdxJsxAttribute' && x.name === name
            );
            return typeof a?.value === 'string' ? a.value : undefined;
          };
          const src = attr('src');
          if (!src) return null;
          const widthAttr = attr('width');
          const heightAttr = attr('height');
          const captionText = figcaption
            ? (figcaption.children ?? [])
                .map((c: any) => (c.type === 'text' ? c.value : ''))
                .join('')
            : '';
          out.push(
            element('knowledge-image', [{ text: '' }], {
              src,
              alt: attr('alt') || '',
              title: attr('title') || '',
              ...(captionText ? { caption: captionText } : {}),
              ...(widthAttr && Number.isFinite(Number(widthAttr))
                ? { width: Number(widthAttr) }
                : {}),
              ...(heightAttr && Number.isFinite(Number(heightAttr))
                ? { height: Number(heightAttr) }
                : {}),
              nodeType: 'void',
              source: printKnowledge([child]).trimEnd(),
            })
          );
          continue;
        }
        return null;
      }
      return out.length
        ? out
        : [element('knowledge-paragraph', [{ text: '' }])];
    };
    if (
      node.attributes.length ||
      columns.length < 2 ||
      columns.length > 4 ||
      columns.some((column) => {
        if (column.type !== 'mdxJsxFlowElement' || column.name !== 'Column')
          return true;
        const attrs = column.attributes ?? [];
        return attrs.some((a: any) => {
          if (a.type !== 'mdxJsxAttribute' || a.name !== 'align') return true;
          return (
            typeof a.value !== 'string' ||
            !['left', 'center', 'right'].includes(a.value)
          );
        });
      })
    )
      throw new Error('Preserve complex columns');
    const slateColumns: any[] = [];
    for (const column of columns) {
      const alignAttr = (column.attributes ?? []).find(
        (a: any) => a.type === 'mdxJsxAttribute' && a.name === 'align'
      );
      const align =
        typeof alignAttr?.value === 'string' ? alignAttr.value : undefined;
      const converted = columnChildrenToSlate(column.children ?? []);
      if (!converted) throw new Error('Preserve complex columns');
      slateColumns.push(
        element('knowledge-column', converted, align ? { align } : {})
      );
    }
    return {
      type: 'KnowledgeColumns',
      root: element('knowledge-columns', slateColumns),
    };
  }
  if (
    allowJsx &&
    node.type === 'mdxJsxFlowElement' &&
    node.name === 'details'
  ) {
    // Only <details> with a plain <summary> line and paragraphs is visual;
    // anything else stays as editable MDX source.
    const attributes = node.attributes as any[];
    if (
      attributes.some(
        (attribute) =>
          attribute.type !== 'mdxJsxAttribute' ||
          attribute.name !== 'open' ||
          attribute.value != null
      )
    )
      throw new Error('Preserve unknown details props');
    const [first, ...rest] = node.children as any[];
    const body = withBlankLines(rest);
    const summary =
      first?.type === 'paragraph' &&
      first.children.length === 1 &&
      first.children[0].type === 'mdxJsxTextElement' &&
      first.children[0].name === 'summary' &&
      !first.children[0].attributes.length
        ? first.children[0]
        : null;
    if (!summary || !body.every((child) => child.type === 'paragraph'))
      throw new Error('Preserve complex details');
    return {
      type: 'KnowledgeToggle',
      root: element(
        'knowledge-toggle',
        [
          element(
            'knowledge-toggle-summary',
            inline(summary.children, {}, definitions)
          ),
          ...(body.length
            ? body
            : [{ type: 'paragraph', children: [{ type: 'text', value: '' }] }]
          ).map((child) =>
            element(
              'knowledge-paragraph',
              inline(child.children, {}, definitions)
            )
          ),
        ],
        { open: attributes.length > 0 }
      ),
    };
  }
  if (isExcerptBoundary(node))
    return {
      type: 'KnowledgeSource',
      root: element('knowledge-source', [{ text: '' }], {
        source: raw,
        label: '摘要分界',
        kind: 'excerpt',
        nodeType: 'void',
      }),
    };
  if (node.type === 'definition')
    return {
      type: 'KnowledgeSource',
      root: element('knowledge-source', [{ text: '' }], {
        source: raw,
        label: '連結定義',
        kind: 'definition',
        nodeType: 'void',
      }),
    };
  if (node.type === 'code')
    return {
      type: 'KnowledgeSource',
      root: element('knowledge-source', [{ text: '' }], {
        source: raw,
        label:
          node.lang === 'mermaid' ? 'Mermaid' : `Code: ${node.lang || 'text'}`,
        kind: node.lang === 'mermaid' ? 'mermaid' : 'code',
      }),
    };
  return {
    type: 'KnowledgeSource',
    root: element('knowledge-source', [{ text: '' }], {
      source: raw,
      label: node.name || node.type,
      kind: 'raw',
    }),
  };
}
function semanticValue(value: any): any {
  if (Array.isArray(value)) {
    const result: any[] = [];
    for (const item of value.map(semanticValue)) {
      if (item && typeof item.text === 'string') {
        if (item.text === '') continue;
        const previous = result.at(-1);
        if (
          previous &&
          typeof previous.text === 'string' &&
          JSON.stringify({ ...previous, text: '' }) ===
            JSON.stringify({ ...item, text: '' })
        ) {
          previous.text += item.text;
          continue;
        }
      }
      result.push(item);
    }
    return result;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .filter(
          (key) => !['id', 'nodeType'].includes(key) && value[key] !== undefined
        )
        .flatMap((key) => {
          const item = semanticValue(value[key]);
          return key === 'props' && Object.keys(item ?? {}).length === 0
            ? []
            : [[key, item]];
        })
    );
  }
  return value;
}
function fingerprint(block: YooptaBlockData) {
  // IDs and order are editor bookkeeping; selection/position must not rewrite source.
  return JSON.stringify(
    semanticValue({
      type: block.type,
      depth: block.meta.depth,
      value: block.value,
    })
  );
}
export function loadMdx(source: string, format: 'md' | 'mdx' = 'mdx') {
  const tree = parseKnowledge(source, format);
  const allowJsx = !tree.children.some((node) => node.type === 'mdxjsEsm');
  const originals = new Map<string, Original>();
  const lists = new Map<
    string,
    { ids: string[]; raw: string; prefix: string; order: number }
  >();
  const definitions = new Map(
    tree.children
      .filter((node) => node.type === 'definition')
      .map((node) => [node.identifier.toUpperCase(), node])
  );
  const value: YooptaContentValue = {};
  let end = 0;
  for (const [order, node] of tree.children.entries()) {
    const start = node.position?.start.offset ?? end;
    const nextEnd = node.position?.end.offset ?? start;
    const raw = source.slice(start, nextEnd);
    let projected: ReturnType<typeof project>;
    try {
      if (node.type === 'list') {
        const blocks = projectList(node, (children) =>
          inline(children, {}, definitions)
        );
        const group = id();
        lists.set(group, {
          ids: blocks.map((block) => block.id),
          raw,
          prefix: source.slice(end, start),
          order,
        });
        for (const block of blocks) {
          block.meta.order = Object.keys(value).length;
          value[block.id] = block;
          originals.set(block.id, {
            raw: '',
            prefix: block === blocks[0] ? source.slice(end, start) : '',
            order,
            listGroup: group,
            fingerprint: fingerprint(block),
          });
        }
        end = nextEnd;
        continue;
      }
      projected = project(node, raw, allowJsx, definitions);
    } catch {
      projected = {
        type: 'KnowledgeSource',
        root: element('knowledge-source', [{ text: '' }], {
          source: raw,
          label: node.type,
          kind: 'raw',
        }),
      };
    }
    const block: YooptaBlockData = {
      id: id(),
      type: projected.type,
      value: [projected.root],
      meta: { order: Object.keys(value).length, depth: 0 },
    };
    value[block.id] = block;
    originals.set(block.id, {
      raw,
      prefix: source.slice(end, start),
      order,
      fingerprint: fingerprint(block),
    });
    end = nextEnd;
  }
  return {
    value,
    session: {
      format,
      originals,
      lists,
      trailing: source.slice(end),
      empty: source,
    } satisfies MdxSession,
  };
}
function printBlock(
  block: YooptaBlockData,
  fallback: (value: YooptaContentValue) => string,
  format: 'md' | 'mdx'
): string {
  const root = block.value[0] as SlateElement;
  if (!root) throw new Error('Block has no content');
  const component = componentByBlock(block.type);
  if (component) {
    const props = root.props ?? {};
    if (
      typeof props.source === 'string' &&
      props.sourceProps &&
      sameProps(component, props, props.sourceProps)
    )
      return props.source;
    return writeComponent(component, componentProps(component, props));
  }
  if (block.type === 'FinanceView')
    return String(root.props?.source ?? '<FinanceView />');
  if (block.type === 'VideoEmbed') return writeVideoEmbed(root.props as any);
  if (block.type === 'XPostCard' || block.type === 'XPostGrid')
    return String(root.props?.source ?? '');
  if (block.type === 'MailCard') return String(root.props?.source ?? '');
  // 連結 before an address is chosen: nothing to save yet.
  if (block.type === 'LinkPicker') return '';
  if (block.type === 'Image') return writeImage(root.props ?? {}, format);
  if (block.type === 'ImageGallery') return writeImageGallery(root, format);
  if (block.type === 'ImageCarousel') {
    const variant = imageCarouselVariant(root.props?.variant);
    if (!variant) throw new Error('Invalid image carousel variant');
    return writeImageCarousel(
      (root.children as any[]).map((image) => {
        const { nodeType: _nodeType, ...props } = image.props ?? {};
        return props;
      }),
      format,
      variant
    );
  }
  if (block.type === 'KnowledgeSource') return String(root.props?.source ?? '');
  if (block.type === 'Table') {
    const rows = (root.children as any[]).map((row) => ({
      type: 'tableRow' as const,
      children: (row.children as any[]).map((cell) => ({
        type: 'tableCell' as const,
        children: phrasing(cell.children),
      })),
    }));
    const align = (root.children[0] as any)?.children?.map(
      (cell: any) => cell.props?.align ?? null
    );
    return printKnowledge([{ type: 'table', align, children: rows }]).trimEnd();
  }
  if (block.type === 'Code' && typeof root.props?.source === 'string')
    return root.props.source;
  if (block.type === 'KnowledgeColumns') {
    const columns = (root.children as any[]).map((column) => {
      const parts: string[] = [];
      let buffer: any[] = [];
      const flush = () => {
        if (!buffer.length) return;
        const md = bodyNodes(buffer, format)
          .map((n) => printKnowledge([n]).trim())
          .filter(Boolean)
          .join('\n\n');
        if (md) parts.push(md);
        buffer = [];
      };
      for (const node of column.children ?? []) {
        if (node?.type === 'knowledge-image') {
          flush();
          const source = String(node.props?.source ?? '').trim();
          parts.push(source || writeImage(node.props ?? {}, format).trim());
        } else {
          buffer.push(node);
        }
      }
      flush();
      const finalBody = parts.filter(Boolean).join('\n\n');
      const align = column.props?.align;
      const attr = align && align !== 'left' ? ` align="${align}"` : '';
      return `<Column${attr}>\n\n${finalBody ? `${finalBody}\n\n` : ''}</Column>`;
    });
    return `<Columns>\n${columns.join('\n')}\n</Columns>`;
  }
  if (block.type === 'KnowledgeToggle') {
    const [summary, ...paragraphs] = root.children as any[];
    const title = printKnowledge([
      { type: 'paragraph', children: phrasing(summary?.children ?? []) },
    ])
      .trim()
      .replace(/\s*\n\s*/g, ' ');
    const body = printKnowledge(bodyNodes(paragraphs, format)).trimEnd();
    const open = root.props?.open ? ' open' : '';
    return `<details${open}>\n<summary>${title}</summary>\n\n${body ? `${body}\n\n` : ''}</details>`;
  }
  if (block.type === 'KnowledgeCallout') {
    const body = printKnowledge(bodyNodes(root.children, format)).trimEnd();
    const props = root.props ?? {};
    if (props.syntax === 'jsx') {
      // JSX attribute strings need HTML entities, not JavaScript string escapes.
      const quote = (value: unknown) =>
        String(value ?? '')
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/\n/g, '&#10;');
      return `<Callout type="${quote(props.kind || 'info')}" title="${quote(props.title)}">\n\n${body}\n\n</Callout>`;
    }
    const title = String(props.title || '').replace(/[\r\n]+/g, ' ');
    return `> [!${props.alert || 'NOTE'}]${title ? ` ${title}` : ''}\n${body
      .split('\n')
      .map((line) => `>${line ? ` ${line}` : ''}`)
      .join('\n')}`;
  }
  if (block.type === 'KnowledgeFootnote') {
    const label = String(root.props?.label ?? root.props?.identifier ?? '1');
    const body = printKnowledge([
      { type: 'paragraph', children: lineContent(root.children) },
    ]).trimEnd();
    return `[^${label}]: ${body.replace(/\n/g, '\n    ')}`;
  }
  // An empty line has no Markdown form; MDX keeps it as `<br />`, which
  // reads back as an empty line.
  if (
    block.type === 'Paragraph' &&
    format === 'mdx' &&
    !(root.children ?? []).some(
      (child: any) => child.type || String(child.text ?? '') !== ''
    )
  )
    return '<br />';
  if (block.type === 'Paragraph')
    return printKnowledge([
      { type: 'paragraph', children: lineContent(root.children) },
    ]).trimEnd();
  const depth = headings.indexOf(block.type) + 1;
  if (depth)
    return printKnowledge([
      {
        type: 'heading',
        depth: depth as 1 | 2 | 3,
        children: lineContent(root.children),
      },
    ]).trimEnd();
  if (block.type === 'Blockquote')
    return printKnowledge([
      { type: 'blockquote', children: paragraphNodes([root]) as any },
    ]).trimEnd();
  // New built-in blocks can use Yoopta's serializer; original unsupported blocks never go through it.
  return fallback({
    [block.id]: { ...block, meta: { ...block.meta, order: 0 } },
  }).trimEnd();
}
export function saveMdx(
  value: YooptaContentValue,
  session: MdxSession,
  fallback: (value: YooptaContentValue) => string = () => {
    throw new Error('Unsupported new block');
  },
  validate = true,
  onSpan?: (blockId: string, start: number, end: number) => void
) {
  const blocks = Object.values(value).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  if (!blocks.length) return session.originals.size ? '' : session.empty;
  let output = '';
  let previousOrder = -1;
  const units: {
    block: YooptaBlockData;
    raw?: string;
    original?: Original;
    lastOrder?: number;
  }[] = [];
  for (let index = 0; index < blocks.length; ) {
    const block = blocks[index];
    if (!LIST_TYPES.has(block.type)) {
      units.push({ block, original: session.originals.get(block.id) });
      index++;
      continue;
    }
    const start = index;
    while (index < blocks.length && LIST_TYPES.has(blocks[index].type)) index++;
    const cluster = blocks.slice(start, index);
    const groups: typeof units = [];
    let cursor = 0;
    while (cursor < cluster.length) {
      const first = cluster[cursor];
      const original = session.originals.get(first.id);
      const group = original?.listGroup
        ? session.lists?.get(original.listGroup)
        : undefined;
      if (
        !original ||
        !group?.ids.every(
          (id, offset) =>
            cluster[cursor + offset]?.id === id &&
            session.originals.get(id)?.fingerprint ===
              fingerprint(cluster[cursor + offset])
        )
      )
        break;
      groups.push({
        block: first,
        raw: group.raw,
        original: { ...original, prefix: group.prefix, order: group.order },
      });
      cursor += group.ids.length;
    }
    if (cursor === cluster.length) units.push(...groups);
    else {
      const first = cluster[0];
      const original = session.originals.get(first.id);
      const group = original?.listGroup
        ? session.lists?.get(original.listGroup)
        : undefined;
      units.push({
        block: first,
        // An edited list keeps the bullet marker it was written with.
        raw: printKnowledge(listNodes(cluster, phrasing), {
          bullet: group ? listBullet(group.raw) : undefined,
        }).trimEnd(),
        original: original && {
          ...original,
          prefix: group?.prefix ?? original.prefix,
        },
        lastOrder: session.originals.get(cluster[cluster.length - 1].id)?.order,
      });
    }
  }
  // Empty new paragraphs at the very end (the editor keeps one to type
  // into) have no Markdown form; writing them only adds blank lines.
  while (units.length) {
    const last = units[units.length - 1];
    const root = last.block.value[0] as SlateElement | undefined;
    if (
      last.raw === undefined &&
      !last.original &&
      last.block.type === 'Paragraph' &&
      !(root?.children ?? []).some(
        (child: any) => child.type || String(child.text ?? '').trim()
      )
    )
      units.pop();
    else break;
  }
  for (const unit of units) {
    const { block, original } = unit;
    const printed = () => {
      const raw = printBlock(block, fallback, session.format);
      // An edited table keeps the lines of the rows that did not change.
      return block.type === 'Table' && original
        ? keepTableRows(original.raw, raw)
        : raw;
    };
    const raw =
      unit.raw ??
      (original?.fingerprint === fingerprint(block) ? original.raw : printed());
    let prefix = original?.prefix ?? (output ? '\n\n' : '');
    // A block moved to the top must not carry the separator of its old place.
    if (!output && original && original.order !== 0) prefix = '';
    if (
      output &&
      (!original || original.order !== previousOrder + 1) &&
      !/\n[\t \r]*\n$/.test(output + prefix)
    )
      prefix = `\n\n${prefix}`;
    const sourceStart = output.length + prefix.length;
    output += prefix + raw;
    onSpan?.(block.id, sourceStart, sourceStart + raw.length);
    previousOrder = unit.lastOrder ?? original?.order ?? -2;
  }
  output += session.trailing;
  if (validate) parseKnowledge(output, session.format); // Invalid local source never replaces the last valid document.
  return output;
}

/** Current serialization spans are ephemeral; annotation persistence uses quote selectors. */
export function serializeMdxWithSpans(
  value: YooptaContentValue,
  session: MdxSession,
  fallback?: (value: YooptaContentValue) => string
) {
  const spans = new Map<string, { start: number; end: number }>();
  const markdown = saveMdx(value, session, fallback, true, (id, start, end) => {
    spans.set(id, { start, end });
  });
  return { markdown, spans };
}

export function replaceCodeBody(source: string, body: string) {
  const opening = /^(`{3,}|~{3,})([^\r\n]*)/.exec(source);
  if (!opening) throw new Error('Missing code fence');
  const char = opening[1][0];
  const runs = body.match(char === '`' ? /`+/g : /~+/g) ?? [];
  const fence = char.repeat(
    Math.max(opening[1].length, 3, ...runs.map((run) => run.length + 1))
  );
  return `${fence}${opening[2]}\n${body}\n${fence}`;
}
