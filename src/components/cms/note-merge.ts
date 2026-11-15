import {
  compareNoteConflict,
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
} from './note-conflicts';

const protectedFields = new Set([
  'id',
  'workspaceId',
  'published',
  'deletedAt',
  'deletedWith',
  'alias',
]);

export type NoteMergeDraft = {
  version: 1;
  editId: string;
  pageId: string;
  sourceRevision: string;
  sourceMarkdown: string;
  sourceForm: Record<string, unknown>;
  reviewed: NoteConflictSnapshot;
  markdown: string;
  metadataText: string;
};

export function isNoteMergeDraft(value: unknown): value is NoteMergeDraft {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  return (
    data.version === 1 &&
    ['editId', 'pageId', 'sourceRevision'].every(
      (key) => typeof data[key] === 'string' && Boolean(data[key])
    ) &&
    typeof data.sourceMarkdown === 'string' &&
    Boolean(data.sourceForm) &&
    typeof data.sourceForm === 'object' &&
    !Array.isArray(data.sourceForm) &&
    isNoteConflictSnapshot(data.reviewed) &&
    typeof data.markdown === 'string' &&
    typeof data.metadataText === 'string'
  );
}

/** Compile an explicitly edited target, never an automatic merge or a forced overwrite. */
export function compileNoteMerge(
  reviewed: NoteConflictSnapshot,
  markdown: string,
  metadataText: string,
  currentRevision: string
) {
  if (
    !isNoteConflictSnapshot(reviewed) ||
    currentRevision !== reviewed.revision
  )
    throw new Error('磁碟版本已更新，請重新比較後再合併。');
  if (typeof markdown !== 'string')
    throw new Error('合併正文必須是 MDX 原始碼。');
  let target: unknown;
  try {
    target = JSON.parse(metadataText);
  } catch {
    throw new Error('合併屬性不是有效的 JSON，原內容未變更。');
  }
  if (!target || typeof target !== 'object' || Array.isArray(target))
    throw new Error('合併屬性必須是 JSON 物件。');
  const frontmatter = target as Record<string, unknown>;
  if (frontmatter.title != null && typeof frontmatter.title !== 'string')
    throw new Error('合併標題必須是文字。');
  if (frontmatter.title == null || !String(frontmatter.title).trim())
    delete frontmatter.title;
  const changes = compareNoteConflict(
    undefined,
    { revision: reviewed.revision, markdown, frontmatter },
    reviewed
  ).fields.filter((field) => field.change !== 'unchanged');
  const protectedChange = changes.find((field) =>
    protectedFields.has(field.key)
  );
  if (protectedChange)
    throw new Error(
      `「${protectedChange.key}」須沿用磁碟版本；身分、工作區、回收與公開位置請使用專用操作。`
    );
  return {
    revision: reviewed.revision,
    markdown,
    frontmatter: Object.fromEntries(
      changes.map((field) => [
        field.key,
        field.local.present ? field.local.value : null,
      ])
    ),
    preserveEmptyFields: Object.entries(frontmatter)
      .filter(([, value]) => value === null || value === '')
      .map(([key]) => key),
    removedFields: changes
      .filter((field) => !field.local.present)
      .map((field) => field.key),
  };
}
