export type MarkdownStats = {
  words: number;
  chars: number;
  headings: number;
  codeBlocks: number;
  images: number;
  minutes: number;
};

function countWords(text: string) {
  const chineseCharacters = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words =
    text
      .replace(/\p{Script=Han}/gu, ' ')
      .match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length ?? 0;

  return chineseCharacters + words;
}

function markdownText(markdown: string) {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]+\)/g, ' $1 ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, ' ')
    .replace(/^\s*(?:[-*+] |\d+\. )/gm, ' ')
    .replace(/[*_~>#|]/g, ' ');
}

export function getTextStats(text: string) {
  const words = countWords(text);

  return {
    words,
    chars: Array.from(text).length,
    minutes: Math.max(1, Math.ceil(words / 260)),
  };
}

export function getMarkdownStats(markdown: string): MarkdownStats {
  const words = countWords(markdownText(markdown));
  const headings = [...markdown.matchAll(/^#{1,6}\s+/gm)].length;
  const codeBlocks = [...markdown.matchAll(/^```/gm)].length / 2;
  const images = [...markdown.matchAll(/!\[[^\]]*]\(/g)].length;

  return {
    words,
    chars: Array.from(markdown).length,
    headings,
    codeBlocks: Math.floor(codeBlocks),
    images,
    minutes: Math.max(1, Math.ceil(words / 260)),
  };
}
