import {
  ArrowUp,
  AtSign,
  Check,
  Copy,
  FilePen,
  FilePlus,
  FileText,
  Globe,
  History,
  Maximize2,
  Minimize2,
  PanelRightClose,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Square,
  Tags,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type AiPublicSettings, describeAiStatus } from './ai-status';
import { ChatMarkdown } from './ChatMarkdown';
import {
  describeQuestion,
  PAGE_TASKS,
  replyInsertion,
  taskQuestion,
} from './chat-reply';
import { DiagramPreview } from './DiagramPreview';
import {
  type DiagramResult,
  diagramProgress,
  diagramStatus,
  NO_PROGRESS,
} from './diagram-steps';
import { type MentionPage, matchMentionPages, mentionAt } from './page-mention';
import { aiRequest } from './ServerSettings';
import { postSse } from './sse-client';
import { NEW_CHAT } from './use-ai-chats';

/**
 * A change the AI proposed. `edit`/`properties`/`create` from the note tools
 * (review first) and `append`/`create` from models without them. Applied
 * proposals keep the version before them, so they can be undone.
 */
export type ChatProposal = {
  id: string;
  kind: 'create' | 'append' | 'edit' | 'properties' | 'diagram';
  title: string;
  /** kind diagram: the archify preview 套用 inserts into the note. */
  diagram?: DiagramResult;
  pageId?: string;
  path?: string;
  markdown?: string;
  diff?: string;
  added?: number;
  removed?: number;
  fields?: string[];
  frontmatter?: Record<string, unknown>;
  revision?: string;
  /** `editor`: made from unsaved editor text; the editor applies it. */
  base?: 'editor';
  baseFingerprint?: string;
  status: 'pending' | 'applied' | 'dismissed' | 'reverted';
};
/** The open editor's text, sent so proposals start from it. */
export type ChatEditorDraft = {
  revision: string;
  markdown: string;
  selection?: { start: number; end: number };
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
/** One tool call the agent actually made (or was refused), never its data. */
export type ChatToolRun = {
  tool: string;
  source?: string;
  outcome: 'ok' | 'error' | 'rejected' | 'timeout' | 'cancelled' | 'failed';
  ms: number;
  truncated?: boolean;
  proposed?: boolean;
};
export type ChatMessage = {
  role: 'user' | 'assistant';
  at: string;
  content: string;
  sources?: string[];
  proposals?: ChatProposal[];
  changes?: ChatChange[];
  /** What ran while answering, so nothing unexecuted reads as done. */
  tools?: ChatToolRun[];
  /** Actions the answer claims without a successful tool run. */
  warnings?: string[];
  error?: string;
};
const TOOL_NAMES: Record<string, string> = {
  search_notes: '搜尋筆記',
  read_note: '讀取筆記',
  list_recent_notes: '近期筆記',
  read_note_images: '讀取筆記圖片',
  list_files: '列出附件',
  read_file: '讀取附件',
  propose_new_page: '新頁建議',
  propose_append: '補充建議',
  edit_note: '修改筆記',
  write_note: '改寫筆記',
  create_note: '建立筆記',
  update_properties: '修改屬性',
  inspect_repo: '讀取 repo',
  read_repo_file: '讀取 repo 檔案',
  clone_repo: '複製 repo',
  inspect_site: '檢視網站',
  diagram_guide: '查詢圖表格式',
  render_diagram: '產生圖表',
};
const OUTCOME_NAMES: Record<ChatToolRun['outcome'], string> = {
  ok: '完成',
  error: '失敗',
  rejected: '未提供，未執行',
  timeout: '逾時',
  cancelled: '已取消',
  failed: '錯誤',
};
/** One line per tool run: what, from where, how it ended. */
function toolRunLabel(run: ChatToolRun) {
  const outcome =
    run.outcome === 'ok' && run.proposed
      ? '已提出建議'
      : OUTCOME_NAMES[run.outcome];
  const seconds =
    run.ms >= 1000 ? `${(run.ms / 1000).toFixed(1)} 秒` : `${run.ms} ms`;
  return `${TOOL_NAMES[run.tool] ?? run.tool}${run.source ? `（${run.source}）` : ''}：${outcome ?? run.outcome}・${seconds}${run.truncated ? '・輸出已截斷' : ''}`;
}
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
type Page = MentionPage;

const SUGGESTIONS = [
  '整理我最近一週寫的筆記重點',
  '我的筆記裡有哪些還沒完成的待辦？',
  '幫我找出提到「部署」的筆記',
];

function DiffLines({ diff }: { diff: string }) {
  return (
    <pre>
      {diff.split('\n').map((line, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: diff lines are static
          key={index}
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
  );
}

/** A sent question; a writing task shows by its name, not its prompt. */
function Question({ content }: { content: string }) {
  const { task, extra } = describeQuestion(content);
  return (
    <p className="cms-chat-question">
      {task && <strong className="cms-chat-task-name">{task}</strong>}
      {task && extra ? '　' : ''}
      {extra}
    </p>
  );
}

const fieldValue = (value: unknown) =>
  Array.isArray(value) ? value.join('、') : String(value ?? '');

/**
 * ✦ AI: one panel, docked beside a note or expanded to the full page. It
 * reads notes (with images), keeps the current page and selection as
 * context, and shows every change as a diff to apply, skip or undo.
 */
export function ChatView({
  chatId,
  version = 0,
  workspaceId,
  workspaceName,
  pages,
  activePage,
  activePageUnsaved = false,
  getEditorDraft,
  onEditorProposal,
  selection,
  onClearSelection,
  drawer = false,
  onClose,
  onEscape,
  onNewChat,
  onExpand,
  onCollapse,
  onOpenPage,
  onChanged,
  onPagesChanged,
  onOpenSettings,
  onCreated,
  onDelete,
  history = [],
  onSelectChat,
  onWholeArticle,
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
  activePage?: { id: string; title: string; path?: string } | null;
  /** The open editor has changes that its saved revision does not include. */
  activePageUnsaved?: boolean;
  /** The active page's current editor text and selection anchor. */
  getEditorDraft?: () => ChatEditorDraft | null;
  /** Applies or undoes an editor-based proposal; returns an error or ''. */
  onEditorProposal?: (
    proposal: ChatProposal,
    action: 'apply' | 'revert'
  ) => string;
  selection?: string;
  onClearSelection?: () => void;
  /** Docked beside a note; otherwise the expanded full-page panel. */
  drawer?: boolean;
  onClose?: () => void;
  /** Leave the full-page chat with Escape when it has no close button. */
  onEscape?: () => void;
  onNewChat?: () => void;
  /** Docked: open this chat as the full page (⤢). */
  onExpand?: () => void;
  /** Full page: dock it beside the note again (⤡). */
  onCollapse?: () => void;
  onOpenPage: (id: string) => void;
  /** The chat's title or messages changed; refresh lists. */
  onChanged: () => void;
  /** A change wrote or restored a note. */
  onPagesChanged: (pageIds?: string[]) => void | Promise<void>;
  onOpenSettings: () => void;
  /** Earlier chats, newest first, to switch to without leaving the note. */
  history?: { id: string; title: string; updatedAt: string }[];
  onSelectChat?: (id: string) => void;
  /** The inline menu for the whole article (ask, or write another version). */
  onWholeArticle?: () => void;
}) {
  const [chat, setChat] = useState<ChatRecord>();
  const [queued, setQueued] = useState<{
    question: string;
    options: { title?: string; withPage?: boolean };
  }>();
  const [pending, setPending] = useState('');
  const [streamStatus, setStreamStatus] = useState('');
  const [streamText, setStreamText] = useState('');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState<'all' | 'workspace'>('all');
  const [includeActivePage, setIncludeActivePage] = useState(true);
  const [refs, setRefs] = useState<Page[]>([]);
  const [mention, setMention] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [error, setError] = useState('');
  const [busyItem, setBusyItem] = useState('');
  const [aiReady, setAiReady] = useState<ReturnType<typeof describeAiStatus>>();
  const [allowEdits, setAllowEdits] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const historyMenu = useRef<HTMLDetailsElement>(null);
  const sending = Boolean(pending);
  const editingTitle = useRef(false);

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
    // A reload (the file changed on disk) must not wipe a title being typed.
    if (!editingTitle.current) setTitle(data.chat.title);
  }, [chatId]);
  const chatRef = useRef<ChatRecord | undefined>(undefined);
  chatRef.current = chat;
  // biome-ignore lint/correctness/useExhaustiveDependencies: load changes exactly when chatId does
  useEffect(() => {
    // A draft that just became this chat is already on screen.
    if (chatId !== NEW_CHAT && chatRef.current?.id === chatId) return;
    setChat(undefined);
    setQueued(undefined);
    setError('');
    setPending('');
    load().catch((reason) => {
      setQueued(undefined);
      if (reason?.status === 404 && onNewChat) {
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

  const send = async (
    question: string,
    retry = false,
    options: { title?: string; withPage?: boolean } = {}
  ) => {
    const value = question.trim();
    // Typed while the chat is still loading: sent as soon as it is ready,
    // instead of Enter doing nothing.
    if (!chat && !retry && value && !abort.current) {
      setQueued({ question: value, options });
      return;
    }
    if (!chat || abort.current) return;
    const withPage = options.withPage ?? includeActivePage;
    if (!retry && !value) return;
    const controller = new AbortController();
    abort.current = controller;
    setError('');
    setStreamStatus('連線中…');
    setStreamText('');
    setPending(retry ? '…' : value);
    setMention(null);
    if (!retry) setText('');
    let id = chat.id;
    // Reported once the send settles, so the URL change does not abort it.
    let createdId = '';
    try {
      if (!id) {
        // The first message creates the chat file.
        const created = await aiRequest<{ chat: ChatRecord }>('chats', {
          title: title.trim() || options.title || '',
        });
        id = created.chat.id;
        setChat(created.chat);
        chatRef.current = created.chat;
        createdId = id;
      }
      let settled: ChatRecord | undefined;
      let progress = NO_PROGRESS;
      const editorDraft =
        withPage && activePage?.id ? getEditorDraft?.() : null;
      await postSse(
        '/api/workspace/chat/stream',
        {
          id,
          text: value,
          retry,
          scope: scope === 'workspace' ? workspaceId : '',
          // Its model and instructions apply to the chat.
          workspaceId,
          activePageId: withPage && activePage?.id ? activePage.id : '',
          ...(withPage && activePage?.id ? { mode: 'suggest' } : {}),
          ...(editorDraft && activePage?.id
            ? { draft: { pageId: activePage.id, ...editorDraft } }
            : {}),
          selection: selection ?? '',
          pageIds: refs.map((page) => page.id),
        },
        controller.signal,
        (event) => {
          if (event.type === 'step') {
            progress = diagramProgress(progress, event);
            setStreamStatus(diagramStatus(progress));
          } else if (
            event.type === 'status' &&
            typeof event.label === 'string'
          ) {
            // A new step starts: text streamed before it (a tool call or a gateway error) was not the answer.
            setStreamText('');
            setStreamStatus(event.label);
          } else if (event.type === 'delta' && typeof event.text === 'string') {
            setStreamStatus('');
            setStreamText((prev) => prev + event.text);
          } else if (event.type === 'done' && event.chat) {
            settled = event.chat as ChatRecord;
          }
        }
      );
      const done = settled as ChatRecord | undefined;
      if (done) {
        setChat(done);
        setTitle(done.title);
      } else {
        await load().catch(() => {});
      }
      onChanged();
      const changedPages = done?.messages
        .at(-1)
        ?.changes?.filter((change) => change.status === 'applied')
        .map((change) => change.pageId);
      if (changedPages?.length) await onPagesChanged(changedPages);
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
  // The message typed while loading goes out once the chat is here.
  // biome-ignore lint/correctness/useExhaustiveDependencies: send is recreated each render; chat and queued decide when to run
  useEffect(() => {
    if (!chat || !queued) return;
    setQueued(undefined);
    void send(queued.question, false, queued.options);
  }, [chat, queued]);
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

  /** 套用 or 略過 one proposal; returns whether it succeeded. */
  const settle = async (proposal: ChatProposal, apply: boolean) => {
    if (!chatRef.current) return false;
    if (proposal.base === 'editor' && apply) return settleInEditor(proposal);
    if (apply && activePageUnsaved && proposal.pageId === activePage?.id) {
      setError('目前文章仍有未儲存內容，請先儲存後再套用 AI 建議。');
      return false;
    }
    setBusyItem(proposal.id);
    setError('');
    try {
      const data = await aiRequest<{ chat: ChatRecord }>(
        apply ? 'chat/apply' : 'chat/dismiss',
        { id: chatRef.current.id, proposalId: proposal.id, workspaceId }
      );
      setChat(data.chat);
      chatRef.current = data.chat;
      if (apply) await onPagesChanged(proposal.pageId ? [proposal.pageId] : []);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      setBusyItem('');
    }
  };
  /** The editor applies the change; the chat only records it. */
  const settleInEditor = async (proposal: ChatProposal) => {
    const chatId = chatRef.current?.id;
    if (!chatId) return false;
    const problem = onEditorProposal
      ? onEditorProposal(proposal, 'apply')
      : '請開啟這篇筆記的編輯器再套用';
    if (problem) {
      setError(problem);
      return false;
    }
    setBusyItem(proposal.id);
    setError('');
    try {
      const data = await aiRequest<{ chat: ChatRecord }>('chat/apply', {
        id: chatId,
        proposalId: proposal.id,
        workspaceId,
        editorApplied: true,
      });
      setChat(data.chat);
      chatRef.current = data.chat;
      return true;
    } catch (reason) {
      // Not recorded: put the editor back so the two never disagree.
      onEditorProposal?.(proposal, 'revert');
      setError(reason instanceof Error ? reason.message : String(reason));
      return false;
    } finally {
      setBusyItem('');
    }
  };
  const applyAll = async (proposals: ChatProposal[]) => {
    for (const proposal of proposals)
      if (!(await settle(proposal, true))) break;
  };

  /** 復原 an applied proposal or a direct change. */
  const undo = async (id: string) => {
    if (!chat) return;
    const editorProposal = chat.messages
      .flatMap((message) => message.proposals ?? [])
      .find((item) => item.id === id && item.base === 'editor');
    if (editorProposal) {
      const problem = onEditorProposal
        ? onEditorProposal(editorProposal, 'revert')
        : '請開啟這篇筆記的編輯器再復原';
      if (problem) {
        setError(problem);
        return;
      }
    }
    setBusyItem(id);
    setError('');
    try {
      const data = await aiRequest<{ chat: ChatRecord }>('chat/revert', {
        id: chat.id,
        changeId: id,
        ...(editorProposal ? { editorReverted: true } : {}),
      });
      if (editorProposal) {
        setChat(data.chat);
        return;
      }
      setChat(data.chat);
      const changedPage = chat.messages
        .flatMap((message) => [
          ...(message.proposals ?? []),
          ...(message.changes ?? []),
        ])
        .find((change) => change.id === id)?.pageId;
      await onPagesChanged(changedPage ? [changedPage] : []);
    } catch (reason) {
      // Not recorded: reapply so the editor matches the chat again.
      if (editorProposal) onEditorProposal?.(editorProposal, 'apply');
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusyItem('');
    }
  };

  const pageTitle = (id: string) => {
    const page = pages.find((item) => item.id === id);
    return page ? `${page.icon ? `${page.icon} ` : ''}${page.title}` : '';
  };
  const lastFailed = chat?.messages.at(-1)?.error;
  // A task runs at once on the open note; anything typed is sent with it.
  const runTask = (task: (typeof PAGE_TASKS)[number]) => {
    setIncludeActivePage(true);
    void send(taskQuestion(task.prompt, text), false, {
      title: `${task.label}：${activePage?.title || '目前筆記'}`,
      withPage: true,
    });
  };
  // Any answer can go into the open note (undoable) or be copied.
  const [inserted, setInserted] = useState<Record<number, string>>({});
  const [copied, setCopied] = useState(-1);
  const insertedProposals = useRef(new Map<string, ChatProposal>());
  const canInsert = Boolean(
    activePage?.id && getEditorDraft && onEditorProposal
  );
  const insertReply = (index: number, reply: string) => {
    const draft = getEditorDraft?.();
    if (!draft || !activePage?.id || !onEditorProposal) return;
    const proposal = replyInsertion(
      draft,
      reply,
      activePage.id,
      `reply-${chat?.id ?? ''}-${index}`
    );
    const problem = onEditorProposal(proposal, 'apply');
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    insertedProposals.current.set(proposal.id, proposal);
    setInserted((current) => ({ ...current, [index]: proposal.id }));
  };
  const undoInsert = (index: number) => {
    const proposal = insertedProposals.current.get(inserted[index] ?? '');
    if (!proposal || !onEditorProposal) return;
    const problem = onEditorProposal(proposal, 'revert');
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    insertedProposals.current.delete(proposal.id);
    setInserted(({ [index]: _undone, ...rest }) => rest);
  };
  const copyReply = async (index: number, reply: string) => {
    try {
      await navigator.clipboard.writeText(reply);
      setCopied(index);
      setTimeout(
        () => setCopied((current) => (current === index ? -1 : current)),
        1500
      );
    } catch {
      setError('無法複製，請手動選取文字');
    }
  };
  const mentionItems = mention
    ? matchMentionPages(
        pages,
        mention.query,
        [
          ...(activePage && includeActivePage ? [activePage.id] : []),
          ...refs.map((page) => page.id),
        ],
        6
      )
    : [];
  const addRef = (page: Page) => {
    // The chip stands for the page: the typed @query goes away.
    if (mention)
      setText(
        text.slice(0, mention.start) +
          text.slice(mention.start + 1 + mention.query.length)
      );
    setRefs((current) =>
      current.some((item) => item.id === page.id) ? current : [...current, page]
    );
    setMention(null);
    input.current?.focus();
  };

  const proposalTitle = (proposal: ChatProposal) => {
    const name =
      pageTitle(proposal.pageId ?? '') || proposal.title || '未命名頁面';
    if (proposal.kind === 'create') return `新增頁面「${proposal.title}」`;
    if (proposal.kind === 'append') return `補充到「${name}」`;
    if (proposal.kind === 'diagram') return `插入圖表到「${name}」`;
    if (proposal.kind === 'properties')
      return `修改「${name}」的${(proposal.fields ?? []).map((field) => FIELD_NAMES[field] ?? field).join('、')}`;
    return `修改「${name}」`;
  };

  return (
    <section
      className={`cms-chat${drawer ? ' is-drawer' : ' is-expanded'}`}
      aria-label="AI 對話"
      onKeyDown={(event) => {
        const leave = onEscape ?? onClose;
        if (
          event.key !== 'Escape' ||
          !leave ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        leave();
      }}
    >
      <header className="cms-chat-header">
        <Sparkles
          size={16}
          className="cms-chat-brand-icon"
          aria-hidden="true"
        />
        <input
          aria-label="對話名稱"
          placeholder="新對話"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          onFocus={() => {
            editingTitle.current = true;
          }}
          onBlur={() => {
            editingTitle.current = false;
            void rename();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
            if (event.key === 'Escape') {
              event.stopPropagation();
              setTitle(chat?.title ?? '');
              event.currentTarget.blur();
            }
          }}
        />
        {onSelectChat && history.length > 0 && (
          <details className="cms-chat-history" ref={historyMenu}>
            <summary
              className="cms-chat-icon-btn"
              aria-label="對話紀錄"
              title="對話紀錄"
            >
              <History size={15} aria-hidden="true" />
            </summary>
            <ul aria-label="對話紀錄">
              {history.slice(0, 20).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={item.id === chat?.id ? 'true' : undefined}
                    onClick={() => {
                      if (historyMenu.current) historyMenu.current.open = false;
                      onSelectChat(item.id);
                    }}
                  >
                    <span>{item.title.trim() || '未命名對話'}</span>
                    <time dateTime={item.updatedAt}>
                      {item.updatedAt.slice(5, 10).replace('-', '/')}
                    </time>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        {onNewChat && (
          <button
            type="button"
            className="cms-chat-new"
            aria-label="開新對話"
            title="開新對話"
            onClick={onNewChat}
          >
            <Plus size={15} aria-hidden="true" />
            <span aria-hidden="true">新對話</span>
          </button>
        )}
        {onExpand && (
          <button
            type="button"
            className="cms-chat-icon-btn"
            aria-label="展開為全頁"
            title="展開為全頁"
            onClick={onExpand}
          >
            <Maximize2 size={15} aria-hidden="true" />
          </button>
        )}
        {onCollapse && (
          <button
            type="button"
            className="cms-chat-icon-btn"
            aria-label="收合為側欄"
            title="收合為側欄"
            onClick={onCollapse}
          >
            <Minimize2 size={15} aria-hidden="true" />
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
        {onClose && (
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
                ? '讓 AI 協助這篇筆記'
                : '今天想從筆記裡找什麼？'}
            </h1>
            <p>
              {activePage && includeActivePage
                ? allowEdits
                  ? '按下方工作立即開始，或直接輸入問題。已允許 AI 直接修改筆記，每項修改都能復原。'
                  : '按下方工作立即開始，或直接輸入問題。修改與圖表會先給你預覽，確認後才放進筆記。'
                : allowEdits
                  ? 'AI 可搜尋筆記、整理資料並附上來源。已允許 AI 直接修改筆記，每項修改都能復原。'
                  : 'AI 可搜尋筆記、整理資料並附上來源。'}
            </p>
            {(!activePage || !includeActivePage) && (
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
            )}
          </div>
        )}
        {chat?.messages.map((message, index) => {
          const open = (message.proposals ?? []).filter(
            (proposal) => proposal.status === 'pending'
          );
          return (
            <article
              // biome-ignore lint/suspicious/noArrayIndexKey: messages are append-only
              key={index}
              className={`cms-chat-message ${message.role}`}
            >
              {message.role === 'user' ? (
                <Question content={message.content} />
              ) : message.error ? (
                <p className="cms-chat-error" role="alert">
                  {message.error}
                </p>
              ) : (
                <ChatMarkdown
                  text={message.content}
                  onOpenPage={onOpenPage}
                  pagePath={activePage?.path}
                />
              )}
              {message.role === 'assistant' &&
                !message.error &&
                message.content.trim() && (
                  <div
                    className="cms-chat-reply-actions"
                    role="group"
                    aria-label="使用這則回覆"
                  >
                    {canInsert &&
                      (inserted[index] ? (
                        <>
                          <span className="cms-chat-reply-done">
                            <Check size={13} aria-hidden="true" /> 已加入筆記
                          </span>
                          <button
                            type="button"
                            onClick={() => undoInsert(index)}
                          >
                            <Undo2 size={13} aria-hidden="true" /> 復原
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="is-primary"
                          title={
                            selection ? '加在選取的段落之後' : '加在筆記最後'
                          }
                          onClick={() => insertReply(index, message.content)}
                        >
                          <FilePlus size={13} aria-hidden="true" /> 加入筆記
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={() => void copyReply(index, message.content)}
                    >
                      <Copy size={13} aria-hidden="true" />{' '}
                      {copied === index ? '已複製' : '複製'}
                    </button>
                  </div>
                )}
              {message.warnings?.map((warning) => (
                <p key={warning} className="cms-chat-warning" role="note">
                  {warning}
                </p>
              ))}
              {message.tools?.length ? (
                <details className="cms-chat-tools">
                  <summary>
                    執行紀錄（{message.tools.length}）
                    {message.tools.some((run) => run.outcome !== 'ok')
                      ? '・部分未完成'
                      : ''}
                  </summary>
                  <ul>
                    {message.tools.map((run, runIndex) => (
                      <li
                        // biome-ignore lint/suspicious/noArrayIndexKey: runs are append-only
                        key={runIndex}
                        className={run.outcome}
                      >
                        {toolRunLabel(run)}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {message.sources?.length ? (
                <div
                  className="cms-chat-sources"
                  role="group"
                  aria-label="來源"
                >
                  {message.sources.map((id) =>
                    pageTitle(id) ? (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onOpenPage(id)}
                      >
                        <FileText size={12} aria-hidden="true" />{' '}
                        {pageTitle(id)}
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
                      <DiffLines diff={change.diff} />
                    </details>
                  )}
                  <p className="cms-chat-proposal-done">
                    {change.status === 'reverted' ? '已復原' : '已修改'}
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
                        disabled={busyItem === change.id}
                        onClick={() => void undo(change.id)}
                      >
                        <Undo2 size={14} aria-hidden="true" /> 復原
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
                  aria-label={`建議：${proposal.kind === 'create' ? proposal.title : proposalTitle(proposal)}`}
                >
                  <div className="cms-chat-proposal-head">
                    {proposal.kind === 'properties' ? (
                      <Tags size={14} aria-hidden="true" />
                    ) : proposal.kind === 'edit' ? (
                      <FilePen size={14} aria-hidden="true" />
                    ) : (
                      <FilePlus size={14} aria-hidden="true" />
                    )}
                    <strong>{proposalTitle(proposal)}</strong>
                    {proposal.kind === 'edit' && (
                      <span className="cms-chat-change-size">
                        <ins>+{proposal.added ?? 0}</ins>{' '}
                        <del>−{proposal.removed ?? 0}</del> 行
                      </span>
                    )}
                  </div>
                  {proposal.kind === 'edit' && proposal.diff && (
                    <details
                      className="cms-chat-diff"
                      open={proposal.status === 'pending'}
                    >
                      <summary>檢視變更內容</summary>
                      <DiffLines diff={proposal.diff} />
                    </details>
                  )}
                  {proposal.frontmatter &&
                    Object.keys(proposal.frontmatter).length > 0 && (
                      <dl className="cms-chat-fields">
                        {Object.entries(proposal.frontmatter).map(
                          ([field, value]) => (
                            <div key={field}>
                              <dt>{FIELD_NAMES[field] ?? field}</dt>
                              <dd>{fieldValue(value)}</dd>
                            </div>
                          )
                        )}
                      </dl>
                    )}
                  {proposal.kind === 'diagram' &&
                    proposal.diagram &&
                    proposal.status === 'pending' && (
                      <DiagramPreview diagram={proposal.diagram} height={320} />
                    )}
                  {(proposal.kind === 'create' ||
                    proposal.kind === 'append') && (
                    <ChatMarkdown
                      text={proposal.markdown ?? ''}
                      onOpenPage={onOpenPage}
                      pagePath={proposal.path ?? activePage?.path}
                    />
                  )}
                  {proposal.status === 'pending' ? (
                    <div className="cms-chat-proposal-actions">
                      <button
                        type="button"
                        disabled={
                          Boolean(busyItem) ||
                          (proposal.base === 'editor'
                            ? proposal.pageId !== activePage?.id
                            : activePageUnsaved &&
                              proposal.pageId === activePage?.id)
                        }
                        onClick={() => void settle(proposal, true)}
                      >
                        <Check size={14} aria-hidden="true" /> 套用
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyItem)}
                        onClick={() => void settle(proposal, false)}
                      >
                        <X size={14} aria-hidden="true" /> 略過
                      </button>
                    </div>
                  ) : (
                    <p className="cms-chat-proposal-done">
                      {proposal.status === 'applied'
                        ? '已套用'
                        : proposal.status === 'reverted'
                          ? '已復原'
                          : '已略過'}
                      {proposal.status !== 'dismissed' &&
                        proposal.pageId &&
                        pageTitle(proposal.pageId) && (
                          <button
                            type="button"
                            onClick={() => onOpenPage(proposal.pageId ?? '')}
                          >
                            開啟頁面
                          </button>
                        )}
                      {proposal.status === 'applied' && (
                        <button
                          type="button"
                          disabled={busyItem === proposal.id}
                          onClick={() => void undo(proposal.id)}
                        >
                          <Undo2 size={14} aria-hidden="true" /> 復原
                        </button>
                      )}
                    </p>
                  )}
                </div>
              ))}
              {open.length > 1 && (
                <div className="cms-chat-apply-all">
                  <button
                    type="button"
                    disabled={Boolean(busyItem)}
                    onClick={() => void applyAll(open)}
                  >
                    <Check size={14} aria-hidden="true" /> 全部套用（
                    {open.length}）
                  </button>
                </div>
              )}
            </article>
          );
        })}
        {pending && (
          <>
            {pending !== '…' && (
              <article className="cms-chat-message user">
                <Question content={pending} />
              </article>
            )}
            <article className="cms-chat-message assistant" aria-busy="true">
              {streamText ? (
                <ChatMarkdown
                  text={streamText}
                  onOpenPage={onOpenPage}
                  pagePath={activePage?.path}
                />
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
        {activePage && (
          <div
            className="cms-chat-page-tasks"
            role="group"
            aria-label="協助寫作"
          >
            {PAGE_TASKS.map((task) => (
              <button
                key={task.label}
                type="button"
                disabled={sending}
                onClick={() => runTask(task)}
              >
                {task.label}
              </button>
            ))}
            {onWholeArticle && (
              <button
                type="button"
                className="cms-chat-whole"
                disabled={sending}
                title="在文章下方開啟 AI 選單：詢問整篇文章，或另寫一版草稿"
                onClick={onWholeArticle}
              >
                整篇文章：詢問或另寫一版…
              </button>
            )}
          </div>
        )}
        {activePage && activePageUnsaved && (
          <p className="cms-chat-unsaved-hint">
            {getEditorDraft
              ? '目前有未儲存的編輯；AI 會依編輯器中的內容提出建議，套用後再一併儲存。'
              : '目前有未儲存的編輯；AI 會讀取上次儲存的版本。'}
          </p>
        )}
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
          {refs.map((page) => (
            <span key={page.id} className="cms-chat-context-pill is-active">
              <AtSign size={11} aria-hidden="true" />
              <span>{page.title || '未命名頁面'}</span>
              <button
                type="button"
                aria-label={`移除參考 ${page.title || '未命名頁面'}`}
                onClick={() =>
                  setRefs((current) =>
                    current.filter((item) => item.id !== page.id)
                  )
                }
              >
                <X size={11} aria-hidden="true" />
              </button>
            </span>
          ))}
          <button
            type="button"
            className="cms-chat-context-pill"
            aria-label="加入參考頁面"
            title="加入參考頁面（輸入 @）"
            onClick={() => {
              const next = `${text}${text && !/\s$/.test(text) ? ' ' : ''}@`;
              setText(next);
              setMention({ start: next.length - 1, query: '' });
              setMentionIndex(0);
              requestAnimationFrame(() => {
                input.current?.focus();
                input.current?.setSelectionRange(next.length, next.length);
              });
            }}
          >
            <AtSign size={12} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cms-chat-context-pill cms-chat-scope"
            aria-pressed={scope === 'workspace'}
            onClick={() =>
              setScope((value) => (value === 'all' ? 'workspace' : 'all'))
            }
            title="切換搜尋範圍"
          >
            <Globe size={12} aria-hidden="true" />
            <span>
              {scope === 'all' ? '全部工作區' : `只搜尋「${workspaceName}」`}
            </span>
          </button>
        </div>
        {mention && mentionItems.length > 0 && (
          <div
            className="cms-chat-mention"
            role="listbox"
            aria-label="加入參考頁面"
          >
            {mentionItems.map((page, index) => (
              <button
                key={page.id}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === mentionIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => addRef(page)}
              >
                <FileText size={13} aria-hidden="true" />
                {page.icon ? `${page.icon} ` : ''}
                {page.title || '未命名頁面'}
              </button>
            ))}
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
                ? '問 AI，或先寫補充再按上方工作…'
                : '詢問你的筆記，或用 @ 加入頁面…'
            }
            rows={1}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setMention(
                mentionAt(
                  event.target.value,
                  event.target.selectionStart ?? event.target.value.length
                )
              );
              setMentionIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229)
                return;
              if (mention && mentionItems.length) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setMentionIndex(
                    (index) =>
                      (index +
                        (event.key === 'ArrowDown' ? 1 : -1) +
                        mentionItems.length) %
                      mentionItems.length
                  );
                  return;
                }
                if (event.key === 'Enter' || event.key === 'Tab') {
                  event.preventDefault();
                  addRef(mentionItems[mentionIndex] ?? mentionItems[0]);
                  return;
                }
              }
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send(text);
              }
            }}
          />
          <div className="cms-chat-composer-actions">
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
                disabled={!text.trim() || Boolean(queued)}
              >
                <ArrowUp size={16} aria-hidden="true" />
              </button>
            )}
          </div>
          {queued && (
            <p className="cms-chat-queued" role="status">
              對話載入中，載入後會送出
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
