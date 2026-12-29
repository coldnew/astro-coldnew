// @ts-check
/** @import { RouteServices } from './route-services' */
import { createHash } from 'node:crypto';
import path from 'node:path';
import { dayString, diaryToday } from '../../src/lib/date-mention.ts';
import { safeMdx } from '../ai/chat-agent.mjs';
import { createDiaryChats } from '../ai/diary-chat.mjs';
import {
  ATTACHMENT_EXTENSIONS,
  attachmentKind,
  MIME_TYPES,
} from '../content/attachment-types.mjs';
import { writeAttachment } from '../content/attachment-write.mjs';
import { ContentError } from '../content/content-errors.mjs';
import { parseJsonObject } from './json-body.mjs';

const INBOX_FILE_LIMIT = 50 * 1024 * 1024;

/**
 * The extension for a file a Shortcut sent: from its name, else its type.
 *
 * @param {string} name
 * @param {string} type
 */
export function inboxExtension(name, type) {
  const fromName = path.extname(name).toLowerCase();
  if (fromName) return fromName;
  const bare = type.split(';')[0].trim().toLowerCase();
  return (
    Object.entries(MIME_TYPES).find(
      ([, mime]) => mime.split(';')[0] === bare
    )?.[0] ?? ''
  );
}

/**
 * The inbox entry for a stored file: an image, or a PDF, audio or file block.
 *
 * @param {{ url: string, name: string, size: number, extension: string, caption?: string }} file
 */
