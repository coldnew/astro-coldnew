/**
 * Every post is the author's own writing by default. A page opts out of the
 * Not By AI declaration with `notByAi: false`; unknown formats are preserved
 * but not read as a declaration. Mirrors `declaresNotByAi` in
 * scripts/publish/publication-store.mjs.
 */
export const declaresNotByAi = (value: unknown) =>
  value == null || value === true;
