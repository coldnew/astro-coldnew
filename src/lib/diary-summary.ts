/**
 * 整理這一天: what the private model reads from a day, the reply it must give,
 * and a fingerprint of the words so a saved summary knows when it is stale.
 */

/** The day's words: callouts (the 補寫 note) dropped, photos reduced to their alt text. */
export function diaryWords(markdown: string) {
  return markdown
    .replace(/^>\s*\[![A-Za-z]+\][^\n]*(\n>[^\n]*)*/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt: string) =>
      alt.trim() ? `（照片：${alt.trim()}）` : ''
    )
    .replace(/<[A-Z][^>]*\/>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** FNV-1a over the words: changes when the writing does, not when frontmatter does. */
export function diaryWordsHash(markdown: string) {
  let hash = 0x811c9dc5;
  for (const char of diaryWords(markdown)) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export const DIARY_SUMMARY_INSTRUCTION = `下面是我某一天的日記原文。請只根據原文，用繁體中文、第一人稱整理，輸出一個 JSON 物件，不要其他文字：
{"summary": "3 到 6 句的短日記，只寫原文提到的事，不加評論或推測",
 "title": "12 個字以內的標題",
 "quote": "從原文一字不改照抄的一句話，挑最能代表這天的；沒有就空字串",
 "followUp": "之後可以問我的一個問題，例如事情後來怎麼樣；沒有適合的就空字串"}`;

export type DiarySummary = {
  summary: string;
  title: string;
  quote: string;
  followUp: string;
};

/** The model's reply, checked: a quote not found word for word in the day is dropped. */
export function parseDiarySummary(raw: string, words: string): DiarySummary {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    // Handled below: no summary.
  }
  const text = (value: unknown, max: number) =>
    typeof value === 'string' ? value.trim().slice(0, max) : '';
  const quote = text(data.quote, 120).replace(/^[「『"]|[」』"]$/g, '');
  return {
    summary: text(data.summary, 600),
    title: text(data.title, 12),
    quote: quote && words.includes(quote) ? quote : '',
    followUp: text(data.followUp, 80),
  };
}
