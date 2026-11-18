import {
  ArrowUp,
  Check,
  FilePen,
  FilePlus,
  FileText,
  PanelRightClose,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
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
  diff?: string;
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

const PAGE_SUGGESTIONS = [
  '總結這篇筆記的重點（包含圖片內容）',
  '檢查這篇文章的結構、錯字與可補強處',
  '列出這篇筆記中的待辦與後續行動',
];

/** Notion-style chat with an agent that reads notes (with images) and proposes or applies edits. */
export function ChatView({
  chatId,
  version = 0,
  workspaceId,
  workspaceName,
  pages,
  activePage,
  selection,
  onClearSelection,
  drawer = false,
  onClose,
  onNewChat,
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
  activePage?: { id: string; title: string } | null;
  selection?: string;
  onClearSelection?: () => void;
  drawer?: boolean;
  onClose?: () => void;
  onNewChat?: () => void;
  onOpenPage: (id: string) => void;
  /** The chat's title or messages changed; refresh lists. */
  onChanged: () => void;
  /** A proposal wrote a note. */
  onPagesChanged: () => void;
  onOpenSettings: () => void;
}) {
  const [chat, setChat] = useState<ChatRecord>();
  const [pending, setPending] = useState('');
  const [streamStatus, setStreamStatus] = useState('');
  const [streamText, setStreamText] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<'all' | 'workspace'>('all');
  const [includeActivePage, setIncludeActivePage] = useState(true);
  const [editMode, setEditMode] = useState<'suggest' | 'edit'>('edit');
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
    load().catch((reason) => {
      if (drawer && reason?.status === 404 && onNewChat) {
        onNewChat();
        return;
      }
      setError(reason.message);
    });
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
    if (messageCount || pending || streamText)
      end.current?.scrollIntoView?.({ block: 'end' });
  }, [messageCount, pending, streamText]);

  const send = async (question: string, retry = false) => {
    if (!chat || abort.current) return;
    const value = question.trim();
    if (!retry && !value) return;
    const controller = new AbortController();
    abort.current = controller;
    setError('');
    setStreamStatus('連線中…');
    setStreamText('');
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
      const response = await fetch('/api/workspace/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          text: value,
          retry,
          scope: scope === 'workspace' ? workspaceId : '',
          mode: allowEdits && editMode === 'edit' ? 'edit' : 'suggest',
          activePageId:
            includeActivePage && activePage?.id ? activePage.id : '',
          selection: selection ?? '',
        }),
        signal: controller.signal,
        cache: 'no-store',
      });
      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || '請求失敗');
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let settled: ChatRecord | undefined;
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        buffer += decoder.decode(chunk, { stream: true });
        let newline = buffer.indexOf('\n');
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
          if (!line.startsWith('data:')) continue;
          let event: {
            type?: string;
            label?: string;
            text?: string;
            chat?: ChatRecord;
            error?: string;
          };
          try {
            event = JSON.parse(line.slice(5).trim());
          } catch {
            continue;
          }
          if (event.type === 'status' && typeof event.label === 'string') {
            setStreamStatus(event.label);
          } else if (event.type === 'delta' && typeof event.text === 'string') {
            setStreamStatus('');
            setStreamText((prev) => prev + event.text);
          } else if (event.type === 'done' && event.chat) {
            settled = event.chat;
          } else if (event.type === 'error') {
            throw new Error(event.error || 'AI 請求失敗');
          }
        }
      }
      if (settled) {
        setChat(settled);
        setTitle(settled.title);
      } else {
        await load().catch(() => {});
      }
      onChanged();
      if (
        settled?.messages.at(-1)?.changes?.some((c) => c.status === 'applied')
      ) {
        onPagesChanged();
      }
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
      setStreamStatus('');
      setStreamText('');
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

  const suggestions =
    activePage && includeActivePage ? PAGE_SUGGESTIONS : SUGGESTIONS;

  return (
    <section
      className={`cms-chat${drawer ? ' is-drawer' : ''}`}
      aria-label="AI 對話"
    >
      <header className="cms-chat-header">
        {drawer && (
          <Sparkles
            size={16}
            className="cms-chat-brand-icon"
            aria-hidden="true"
          />
        )}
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
        {onNewChat && (
          <button
            type="button"
            className="cms-chat-icon-btn"
            aria-label="開新對話"
            title="開新對話"
            onClick={onNewChat}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          className="cms-chat-icon-btn"
          aria-label="AI 設定"
          title="AI 設定"
          onClick={onOpenSettings}
        >
          <Settings size={15} aria-hidden="true" />
        </button>
        {chat?.id && (
          <button
            type="button"
            className="cms-chat-delete"
            aria-label="刪除對話"
            title="刪除對話"
            onClick={() => onDelete(chat.id)}
          >
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
        {drawer && onClose && (
          <button
            type="button"
            className="cms-chat-icon-btn"
            aria-label="關閉 AI 面板"
            title="關閉 AI 面板"
            onClick={onClose}
          >
            <PanelRightClose size={16} aria-hidden="true" />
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
      <div className="cms-chat-log" aria-live="polite">
        {chat && !chat.messages.length && !pending && (
          <div className="cms-chat-empty">
            <h1>
              {activePage && includeActivePage
                ? `詢問「${activePage.title || '目前筆記'}」`
                : '今天想從筆記裡找什麼？'}
            </h1>
            <p>
              AI
              會閱讀完整筆記（包含文章圖片）後回答，並附上來源；你可以選擇只提出建議，或直接套用編輯並隨時一鍵還原。
            </p>
            <div className="cms-chat-suggestions">
              {suggestions.map((item) => (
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
                {change.diff && (
                  <details className="cms-chat-diff">
                    <summary>檢視變更內容</summary>
                    <pre>
                      {change.diff.split('\n').map((line, lineIdx) => (
                        <span
                          // biome-ignore lint/suspicious/noArrayIndexKey: diff lines are static
                          key={lineIdx}
                          className={
                            line.startsWith('+ ')
                              ? 'is-added'
                              : line.startsWith('- ')
                                ? 'is-removed'
                                : ''
                          }
                        >
                          {line}
                          {'\n'}
                        </span>
                      ))}
                    </pre>
                  </details>
                )}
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
              {streamText ? (
                <ChatMarkdown text={streamText} onOpenPage={onOpenPage} />
              ) : null}
              {streamStatus && (
                <p className="cms-chat-thinking">{streamStatus}</p>
              )}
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
      <div className="cms-chat-footer">
        {(activePage || selection) && (
          <div
            className="cms-chat-context-bar"
            role="group"
            aria-label="對話上下文"
          >
            {activePage && (
              <button
                type="button"
                className={`cms-chat-context-pill${includeActivePage ? ' is-active' : ''}`}
                aria-pressed={includeActivePage}
                onClick={() => setIncludeActivePage((value) => !value)}
                title={
                  includeActivePage
                    ? '點擊取消附帶目前筆記'
                    : '點擊附帶目前筆記（含圖片）'
                }
              >
                <FileText size={12} aria-hidden="true" />
                <span>{activePage.title || '目前筆記'}</span>
              </button>
            )}
            {selection && (
              <span className="cms-chat-context-pill is-active">
                <span>已選取 {selection.length} 字</span>
                {onClearSelection && (
                  <button
                    type="button"
                    aria-label="清除選取範圍"
                    onClick={onClearSelection}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                )}
              </span>
            )}
          </div>
        )}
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
            placeholder={
              activePage && includeActivePage
                ? `詢問「${activePage.title || '這篇筆記'}」或工作區…`
                : '詢問你的筆記，或請 AI 幫忙整理…'
            }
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
          <div className="cms-chat-composer-actions">
            {allowEdits ? (
              <button
                type="button"
                className="cms-chat-mode-pill"
                aria-pressed={editMode === 'edit'}
                onClick={() =>
                  setEditMode((mode) => (mode === 'edit' ? 'suggest' : 'edit'))
                }
                title="切換僅提出建議或直接修改筆記"
              >
                {editMode === 'edit' ? '自動編輯' : '僅建議'}
              </button>
            ) : (
              <button
                type="button"
                className="cms-chat-mode-pill"
                onClick={onOpenSettings}
                title="目前為唯讀建議模式；可在設定開啟自動編輯"
              >
                僅建議
              </button>
            )}
            {sending ? (
              <button
                type="button"
                className="cms-chat-send-btn"
                aria-label="停止"
                onClick={stop}
              >
                <Square size={14} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                className="cms-chat-send-btn"
                aria-label="送出"
                disabled={!text.trim() || !chat}
              >
                <ArrowUp size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </form>
      </div>
    </section>
  );
}
