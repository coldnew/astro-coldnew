// @ts-check
/**
 * Attachment file types: what pages may reference, upload and publish, and
 * how each is served. Notes themselves (.md, .mdx) are never attachments.
 */
/** @type {Record<string, string>} */
export const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.oga': 'audio/ogg',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json',
  // Interactive pages (e.g. diagrams); always served sandboxed, see below.
  '.html': 'text/html; charset=utf-8',
};

const OTHER =
  '.zip .tar .gz .tgz .bz2 .xz .7z .rar .fzz .woff .woff2 .ttf .otf .eot .py .sh .pcd .ini .patch .h .c .bin .doc .docx .xls .xlsx .ppt .pptx .odt .ods .odp .rtf .epub .key .numbers .pages'.split(
    ' '
  );

export const ATTACHMENT_EXTENSIONS = new Set([
  ...Object.keys(MIME_TYPES),
  ...OTHER,
]);

/**
 * Which block a file becomes when dropped on a page.
 *
 * @param {string} extension
 */
export function attachmentKind(extension) {
  const type = MIME_TYPES[extension.toLowerCase()] ?? '';
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('audio/')) return 'audio';
  if (type.startsWith('image/') && extension !== '.svg') return 'image';
  return 'file';
}

/** Shown in the browser (images, media, PDF); everything else downloads. */
export const INLINE = (/** @type {string} */ extension) =>
  /^(?:image|video|audio)\/|^application\/pdf$|^text\/html/.test(
    MIME_TYPES[extension.toLowerCase()] ?? ''
  );

/**
 * HTML attachments run their scripts with an opaque origin, never as the
 * notes app or the blog: they cannot call the app's API with its origin or
 * read the page around them. Matches the overlay iframe's sandbox.
 */
export const HTML_SANDBOX_CSP =
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox';
export const sandboxed = (/** @type {string} */ extension) =>
  extension.toLowerCase() === '.html';
