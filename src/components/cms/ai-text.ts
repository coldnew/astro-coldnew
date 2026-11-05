/** Rich text must never accidentally become an MDX module declaration. */
export function escapeMdxEsm(value: string) {
  return value.replace(
    /^([ \t\uFEFF]*)(import|export)(?=\s)/gm,
    (_match, prefix, word) =>
      `${prefix}&#${word.charCodeAt(0)};${word.slice(1)}`
  );
}
export function aiTextToMdx(value: string) {
  return escapeMdxEsm(
    value
      .replace(/&/g, '&amp;')
      .replace(/[\\`*_[\]{}<>#!|~]/g, (character) => `\\${character}`)
  );
}
