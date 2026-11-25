import { Fragment } from 'react';

const linkPattern =
  /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|\/(?!\/)[^\s)]*|#[^\s)]*)\)|https?:\/\/[^\s<>]+/g;
const trailingPunctuation = /[.,!?;:，。！？；：)]+$/;

export function inlineLinkParts(text: string) {
  const parts: { text: string; href?: string }[] = [];
  let start = 0;
  for (const match of text.matchAll(linkPattern)) {
    const index = match.index ?? 0;
    if (index > start) parts.push({ text: text.slice(start, index) });
    const markdown = match[1] !== undefined;
    const raw = markdown ? match[2] : match[0];
    const href = markdown ? raw : raw.replace(trailingPunctuation, '');
    let valid =
      href.startsWith('#') || (href.startsWith('/') && !href.startsWith('//'));
    if (!valid) {
      try {
        const url = new URL(href);
        valid =
          ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
      } catch {
        valid = false;
      }
    }
    if (valid && href) parts.push({ text: markdown ? match[1] : href, href });
    else parts.push({ text: match[0] });
    if (!markdown && href.length < match[0].length)
      parts.push({ text: match[0].slice(href.length) });
    start = index + match[0].length;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return parts;
}

export function InlineLinks({ text }: { text: string }) {
  return inlineLinkParts(text).map((part, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: These immutable text slices have no independent identity.
    <Fragment key={index}>
      {part.href ? (
        <a href={part.href} target="_blank" rel="noopener noreferrer">
          {part.text}
        </a>
      ) : (
        part.text
      )}
    </Fragment>
  ));
}
