import {
  ArrowUp,
  Check,
  FilePen,
  FilePlus,
  FileText,
  RotateCcw,
  Settings,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type AiPublicSettings, describeAiStatus } from './ai-status';
import { ChatMarkdown } from './ChatMarkdown';
import { aiRequest } from './ServerSettings';

export type ChatProposal = {
  id: string;
  kind: 'create' | 'append';
  title: string;
  pageId?: string;
  path?: string;
  markdown: string;
  status: 'pending' | 'applied' | 'dismissed';
};
/** A note the AI changed directly; `reverted` after the user undid it. */
export type ChatChange = {
  id: string;
  kind: 'edit' | 'create' | 'properties';
  pageId: string;
  title: string;
  added?: number;
  removed?: number;
  fields?: string[];
  status: 'applied' | 'reverted';
};
export type ChatMessage = {
  role: 'user' | 'assistant';
  at: string;
  content: string;
  sources?: string[];
  proposals?: ChatProposal[];
  changes?: ChatChange[];
  error?: string;
};
const FIELD_NAMES: Record<string, string> = {
  title: '標題',
  description: '描述',
  tags: '標籤',
};
export type ChatRecord = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
};
type Page = { id: string; title: string; icon?: string; deletedAt?: string };

/** A chat not written yet: the file is created with the first message. */
export const NEW_CHAT = 'new';

const SUGGESTIONS = [
  '整理我最近一週寫的筆記重點',
  '我的筆記裡有哪些還沒完成的待辦？',
  '幫我找出提到「部署」的筆記',
];

