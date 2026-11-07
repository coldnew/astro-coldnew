/** Emoji search for `:` autocomplete: GitHub shortcodes, English and 繁中 names. */
type Compact = {
  hexcode: string;
  label: string;
  unicode: string;
  group?: number;
  order?: number;
  tags?: string[];
};
export type EmojiEntry = {
  emoji: string;
  /** 繁中 name shown in the picker. */
  label: string;
  /** First GitHub shortcode, if any. */
  code: string;
  codes: string[];
  names: string[];
  order: number;
};

const SKIN_TONES = 2; // emojibase group "component": tone and hair swatches

export function buildEmojiIndex(
  en: Compact[],
  zh: Compact[],
  github: Record<string, string | string[]>
): EmojiEntry[] {
  const chinese = new Map(zh.map((item) => [item.hexcode, item]));
  return en
    .filter((item) => item.group !== undefined && item.group !== SKIN_TONES)
    .map((item) => {
      const local = chinese.get(item.hexcode);
      const raw = github[item.hexcode];
      const codes = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((code) =>
        code.toLowerCase()
      );
      return {
        emoji: item.unicode,
        label: local?.label ?? item.label,
        code: codes[0] ?? '',
        codes,
        names: [
          item.label,
          ...(item.tags ?? []),
          local?.label ?? '',
          ...(local?.tags ?? []),
        ]
          .filter(Boolean)
          .map((name) => name.toLowerCase()),
        order: item.order ?? 99999,
      };
    });
}

/** Shortcode or name matches, best first: exact code, prefix, then substring. */
export function searchEmoji(index: EmojiEntry[], query: string, limit = 8) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: [number, EmojiEntry][] = [];
  for (const entry of index) {
    let score = 9;
    if (entry.codes.includes(q)) score = 0;
    else if (entry.codes.some((code) => code.startsWith(q))) score = 1;
    else if (entry.names[0]?.startsWith(q) || entry.label.startsWith(q))
      score = 2;
    else if (entry.names.some((name) => name.startsWith(q))) score = 3;
    else if (entry.names.some((name) => name.includes(q))) score = 4;
    if (score < 9) scored.push([score, entry]);
  }
  return scored
    .sort((a, b) => a[0] - b[0] || a[1].order - b[1].order)
    .slice(0, limit)
    .map(([, entry]) => entry);
}

let loading: Promise<EmojiEntry[]> | undefined;
/** Loaded on first use only; the data stays out of the main bundle. */
export function loadEmojiIndex() {
  loading ??= Promise.all([
    import('emojibase-data/en/compact.json'),
    import('emojibase-data/zh-hant/compact.json'),
    import('emojibase-data/en/shortcodes/github.json'),
  ]).then(([en, zh, github]) =>
    buildEmojiIndex(
      en.default as Compact[],
      zh.default as Compact[],
      github.default as Record<string, string | string[]>
    )
  );
  return loading;
}
