import { expect, test } from 'vitest';
import { hasUnresolvedOfflineReferences } from '../../lib/offline-attachment-refs';
import {
  attachmentSnippet,
  pendingOfflineAttachments,
  validAttachmentManifest,
} from './offline-attachments';
import { noteImageUrl } from './page-context';

const item = {
  id: '12345678-1234-4234-8234-123456789abc',
  name: 'image].png',
  type: 'image/png',
  size: 10,
  digest: 'a'.repeat(64),
};
test('unknown formats and incomplete uploads cannot hand off, even after removing a marker manually', () => {
  expect(
    pendingOfflineAttachments({
      markdown: '',
      offlineAttachments: { version: 1, items: [item] },
    })
  ).toBe(true);
  expect(validAttachmentManifest({ version: 2, items: [] })).toBe(false);
  expect(validAttachmentManifest({ version: 1, items: [item, item] })).toBe(
    false
  );
  expect(
    hasUnresolvedOfflineReferences(`![x](offline-attachment:${item.id})`)
  ).toBe(true);
  const url = `/blog/_offline/page/${item.digest}.png`;
  expect(
    pendingOfflineAttachments({
      markdown: `![x](${url})`,
      offlineAttachments: { version: 1, items: [{ ...item, url }] },
    })
  ).toBe(false);
  expect(
    validAttachmentManifest({
      version: 1,
      items: [{ ...item, url: 'javascript:alert(1)' }],
    })
  ).toBe(false);
});
test('filenames cannot inject another reference and saved attachment paths resolve to private assets', () => {
  expect(attachmentSnippet(item)).toBe(
    `![image_.png](offline-attachment:${item.id})`
  );
  expect(
    noteImageUrl(`/blog/_offline/page/${item.digest}.png`, 'personal/page.mdx')
  ).toBe(
    `/api/workspace/assets?path=${encodeURIComponent(`_offline/page/${item.digest}.png`)}&w=1600`
  );
  expect(
    noteImageUrl(`/blog/_offline/../${item.digest}.png`, 'personal/page.mdx')
  ).toBeNull();
});
