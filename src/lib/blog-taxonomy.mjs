import legacySeries from '../data/legacy-series.json' with { type: 'json' };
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

/** @param {string | undefined} slug */
export function seriesCategory(slug) {
  return slug === 'coding-agent-cpp'
    ? '使用 C++ 實現一個簡單的 Coding Agent'
    : legacySeries.find((group) => group.slug === slug)?.category;
}
/** Existing ordered chapters without category inherit their explicit reading group's category.
 * @param {{category?: string | string[], series?: string}} data
 */
export function articleCategories(data) {
  const categories = taxonomyTerms(data.category);
  return categories.length
    ? categories
    : categoryTerms(seriesCategory(data.series));
}
