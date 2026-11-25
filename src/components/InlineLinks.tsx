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

/** Link a credit already written inside the caption without changing saved MDX. */
export function imageCaptionParts(
  text: string,
  credit?: string,
  creditUrl?: string
) {
  const parts = inlineLinkParts(text);
  if (!credit || !creditUrl) return parts;
  try {
    const url = new URL(creditUrl);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname)
      return parts;
  } catch {
    return parts;
  }
  const marker = `圖片來源：${credit}`;
  return parts.flatMap((part) => {
    if (part.href) return [part];
    const index = part.text.indexOf(marker);
    if (index < 0) return [part];
    return [
      { text: `${part.text.slice(0, index)}圖片來源：` },
      { text: credit, href: creditUrl },
      { text: part.text.slice(index + marker.length) },
    ].filter((piece) => piece.text);
  });
}

export function captionIncludesCredit(text: string, credit?: string) {
  return Boolean(
    credit &&
      (text.includes(`圖片來源：${credit}`) ||
        text.includes(`圖片來源：[${credit}](`))
  );
}

export function InlineLinks({
  text,
  credit,
  creditUrl,
}: {
  text: string;
  credit?: string;
  creditUrl?: string;
}) {
  const parts = credit
    ? imageCaptionParts(text, credit, creditUrl)
    : inlineLinkParts(text);
  return parts.map((part, index) => (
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
