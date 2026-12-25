const mimeByExtension: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  heic: 'image/heic',
  heif: 'image/heif',
};

export const IMAGE_PICKER_ACCEPT = 'image/*,.heic,.heif';
/** Photo pickers that also take videos (carousel, diary, image upload). */
export const MEDIA_PICKER_ACCEPT = `${IMAGE_PICKER_ACCEPT},video/*,.mov,.mp4,.m4v`;

export const isVideoFile = (file: { name: string; type: string }) =>
  file.type.toLowerCase().startsWith('video/') ||
  /\.(?:mov|mp4|m4v|webm)$/i.test(file.name);

/** A slide or image source that is a video (also inside an assets URL). */
export const isVideoSrc = (src: string | undefined) =>
  /\.(?:mp4|mov|m4v|webm)(?:[?#]|$)/i.test(src ?? '');

/** Files/iPad drag providers can omit MIME, or use application/octet-stream. */
export function imageFileMime(file: { name: string; type: string }) {
  const type = file.type.toLowerCase().split(';')[0].trim();
  if (type.startsWith('image/'))
    return type === 'image/jpg' ? 'image/jpeg' : type;
  if (type && type !== 'application/octet-stream') return null;
  const extension = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase();
  return extension ? (mimeByExtension[extension] ?? null) : null;
}

export const isImageFile = (file: { name: string; type: string }) =>
  Boolean(imageFileMime(file));

export const isHeifImage = (file: { name: string; type: string }) =>
  /^image\/hei[cf](?:-sequence)?$/i.test(imageFileMime(file) ?? '');
