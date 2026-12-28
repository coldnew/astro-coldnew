import type { Nodes, Parent, Root, RootContent } from 'mdast';
import { type ReactNode, useMemo, useState } from 'react';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import { readImage } from './image-model';
import { noteImageUrl } from './page-context';

const parser = unified().use(remarkParse).use(remarkGfm);
const ALERT_LABELS = {
  NOTE: '備註',
  TIP: '提示',
  IMPORTANT: '重要',
  WARNING: '注意',
  CAUTION: '小心',
};
type PreviewImageProps = {
  src: string;
  alt?: string;
  caption?: string;
  credit?: string;
  creditUrl?: string;
  width?: number;
};

/** AI JSX stays inert. Only a literal NoteImage becomes a read-only preview. */
export function parseAiNoteImage(source: string, pagePath = '') {
  try {
    const nodes = parseKnowledge(source, 'mdx').children;
    if (
      nodes.length !== 1 ||
      nodes[0].type !== 'mdxJsxFlowElement' ||
      nodes[0].name !== 'NoteImage'
    )
      return null;
    const props = readImage(nodes[0], true) as PreviewImageProps | null;
    if (!props) return null;
    const original = String(props.src);
    const remote = /^https:\/\//i.test(original) ? original : null;
    if (!remote && /^(?:[a-z]+:|\/|#)/i.test(original)) return null;
    const local = !remote && pagePath ? noteImageUrl(original, pagePath) : null;
    const sourceUrl = /^https:\/\//i.test(String(props.creditUrl ?? ''))
      ? String(props.creditUrl)
      : null;
    return { props, local, remote, sourceUrl };
  } catch {
    return null;
  }
}

function AiNoteImagePreview({
  image,
}: {
  image: NonNullable<ReturnType<typeof parseAiNoteImage>>;
}) {
  const [showRemote, setShowRemote] = useState(false);
  const [localFailed, setLocalFailed] = useState(false);
  const [remoteFailed, setRemoteFailed] = useState(false);
  const remote = image.remote ?? image.sourceUrl;
  const src = showRemote ? remote : localFailed ? null : image.local;
  return (
    <figure className="cms-chat-note-image">
      <strong>✦ AI 圖片建議 · 尚未加入文章</strong>
      {src && !remoteFailed ? (
        <img
          src={src}
          alt={String(image.props.alt ?? '')}
          style={{ maxWidth: `${image.props.width ?? 100}%` }}
          onError={() =>
            showRemote ? setRemoteFailed(true) : setLocalFailed(true)
          }
        />
      ) : remote && !showRemote ? (
        <button type="button" onClick={() => setShowRemote(true)}>
          {localFailed ? '本機圖片未找到；預覽來源圖片' : '預覽來源圖片'}
        </button>
      ) : (
        <p>{remoteFailed ? '來源圖片無法載入' : '圖片尚無可用的預覽網址'}</p>
      )}
      {(image.props.caption || image.props.credit) && (
        <figcaption>
          {image.props.caption}
          {image.props.credit && (
            <span>
              {' '}
              圖片來源：
              {image.sourceUrl ? (
                <a href={image.sourceUrl} target="_blank" rel="noreferrer">
                  {image.props.credit}
                </a>
              ) : (
                image.props.credit
              )}
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}

/** `page:ID` links open a note; web links open in a new tab; anything else is text. */
export function chatLink(url: string) {
  if (url.startsWith('page:')) return { page: url.slice(5) };
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:')
      return { href: parsed.href };
  } catch {
    /* Not a URL. */
  }
  return {};
}

/**
 * AI replies are rendered from the Markdown tree with a fixed set of
 * elements. Raw HTML and images stay plain text except a validated NoteImage
 * shown as a read-only card. Remote image loading requires a click.
 */
export function ChatMarkdown({
  text,
  onOpenPage,
  pagePath,
}: {
  text: string;
  onOpenPage: (id: string) => void;
  pagePath?: string;
}) {
  const tree = useMemo(
    () => parser.runSync(parser.parse(text)) as Root,
    [text]
  );
  const children = (node: Parent, prefix: string) =>
    node.children.map((child, index) =>
      render(child as RootContent, `${prefix}.${index}`)
    );
  function render(node: Nodes, key: string): ReactNode {
    switch (node.type) {
      case 'root':
        return children(node, key);
      case 'paragraph':
        return <p key={key}>{children(node, key)}</p>;
      case 'heading': {
        const Tag = `h${Math.min(node.depth + 2, 6)}` as 'h3';
        return <Tag key={key}>{children(node, key)}</Tag>;
      }
      case 'text':
        return node.value;
      case 'strong':
        return <strong key={key}>{children(node, key)}</strong>;
      case 'emphasis':
        return <em key={key}>{children(node, key)}</em>;
      case 'delete':
        return <del key={key}>{children(node, key)}</del>;
      case 'inlineCode':
        return <code key={key}>{node.value}</code>;
      case 'code':
        return (
          <pre key={key}>
            <code>{node.value}</code>
          </pre>
        );
      case 'blockquote': {
        // GitHub-style alerts (`> [!WARNING]`) read as a callout box.
        const first = node.children[0];
        const lead =
          first?.type === 'paragraph' ? first.children[0] : undefined;
        const kind =
          lead?.type === 'text'
            ? /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(lead.value)
            : null;
        if (!kind || !lead || lead.type !== 'text')
          return <blockquote key={key}>{children(node, key)}</blockquote>;
        const type = kind[1].toUpperCase() as keyof typeof ALERT_LABELS;
        const rest = {
          ...node,
          children: [
            {
              ...first,
              children: [
                { ...lead, value: lead.value.slice(kind[0].length) },
                ...(first as Parent).children.slice(1),
              ],
            },
            ...node.children.slice(1),
          ],
        } as Parent;
        return (
          <aside
            key={key}
            role="note"
            className={`cms-chat-alert cms-chat-alert-${type.toLowerCase()}`}
          >
            <strong>{ALERT_LABELS[type]}</strong>
            {children(rest, key)}
          </aside>
        );
      }
      case 'list':
        return node.ordered ? (
          <ol key={key} start={node.start ?? undefined}>
            {children(node, key)}
          </ol>
        ) : (
          <ul key={key}>{children(node, key)}</ul>
        );
      case 'listItem':
        return (
          <li key={key}>
            {typeof node.checked === 'boolean' && (
              <input type="checkbox" checked={node.checked} readOnly disabled />
            )}
            {node.spread
              ? children(node, key)
              : node.children.map((child, index) =>
                  child.type === 'paragraph'
                    ? children(child, `${key}.${index}`)
                    : render(child, `${key}.${index}`)
                )}
          </li>
        );
      case 'thematicBreak':
        return <hr key={key} />;
      case 'break':
        return <br key={key} />;
      case 'link': {
        const target = chatLink(node.url);
        if (target.page)
          return (
            <button
              key={key}
              type="button"
              className="cms-chat-page-link"
              onClick={() => onOpenPage(target.page)}
            >
              {children(node, key)}
            </button>
          );
        if (target.href)
          return (
            <a key={key} href={target.href} target="_blank" rel="noreferrer">
              {children(node, key)}
            </a>
          );
        return <span key={key}>{children(node, key)}</span>;
      }
      case 'table':
        return (
          <div key={key} className="cms-chat-table">
            <table>
              <tbody>
                {node.children.map((row, rowIndex) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a parsed reply never reorders
                  <tr key={`${key}.${rowIndex}`}>
                    {row.children.map((cell, cellIndex) => {
                      const Cell = rowIndex === 0 ? 'th' : 'td';
                      return (
                        // biome-ignore lint/suspicious/noArrayIndexKey: a parsed reply never reorders
                        <Cell key={`${key}.${rowIndex}.${cellIndex}`}>
                          {children(cell, `${key}.${rowIndex}.${cellIndex}`)}
                        </Cell>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      case 'image':
        return node.alt || node.url;
      case 'html': {
        const image = parseAiNoteImage(node.value, pagePath);
        return image ? (
          <AiNoteImagePreview key={key} image={image} />
        ) : (
          node.value
        );
      }
      default:
        return 'children' in node ? children(node as Parent, key) : null;
    }
  }
  return <div className="cms-chat-markdown">{render(tree, 'r')}</div>;
}
