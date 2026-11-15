import { hasUnresolvedOfflineReferences } from '../../lib/offline-attachment-refs';
import type { NoteDraft } from './note-drafts';

export type OfflineAttachmentRef = {
  id: string;
  name: string;
  type: string;
  size: number;
  digest: string;
  url?: string;
  error?: string;
};
export type OfflineAttachmentManifest = {
  version: 1;
  items: OfflineAttachmentRef[];
};
export function validAttachmentManifest(
  value: unknown
): value is OfflineAttachmentManifest | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object') return false;
  const data = value as OfflineAttachmentManifest;
  return (
    data.version === 1 &&
    Array.isArray(data.items) &&
    data.items.length <= 128 &&
    new Set(data.items.map((item) => item?.id)).size === data.items.length &&
    data.items.every(
      (item) =>
        item &&
        /^[a-f0-9-]{36}$/.test(item.id) &&
        /^[a-f0-9]{64}$/.test(item.digest) &&
        typeof item.name === 'string' &&
        typeof item.type === 'string' &&
        Number.isSafeInteger(item.size) &&
        item.size > 0 &&
        (item.url === undefined ||
          /^\/blog\/_offline\/[a-zA-Z0-9_-]+\/[a-f0-9]{64}\.[a-z0-9]+$/.test(
            item.url
          )) &&
        (item.error === undefined || typeof item.error === 'string')
    )
  );
}
export function pendingOfflineAttachments(
  draft: Pick<NoteDraft, 'markdown' | 'offlineAttachments'>
) {
  if (!validAttachmentManifest(draft.offlineAttachments)) return true;
  return (
    hasUnresolvedOfflineReferences(draft.markdown) ||
    Boolean(draft.offlineAttachments?.items.some((item) => !item.url))
  );
}
export const attachmentMarker = (id: string) => `offline-attachment:${id}`;
export function attachmentSnippet(item: OfflineAttachmentRef) {
  const label = item.name.replace(/[\\[\]<>\r\n]/g, '_');
  const image = /\.(?:png|jpe?g|gif|webp|avif)$/i.test(item.name);
  return `${image ? '!' : ''}[${label}](${attachmentMarker(item.id)})`;
}
