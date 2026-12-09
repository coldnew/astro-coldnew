/**
 * Shapes shared by the notes server runtime: what the content store reads,
 * lists and writes. `createContentStore` declares `ContentStore` as its
 * return type, so the store's own code is checked against these shapes.
 */

/** Frontmatter as gray-matter parses it; fields are checked where used. */
export type NoteFrontmatter = Record<string, any>;

/** One page read from disk. */
export type StoredPage = {
  path: string;
  id: string;
  routeId: string;
  frontmatter: NoteFrontmatter;
  workspaceId: string;
  markdown: string;
  revision: string;
  previewUrl: string;
};

/** One page as `list()` returns it: the page plus its parsed fields. */
export type PageSummary = StoredPage & {
  favorite: boolean;
  template: boolean;
  title: string;
  description: string;
  date: unknown;
  updatedDate: unknown;
  published: boolean;
  tags: unknown;
  category: string;
  parentId: string;
  order: number;
  position: unknown;
  deletedAt: string;
  icon: string;
  cover: string;
  createdAt: string;
  modifiedAt: string;
};

/**
 * A save, move, trash or restore request. The store validates the fields
 * itself, so callers may pass parsed request bodies through.
 */
export type NotePayload = Record<string, any>;

export type ContentStore = {
  /** Present (true) only for the workspace-title layout. */
  workspaceLayout?: boolean;
  /** Any value is accepted; an invalid path is refused with 400. */
  read(value: unknown): Promise<StoredPage>;
  list(): Promise<PageSummary[]>;
  save(payload: NotePayload): Promise<StoredPage>;
  createMany(payloads: NotePayload[]): Promise<StoredPage[]>;
  transfer(payload: NotePayload): Promise<StoredPage>;
  move(payload: NotePayload): Promise<StoredPage>;
  trash(payload: NotePayload): Promise<StoredPage & { trashed: string[] }>;
  restore(payload: NotePayload): Promise<StoredPage>;
  restoreOne(payload: NotePayload): Promise<StoredPage>;
  purge(payload: NotePayload): Promise<string[]>;
};
