import { createContext } from 'react';

export const PagePathContext = createContext('');
export const ImageUploadContext = createContext<
  ((file: File) => Promise<{ url: string; fileName: string }>) | null
>(null);

/** Fills an empty image block with several images, which become a carousel. */
export const ImageBlockFilesContext = createContext<
  ((blockId: string, files: File[]) => void) | null
>(null);

/** Resolve preview URLs without changing the saved MDX or attachment paths. */
export type UploadedFile = {
  url: string;
  name: string;
  fileName: string;
  path: string;
  size: number;
  kind: 'pdf' | 'audio' | 'image' | 'file';
};
/** Uploads any attachment into the open page's folder. */
export const FileUploadContext = createContext<
  ((file: File) => Promise<UploadedFile>) | null
>(null);

export function noteImageUrl(
  reference: string,
  pagePath: string
): string | null {
  if (!reference.trim()) return null;
  if (
    /^\/blog\/_(?:twitter\/[a-f0-9]{64}\.(?:webp|mp4)|(?:bookmarks|github)\/[a-f0-9]{64}\.webp)$/.test(
      reference
    )
  )
    return `/api/workspace/assets?path=${encodeURIComponent(reference.slice(6))}`;
  if (
    /^\/blog\/_(?:offline\/[a-zA-Z0-9_-]{1,128}|inbox)\/[a-f0-9]{64}\.[a-z0-9]+$/.test(
      reference
    )
  )
    return `/api/workspace/assets?path=${encodeURIComponent(reference.slice(6))}${/\.(?:jpe?g|png|webp)$/.test(reference) ? '&w=1600' : ''}`;
  if (/^https?:\/\//i.test(reference) || /^data:image\//i.test(reference))
    return reference;
  if (/^(?:[a-z]+:|\/|#)/i.test(reference)) return null;
  try {
    const parts = pagePath.split('/').slice(0, -1);
    const file = decodeURIComponent(reference.split(/[?#]/)[0]);
    if (file.includes('\\') || file.includes('\0')) return null;
    for (const part of file.split('/')) {
      if (part === '..') {
        if (!parts.length) return null;
        parts.pop();
      } else if (part && part !== '.') parts.push(part);
    }
    const asset = `/api/workspace/assets?path=${encodeURIComponent(parts.join('/'))}`;
    // Photos are shown from a smaller copy (scripts/content/image-preview.mjs).
    return /\.(?:jpe?g|png|webp)$/i.test(file) ? `${asset}&w=1600` : asset;
  } catch {
    return null;
  }
}

/** Editor URLs for an X card's copied media; stored paths stay unchanged. */
export function xPostMediaUrls(post: {
  avatar?: string;
  photos?: string[];
  video?: string;
  poster?: string;
}) {
  const local = (value?: string) =>
    (value && noteImageUrl(value, '')) || undefined;
  return {
    avatar: local(post.avatar),
    photos: post.photos?.map((photo) => local(photo)).filter(Boolean) as
      | string[]
      | undefined,
    video: local(post.video),
    poster: local(post.poster),
  };
}
