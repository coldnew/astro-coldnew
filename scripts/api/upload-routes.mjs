// @ts-check
/** @import { RouteServices } from './route-services' */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { ATTACHMENT_EXTENSIONS } from '../content/attachment-types.mjs';
import { writeAttachment } from '../content/attachment-write.mjs';
import { ContentError } from '../content/content-store.mjs';
import { parseJsonObject } from './json-body.mjs';

/**
 * Attachment uploads: offline-queued attachments checked by digest, any
 * attachment sent as the raw body, and images sent as base64 JSON.
 *
 * @param {Pick<RouteServices, 'store' | 'BLOG_DIR' | 'uploadFile' | 'uploadImage' | 'withSource' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createUploadRoutes({
  store,
  BLOG_DIR,
  uploadFile,
  uploadImage,
  withSource,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'POST',
      path: '/api/cms/upload/offline',
      handler: async ({ req, res, url }) => {
        const id = url.searchParams.get('id');
        const digest = url.searchParams.get('digest');
        const extension = path
          .extname(url.searchParams.get('name') || '')
          .toLowerCase();
        if (
          !id ||
          id.length > 512 ||
          [...id].some((char) => char.charCodeAt(0) < 32) ||
          !/^[a-f0-9]{64}$/.test(digest || '')
        )
          throw new ContentError('Invalid offline attachment identity');
        // Older notes have ids like `legacy:folder/page`: their attachments
        // go in a folder named by the id's hash (offline-photos.ts agrees).
        const folder = /^[a-zA-Z0-9_-]{1,128}$/.test(id)
          ? id
          : `p${createHash('sha256').update(id).digest('hex').slice(0, 40)}`;
        if (!ATTACHMENT_EXTENSIONS.has(extension))
          throw new ContentError(
            '不支援此附件類型；本機檔案仍保留，可下載備份或移除待傳參照。',
            415
          );
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 20 * 1024 * 1024)
            throw new ContentError('離線附件超過 20 MiB 上限', 413);
          chunks.push(chunk);
        }
        const bytes = Buffer.concat(chunks);
        if (
          !size ||
          createHash('sha256').update(bytes).digest('hex') !== digest
        )
          throw new ContentError('附件內容雜湊不符，未寫入。', 409);
        const file = await withSource(async () => {
          const matches = (await store.list()).filter((page) => page.id === id);
          if (!matches.length)
            throw new ContentError(
              '找不到附件所屬的筆記，未寫入附件；請保留本機佇列。',
              404
            );
          if (matches.length !== 1)
            throw new ContentError(
              '無法唯一核對附件所屬筆記，請保留本機佇列。',
              409
            );
          const check = async () => {
            const page = await store.read(matches[0].path);
            if (
              page.id !== id ||
              page.workspaceId !== url.searchParams.get('workspaceId') ||
              page.frontmatter.deletedAt ||
              page.frontmatter.locked
            )
              throw new ContentError(
                '來源已移動、回收或鎖定，未確認附件；本機檔案仍保留。',
                409
              );
          };
          await check();
          // `id` passed the identity pattern above.
          const directory = path.join(BLOG_DIR, '_offline', folder);
          const name = `${digest}${extension}`;
          await writeAttachment(BLOG_DIR, directory, name, bytes, {
            deduplicate: true,
            beforePublish: check,
          });
          await check();
          return {
            page: id,
            digest,
            size,
            url: `/blog/_offline/${folder}/${name}`,
          };
        });
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { file });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/upload/file',
      handler: async ({ req, res, url }) => {
        sendJson(res, 200, {
          file: await uploadFile(req, Object.fromEntries(url.searchParams)),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/upload',
      handler: async ({ req, res }) => {
        const body = await getRequestBody(req);
        const payload = parseJsonObject(body, { empty: '{}' });
        sendJson(res, 200, {
          image: await withSource(() => uploadImage(payload)),
        });
        return;
      },
    },
  ];
}
