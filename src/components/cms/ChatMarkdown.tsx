import type { Nodes, Parent, Root, RootContent } from 'mdast';
import { type ReactNode, useMemo } from 'react';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

const parser = unified().use(remarkParse).use(remarkGfm);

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
 * elements. Raw HTML and images stay plain text, so a reply cannot inject
 * markup or load remote content.
 */
export function ChatMarkdown({
  text,
  onOpenPage,
}: {
  text: string;
  onOpenPage: (id: string) => void;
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
      case 'blockquote':
        return <blockquote key={key}>{children(node, key)}</blockquote>;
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
      case 'html':
        return node.value;
      default:
        return 'children' in node ? children(node as Parent, key) : null;
    }
  }
  return <div className="cms-chat-markdown">{render(tree, 'r')}</div>;
}
