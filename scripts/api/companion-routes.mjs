// @ts-check
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createCompanions, MAX_AVATAR_BYTES } from '../ai/companion.mjs';
import {
  readTtsSettings,
  synthesizeSpeech,
  writeTtsSettings,
} from '../ai/companion-tts.mjs';
import { ContentError } from '../content/content-errors.mjs';
import { parseJsonObject } from './json-body.mjs';

/** Marks a reply already written as a stream. */
const STREAMED = Symbol('streamed');

/**
 * 陪伴's API: the companions, one day of conversation, saying something,
 * and editing a companion (look, voice, persona, model).
 * @param {{
 *   ai: {
 *     settings: () => Promise<any>,
 *     generate: (request: Record<string, unknown>, signal?: AbortSignal, test?: boolean, onDelta?: (text: string) => void) => Promise<{ text: string }>,
 *     listModels: (payload: Record<string, unknown>, signal?: AbortSignal) => Promise<{ models: { id: string }[] }>,
 *   },
 *   BLOG_DIR: string,
 *   diary?: (today: string) => Promise<string>,
 *   getRequestBody: (req: import('node:http').IncomingMessage) => Promise<string>,
 *   sendJson: (res: import('node:http').ServerResponse, status: number, body: unknown) => void,
 * }} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createCompanionRoutes({
  ai,
  BLOG_DIR,
  diary,
  getRequestBody,
  sendJson,
}) {
  const companionRoot = path.join(path.dirname(BLOG_DIR), 'companion');
  const companions = createCompanions({
    // Beside pages/ and chats/: workspace/companion.
    root: companionRoot,
    generate: (request, signal, onDelta) =>
      ai.generate(request, signal, false, onDelta),
    diary,
  });
  /** @param {import('node:http').IncomingMessage} req @param {import('node:http').ServerResponse} res @param {(payload: Record<string, any>, signal: AbortSignal) => Promise<unknown>} run */
  const post = async (req, res, run) => {
    const payload = parseJsonObject(await getRequestBody(req));
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.on('close', cancel);
    try {
      const result = await run(payload, controller.signal);
      if (result !== STREAMED) sendJson(res, 200, result);
    } finally {
      res.off('close', cancel);
    }
  };
  /**
   * Her reply as newline-separated JSON: `{delta}` pieces, then `{done}` with
   * the same result as a plain say, or `{error}`.
   * @param {import('node:http').ServerResponse} res @param {Record<string, any>} payload @param {AbortSignal} signal
   */
  const streamSay = async (res, payload, signal) => {
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
    });
    /** @param {unknown} value */
    const line = (value) => res.write(`${JSON.stringify(value)}\n`);
    try {
      line({
        done: await companions.say(payload, signal, (delta) => line({ delta })),
      });
    } catch (error) {
      line({ error: error instanceof Error ? error.message : '回覆失敗' });
    }
    res.end();
    return STREAMED;
  };
  return [
    {
      method: 'GET',
      path: '/api/companion',
      handler: async ({ res }) => {
        const settings = await ai.settings();
        sendJson(res, 200, {
          ready: Boolean(settings.financeEndpoint && settings.financeModel),
          defaultModel: settings.financeModel ?? '',
          today: companions.today(),
          tts: Boolean((await readTtsSettings(companionRoot)).url),
          // Each with her newest message, for the chat list.
          companions: await Promise.all(
            (await companions.list()).map(async (companion) => ({
              ...companion,
              last: (await companions.latest(companion.id)) ?? null,
            }))
          ),
        });
      },
    },
    {
      method: 'GET',
      path: '/api/companion/avatar',
      handler: async ({ res, url }) => {
        const { handle, size } = await companions.avatar(
          url.searchParams.get('id') ?? ''
        );
        try {
          res.writeHead(200, {
            'Content-Type': 'model/gltf-binary',
            'Content-Length': size,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          await pipeline(
            handle.createReadStream({ autoClose: false }),
            res
          ).catch(() => res.destroy());
        } finally {
          await handle.close();
        }
      },
    },
    {
      method: 'GET',
      path: '/api/companion/avatar/status',
      handler: async ({ res, url }) => {
        res.setHeader('Cache-Control', 'private, no-store');
        sendJson(
          res,
          200,
          await companions.avatarStatus(url.searchParams.get('id') ?? '')
        );
      },
    },
    {
      method: 'POST',
      path: '/api/companion/avatar',
      handler: async ({ req, res, url }) => {
        if (req.headers['content-type'] !== 'application/octet-stream')
          throw new ContentError('請上傳 VRM 檔案', 415);
        if (Number(req.headers['content-length']) > MAX_AVATAR_BYTES)
          throw new ContentError('角色檔案超過 64 MiB 上限', 413);
        sendJson(
          res,
          200,
          await companions.saveAvatar(
            url.searchParams.get('id') ?? '',
            req.iterator({ destroyOnReturn: false })
          )
        );
      },
    },
    {
      method: 'POST',
      path: '/api/companion/avatar/remove',
      handler: ({ req, res }) =>
        post(req, res, (payload) =>
          companions.removeAvatar(String(payload.id ?? ''))
        ),
    },
    {
      // One companion's day (today without ?day), the days and memories.
      method: 'GET',
      path: '/api/companion/day',
      handler: async ({ res, url }) => {
        const id = url.searchParams.get('id') ?? '';
        const day = url.searchParams.get('day') || companions.today();
        sendJson(res, 200, {
          chat: await companions.day(id, day),
          days: await companions.days(id),
          memories: await companions.memory(id),
        });
      },
    },
    {
      // 關於我, shared by every companion.
      method: 'GET',
      path: '/api/companion/me',
      handler: async ({ res }) =>
        sendJson(res, 200, {
          text: await companions.aboutMe(),
          readDiary: await companions.readsDiary(),
        }),
    },
    {
      method: 'POST',
      path: '/api/companion/me',
      handler: ({ req, res }) =>
        post(req, res, async (payload) => ({
          ...(payload.text !== undefined
            ? { text: await companions.setAboutMe(payload.text) }
            : {}),
          ...(typeof payload.readDiary === 'boolean'
            ? { readDiary: await companions.setReadsDiary(payload.readDiary) }
            : {}),
        })),
    },
    {
      // What a companion would be told right now (without the talk itself).
      method: 'GET',
      path: '/api/companion/prompt',
      handler: async ({ res, url }) =>
        sendJson(
          res,
          200,
          await companions.preview(
            url.searchParams.get('id') ?? '',
            url.searchParams.get('via')
          )
        ),
    },
    {
      // Models on the private server, for each companion to pick from.
      method: 'GET',
      path: '/api/companion/models',
      handler: async ({ res }) => {
        const settings = await ai.settings();
        const { models } = settings.financeEndpoint
          ? await ai
              .listModels({
                endpoint: settings.financeEndpoint,
                clearApiKey: true,
              })
              .catch(() => ({ models: [] }))
          : { models: [] };
        sendJson(res, 200, { models: models.map((model) => model.id) });
      },
    },
    {
      method: 'POST',
      path: '/api/companion/say',
      handler: ({ req, res }) =>
        post(req, res, (payload, signal) =>
          payload.stream
            ? streamSay(res, payload, signal)
            : companions.say(payload, signal)
        ),
    },
    {
      method: 'GET',
      path: '/api/companion/summary',
      handler: async ({ res, url }) =>
        sendJson(res, 200, {
          text: await companions.summary(url.searchParams.get('id') ?? ''),
        }),
    },
    {
      method: 'POST',
      path: '/api/companion/summary',
      handler: ({ req, res }) =>
        post(req, res, async (payload) => ({
          text: await companions.setSummary(
            String(payload.id ?? ''),
            payload.text
          ),
        })),
    },
    {
      // What a companion remembers, as edited by the user.
      method: 'POST',
      path: '/api/companion/memory',
      handler: ({ req, res }) =>
        post(req, res, async (payload) => ({
          memories: await companions.setMemory(
            String(payload.id ?? ''),
            payload.memories
          ),
        })),
    },
    {
      method: 'POST',
      path: '/api/companion/delete',
      handler: ({ req, res }) =>
        post(req, res, async (payload) => {
          await companions.remove(String(payload.id ?? ''));
          return { companions: await companions.list() };
        }),
    },
    {
      method: 'GET',
      path: '/api/companion/tts',
      handler: async ({ res }) =>
        sendJson(res, 200, await readTtsSettings(companionRoot)),
    },
    {
      method: 'POST',
      path: '/api/companion/tts',
      handler: ({ req, res }) =>
        post(req, res, (payload) => writeTtsSettings(companionRoot, payload)),
    },
    {
      method: 'POST',
      path: '/api/companion/speech',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const controller = new AbortController();
        const cancel = () => controller.abort();
        res.on('close', cancel);
        try {
          const spoken = await synthesizeSpeech(
            companionRoot,
            payload.text,
            controller.signal
          );
          res.writeHead(200, {
            'Content-Type': spoken.type,
            'Content-Length': spoken.audio.length,
            'Cache-Control': 'private, no-store',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(spoken.audio);
        } finally {
          res.off('close', cancel);
        }
      },
    },
    {
      method: 'POST',
      path: '/api/companion/save',
      handler: ({ req, res }) =>
        post(req, res, async (payload) => ({
          companion: await companions.save(payload),
        })),
    },
  ];
}