export function inboxFileEntry({ url, name, size, extension, caption }) {
  // Attribute and alt text: no quotes, braces, brackets or line breaks.
  const label = name.replace(/["{}<>[\]\\\r\n]/g, '').slice(0, 120) || 'file';
  const kind = attachmentKind(extension);
  const block =
    kind === 'image'
      ? `![${label}](${url})`
      : kind === 'pdf'
        ? `<Pdf src="${url}" />`
        : kind === 'audio'
          ? `<Audio src="${url}" />`
          : `<File src="${url}" name="${label}" size="${size}" />`;
  return caption ? `${caption}\n\n${block}` : block;
}

/**
 * A relative link into a day's folder: no leading slash, `..`, spaces,
 * brackets or quotes.
 *
 * @param {unknown} url
 */
function relativeLink(url) {
  return (
    typeof url === 'string' &&
    /^(?!\/)[^\\()\s<>"]+$/u.test(url) &&
    !url.split('/').includes('..')
  );
}

/** A photo added from the phone: it uploads behind, under this exact address (offline-photos.ts). */
const OFFLINE_PHOTO =
  /^\/blog\/_offline\/[a-zA-Z0-9_-]{1,128}\/[a-f0-9]{64}\.(?:jpe?g|png|gif|webp)$/;
const photoLink = (/** @type {unknown} */ url) =>
  relativeLink(url) || OFFLINE_PHOTO.test(String(url));

/**
 * Quick capture routes: adding to the workspace inbox, opening a daily
 * note and listing the daily notes of a month.
 *
 * @param {Pick<RouteServices, 'ai' | 'workspaces' | 'inbox' | 'daily' | 'detail' | 'getRequestBody' | 'sendJson' | 'BLOG_DIR'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createDailyRoutes({
  ai,
  workspaces,
  inbox,
  daily,
  detail,
  getRequestBody,
  sendJson,
  BLOG_DIR,
}) {
  const diaryChats = createDiaryChats({
    pages: BLOG_DIR,
    written: (workspaceId) => daily.written(workspaceId),
    generate: (request, signal) => ai.generate(request, signal),
  });
  /** 日記's AI reads one diary workspace only. @param {unknown} id */
  const requireDiary = async (id) => {
    const workspace = await workspaces.require(id);
    if (!workspace.features?.includes('diary'))
      throw new ContentError('只有日記工作區可以和 AI 聊日記', 403);
    return String(id);
  };
  return [
    {
      // The AI tab's chats, newest first, and whether the private AI is set.
      method: 'GET',
      path: '/api/cms/daily/chats',
      handler: async ({ res, url }) => {
        const workspaceId = await requireDiary(
          url.searchParams.get('workspace') ?? ''
        );
        const settings = await ai.settings();
        const id = url.searchParams.get('id');
        sendJson(res, 200, {
          ready: Boolean(settings.financeEndpoint && settings.financeModel),
          chats: await diaryChats.list(workspaceId),
          chat: id ? await diaryChats.read(workspaceId, id) : undefined,
        });
        return;
      },
    },
    {
      // One question to the diary; a failed answer is saved as an error line.
      method: 'POST',
      path: '/api/cms/daily/chats/ask',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const workspaceId = await requireDiary(payload.workspaceId);
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        try {
          sendJson(res, 200, {
            chat: await diaryChats.ask(workspaceId, payload, controller.signal),
          });
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
    {
      // A photo or file from an iOS Shortcut, sent as the raw body.
      method: 'POST',
      path: '/api/cms/inbox/file',
      handler: async ({ req, res, url }) => {
        const workspaceId = url.searchParams.get('workspaceId') ?? '';
        await workspaces.require(workspaceId);
        const name = path.basename(url.searchParams.get('name') ?? '');
        const extension = inboxExtension(
          name,
          String(req.headers['content-type'] ?? '')
        );
        if (extension === '.heic' || extension === '.heif')
          throw new ContentError(
            'HEIC 照片請在捷徑加入「轉換影像」轉成 JPEG 後再傳送',
            415
          );
        if (!ATTACHMENT_EXTENSIONS.has(extension))
          throw new ContentError('不支援此檔案類型', 415);
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > INBOX_FILE_LIMIT)
            throw new ContentError('檔案超過 50 MiB 上限', 413);
          chunks.push(chunk);
        }
        if (!size) throw new ContentError('沒有收到檔案', 400);
        const bytes = Buffer.concat(chunks);
        const file = `${createHash('sha256').update(bytes).digest('hex')}${extension}`;
        await writeAttachment(
          BLOG_DIR,
          path.join(BLOG_DIR, '_inbox'),
          file,
          bytes,
          {
            deduplicate: true,
          }
        );
        const caption = url.searchParams.get('text')
          ? safeMdx(String(url.searchParams.get('text')).slice(0, 20000))
          : '';
        sendJson(res, 200, {
          post: await inbox.attach(
            workspaceId,
            inboxFileEntry({
              url: `/blog/_inbox/${file}`,
              name: name || `capture${extension}`,
              size,
              extension,
              caption,
            })
          ),
        });
      },
    },
    {
      method: 'POST',
      path: '/api/cms/inbox',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        sendJson(res, 200, {
          post: await inbox.add(payload.workspaceId, payload.text),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/daily',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const { page, created, blank } = await daily.open(
          payload.workspaceId,
          String(payload.day ?? '')
        );
        sendJson(res, created ? 201 : 200, {
          post: detail(page),
          created,
          blank,
        });
        // After the reply: tidy past days left empty, never the one opened.
        void daily
          .prune(payload.workspaceId, diaryToday(), page.frontmatter.daily)
          .catch(() => {});
        return;
      },
    },
    {
      // 日記: the year's 年度回顧, opened or created.
      method: 'POST',
      path: '/api/cms/daily/year',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const { page, created } = await daily.openYear(
          payload.workspaceId,
          Number(payload.year),
          new Date().getFullYear()
        );
        sendJson(res, created ? 201 : 200, { post: detail(page), created });
        return;
      },
    },
    {
      // 日記 chat: one message (a time, text and uploaded photos) added to a day.
      method: 'POST',
      path: '/api/cms/daily/append',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const urls = payload.urls ?? [];
        if (!Array.isArray(urls) || urls.length > 20 || !urls.every(photoLink))
          throw new ContentError('urls must be relative links', 400);
        const text = safeMdx(String(payload.text ?? '').slice(0, 20000));
        if (!text && !urls.length)
          throw new ContentError('Message is empty', 400);
        const { page, added } = await daily.append(
          payload.workspaceId,
          String(payload.day ?? ''),
          {
            time: String(payload.time ?? ''),
            text,
            urls,
            today: dayString(new Date()),
          }
        );
        sendJson(res, added ? 201 : 200, { post: detail(page), added });
        return;
      },
    },
    {
      // 整理這一天: a preview from the private (local) model, nothing written.
      method: 'POST',
      path: '/api/cms/daily/summarize',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        res.setHeader('Cache-Control', 'no-store');
        try {
          sendJson(
            res,
            200,
            await daily.summarize(
              payload.workspaceId,
              String(payload.path ?? ''),
              String(payload.revision ?? ''),
              (request, signal) =>
                ai.generate({ ...request, tier: 'fast' }, signal),
              controller.signal
            )
          );
        } finally {
          res.off('close', cancel);
        }
        return;
      },
    },
    {
      // Saves a previewed summary to the day's frontmatter.
      method: 'POST',
      path: '/api/cms/daily/summary',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const text = (
          /** @type {unknown} */ value,
          /** @type {number} */ max
        ) =>
          String(value ?? '')
            .trim()
            .slice(0, max);
        const summary = text(payload.summary, 600);
        if (!summary) throw new ContentError('Summary is empty', 400);
        const page = await daily.saveSummary(
          payload.workspaceId,
          String(payload.path ?? ''),
          {
            summary,
            title: text(payload.title, 12),
            quote: text(payload.quote, 120),
            followUp: text(payload.followUp, 80),
            summaryRevision: text(payload.summaryRevision, 16),
          }
        );
        sendJson(res, 200, { post: detail(page) });
        return;
      },
    },
    {
      // 日記: photos taken on another day, already uploaded into that day's folder.
      method: 'POST',
      path: '/api/cms/daily/photos',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        await workspaces.require(payload.workspaceId);
        const urls = payload.urls;
        if (!Array.isArray(urls) || !urls.length || !urls.every(photoLink))
          throw new ContentError('urls must be relative links', 400);
        const page = await daily.addPhotos(
          payload.workspaceId,
          String(payload.day ?? ''),
          urls
        );
        sendJson(res, 200, { post: detail(page) });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/daily/same-day',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, {
          entries: await daily.sameDay(
            workspaceId,
            url.searchParams.get('date') ?? ''
          ),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/daily/search',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, {
          entries: await daily.search(workspaceId, url.searchParams.get('q')),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/daily/tags',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, { tags: await daily.tags(workspaceId) });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/daily/range',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, {
          entries: await daily.range(
            workspaceId,
            url.searchParams.get('from') ?? '',
            url.searchParams.get('to') ?? ''
          ),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/daily/month',
      handler: async ({ res, url }) => {
        const workspaceId = url.searchParams.get('workspace') ?? '';
        await workspaces.require(workspaceId);
        sendJson(res, 200, {
          days: await daily.month(
            workspaceId,
            url.searchParams.get('month') ?? ''
          ),
        });
        return;
      },
    },
  ];
}
