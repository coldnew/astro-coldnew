/** @param {string | string[] | null | undefined} value */
export function taxonomyTerms(value) {
  return [
    ...new Set(
      (Array.isArray(value) ? value : [value])
        .filter((item) => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    ),
  ];
}
/** @param {string | string[] | null | undefined} value */
export function categoryTerms(value) {
  const terms = taxonomyTerms(value);
  return terms.length ? terms : ['未分類'];
}
/** @param {'tags' | 'categories'} kind @param {string} name */
export function taxonomyPath(kind, name) {
  return `/${kind}/${name
    .split('/')
    .map((part) => encodeURIComponent(part).replace(/%2B/gi, '+'))
    .join('/')}/`;
}

/** Hexo 6 / hexo-util 2.x rules, preserving filename_case: 0. */
export function legacySlug(name) {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/\p{Cc}/gu, '')
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'<>,.?/]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
