// @ts-check
/** @import { ErrorWithCode, RouteServices } from './route-services' */
import { randomUUID } from 'node:crypto';
import { parseEditorDraft } from '../../src/lib/editor-draft.mjs';
import { localDay } from '../../src/lib/local-day.mjs';
import { requestAiProfile, withAiProfile } from '../ai/ai-profile.mjs';
import { safeMdx } from '../ai/chat-agent.mjs';
import { checkAiMdx } from '../ai/chat-note-tools.mjs';
import { ContentError } from '../content/content-store.mjs';
import {
  parseJsonBody,
  parseJsonObject,
  requireJsonObject,
} from './json-body.mjs';
import { PASS } from './route-table.mjs';

const CHAT_ACTIONS = new Set([
  'rename',
  'delete',
  'stream',
  'revert',
  'dismiss',
  'apply',
]);

/**
 * Chat routes: listing, creating and reading chats, and the rename,
 * delete, stream, revert, dismiss and apply actions on one chat.
 *
 * @param {Pick<RouteServices, 'chats' | 'workspaces' | 'ai' | 'agent' | 'store' | 'history' | 'checkpoint' | 'aiCheckpoint' | 'trashOperations' | 'reliableSave' | 'commitAiChanges' | 'placeDiagram' | 'savePost' | 'withSource' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createChatRoutes({
  chats,
  workspaces,
  ai,
  agent,
  store,
  history,
  checkpoint,
  aiCheckpoint,
  trashOperations,
  reliableSave,
  commitAiChanges,
  placeDiagram,
  savePost,
  withSource,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      method: 'GET',
      path: '/api/cms/chats',
      handler: async ({ res }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, { chats: await chats.list() });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/chats',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req), {
          empty: '{}',
        });
        sendJson(res, 201, {
          chat: await chats.create(
            typeof payload.title === 'string' ? payload.title.trim() : ''
          ),
        });
        return;
      },
    },
    {
      method: 'GET',
      path: '/api/cms/chat',
      handler: async ({ res, url }) => {
        res.setHeader('Cache-Control', 'no-store');
        sendJson(res, 200, {
          chat: await chats.read(url.searchParams.get('id')),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: (pathname) => pathname.startsWith('/api/cms/chat/'),
      handler: async ({ req, res, url }) => {
        const body = parseJsonBody(await getRequestBody(req), { empty: '{}' });
        const action = url.pathname.slice('/api/cms/chat/'.length);
        // An unknown action: the body is read, the request goes on.
        if (!CHAT_ACTIONS.has(action)) return PASS;
        const payload = requireJsonObject(body);
        if (action === 'rename') {
          sendJson(res, 200, {
            chat: await chats.rename(payload.id, payload.title ?? ''),
          });
          return;
        }
        if (action === 'delete') {
          await chats.remove(payload.id);
          sendJson(res, 200, { ok: true });
          return;
        }
        if (action === 'stream') {
          const scope = typeof payload.scope === 'string' ? payload.scope : '';
          if (scope) await workspaces.require(scope);
          const controller = new AbortController();
          const cancel = () => controller.abort();
          res.on('close', cancel);
          // The server setting decides; a request can only ask for less.
          const activePageId =
            typeof payload.activePageId === 'string'
              ? payload.activePageId
              : '';
          // The open editor's text: its page only gets proposals.
          const editorDraft = parseEditorDraft(payload.draft, activePageId);
          const allowEdits =
            (await ai.settings()).allowEdits === true &&
            payload.mode !== 'suggest' &&
            !editorDraft;
          const options = {
            scope,
            retry: payload.retry === true,
            allowEdits,
            activePageId,
            editorDraft,
            selection:
              typeof payload.selection === 'string' ? payload.selection : '',
            pageIds: Array.isArray(payload.pageIds)
              ? payload.pageIds.filter((id) => typeof id === 'string')
              : [],
          };
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store',
            Connection: 'keep-alive',
          });
          const emit = (/** @type {unknown} */ event) => {
            if (!res.writableEnded)
              res.write(`data: ${JSON.stringify(event)}\n\n`);
          };
          try {
            // The chat's workspace: its scope, the one it was sent from,
            // or the open page's.
            const profile = await requestAiProfile(workspaces, store, {
              workspaceId: scope || payload.workspaceId,
              pageId: activePageId,
            });
            const chat = await withAiProfile(profile, () =>
              agent.send(
                payload.id,
                payload.text,
                options,
                controller.signal,
                emit
              )
            );
            emit({ type: 'done', chat });
          } catch (error) {
            emit({
              type: 'error',
              error: error instanceof Error ? error.message : String(error),
              code: /** @type {ErrorWithCode | undefined} */ (error)?.code,
            });
          } finally {
            res.off('close', cancel);
            if (!res.writableEnded) res.end();
          }
          return;
        }
        if (action === 'revert') {
          // 復原 an AI change, or a proposal the user applied.
          const { item: change, type } = await agent.undoable(
            payload.id,
            payload.changeId ?? payload.proposalId
          );
          if (change.status !== 'applied')
            throw new ContentError(
              type === 'proposal'
                ? '這項修改尚未套用或已復原'
                : '這項修改已還原',
              409
            );
          if (change.base === 'editor') {
            // The editor restored its own text; the file was never written.
            if (payload.editorReverted !== true)
              throw new ContentError('這項建議需在編輯器中復原', 409);
            sendJson(res, 200, {
              chat: await agent.settleApplied(payload.id, change.id, {
                status: 'reverted',
              }),
            });
            return;
          }
          const page = (await store.list()).find(
            (item) => item.id === change.pageId && !item.deletedAt
          );
          if (!page) throw new ContentError('找不到這篇筆記', 404);
          if (page.revision !== change.revision)
            throw new ContentError(
              '這篇筆記在 AI 修改後又有變更，無法直接還原；請從「版本紀錄」選擇版本。',
              409
            );
          if (change.kind === 'create') {
            const result = await withSource(() =>
              trashOperations.move({
                id: page.id,
                path: page.path,
                revision: page.revision,
              })
            );
            if (!result.ok)
              throw new ContentError('無法移到垃圾桶，請稍後再試', 409);
          } else {
            if (!change.before)
              throw new ContentError('找不到修改前的版本', 409);
            const version = await history.read(page.id, change.before);
            /** @type {Record<string, unknown>} */
            const frontmatter = {};
            for (const key of change.fields ?? [])
              frontmatter[key] = version.frontmatter[key] ?? null;
            await checkpoint(page, { force: true });
            await withSource(() =>
              reliableSave.execute({
                requestId: randomUUID(),
                path: page.path,
                revision: page.revision,
                frontmatter,
                markdown: version.markdown,
              })
            );
          }
          const chat =
            type === 'proposal'
              ? await agent.settleApplied(payload.id, change.id, {
                  status: 'reverted',
                })
              : await agent.settleChange(payload.id, change.id, {
                  status: 'reverted',
                });
          await commitAiChanges([change], 'ai-revert');
          sendJson(res, 200, { chat });
          return;
        }
        if (action === 'dismiss') {
          sendJson(res, 200, {
            chat: await agent.settle(payload.id, payload.proposalId, {
              status: 'dismissed',
            }),
          });
          return;
        }
        if (action === 'apply') {
          const proposal = await agent.proposal(payload.id, payload.proposalId);
          if (proposal.status !== 'pending')
            throw new ContentError('這個建議已處理過', 409);
          if (proposal.base === 'editor') {
            // Based on unsaved editor text: the editor applies it and saves
            // through its usual path; here it is only marked.
            if (payload.editorApplied !== true)
              throw new ContentError('這項建議需在編輯器中套用', 409);
            sendJson(res, 200, {
              chat: await agent.settle(payload.id, payload.proposalId, {
                status: 'applied',
              }),
            });
            return;
          }
          const live = async (/** @type {unknown} */ id) =>
            (await store.list()).find(
              (item) => item.id === id && !item.deletedAt
            );
          let saved;
          // The version before the change, so 復原 can restore exactly it.
          let before = null;
          if (proposal.kind === 'edit' || proposal.kind === 'properties') {
            const listed = await live(proposal.pageId);
            if (!listed) throw new ContentError('找不到要修改的筆記', 404);
            const page = await store.read(listed.path);
            if (page.frontmatter?.locked)
              throw new ContentError('這篇筆記已鎖定，請先解除鎖定', 409);
            if (page.revision !== proposal.revision)
              throw new ContentError(
                '筆記在 AI 提出修改後已變更，請重新請 AI 依最新內容修改',
                409
              );
            const markdown =
              proposal.kind === 'edit'
                ? String(proposal.markdown ?? '')
                : page.markdown;
            if (proposal.kind === 'edit')
              checkAiMdx(
                page.markdown,
                markdown,
                page.path.endsWith('.md') ? 'md' : 'mdx'
              );
            before = await aiCheckpoint(page);
            saved = (
              await withSource(() =>
                reliableSave.execute({
                  requestId: randomUUID(),
                  path: page.path,
                  revision: page.revision,
                  frontmatter: proposal.frontmatter ?? {},
                  markdown,
                })
              )
            ).post;
          } else if (proposal.kind === 'diagram') {
            const page = await live(proposal.pageId);
            if (!page) throw new ContentError('找不到要插入圖表的筆記', 404);
            const placed = await placeDiagram(proposal.diagram?.id, page.path);
            const current = await store.read(page.path);
            before = await aiCheckpoint(current);
            saved = await savePost({
              path: current.path,
              revision: current.revision,
              frontmatter: {},
              markdown: `${current.markdown.trimEnd()}\n\n${placed.mdx}\n`,
            });
          } else if (proposal.kind === 'append') {
            const page = await live(proposal.pageId);
            if (!page) throw new ContentError('找不到要補充的筆記', 404);
            before = await aiCheckpoint(page);
            saved = await savePost({
              path: page.path,
              revision: page.revision,
              frontmatter: {},
              markdown: `${page.markdown.trimEnd()}\n\n${safeMdx(proposal.markdown)}\n`,
            });
          } else {
            const workspaceId =
              typeof payload.workspaceId === 'string' && payload.workspaceId
                ? payload.workspaceId
                : 'personal';
            // Checked MDX from create_note keeps its components.
            if (proposal.checked)
              checkAiMdx('', String(proposal.markdown ?? ''));
            // New pages from chat are private like any other new page.
            saved = await savePost({
              frontmatter: {
                title: proposal.title,
                workspaceId,
                date: localDay(),
                published: false,
              },
              markdown: `${proposal.checked ? String(proposal.markdown ?? '').trim() : safeMdx(proposal.markdown)}\n`,
            });
          }
          const chat = await agent.settle(payload.id, payload.proposalId, {
            status: 'applied',
            pageId: saved.id,
            path: saved.path,
            revision: saved.revision,
            ...(before ? { before } : {}),
          });
          await commitAiChanges(
            [
              {
                ...proposal,
                pageId: saved.id,
                title: saved.title || proposal.title,
              },
            ],
            'ai'
          );
          sendJson(res, 200, { post: saved, chat });
          return;
        }
        return PASS;
      },
    },
  ];
}
