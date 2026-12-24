/**
 * Ranking and snippets for the quick switcher. Runs on the server over every
 * page's text (/api/cms/search) and in the app over titles, paths and tags.
 */
export type SearchablePage = {
  id: string;
  title: string;
  path: string;
  workspaceId: string;
  /** Without it only titles, paths and tags match. */
  markdown?: string;
  modifiedAt: string;
  parentId?: string;
  tags?: unknown;
  deletedAt?: string;
  favorite?: boolean;
  icon?: string;
};

export type Snippet = { before: string; match: string; after: string };

export type SearchResult<T extends SearchablePage = SearchablePage> = {
  page: T;
  score: number;
  /** Matched readable body text, when the title alone does not explain the hit. */
  snippet?: Snippet;
};

const normalize = (value: string) => value.normalize('NFKC').toLowerCase();

/** Markdown/MDX reduced to the words a reader sees. Never evaluates MDX. */
export function readableText(markdown: string, includeCode = false) {
  let text = markdown
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/^(?:import|export)\s[^\n]*$/gm, ' ');
  text = includeCode
    ? text.replace(/^(?:`{3,}|~{3,})[^\n]*$/gm, ' ')
    : text.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, ' ');
  return (
    text
      .replace(/<\/?[A-Za-z][^<>]*>/g, ' ')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
      .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gm, ' ')
      // Underscores stay: identifiers such as tokio_main must remain searchable.
      .replace(/[*~`|]+/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export function makeSnippet(
  text: string,
  term: string,
  radius = 40
): Snippet | undefined {
  const index = normalize(text).indexOf(term);
  if (index < 0) return undefined;
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + term.length + radius * 2);
  return {
    before: `${start > 0 ? '…' : ''}${text.slice(start, index)}`,
    match: text.slice(index, index + term.length),
    after: `${text.slice(index + term.length, end)}${end < text.length ? '…' : ''}`,
  };
}

export function searchTerms(query: string) {
  return [...new Set(normalize(query).split(/\s+/).filter(Boolean))];
}

const tagText = (tags: unknown) =>
  Array.isArray(tags) ? tags.join(' ') : typeof tags === 'string' ? tags : '';

/**
 * Every term must appear in the title, path/tags or readable body.
 * Title matches rank first; ties go to the most recently modified page.
 */
export function searchPages<T extends SearchablePage>(
  pages: T[],
  query: string,
  {
    includeCode = false,
    limit = 50,
    preferWorkspace,
    titleOnly = false,
  }: {
    includeCode?: boolean;
    limit?: number;
    preferWorkspace?: string;
    /** Link pickers match page names, not every page that mentions them. */
    titleOnly?: boolean;
  } = {}
): SearchResult<T>[] {
  const terms = searchTerms(query);
  if (!terms.length) return [];
  const whole = normalize(query.trim());
  const results: SearchResult<T>[] = [];
  for (const page of pages) {
    if (page.deletedAt) continue;
    const title = normalize(page.title);
    const meta = normalize(`${page.path} ${tagText(page.tags)}`);
    let body: string | undefined;
    let bodyText = '';
    let headings: string | undefined;
    const inHeading = (term: string) => {
      headings ??= normalize(
        (page.markdown ?? '').match(/^#{1,6}[ \t].*$/gm)?.join('\n') ?? ''
      );
      return headings.includes(term);
    };
    const inBody = (term: string) => {
      if (body === undefined) {
        bodyText = readableText(page.markdown ?? '', includeCode);
        body = normalize(bodyText);
      }
      return body.includes(term);
    };
    let score = 0;
    let firstBodyTerm: string | undefined;
    let matched = true;
    for (const term of terms) {
      if (title.includes(term)) score += 50;
      else if (titleOnly) {
        matched = false;
        break;
      } else if (meta.includes(term)) score += 20;
      else if (inBody(term)) {
        // A section named after the term beats a passing mention.
        score += inHeading(term) ? 15 : 5;
        firstBodyTerm ??= term;
      } else {
        matched = false;
        break;
      }
    }
    if (!matched) continue;
    if (title === whole) score += 1000;
    else if (title.startsWith(terms[0])) score += 200;
    // Within equally good matches, the workspace being worked in comes first.
    if (page.workspaceId === preferWorkspace) score += 10;
    results.push({
      page,
      score,
      snippet: firstBodyTerm ? makeSnippet(bodyText, firstBodyTerm) : undefined,
    });
  }
  return results
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.page.modifiedAt.localeCompare(a.page.modifiedAt) ||
        a.page.title.localeCompare(b.page.title)
    )
    .slice(0, limit);
}

const INDEXES = new WeakMap<SearchablePage[], Map<string, SearchablePage>>();

/** Parent titles from the root down, for telling same-named pages apart. */
export function breadcrumb(page: SearchablePage, pages: SearchablePage[]) {
  // Callers ask for every page of one list; index each list once.
  let byId = INDEXES.get(pages);
  if (!byId) {
    byId = new Map(pages.map((item) => [item.id, item]));
    INDEXES.set(pages, byId);
  }
  const trail: string[] = [];
  const seen = new Set([page.id]);
  let parent = page.parentId ? byId.get(page.parentId) : undefined;
  while (parent && !seen.has(parent.id) && trail.length < 6) {
    seen.add(parent.id);
    trail.unshift(parent.title);
    parent = parent.parentId ? byId.get(parent.parentId) : undefined;
  }
  return trail;
}
