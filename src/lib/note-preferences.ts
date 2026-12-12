/**
 * Preferences for the notes app, kept on the notes server (in
 * workspaces.json) so the Mac and the iPad share them. The theme stays
 * per device. A workspace may override the new-page layout and the
 * sidebar items; anything it leaves unset follows these preferences.
 */

export type PageFont = '' | 'serif' | 'mono';

export type PageDefaults = {
  fullWidth: boolean;
  smallText: boolean;
  font: PageFont;
};

export type NotePreferences = {
  /** What opening /app without a page shows. */
  startPage: 'home' | 'last';
  /** 0 = Sunday, 1 = Monday; for the daily-note calendar. */
  weekStart: 0 | 1;
  spellcheck: boolean;
  pageDefaults: PageDefaults;
  sidebarHidden: SidebarSection[];
};

/** A workspace's own settings; unset fields follow the preferences. */
export type WorkspaceOverrides = {
  pageDefaults?: Partial<PageDefaults>;
  sidebarHidden?: SidebarSection[];
};

export const SIDEBAR_SECTIONS = [
  { id: 'home', label: '工作區首頁' },
  { id: 'chats', label: '最近的 AI 對話' },
  { id: 'filters', label: '頁面篩選與垃圾桶' },
  { id: 'tree', label: '頁面樹' },
] as const;

export type SidebarSection = (typeof SIDEBAR_SECTIONS)[number]['id'];

export const PAGE_FONTS: { id: PageFont; label: string }[] = [
  { id: '', label: '預設' },
  { id: 'serif', label: '襯線' },
  { id: 'mono', label: '等寬' },
];

export const DEFAULT_PREFERENCES: NotePreferences = {
  startPage: 'home',
  weekStart: 0,
  spellcheck: false,
  pageDefaults: { fullWidth: false, smallText: false, font: '' },
  sidebarHidden: [],
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const font = (value: unknown): PageFont | undefined =>
  value === '' || value === 'serif' || value === 'mono' ? value : undefined;

/** Known sidebar sections only, each once, in the order above. */
export function sidebarSections(value: unknown): SidebarSection[] {
  const given = new Set(Array.isArray(value) ? value : []);
  return SIDEBAR_SECTIONS.map((section) => section.id).filter((id) =>
    given.has(id)
  );
}

/** The fields of a page layout that are set; unknown ones are dropped. */
export function partialPageDefaults(value: unknown): Partial<PageDefaults> {
  if (!isObject(value)) return {};
  const result: Partial<PageDefaults> = {};
  if (typeof value.fullWidth === 'boolean') result.fullWidth = value.fullWidth;
  if (typeof value.smallText === 'boolean') result.smallText = value.smallText;
  const chosen = font(value.font);
  if (chosen !== undefined) result.font = chosen;
  return result;
}

/** Saved preferences with defaults for anything missing or invalid. */
export function normalizePreferences(value: unknown): NotePreferences {
  const saved = isObject(value) ? value : {};
  return {
    startPage: saved.startPage === 'last' ? 'last' : 'home',
    weekStart: saved.weekStart === 1 ? 1 : 0,
    spellcheck: saved.spellcheck === true,
    pageDefaults: {
      ...DEFAULT_PREFERENCES.pageDefaults,
      ...partialPageDefaults(saved.pageDefaults),
    },
    sidebarHidden: sidebarSections(saved.sidebarHidden),
  };
}

/**
 * Checks a change to the preferences: every given field must be valid,
 * so a typo is an error rather than a silent reset. Returns the merge.
 */
export function mergePreferences(
  current: NotePreferences,
  patch: Record<string, unknown>
): NotePreferences {
  const next = structuredClone(current);
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'startPage' && (value === 'home' || value === 'last'))
      next.startPage = value;
    else if (key === 'weekStart' && (value === 0 || value === 1))
      next.weekStart = value;
    else if (key === 'spellcheck' && typeof value === 'boolean')
      next.spellcheck = value;
    else if (key === 'pageDefaults' && isObject(value)) {
      const layout = partialPageDefaults(value);
      if (Object.keys(layout).length !== Object.keys(value).length)
        throw new Error('Invalid page layout');
      next.pageDefaults = { ...next.pageDefaults, ...layout };
    } else if (key === 'sidebarHidden' && Array.isArray(value)) {
      const sections = sidebarSections(value);
      if (sections.length !== new Set(value).size)
        throw new Error('Unknown sidebar section');
      next.sidebarHidden = sections;
    } else throw new Error(`Invalid preference: ${key}`);
  }
  return next;
}

/** The new-page layout in a workspace: its overrides, then preferences. */
export function effectivePageDefaults(
  preferences: NotePreferences,
  workspace?: WorkspaceOverrides
): PageDefaults {
  return { ...preferences.pageDefaults, ...workspace?.pageDefaults };
}

/** The hidden sidebar sections in a workspace. */
export function effectiveSidebarHidden(
  preferences: NotePreferences,
  workspace?: WorkspaceOverrides
): SidebarSection[] {
  return workspace?.sidebarHidden ?? preferences.sidebarHidden;
}
