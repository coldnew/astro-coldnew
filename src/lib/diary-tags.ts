/**
 * Inline diary tags: `#旅行` at a line start or after a space or punctuation
 * (`去京都，#美食`). A heading (`# 標題`), a link's `#fragment` or a lone
 * `#` is not a tag.
 */
export const DIARY_TAG =
  /(^|[\s(（，。、！？；：,;!?])#([^\s#.,，。、！？!?:;；：()（）[\]{}<>「」『』"'`*_~]+)/gu;

/** The tags written in `text`, lowercased, in order, repeats kept. */
export function diaryTags(text: string) {
  return [...text.matchAll(DIARY_TAG)].map((match) => match[2].toLowerCase());
}

/** `#旅行` as a Markdown link the diary's reading view turns into a search. */
export function linkDiaryTags(text: string) {
  return text.replace(
    DIARY_TAG,
    (_, before: string, tag: string) => `${before}[#${tag}](page:#tag:${tag})`
  );
}
