export type PostSummary = {
  workspaceId: string;
  path: string;
  id: string;
  title: string;
  description: string;
  date: string | null;
  updatedDate: string | null;
  published: boolean;
  tags: string[] | string;
  category: string[] | string;
  parentId: string;
  order: number;
  /** Absent in the app's page list (`?markdown=0`); search asks the server. */
  markdown?: string;
  deletedAt: string;
  revision: string;
  position?: string;
  favorite?: boolean;
  /** frontmatter `template: true`: a page others can start from. */
  template?: boolean;
  /** The page's full frontmatter as listed by the server. */
  frontmatter?: Record<string, unknown>;
  icon?: string;
  cover?: string;
  createdAt?: string;
  modifiedAt: string;
  previewUrl: string;
};

export function joinList(value: unknown) {
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return typeof value === 'string' ? value : '';
}

export function formatDateInput(value: unknown) {
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return '';
}

export function splitList(value: string) {
  return value
    .split(/[,;]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function listValues(value: string[] | string) {
  if (Array.isArray(value)) return value;
  return value ? splitList(value) : [];
}

export function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function getPostTime(post: PostSummary, field: 'date' | 'updated') {
  const value = field === 'updated' ? post.updatedDate || post.date : post.date;
  return value ? new Date(value).getTime() : 0;
}

export function getPostTimelineDates(post: PostSummary) {
  const documentDate = (value: unknown) =>
    typeof value === 'string' && Number.isFinite(Date.parse(value))
      ? value
      : undefined;
  return {
    created:
      documentDate(post.frontmatter?.createdAt) ?? post.date ?? post.createdAt,
    updated:
      documentDate(post.frontmatter?.updatedAt) ??
      post.updatedDate ??
      post.date ??
      post.modifiedAt,
  };
}

export function getImageAlt(fileName: string) {
  return fileName
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}
