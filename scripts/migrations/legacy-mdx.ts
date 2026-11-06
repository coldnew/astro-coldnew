import { fromHtml } from 'hast-util-from-html';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { parseKnowledge } from '../../src/lib/knowledge-syntax';
import { migrateImageGrids } from '../../src/lib/migrate-image-grids';

const markdown = unified().use(remarkParse).use(remarkGfm);
const quote = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const plain = (node: any): string =>
  node.type === 'text' ? node.value : (node.children || []).map(plain).join('');
export function terminalText(html: string) {
  return plain(fromHtml(html, { fragment: true }));
}
export function fence(text: string, language = 'text') {
  const longest = Math.max(
    2,
    ...[...text.matchAll(/`+/g)].map((match) => match[0].length)
  );
  const marker = '`'.repeat(longest + 1);
  return `\n\n${marker}${language}\n${text.replace(/^\n|\n$/g, '')}\n${marker}\n\n`;
}

/** One-time cleanup of already-converted Markdown. No Org parser or runtime support. */
export function normalizeLegacyMdx(input: string, preBlocks: string[] = []) {
  let source = input;
  const held: string[] = [];
  const hold = (value: string) => {
    const token = `LEGACY_LITERAL_${held.length}_END`;
    held.push(value);
    return token;
  };
  if (source.includes('LEGACY_LITERAL_'))
    throw new Error('Migration placeholder collision');
  // Protect authored code and inline literals before touching obsolete HTML.
  const spans: { start: number; end: number; value: string }[] = [];
  const walk = (node: any) => {
    if (['code', 'inlineCode'].includes(node.type)) {
      spans.push({
        start: node.position.start.offset,
        end: node.position.end.offset,
        value: source.slice(
          node.position.start.offset,
          node.position.end.offset
        ),
      });
      return;
    }
    for (const child of node.children || []) walk(child);
  };
  walk(markdown.parse(source));
  for (const span of spans.sort((a, b) => b.start - a.start))
    source =
      source.slice(0, span.start) + hold(span.value) + source.slice(span.end);
  let preIndex = 0;
  source = source.replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, (html) =>
    hold(fence(preBlocks[preIndex++] ?? terminalText(html)))
  );
  source = source.replace(
    /^#\+begin_src[^\n]*:exports none[^\n]*\n[\s\S]*?^#\+end_src\s*$/gim,
    ''
  );
  source = source.replace(
    /<div\s+className="text-center">\s*點我顯示\/隱藏內容\s*<\/div>/g,
    ''
  );
  source = source.replace(
    /<div\s+id="(p\d+)"\s+style="display:none">([\s\S]*?)<\/div>/g,
    (_all, id, body) =>
      `\n\n<details>\n<summary>查看 ${id.slice(1)} 解答</summary>\n\n${body.trim()}\n\n</details>\n\n`
  );
  source = source.replace(
    /<div\s+className="alert alert-(info|warning|danger|success)">([\s\S]*?)<\/div>/g,
    (_all, kind, body) =>
      `\n\n> [!${({ info: 'NOTE', warning: 'WARNING', danger: 'CAUTION', success: 'TIP' } as Record<string, string>)[kind]}]\n${body
        .trim()
        .split('\n')
        .map((line: string) => `> ${line}`)
        .join('\n')}\n\n`
  );
  source = source
    .replace(/<source\b([^>]*?)(?<!\/)\s*>/g, '<source$1 />')
    .replace(/<br\s*\/?\s*>/gi, '<br />');
  source = source.replace(/(?:<br\s*\/>\s*){2,}/g, '\n\n');
  source = source.replace(
    /<iframe\b[^>]*slideshare\.net[\s\S]*?<\/iframe>\s*<div\b[\s\S]*?<\/div>/g,
    (html) =>
      [...html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)]
        .map(
          (match) =>
            `[${terminalText(match[2])}](${match[1].startsWith('//') ? `https:${match[1]}` : match[1]})`
        )
        .join('\n\n')
  );
  source = source.replace(/<iframe\b[\s\S]*?<\/iframe>/g, (html) => {
    const raw = /src="([^"]+)"/.exec(html)?.[1]?.replace(/\\([:.])/g, '$1');
    if (raw && /youtube\.com\/embed\//.test(raw))
      return `\n\n<VideoEmbed url="${quote(raw)}" title="影片" />\n\n`;
    // The old Slideshare embed relies on obsolete scripts/styles: keep the canonical slide link.
    if (raw?.includes('slideshare.net/')) return '';
    return html;
  });
  // Historical labels contain literal '<->', '<password>', comparisons and braces.
  source = source
    .replace(/<->/g, '&lt;-&gt;')
    .replace(/<(password|essid|#\+[^>]+)>/g, '&lt;$1&gt;');
  source = source
    .replace(/<(?=\d)/g, '&lt;')
    .replace(/<([ers])(?=\s|,|$)/g, '&lt;$1');
  source = source.replace(/\{\/\*[\s\S]*?\*\/\}/g, (comment) =>
    hold(comment.replace(/\{\/\*\s*more\s*\*\/\}/, '{/* more */}'))
  );
  source = source.replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
  // Remaining HTML style strings are decorative only. Keep semantic contents.
  source = source.replace(/\sstyle="[^"]*"/g, '');
  // Bootstrap wrappers no longer supply layout. Recognized image pairs become ImageGrid below.
  source = source
    .replace(
      /className="row\s*"/g,
      'className="grid grid-cols-1 md:grid-cols-2"'
    )
    .replace(/className="(?:col-[^"]+|span\d+\s*)"/g, '');
  source = source.replace(/(\S)\s*(<\/div>)/g, '$1\n\n$2');
  for (let index = held.length - 1; index >= 0; index--)
    source = source.replaceAll(
      `LEGACY_LITERAL_${index}_END`,
      () => held[index]
    );
  const result = migrateImageGrids(source);
  result.markdown = result.markdown.replace(
    /<ImageGrid columns="2">([\s\S]*?)<\/ImageGrid>/g,
    (_all, body) =>
      `<ImageGrid columns="${Math.min(4, [...body.matchAll(/<ImageGridItem\b/g)].length)}">${body}</ImageGrid>`
  );
  // Mixed code/download columns become sequential blocks, preserving every child.
  const unwrap: { start: number; end: number; value: string }[] = [];
  const flatten = (node: any, inside = false) => {
    if (
      node.type === 'mdxJsxFlowElement' &&
      node.name === 'div' &&
      (inside ||
        node.attributes.some(
          (attr: any) =>
            attr.name === 'className' && String(attr.value).includes('grid')
        ))
    ) {
      const raw = result.markdown.slice(
        node.position.start.offset,
        node.position.end.offset
      );
      const start = node.position.start.offset;
      const end = node.position.end.offset;
      unwrap.push({ start, end: start + raw.indexOf('>') + 1, value: '' });
      unwrap.push({ start: end - '</div>'.length, end, value: '' });
      for (const child of node.children || []) flatten(child, true);
      return;
    }
    for (const child of node.children || []) flatten(child, inside);
  };
  flatten(parseKnowledge(result.markdown));
  for (const change of unwrap.sort((a, b) => b.start - a.start))
    result.markdown =
      result.markdown.slice(0, change.start) +
      change.value +
      result.markdown.slice(change.end);
  return {
    markdown: result.markdown,
    imageGrids: result.count,
    terminalBlocks: preIndex,
  };
}
