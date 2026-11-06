/** X's own MP4 files, kept only when downloading was not possible. */
export const X_VIDEO =
  /^https:\/\/video\.twimg\.com\/[A-Za-z0-9_\-./]+\.mp4(?:\?tag=\d+)?$/;

/** Attachment paths only (no scheme), as stored or rewritten for publishing. */
const isLocal = (value: string) => !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(value);

export function postPhotos(value: string | string[] | undefined) {
  const list = Array.isArray(value) ? value : (value ?? '').split(/\s+/);
  return list.filter((item) => item && isLocal(item)).slice(0, 4);
}

export function postVideo(value: string | undefined) {
  if (!value) return undefined;
  return isLocal(value) || X_VIDEO.test(value) ? value : undefined;
}

export function postLocalImage(value: string | undefined) {
  return value && isLocal(value) ? value : undefined;
}
