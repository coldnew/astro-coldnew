import { dayString } from './date-mention';
import { parseKnowledge } from './knowledge-syntax';

/** `<TemplateValue name="…" />` placeholders a template may contain. */
export const TEMPLATE_VALUES = {
  date: '日期',
  weekday: '星期',
  time: '時間',
  month: '月份',
  year: '年份',
} as const;
export type TemplateValueName = keyof typeof TEMPLATE_VALUES;
export const isTemplateValueName = (
  value: unknown
): value is TemplateValueName =>
  typeof value === 'string' && Object.hasOwn(TEMPLATE_VALUES, value);

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (value: number) => String(value).padStart(2, '0');

/** What a placeholder becomes in the new page's MDX. */
export function templateValue(name: TemplateValueName, now: Date) {
  if (name === 'date') return `<Date value="${dayString(now)}" />`;
  if (name === 'weekday') return `週${WEEKDAYS[now.getDay()]}`;
  if (name === 'month')
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
  if (name === 'year') return String(now.getFullYear());
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** `templateTitle: "會議 {date}"` from frontmatter, as plain text. */
export function templateTitle(pattern: string, now: Date) {
  return pattern.replace(/\{(date|weekday|time|month|year)\}/g, (_, name) =>
    name === 'date' ? dayString(now) : templateValue(name, now)
  );
}

/**
 * End of a JSX element's opening tag in `source` from `start`: the first
 * `>` outside quoted values and `{…}` expressions.
 */
function openingTagEnd(source: string, start: number) {
  let quote = '';
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    const char = source[i];
    if (quote) {
      if (char === quote) quote = '';
    } else if (char === '"' || char === "'") quote = char;
    else if (char === '{') depth++;
    else if (char === '}') depth--;
    else if (char === '>' && depth === 0) return i + 1;
  }
  return start;
}

type Positioned = {
  type: string;
  name?: string | null;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: Positioned[];
  position?: { start: { offset?: number }; end: { offset?: number } };
};

/**
 * The template's MDX with every placeholder filled in. Placeholders are
 * found by the MDX parser, so text in code blocks is never touched; a
 * template that is not valid MDX is returned unchanged.
 */
export function instantiateTemplate(markdown: string, now = new Date()) {
  let tree: Positioned;
  try {
    tree = parseKnowledge(markdown, 'mdx') as never;
  } catch {
    return markdown;
  }
  const found: { start: number; end: number; value: string }[] = [];
  const walk = (node: Positioned) => {
    if (
      (node.type === 'mdxJsxTextElement' ||
        node.type === 'mdxJsxFlowElement') &&
      node.name === 'TemplateValue'
    ) {
      const name = node.attributes?.find(
        (attribute) =>
          attribute.type === 'mdxJsxAttribute' && attribute.name === 'name'
      )?.value;
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (isTemplateValueName(name) && start !== undefined && end !== undefined)
        found.push({ start, end, value: templateValue(name, now) });
      return;
    }
    // Quoted attribute values take `{month}` and friends as plain text,
    // so `<FinanceBudget month="{month}" />` keeps the month it was made.
    if (
      (node.type === 'mdxJsxTextElement' ||
        node.type === 'mdxJsxFlowElement') &&
      node.position?.start.offset !== undefined
    ) {
      const start = node.position.start.offset;
      const end = openingTagEnd(markdown, start);
      const tag = markdown.slice(start, end);
      const filled = tag.replace(
        /(["'])(.*?)\1/g,
        (_, quote, text) => `${quote}${templateTitle(text, now)}${quote}`
      );
      if (filled !== tag) found.push({ start, end, value: filled });
    }
    for (const child of node.children ?? []) walk(child);
  };
  walk(tree);
  let result = markdown;
  for (const { start, end, value } of found.sort((a, b) => b.start - a.start))
    result = result.slice(0, start) + value + result.slice(end);
  return result;
}
