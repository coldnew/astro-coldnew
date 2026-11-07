/** A standalone excerpt marker; prose/code mentioning it is not a boundary. */
export function isExcerptBoundary(node: { type: string; value?: string }) {
  const value = node.value?.trim() ?? '';
  return (
    (node.type === 'mdxFlowExpression' &&
      /^\/\*\s*more\s*\*\/$/i.test(value)) ||
    (node.type === 'html' && /^<!--\s*more\s*-->$/i.test(value))
  );
}

export function excerptBoundary(format: 'md' | 'mdx' = 'mdx') {
  return format === 'md' ? '<!-- more -->' : '{/* more */}';
}