/** Notion-style chat with an agent that reads the notes and proposes edits. */
export function ChatView({
  chatId,
  version = 0,
  workspaceId,
  workspaceName,
  pages,
  onOpenPage,
  onChanged,
  onPagesChanged,
  onOpenSettings,
  onCreated,
  onDelete,
}: {
  /** NEW_CHAT until the first message is sent. */
  chatId: string;
  /** The draft became a saved chat with this id. */
  onCreated: (id: string) => void;
  onDelete: (id: string) => void;
  /** Bumped when the chat file changed on disk. */
  version?: number;
  workspaceId: string;
  workspaceName: string;
  pages: Page[];
  onOpenPage: (id: string) => void;
  /** The chat's title or messages changed; refresh lists. */
  onChanged: () => void;
  /** A proposal wrote a note. */
  onPagesChanged: () => void;
  onOpenSettings: () => void;
}) {
  const [chat, setChat] = useState<ChatRecord>();
  const [pending, setPending] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<'all' | 'workspace'>('all');
  const [error, setError] = useState('');
  const [busyProposal, setBusyProposal] = useState('');
  const [aiReady, setAiReady] = useState<ReturnType<typeof describeAiStatus>>();
  const [allowEdits, setAllowEdits] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const sending = Boolean(pending);

  const load = useCallback(async () => {
    if (chatId === NEW_CHAT) {
      const at = new Date().toISOString();
      setChat({
        id: '',
        title: '',
        createdAt: at,
        updatedAt: at,
        messages: [],
      });
      setTitle('');
      return;
    }
    const data = await aiRequest<{ chat: ChatRecord }>(
      `chat?id=${encodeURIComponent(chatId)}`
    );
    setChat(data.chat);
    setTitle(data.chat.title);
  }, [chatId]);
  const chatRef = useRef<ChatRecord | undefined>(undefined);
  chatRef.current = chat;
  // biome-ignore lint/correctness/useExhaustiveDependencies: load changes exactly when chatId does
  useEffect(() => {
    // A draft that just became this chat is already on screen.
    if (chatId !== NEW_CHAT && chatRef.current?.id === chatId) return;
    setChat(undefined);
    setError('');
    setPending('');
    load().catch((reason) => setError(reason.message));
    input.current?.focus();
    return () => abort.current?.abort();
  }, [load]);
  useEffect(() => {
    const controller = new AbortController();
    aiRequest<AiPublicSettings>('settings', undefined, controller.signal)
      .then((settings) => {
        setAiReady(describeAiStatus(settings));
        setAllowEdits(settings.allowEdits === true);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    // Our own sends also change the file; reload only when idle.
    if (version && !abort.current) load().catch(() => {});
  }, [version, load]);
  const messageCount = chat?.messages.length ?? 0;
  useEffect(() => {
    if (messageCount || pending)
      end.current?.scrollIntoView?.({ block: 'end' });
  }, [messageCount, pending]);

  const send = async (question: string, retry = false) => {
    if (!chat || abort.current) return;
    const value = question.trim();
    if (!retry && !value) return;
    const controller = new AbortController();
    abort.current = controller;
    setError('');
    setPending(retry ? '…' : value);
    if (!retry) setText('');
    let id = chat.id;
    // Reported once the send settles, so the URL change does not abort it.
    let createdId = '';
    try {
      if (!id) {
        // The first message creates the chat file.
        const created = await aiRequest<{ chat: ChatRecord }>('chats', {
          title: title.trim(),
        });
        id = created.chat.id;
        setChat(created.chat);
        chatRef.current = created.chat;
        createdId = id;
      }
      const data = await aiRequest<{ chat: ChatRecord }>(
        'chat/send',
        {
          id,
          text: value,
          retry,
          scope: scope === 'workspace' ? workspaceId : '',
        },
        controller.signal
      );
      setChat(data.chat);
      setTitle(data.chat.title);
      onChanged();
    } catch (reason) {
      if (controller.signal.aborted) {
        // The question was saved before the model was called.
        await load().catch(() => {});
        onChanged();
      } else
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      abort.current = null;
      setPending('');
      input.current?.focus();
      if (createdId) onCreated(createdId);
    }
  };
  const stop = () => abort.current?.abort();

  const rename = async () => {
    // A draft keeps its title until the first message creates the file.
    if (!chat?.id || title.trim() === chat.title) return;
    try {
      const data = await aiRequest<{ chat: ChatRecord }>('chat/rename', {
        id: chat.id,
        title,
      });
      setChat(data.chat);
      setTitle(data.chat.title);
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  };

  const settle = async (proposal: ChatProposal, apply: boolean) => {
    if (!chat) return;
    setBusyProposal(proposal.id);
    setError('');
    try {
      const data = await aiRequest<{ chat: ChatRecord }>(
        apply ? 'chat/apply' : 'chat/dismiss',
        { id: chat.id, proposalId: proposal.id, workspaceId }
      );
      setChat(data.chat);
      if (apply) onPagesChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyProposal('');
    }
  };

  const revert = async (change: ChatChange) => {
    if (!chat) return;
    setBusyProposal(change.id);
    setError('');
    try {
      const data = await aiRequest<{ chat: ChatRecord }>('chat/revert', {
        id: chat.id,
        changeId: change.id,
      });
      setChat(data.chat);
      onPagesChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyProposal('');
    }
  };

  const pageTitle = (id: string) => {
    const page = pages.find((item) => item.id === id);
    return page ? `${page.icon ? `${page.icon} ` : ''}${page.title}` : '';
  };
  const lastFailed = chat?.messages.at(-1)?.error;

  return (
    <section className="cms-chat" aria-label="AI 對話">
      <header className="cms-chat-header">
        <input
          aria-label="對話名稱"
          placeholder="新對話"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => void rename()}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              setTitle(chat?.title ?? '');
              event.currentTarget.blur();
            }
          }}
        />
        <select
          aria-label="搜尋範圍"
          value={scope}
          onChange={(event) =>
            setScope(event.target.value as 'all' | 'workspace')
          }
        >
          <option value="all">全部工作區</option>
          <option value="workspace">只搜尋「{workspaceName}」</option>
        </select>
        {chat?.id && (
          <button
            type="button"
            className="cms-chat-delete"
            aria-label="刪除對話"
            title="刪除對話"
            onClick={() => onDelete(chat.id)}
          >
            <Trash2 size={16} aria-hidden="true" />
          </button>
        )}
      </header>
      {aiReady && !aiReady.ready && (
        <p className="cms-chat-notice" role="status">
          AI {aiReady.label}：{aiReady.detail}
          <button type="button" onClick={onOpenSettings}>
            <Settings size={14} aria-hidden="true" /> AI 設定
          </button>
        </p>
      )}
      {allowEdits && aiReady?.ready && (
        <p className="cms-chat-notice edits" role="note">
          AI 可直接修改
          {scope === 'workspace' ? `「${workspaceName}」` : '所有工作區'}
          的筆記；每次修改都可在對話中還原。
          <button type="button" onClick={onOpenSettings}>
            <Settings size={14} aria-hidden="true" /> 設定
          </button>
        </p>
      )}
      <div className="cms-chat-log" aria-live="polite">
        {chat && !chat.messages.length && !pending && (
          <div className="cms-chat-empty">
            <h1>今天想從筆記裡找什麼？</h1>
            <p>
              AI 會搜尋並閱讀你的筆記後回答，附上來源。它不會直接修改筆記；
              需要新增或補充內容時，會提出建議讓你決定是否套用。
            </p>
            <div className="cms-chat-suggestions">
              {SUGGESTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => void send(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
        )}
        {chat?.messages.map((message, index) => (
          <article
            // biome-ignore lint/suspicious/noArrayIndexKey: messages are append-only
            key={index}
            className={`cms-chat-message ${message.role}`}
          >
            {message.role === 'user' ? (
              <p className="cms-chat-question">{message.content}</p>
            ) : message.error ? (
              <p className="cms-chat-error" role="alert">
                {message.error}
              </p>
            ) : (
              <ChatMarkdown text={message.content} onOpenPage={onOpenPage} />
            )}
            {message.sources?.length ? (
              <div className="cms-chat-sources" role="group" aria-label="來源">
                {message.sources.map((id) =>
                  pageTitle(id) ? (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onOpenPage(id)}
                    >
                      <FileText size={12} aria-hidden="true" /> {pageTitle(id)}
                    </button>
                  ) : null
                )}
              </div>
            ) : null}
            {message.changes?.map((change) => (
              <div
                key={change.id}
                className={`cms-chat-proposal cms-chat-change ${change.status}`}
                role="group"
                aria-label={`AI 修改：${change.title}`}
              >
                <div className="cms-chat-proposal-head">
                  {change.kind === 'create' ? (
                    <FilePlus size={14} aria-hidden="true" />
                  ) : (
                    <FilePen size={14} aria-hidden="true" />
                  )}
                  <strong>
                    {change.kind === 'create'
                      ? `新增頁面「${change.title}」`
                      : change.kind === 'properties'
                        ? `修改「${pageTitle(change.pageId) || change.title}」的${(change.fields ?? []).map((field) => FIELD_NAMES[field] ?? field).join('、')}`
                        : `修改「${pageTitle(change.pageId) || change.title}」`}
                  </strong>
                  {change.kind === 'edit' && (
                    <span className="cms-chat-change-size">
                      <ins>+{change.added ?? 0}</ins>{' '}
                      <del>−{change.removed ?? 0}</del> 行
                    </span>
                  )}
                </div>
                <p className="cms-chat-proposal-done">
                  {change.status === 'reverted' ? '已還原' : '已修改'}
                  {pageTitle(change.pageId) && (
                    <button
                      type="button"
                      onClick={() => onOpenPage(change.pageId)}
                    >
                      開啟
                    </button>
                  )}
                  {change.status === 'applied' && (
                    <button
                      type="button"
                      disabled={busyProposal === change.id}
                      onClick={() => void revert(change)}
                    >
                      <Undo2 size={14} aria-hidden="true" /> 還原
                    </button>
                  )}
                </p>
              </div>
            ))}
            {message.proposals?.map((proposal) => (
              <div
                key={proposal.id}
                className={`cms-chat-proposal ${proposal.status}`}
                role="group"
                aria-label={`建議：${proposal.title}`}
              >
                <div className="cms-chat-proposal-head">
                  <FilePlus size={14} aria-hidden="true" />
                  <strong>
                    {proposal.kind === 'create'
                      ? `新增頁面「${proposal.title}」`
                      : `補充到「${pageTitle(proposal.pageId ?? '') || proposal.title}」`}
                  </strong>
                </div>
                <ChatMarkdown
                  text={proposal.markdown}
                  onOpenPage={onOpenPage}
                />
                {proposal.status === 'pending' ? (
                  <div className="cms-chat-proposal-actions">
                    <button
                      type="button"
                      disabled={busyProposal === proposal.id}
                      onClick={() => void settle(proposal, true)}
                    >
                      <Check size={14} aria-hidden="true" /> 套用
                    </button>
                    <button
                      type="button"
                      disabled={busyProposal === proposal.id}
                      onClick={() => void settle(proposal, false)}
                    >
                      <X size={14} aria-hidden="true" /> 略過
                    </button>
                  </div>
                ) : proposal.status === 'applied' ? (
                  <p className="cms-chat-proposal-done">
                    已套用
                    {proposal.pageId && (
                      <button
                        type="button"
                        onClick={() => onOpenPage(proposal.pageId ?? '')}
                      >
                        開啟頁面
                      </button>
                    )}
                  </p>
                ) : (
                  <p className="cms-chat-proposal-done">已略過</p>
                )}
              </div>
            ))}
          </article>
        ))}
        {pending && (
          <>
            {pending !== '…' && (
              <article className="cms-chat-message user">
                <p className="cms-chat-question">{pending}</p>
              </article>
            )}
            <article className="cms-chat-message assistant" aria-busy="true">
              <p className="cms-chat-thinking">
                {allowEdits ? '正在閱讀與修改筆記…' : '正在搜尋與閱讀筆記…'}
              </p>
            </article>
          </>
        )}
        {lastFailed && !pending && (
          <button
            type="button"
            className="cms-chat-retry"
            onClick={() => void send('', true)}
          >
            <RotateCcw size={14} aria-hidden="true" /> 重試
          </button>
        )}
        {error && (
          <p className="cms-chat-error" role="alert">
            {error}
          </p>
        )}
        <div ref={end} />
      </div>
      <form
        className="cms-chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          void send(text);
        }}
      >
        <textarea
          ref={input}
          aria-label="詢問 AI"
          placeholder="詢問你的筆記，或請 AI 幫忙整理…"
          rows={1}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              event.preventDefault();
              void send(text);
            }
          }}
        />
        {sending ? (
          <button type="button" aria-label="停止" onClick={stop}>
            <Square size={14} aria-hidden="true" />
          </button>
        ) : (
          <button
            type="submit"
            aria-label="送出"
            disabled={!text.trim() || !chat}
          >
            <ArrowUp size={16} aria-hidden="true" />
          </button>
        )}
      </form>
    </section>
  );
}
