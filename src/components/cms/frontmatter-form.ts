import { localDay } from '../../lib/local-day.mjs';
import { templateWorkspaces } from '../../lib/template-scope';
import { formatDateInput, joinList, splitList } from './post-values';

export type PostDetail = {
  workspaceId: string;
  path: string;
  id: string;
  revision: string;
  frontmatter: Record<string, unknown>;
  markdown: string;
  previewUrl: string;
};

export type FormState = {
  /** Preserve unknown declaration formats until the author explicitly changes them. */
  notByAi?: unknown;
  annotations?: unknown[];
  aiSummary?: string;
  aiSummarySource?: unknown;
  workspaceId: string;
  title: string;
  description: string;
  date: string;
  updatedDate: string;
  tags: string;
  category: string;
  published: boolean;
  slug: string;
  parentId: string;
  order: number;
  /** Optional so drafts saved before these fields existed never clear them. */
  icon?: string;
  cover?: string;
  /** 日記: the day's representative photo, as written in the entry. */
  diaryCover?: string;
  /** 日記: the day (`2026-12-25`) of a daily note, kept for one started offline. */
  daily?: string;
  /** Private page layout (frontmatter `fullWidth`, `smallText`, `font`, `locked`). */
  fullWidth?: boolean;
  smallText?: boolean;
  font?: '' | 'serif' | 'mono';
  locked?: boolean;
  template?: boolean;
  /** A template that new daily notes start from. */
  dailyTemplate?: boolean;
  /** Other workspaces offering this template (`*` for all). */
  templateWorkspaces?: string[];
  /** Marks a series page: its child pages are the chapters, in tree order. */
  seriesSlug?: string;
};

export const EMPTY_FORM: FormState = {
  workspaceId: 'personal',
  title: '',
  description: '',
  date: localDay(),
  updatedDate: '',
  tags: '',
  category: '',
  published: false,
  slug: '',
  parentId: '',
  order: 0,
};

export function getFormState(
  post: Pick<PostDetail, 'frontmatter' | 'workspaceId' | 'path'>
): FormState {
  const data = post.frontmatter;
  return {
    workspaceId: post.workspaceId ?? 'blog',
    title: typeof data.title === 'string' ? data.title : '',
    description: typeof data.description === 'string' ? data.description : '',
    date: formatDateInput(data.date),
    updatedDate: formatDateInput(data.updatedDate ?? data.updated),
    tags: joinList(data.tags),
    category: joinList(data.category),
    published: data.published !== false,
    parentId: typeof data.parentId === 'string' ? data.parentId : '',
    order: typeof data.order === 'number' ? data.order : 0,
    slug: post.path.replace(/\.(md|mdx)$/i, ''),
    icon: typeof data.icon === 'string' ? data.icon : '',
    cover: typeof data.cover === 'string' ? data.cover : '',
    ...(typeof data.daily === 'string' ? { daily: data.daily } : {}),
    ...(typeof data.diaryCover === 'string'
      ? { diaryCover: data.diaryCover }
      : {}),
    fullWidth: data.fullWidth === true,
    smallText: data.smallText === true,
    font: data.font === 'serif' || data.font === 'mono' ? data.font : '',
    locked: data.locked === true,
    template: data.template === true,
    dailyTemplate: data.dailyTemplate === true,
    // Only when the file has it, so other pages never gain the key.
    ...('templateWorkspaces' in data
      ? { templateWorkspaces: templateWorkspaces(data) }
      : {}),
    ...(typeof data.seriesSlug === 'string'
      ? { seriesSlug: data.seriesSlug }
      : {}),
    annotations: Array.isArray(data.annotations) ? data.annotations : undefined,
    aiSummary: typeof data.aiSummary === 'string' ? data.aiSummary : undefined,
    aiSummarySource: data.aiSummarySource,
    notByAi: data.notByAi,
  };
}

export function buildFrontmatter(form: FormState) {
  const data: Record<string, unknown> = {
    workspaceId: form.workspaceId,
    tags: null,
    category: null,
    updatedDate: null,
    parentId: form.parentId || null,
    order: form.order,
    title: form.title.trim(),
    description: form.description.trim(),
    date: form.date,
  };

  if (form.annotations !== undefined)
    data.annotations = form.annotations.length ? form.annotations : null;
  if (form.notByAi !== undefined) data.notByAi = form.notByAi ?? null;
  if (form.aiSummarySource !== undefined)
    data.aiSummarySource = form.aiSummarySource;
  if (form.aiSummary !== undefined)
    data.aiSummary = form.aiSummary.trim() || null;
  if (form.updatedDate) data.updatedDate = form.updatedDate;
  // Empty clears the field; an absent key (older draft) leaves the file alone.
  if (form.icon !== undefined) data.icon = form.icon || null;
  if (form.cover !== undefined) data.cover = form.cover || null;
  if (form.diaryCover !== undefined) data.diaryCover = form.diaryCover || null;
  if (form.daily) data.daily = form.daily;
  // Layout flags are written only when on; turning one off removes the key.
  if (form.fullWidth !== undefined) data.fullWidth = form.fullWidth || null;
  if (form.smallText !== undefined) data.smallText = form.smallText || null;
  if (form.font !== undefined) data.font = form.font || null;
  if (form.locked !== undefined) data.locked = form.locked || null;
  if (form.template !== undefined) data.template = form.template || null;
  if (form.seriesSlug !== undefined)
    data.seriesSlug = form.seriesSlug.trim() || null;
  if (form.dailyTemplate !== undefined)
    data.dailyTemplate = (form.template && form.dailyTemplate) || null;
  if (form.templateWorkspaces !== undefined)
    data.templateWorkspaces =
      (form.template &&
        form.templateWorkspaces.length > 0 &&
        form.templateWorkspaces) ||
      null;

  const tags = splitList(form.tags);
  if (tags.length > 0) data.tags = tags;

  const category = splitList(form.category);
  if (category.length === 1) data.category = category[0];
  if (category.length > 1) data.category = category;

  return data;
}

export const draftSignature = (markdown: string, form: unknown) =>
  `${markdown}\u0000${JSON.stringify(form)}`;

/**
 * The form of a page created now: the workspace's layout defaults, under a
 * parent, or a diary day. On touch screens the title starts empty: iOS won't
 * open the keyboard from code, and a first tap on selected text shows
 * Cut/Copy, while an empty title (with its 未命名筆記 placeholder) lets that
 * first tap start typing.
 */
export function newPageForm(options: {
  workspaceId: string;
  parentId?: string;
  daily?: string;
  layout: Partial<Pick<FormState, 'fullWidth' | 'smallText' | 'font'>>;
  touch: boolean;
  /** Workspaces stored as folders name files after the title. */
  directories: boolean;
  id: string;
}): FormState {
  const { layout, daily } = options;
  const title = '未命名筆記';
  return {
    ...EMPTY_FORM,
    ...(layout.fullWidth ? { fullWidth: true } : {}),
    ...(layout.smallText ? { smallText: true } : {}),
    ...(layout.font ? { font: layout.font } : {}),
    workspaceId: options.workspaceId,
    parentId: options.parentId ?? '',
    ...(daily ? { daily, date: daily } : {}),
    title: daily ?? (options.touch ? '' : title),
    slug: options.directories ? (daily ?? title) : `note-${options.id}`,
  };
}
