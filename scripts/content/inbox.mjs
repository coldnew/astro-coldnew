// @ts-check
/** @import { ContentStore, NotePayload } from './note-types' */
import { safeMdx } from '../ai/chat-agent.mjs';
import { ContentError } from './content-errors.mjs';

const pad = (/** @type {number} */ value) => String(value).padStart(2, '0');
const stamp = (/** @type {Date} */ date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;

/**
 * Quick capture: text is appended to the workspace's 「收件匣」 page
 * (frontmatter `inbox: true`) under a time heading. Appends are serialized
 * and retried once if the page changed on disk meanwhile.
 *
 * @param {{ store: Pick<ContentStore, 'list'>, save: (payload: NotePayload) => Promise<unknown>, now?: () => Date }} options
 */
export function createInbox({ store, save, now = () => new Date() }) {
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  /**
   * @param {unknown} workspaceId
   * @param {unknown} text
   */
  function add(workspaceId, text) {
    const body = safeMdx(String(text ?? '').slice(0, 20000));
    if (!body) return Promise.reject(new ContentError('沒有內容', 400));
    const run = queue.then(() => append(workspaceId, body));
    queue = run.catch(() => {});
    return run;
  }
  /**
   * Appends an entry the server built itself (an attachment block), so it
   * skips the escaping that typed text gets.
   *
   * @param {unknown} workspaceId
   * @param {string} markdown
   */
  function attach(workspaceId, markdown) {
    const run = queue.then(() => append(workspaceId, markdown));
    queue = run.catch(() => {});
    return run;
  }
  /**
   * @param {unknown} workspaceId
   * @param {string} body
   * @returns {Promise<unknown>}
   */
  async function append(workspaceId, body, retry = true) {
    const inbox = (await store.list()).find(
      (page) =>
        !page.deletedAt &&
        page.workspaceId === workspaceId &&
        page.frontmatter.inbox === true
    );
    const entry = `### ${stamp(now())}\n\n${body}\n`;
    if (!inbox)
      return save({
        frontmatter: { title: '收件匣', workspaceId, inbox: true, icon: '📥' },
        markdown: entry,
      });
    try {
      return await save({
        path: inbox.path,
        revision: inbox.revision,
        frontmatter: {},
        markdown: `${inbox.markdown.trimEnd()}${inbox.markdown.trim() ? '\n\n' : ''}${entry}`,
      });
    } catch (error) {
      if (retry && /** @type {{ status?: number }} */ (error)?.status === 409)
        return append(workspaceId, body, false);
      throw error;
    }
  }
  return { add, attach };
}
