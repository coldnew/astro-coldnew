// The open editor's unsaved text, sent with a chat question so AI
// proposals for that page start from what the user actually sees.

/** Largest draft body accepted from the editor. */
export const EDITOR_DRAFT_LIMIT = 400_000;

/**
 * @typedef {{
 *   pageId: string,
 *   revision: string,
 *   markdown: string,
 *   fingerprint: string,
 *   selection?: { start: number, end: number },
 * }} EditorDraft
 */

/**
 * A short, stable fingerprint of a text (cyrb53). Not cryptographic: it only
 * tells the editor whether its body still equals the proposal's base, and it
 * works without `crypto.subtle`, which plain-HTTP origins do not have.
 *
 * @param {string} text
 * @returns {string}
 */
export function textFingerprint(text) {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const value = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `${text.length.toString(36)}-${value.toString(36)}`;
}

/**
 * The draft from a chat request, or null when it is absent or does not
 * belong to the page the question is about.
 *
 * @param {unknown} value
 * @param {string} activePageId
 * @returns {EditorDraft | null}
 */
export function parseEditorDraft(value, activePageId) {
  if (!value || typeof value !== 'object' || !activePageId) return null;
  const draft = /** @type {Record<string, unknown>} */ (value);
  if (draft.pageId !== activePageId) return null;
  if (typeof draft.revision !== 'string' || !draft.revision) return null;
  if (typeof draft.markdown !== 'string') return null;
  if (draft.markdown.length > EDITOR_DRAFT_LIMIT) return null;
  const markdown = draft.markdown;
  /** @type {EditorDraft} */
  const parsed = {
    pageId: activePageId,
    revision: draft.revision,
    markdown,
    fingerprint: textFingerprint(markdown),
  };
  const selection = /** @type {Record<string, unknown> | undefined} */ (
    draft.selection && typeof draft.selection === 'object'
      ? draft.selection
      : undefined
  );
  const start = selection?.start;
  const end = selection?.end;
  if (
    Number.isInteger(start) &&
    Number.isInteger(end) &&
    /** @type {number} */ (start) >= 0 &&
    /** @type {number} */ (start) < /** @type {number} */ (end) &&
    /** @type {number} */ (end) <= markdown.length
  )
    parsed.selection = {
      start: /** @type {number} */ (start),
      end: /** @type {number} */ (end),
    };
  return parsed;
}

/**
 * Where the selected text sits in the draft, when it appears exactly once.
 * Visual-editor selections are rendered text, so a miss just means the
 * question carries the text without an anchor.
 *
 * @param {string} markdown
 * @param {string} selected
 * @returns {{ start: number, end: number } | undefined}
 */
export function selectionAnchor(markdown, selected) {
  if (!selected) return undefined;
  const start = markdown.indexOf(selected);
  if (start < 0 || markdown.indexOf(selected, start + 1) >= 0) return undefined;
  return { start, end: start + selected.length };
}
