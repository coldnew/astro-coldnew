import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  type YooEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import {
  Activity,
  BookMarked,
  Bookmark as BookmarkIcon,
  CalendarClock,
  ChartLine,
  CheckSquare,
  Clapperboard,
  FileText,
  Link2,
  ListTree,
  Music,
  Network,
  Paperclip,
  Pencil,
  PiggyBank,
  Play,
  RefreshCw,
  Settings2,
  Table2,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { CURRENCIES } from '../../../scripts/finance-currencies.mjs';
import { EMBED_PROVIDERS, embedFor } from '../../lib/embed-providers';
import { type GitHubCardData, githubRepository } from '../../lib/github-card';
import { openFrameViewer } from '../../scripts/frame-viewer';
import { AudioPlayer, FileCard, fileName, PdfEmbed } from '../Attachments';
import { CodeSandbox } from '../CodeSandbox';
import { Diagram, diagramWidth } from '../Diagram';
import { Embed } from '../Embed';
import { type BudgetReport, FinanceBudget } from '../FinanceBudget';
import { type FinanceReport, NetWorthChart } from '../FinanceCharts';
import { GitHubCard } from '../GitHubCard';
import { LeetCodeStats } from '../LeetCodeStats';
import { LinkButtons } from '../LinkButtons';
import { TableOfContents } from '../TableOfContents';
import { TestCaseRunner } from '../TestCaseRunner';
import { ThreadsCard } from '../ThreadsCard';
import { ArchifyDiagramBlock } from './ArchifyDiagramBlock';
import { CardOptions } from './CardOptions';
import {
  COMPONENTS,
  type ComponentProps,
  type ComponentSpec,
  componentByName,
  componentProps,
} from './component-registry';
import { DatabaseHost, DatabaseView } from './DatabaseView';
import { creditUsage } from './finance/credit';
import { GoalList, hasOpenGoals } from './finance/GoalList';
import type { Goal } from './finance/goals';
import { linkParagraph, replaceBlock } from './link-model';
import {
  FileUploadContext,
  noteImageUrl,
  PagePathContext,
} from './page-context';
import { StockChartBlock } from './StockChartBlock';

type Renderer = (props: {
  props: ComponentProps;
  update: (next: Partial<ComponentProps>) => void;
  editor: YooEditor;
  blockId: string;
}) => ReactNode;

const HEADING_DEPTH: Record<string, number> = {
  HeadingOne: 1,
  HeadingTwo: 2,
  HeadingThree: 3,
};
const text = (node: unknown): string =>
  node && typeof node === 'object'
    ? 'text' in node
      ? String((node as { text: unknown }).text)
      : ((node as { children?: unknown[] }).children ?? []).map(text).join('')
    : '';

const readHeadings = (editor: YooEditor) =>
  Object.values(editor.getEditorValue())
    .sort((a, b) => a.meta.order - b.meta.order)
    .filter((block) => HEADING_DEPTH[block.type])
    .map((block) => ({
      id: block.id,
      depth: HEADING_DEPTH[block.type],
      text: text(block.value[0]).trim() || '未命名標題',
      slug: block.id,
    }));

/** Headings in the editor right now, kept current as the page changes. */
function useEditorHeadings(editor: YooEditor) {
  const [items, setItems] = useState(() => readHeadings(editor));
  useEffect(() => {
    const update = () => setItems(readHeadings(editor));
    update();
    editor.on('change', update);
    return () => editor.off('change', update);
  }, [editor]);
  return items;
}

function TocBlock({ props, editor }: Parameters<Renderer>[0]) {
  const items = useEditorHeadings(editor);
  return (
    <TableOfContents
      title={String(props.title)}
      depth={String(props.depth)}
      items={items}
      onSelect={(_item, index) => {
        const target = items[index];
        document
          .querySelector(`[data-yoopta-block-id="${target.id}"]`)
          ?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      }}
    />
  );
}

function LinkButtonsBlock({ props, update }: Parameters<Renderer>[0]) {
  return (
    <div>
      <LinkButtons
        leftLabel={String(props.leftLabel)}
        leftHref={String(props.leftHref)}
        rightLabel={String(props.rightLabel)}
        rightHref={String(props.rightHref)}
      />
      <details>
        <summary>編輯按鈕連結</summary>
        {(['leftLabel', 'leftHref', 'rightLabel', 'rightHref'] as const).map(
          (key, index) => (
            <label key={key} style={{ display: 'block' }}>
              {['左側文字', '左側網址', '右側文字', '右側網址'][index]}
              <input
                aria-label={
                  ['左側文字', '左側網址', '右側文字', '右側網址'][index]
                }
                key={String(props[key] ?? '')}
                defaultValue={String(props[key] ?? '')}
                onBlur={(event) => update({ [key]: event.target.value })}
              />
            </label>
          )
        )}
      </details>
    </div>
  );
}

/** A database shown inside a page; with no database yet, a picker. */
function LinkedDatabase({ props, update }: Parameters<Renderer>[0]) {
  const host = useContext(DatabaseHost);
  if (!host) return null;
  const id = String(props.database ?? '');
  if (!id || !host.databases.some((item) => item.id === id))
    return (
      <div className="cms-linked-db-picker">
        <Table2 size={16} aria-hidden="true" />
        <select
          aria-label="選擇要顯示的資料庫"
          value=""
          onChange={(event) => update({ database: event.target.value })}
        >
          <option value="">
            {id ? '找不到這個資料庫，請重新選擇…' : '選擇要顯示的資料庫…'}
          </option>
          {host.databases.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </div>
    );
  return (
    <DatabaseView
      databaseId={id}
      version={host.version}
      onOpenRow={host.onOpenRow}
      coverUrl={host.coverUrl}
      databases={host.databases}
      templates={host.templates}
      initialView={String(props.view || '') || undefined}
      onViewSelect={(name) => update({ view: name })}
    />
  );
}

function LeetCodeStatsBlock({ props, update }: Parameters<Renderer>[0]) {
  const host = useContext(DatabaseHost);
  const id = String(props.database || '');
  if (!host) return null;
  if (!id) {
    return (
      <div className="cms-linked-db-picker">
        <Activity size={16} aria-hidden="true" />
        <select
          aria-label="選擇刷題統計資料庫"
          value=""
          onChange={(event) => update({ database: event.target.value })}
        >
          <option value="">選擇題庫資料庫…</option>
          {host.databases.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return <LeetCodeStats database={id} />;
}

function TestCaseRunnerBlock({ props }: Parameters<Renderer>[0]) {
  return <TestCaseRunner data={String(props.data || '')} />;
}

function CodeSandboxBlock({ props }: Parameters<Renderer>[0]) {
  return (
    <CodeSandbox
      lang={String(props.lang || 'javascript')}
      code={String(props.code || '')}
      stdin={String(props.stdin || '')}
    />
  );
}

function GitHubBlock({
  props,
  update,
  editor,
  blockId,
}: Parameters<Renderer>[0]) {
  const url = String(props.url || '');
  const pagePath = useContext(PagePathContext);
  const [draft, setDraft] = useState(url);
  const [editing, setEditing] = useState(!url);
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  const active = useRef(false);
  const latest = useRef({ pagePath, props });
  latest.current = { pagePath, props };
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!editing || editor.readOnly) return;
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [editing, editor]);
  useEffect(() => {
    const input = field.current;
    if (!editing || !input) return;
    // Slate listens to native beforeinput on its editable ancestor. Firefox
    // emits composition input for URL fields too; keep it inside this form.
    const stop = (event: Event) => event.stopPropagation();
    input.addEventListener('beforeinput', stop);
    return () => input.removeEventListener('beforeinput', stop);
  }, [editing]);
  const fetchCard = async (target: string) => {
    if (editor.readOnly || active.current) return;
    try {
      githubRepository(target);
    } catch (reason) {
      setError((reason as Error).message);
      return;
    }
    const version = JSON.stringify(props),
      originalPage = pagePath;
    const abort = new AbortController();
    controller.current = abort;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/workspace/github', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(15000)]),
      });
      const result = (await response.json()) as {
        card: GitHubCardData;
        warning?: string;
        error?: string;
      };
      if (!response.ok)
        throw new Error(result.error || '無法擷取 GitHub repo。');
      const spec = componentByName('GitHubCard');
      const root = editor.getEditorValue()[blockId]?.value[0] as
        | SlateElement
        | undefined;
      if (abort.signal.aborted) return;
      if (
        editor.readOnly ||
        latest.current.pagePath !== originalPage ||
        JSON.stringify(latest.current.props) !== version ||
        !spec ||
        !root ||
        root.type !== spec.element ||
        JSON.stringify(componentProps(spec, root.props ?? {})) !== version
      )
        throw new Error('筆記或卡片已變更，未套用舊擷取，請重新讀取。');
      if (
        githubRepository(result.card.url).url.toLowerCase() !==
        githubRepository(target).url.toLowerCase()
      )
        throw new Error('GitHub repo 身分未能確認。');
      update({
        ...result.card,
        avatar:
          result.card.avatar ||
          (result.card.url === url ? String(props.avatar || '') : ''),
      });
      setDraft(result.card.url);
      setEditing(false);
      setError(result.warning || '');
    } catch (reason) {
      if (!abort.signal.aborted)
        setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      active.current = false;
      if (!abort.signal.aborted) setBusy(false);
    }
  };
  return (
    <div className="cms-github">
      {url && (
        <GitHubCard
          {...props}
          controls={
            !editor.readOnly ? (
              <CardOptions
                label="GitHub 卡片排版"
                dialogLabel="GitHub 卡片排版設定"
                alignLabel="GitHub 卡片對齊"
                widthLabel="GitHub 卡片寬度"
                align={String(props.align || 'left')}
                width={String(props.width || 'compact')}
                disabled={busy}
                onChange={(patch) => update(patch)}
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void fetchCard(url)}
                >
                  {busy ? '讀取中…' : '重新讀取 GitHub'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={(event) => {
                    event.currentTarget
                      .closest<HTMLElement>('[popover]')
                      ?.hidePopover();
                    setDraft(url);
                    setEditing(true);
                  }}
                >
                  更換 repo
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    let label = url;
                    try {
                      const repo = githubRepository(url);
                      label = `${repo.owner}/${repo.repo}`;
                    } catch {
                      /* The address itself. */
                    }
                    replaceBlock(blockId, linkParagraph(url, label));
                  }}
                >
                  改成一般連結
                </button>
              </CardOptions>
            ) : undefined
          }
          avatar={
            props.avatar
              ? noteImageUrl(String(props.avatar), pagePath) || undefined
              : undefined
          }
        />
      )}
      {!editor.readOnly && editing && (
        <form
          className="cms-github-form"
          onInput={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (
              event.key === 'Enter' &&
              !event.nativeEvent.isComposing &&
              event.target === field.current
            ) {
              event.preventDefault();
              void fetchCard(draft);
            }
          }}
          onSubmit={(event) => {
            event.preventDefault();
            void fetchCard(draft);
          }}
        >
          <label>
            GitHub repo 網址
            <input
              ref={field}
              aria-label="GitHub repo 網址"
              type="url"
              placeholder="https://github.com/owner/repository"
              value={draft}
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
            />
          </label>
          <button type="submit" disabled={busy || !draft.trim()}>
            {busy ? '讀取中…' : '建立 GitHub 卡片'}
          </button>
          {url && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setEditing(false);
                setDraft(url);
                setError('');
              }}
            >
              取消更換
            </button>
          )}
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

type BookmarkData = {
  url: string;
  title: string;
  description: string;
  site: string;
  image?: string;
};

/** A link card: the server reads the page once and copies its image. */
function BookmarkBlock({ props, update, blockId }: Parameters<Renderer>[0]) {
  const url = String(props.url ?? '');
  const [draft, setDraft] = useState(url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);
  // A new card asks for its address right away (after the editor has
  // finished focusing the inserted block).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when first shown
  useEffect(() => {
    if (url) return;
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, []);
  const fetchCard = async (target: string) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/workspace/bookmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? '無法建立書籤');
      const card = payload.bookmark as BookmarkData;
      update({
        url: card.url,
        title: card.title,
        description: card.description,
        site: card.site,
        image: card.image ?? '',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  if (!url)
    return (
      <form
        className="cms-bookmark-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) void fetchCard(draft.trim());
        }}
      >
        <BookmarkIcon size={16} aria-hidden="true" />
        <input
          ref={field}
          type="url"
          aria-label="書籤網址"
          placeholder="貼上網址，按 Enter 建立書籤…"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={busy || !draft.trim()}>
          {busy ? '讀取中…' : '建立書籤'}
        </button>
        {error && (
          <span className="cms-error" role="alert">
            {error}
          </span>
        )}
      </form>
    );
  const image = props.image ? noteImageUrl(String(props.image), '') : null;
  return (
    <div className="cms-bookmark">
      <a
        className="note-bookmark"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`書籤：${String(props.title || url)}`}
      >
        <span className="note-bookmark-text">
          <strong>{String(props.title || url)}</strong>
          {props.description && <span>{String(props.description)}</span>}
          <small>{String(props.site || url)}</small>
        </span>
        {image && <img src={image} alt="" />}
      </a>
      <button
        type="button"
        className="cms-bookmark-refresh"
        aria-label="重新讀取書籤"
        title="重新讀取標題、摘要與圖片"
        disabled={busy}
        onClick={() => void fetchCard(url)}
      >
        <RefreshCw size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="cms-bookmark-unlink"
        aria-label="改成一般連結"
        title="改成一般連結"
        disabled={busy}
        onClick={() =>
          replaceBlock(
            blockId,
            linkParagraph(url, String(props.title || '') || url)
          )
        }
      >
        <Link2 size={14} aria-hidden="true" />
      </button>
      {error && (
        <span className="cms-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function parseThreadsAuthor(title: string) {
  const match = String(title || '').match(
    /^(.*)\s*\(@([^)]+)\)\s*on Threads$/i
  );
  if (match) return { author: match[1].trim(), handle: `@${match[2].trim()}` };
  return { author: title, handle: '' };
}

function ThreadsBlock({ props, update, blockId }: Parameters<Renderer>[0]) {
  const url = String(props.url ?? '');
  const [draft, setDraft] = useState(url);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (url) return;
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [url]);
  const fetchCard = async (target: string) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/workspace/bookmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: target }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? '無法建立 Threads 貼文');
      const card = payload.bookmark as BookmarkData;
      const { handle } = parseThreadsAuthor(card.title);
      update({
        url: card.url,
        description: card.description,
        author: '',
        handle,
        image: card.image ?? '',
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  if (!url)
    return (
      <form
        className="cms-bookmark-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) void fetchCard(draft.trim());
        }}
      >
        <BookmarkIcon size={16} aria-hidden="true" />
        <input
          ref={field}
          type="url"
          aria-label="Threads 貼文網址"
          placeholder="貼上 Threads 貼文網址，按 Enter 建立…"
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={busy || !draft.trim()}>
          {busy ? '讀取中…' : '建立 Threads 貼文'}
        </button>
        {error && (
          <span className="cms-error" role="alert">
            {error}
          </span>
        )}
      </form>
    );
  const image = props.image ? noteImageUrl(String(props.image), '') : null;
  return (
    <div className="cms-threads">
      <ThreadsCard
        url={url}
        description={String(props.description || '')}
        author={String(props.author || '')}
        handle={String(props.handle || '')}
        image={image || undefined}
      />
      <button
        type="button"
        className="cms-bookmark-refresh"
        aria-label="重新讀取 Threads 貼文"
        title="重新讀取"
        disabled={busy}
        onClick={() => void fetchCard(url)}
      >
        <RefreshCw size={14} aria-hidden="true" />
      </button>
      {error && (
        <span className="cms-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

const ATTACHMENT = {
  File: { accept: '', label: '檔案', icon: Paperclip },
  Pdf: { accept: '.pdf,application/pdf', label: 'PDF', icon: FileText },
  Audio: { accept: 'audio/*', label: '音訊', icon: Music },
} as const;

/** File, PDF and audio blocks: upload when empty, then show the file. */
function attachmentBlock(kind: keyof typeof ATTACHMENT): Renderer {
  return function Attachment({ props, update }) {
    const upload = useContext(FileUploadContext);
    const pagePath = useContext(PagePathContext);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const { accept, label, icon: Icon } = ATTACHMENT[kind];
    const src = String(props.src ?? '');
    const choose = async (file: File) => {
      if (!upload) return;
      setBusy(true);
      setError('');
      try {
        const saved = await upload(file);
        update(
          kind === 'File'
            ? { src: saved.url, name: saved.name, size: String(saved.size) }
            : { src: saved.url }
        );
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        setBusy(false);
      }
    };
    if (!src)
      return (
        <div className="cms-attachment-empty">
          <Icon size={16} aria-hidden="true" />
          <button
            type="button"
            disabled={busy || !upload}
            onClick={() => input.current?.click()}
          >
            {busy ? '上傳中…' : `選擇${label}`}
          </button>
          <input
            ref={input}
            type="file"
            accept={accept || undefined}
            aria-label={`上傳${label}`}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }}
          />
          {error && (
            <span className="cms-error" role="alert">
              {error}
            </span>
          )}
        </div>
      );
    const url = noteImageUrl(src, pagePath) ?? '';
    if (kind === 'Pdf')
      return (
        <PdfEmbed src={url} title={String(props.title || fileName(src))} />
      );
    if (kind === 'Audio')
      return (
        <AudioPlayer src={url} title={String(props.title || fileName(src))} />
      );
    return (
      <FileCard
        src={url}
        name={String(props.name || fileName(src))}
        size={String(props.size ?? '')}
      />
    );
  };
}

/** Open savings goals from the ledger of the note's workspace. */
function GoalsBlock() {
  const pagePath = useContext(PagePathContext);
  const [goals, setGoals] = useState<Goal[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!pagePath) return;
    let live = true;
    fetch(
      `/api/workspace/finance/goals?${new URLSearchParams({ path: pagePath })}`,
      { cache: 'no-store' }
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '目標暫時無法讀取');
        if (live) setGoals(data.goals);
      })
      .catch((reason) => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [pagePath]);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return (
    <div className="finance-view" role="group" aria-label="儲蓄目標">
      <p className="fin-muted">儲蓄目標（私人）</p>
      {error ? (
        <p className="cms-error">{error}</p>
      ) : (
        goals &&
        (hasOpenGoals(goals, today) ? (
          <GoalList goals={goals} today={today} />
        ) : (
          <p className="fin-muted">沒有進行中的目標。</p>
        ))
      )}
    </div>
  );
}

/**
 * `YYYY-MM` from a block setting, else this month: a template page shows
 * its own `{month}` placeholder as the current month.
 */
function blockMonth(value: unknown) {
  const given = String(value ?? '');
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(given)) return given;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** A month's budgets from the ledger of the note's workspace. */
function BudgetBlock({ props }: Parameters<Renderer>[0]) {
  const pagePath = useContext(PagePathContext);
  const [report, setReport] = useState<BudgetReport>();
  const [error, setError] = useState('');
  const month = blockMonth(props.month);
  const currency = String(props.currency || 'TWD');
  useEffect(() => {
    if (!pagePath) return;
    let live = true;
    fetch(
      `/api/workspace/finance/budgets?${new URLSearchParams({ path: pagePath, month, currency })}`,
      { cache: 'no-store' }
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '預算暫時無法讀取');
        if (live) setReport(data);
      })
      .catch((reason) => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [pagePath, month, currency]);
  return (
    <div className="finance-view">
      <p className="fin-muted">
        預算 · {month} · {currency}（私人）
      </p>
      {error ? (
        <p className="cms-error">{error}</p>
      ) : (
        report && <FinanceBudget report={report} />
      )}
    </div>
  );
}

/** Net worth over N months up to `month`, from the workspace ledger. */
function NetWorthBlock({ props }: Parameters<Renderer>[0]) {
  const pagePath = useContext(PagePathContext);
  const [report, setReport] = useState<FinanceReport>();
  const [error, setError] = useState('');
  const months = Math.min(Math.max(Number(props.months) || 12, 1), 120);
  const currency = String(props.currency || 'TWD');
  const month = blockMonth(props.month);
  useEffect(() => {
    if (!pagePath) return;
    const [year, index] = month.split('-').map(Number);
    const at = (back: number) => {
      const day = new Date(year, index - 1 - back, 1);
      return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}`;
    };
    let live = true;
    fetch(
      `/api/workspace/finance/reports?${new URLSearchParams({ path: pagePath, from: at(months - 1), to: at(0), currency })}`,
      { cache: 'no-store' }
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || '淨資產暫時無法讀取');
        if (live) setReport(data);
      })
      .catch((reason) => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [pagePath, months, currency, month]);
  return (
    <div className="finance-view">
      <p className="fin-muted">
        淨資產 · 到 {month} 的 {months} 個月 · {currency}（私人）
      </p>
      {error ? (
        <p className="cms-error">{error}</p>
      ) : (
        report && <NetWorthChart report={report} />
      )}
    </div>
  );
}

/** JSON from the finance API through the note's own path. */
function useNoteFinance<T>(route: string, params: Record<string, string>) {
  const pagePath = useContext(PagePathContext);
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const key = JSON.stringify(params);
  // biome-ignore lint/correctness/useExhaustiveDependencies: params by value
  useEffect(() => {
    if (!pagePath) return;
    let live = true;
    fetch(
      `/api/workspace/finance${route}?${new URLSearchParams({ path: pagePath, ...params })}`,
      { cache: 'no-store' }
    )
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || '理財資料暫時無法讀取');
        if (live) setData(body);
      })
      .catch((reason) => live && setError(reason.message));
    return () => {
      live = false;
    };
  }, [pagePath, route, key]);
  return { data, error };
}
const blockMoney = (minor: number, currency: string) =>
  new Intl.NumberFormat('zh-TW', {
    style: 'currency',
    currencyDisplay: 'code',
    currency,
  }).format(minor / 10 ** (CURRENCIES[currency] ?? 2));

/** Every account's balance in the note's workspace. */
function AccountsBlock() {
  const { data, error } = useNoteFinance<{
    accounts: {
      id: string;
      name: string;
      currency: string;
      balance: number;
      invested?: number;
      archived: number;
      type: string;
      creditLimit?: number;
    }[];
    baseCurrency: string;
    total: { net: number; missing: string[] };
  }>('/overview', {});
  return (
    <div className="finance-view">
      <p className="fin-muted">帳戶餘額（私人）</p>
      {error ? (
        <p className="cms-error">{error}</p>
      ) : (
        data && (
          <ul className="fin-block-list" aria-label="帳戶餘額">
            {data.accounts
              .filter((item) => !item.archived)
              .map((item) => (
                <li key={item.id}>
                  <span>
                    {item.name}
                    <CreditNote account={item} />
                  </span>
                  <span>
                    {blockMoney(
                      item.balance + (item.invested ?? 0),
                      item.currency
                    )}
                  </span>
                </li>
              ))}
            <li className="fin-block-total">
              <span>淨資產（{data.baseCurrency}）</span>
              <span>{blockMoney(data.total.net, data.baseCurrency)}</span>
            </li>
          </ul>
        )
      )}
    </div>
  );
}

/** Available credit under a card's name in the accounts block. */
function CreditNote({
  account,
}: {
  account: Parameters<typeof creditUsage>[0] & { currency: string };
}) {
  const usage = creditUsage(account);
  if (!usage) return null;
  return (
    <small className="fin-block-note">
      可用 {blockMoney(usage.available, account.currency)} / 額度{' '}
      {blockMoney(usage.limit, account.currency)} · 已用 {usage.percent}%
    </small>
  );
}

/** Bills overdue or due within N days. */
function UpcomingBlock({ props }: Parameters<Renderer>[0]) {
  const days = String(Math.min(Math.max(Number(props.days) || 14, 1), 366));
  const { data, error } = useNoteFinance<{
    upcoming: {
      scheduleId: string;
      date: string;
      status: string;
      kind: string;
      payee: string;
      category: string;
      amount: number;
      currency: string;
    }[];
  }>('/schedules', { days });
  return (
    <div className="finance-view">
      <p className="fin-muted">即將到期的帳單 · {days} 天內（私人）</p>
      {error ? (
        <p className="cms-error">{error}</p>
      ) : data && !data.upcoming.length ? (
        <p className="fin-muted">沒有到期的帳單。</p>
      ) : (
        data && (
          <ul className="fin-block-list" aria-label="即將到期的帳單">
            {data.upcoming.map((item) => (
              <li key={`${item.scheduleId}-${item.date}`}>
                <span className={item.status === 'overdue' ? 'fin-out' : ''}>
                  {item.date} {item.payee || item.category}
                  {item.status === 'overdue' ? '（逾期）' : ''}
                </span>
                <span>
                  {blockMoney(
                    item.kind === 'expense' ? -item.amount : item.amount,
                    item.currency
                  )}
                </span>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}

/** A provider embed: asks for the address, then shows the click-to-load frame. */
function EmbedBlock({ props, update }: Parameters<Renderer>[0]) {
  const url = String(props.url ?? '');
  const [draft, setDraft] = useState(url);
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when first shown
  useEffect(() => {
    if (url) return;
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, []);
  if (!url || !embedFor(url))
    return (
      <form
        className="cms-bookmark-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!embedFor(draft.trim()))
            return setError(`這個網址不能嵌入。支援：${EMBED_PROVIDERS}`);
          setError('');
          update({ url: draft.trim() });
        }}
      >
        <Clapperboard size={16} aria-hidden="true" />
        <input
          ref={field}
          type="url"
          aria-label="嵌入網址"
          placeholder="貼上 YouTube、Vimeo、CodePen、Figma… 網址"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" disabled={!draft.trim()}>
          嵌入
        </button>
        {(error || (url && !embedFor(url))) && (
          <span className="cms-error" role="alert">
            {error || `這個網址不能嵌入。支援：${EMBED_PROVIDERS}`}
          </span>
        )}
      </form>
    );
  return (
    <div className="cms-embed">
      <Embed url={url} title={String(props.title ?? '')} />
      <button
        type="button"
        className="cms-bookmark-refresh"
        aria-label="更換嵌入網址"
        onClick={() => {
          setDraft(url);
          update({ url: '' });
        }}
      >
        <Pencil size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

const DIAGRAM_FIELDS = [
  ['src', '互動版 HTML（相對於本頁）'],
  ['image', '預覽圖（淺色）'],
  ['darkImage', '預覽圖（深色，選填）'],
  ['alt', '替代文字'],
  ['caption', '圖說（選填）'],
] as const;
/** Preview size and alignment for a diagram, like the image block's. */
function DiagramLayoutOptions({
  width,
  align,
  onChange,
}: {
  width?: number;
  align: string;
  onChange: (patch: { width?: string; align?: string }) => void;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const current = width ?? 100;
  return (
    <>
      <button
        type="button"
        className="cms-bookmark-refresh"
        aria-label="互動圖預覽大小"
        title="互動圖預覽大小"
        popoverTarget={id}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (!panel.current) return;
          const top = Math.max(12, Math.min(box.bottom + 6, innerHeight - 300));
          panel.current.style.left = `${Math.max(12, Math.min(box.right - 230, innerWidth - 242))}px`;
          panel.current.style.top = `${top}px`;
          panel.current.style.maxHeight = `${innerHeight - top - 12}px`;
        }}
      >
        <Settings2 size={14} aria-hidden="true" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="互動圖預覽大小設定"
        className="cms-card-options-panel cms-x-post-layout-panel cms-workspace-surface cms-diagram-layout-panel"
        onKeyDown={(event) => event.stopPropagation()}
      >
        <strong>預覽大小</strong>
        <div
          className="cms-image-size-presets"
          role="group"
          aria-label="常用互動圖寬度"
        >
          {[25, 50, 75, 100].map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={current === value}
              onClick={() =>
                onChange({ width: value === 100 ? '' : String(value) })
              }
            >
              {value}%
            </button>
          ))}
        </div>
        <label>
          寬度 {current}%
          <input
            type="range"
            aria-label="互動圖寬度百分比"
            min={10}
            max={100}
            step={5}
            value={current}
            onChange={(event) => {
              const value = Number(event.target.value);
              onChange({ width: value === 100 ? '' : String(value) });
            }}
          />
        </label>
        <span>對齊</span>
        <div
          className="cms-card-align cms-x-post-align"
          role="group"
          aria-label="互動圖對齊"
        >
          {(['left', 'center', 'right'] as const).map((value, i) => (
            <button
              key={value}
              type="button"
              disabled={width === undefined}
              aria-pressed={align === value}
              onClick={() =>
                onChange({ align: value === 'center' ? '' : value })
              }
            >
              {['靠左', '置中', '靠右'][i]}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function DiagramBlock({ props, update }: Parameters<Renderer>[0]) {
  const pagePath = useContext(PagePathContext);
  const value = (key: string) => String(props[key] ?? '');
  const [editing, setEditing] = useState(!value('src') || !value('image'));
  const [draft, setDraft] = useState(() =>
    Object.fromEntries(DIAGRAM_FIELDS.map(([key]) => [key, value(key)]))
  );
  const resolve = (reference: string) =>
    reference ? (noteImageUrl(reference, pagePath) ?? reference) : '';
  if (editing)
    return (
      <form
        className="cms-diagram-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.src.trim() || !draft.image.trim()) return;
          update(
            Object.fromEntries(
              Object.entries(draft).map(([key, text]) => [key, text.trim()])
            )
          );
          setEditing(false);
        }}
      >
        <Network size={16} aria-hidden="true" />
        {DIAGRAM_FIELDS.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input
              aria-label={label}
              value={draft[key]}
              required={key === 'src' || key === 'image'}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  [key]: event.target.value,
                }))
              }
            />
          </label>
        ))}
        <button type="submit">完成</button>
      </form>
    );
  const href = resolve(value('src'));
  return (
    <div
      className="cms-diagram"
      onClickCapture={(event) => {
        const link = (event.target as Element).closest('a[data-diagram]');
        if (!link || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        event.stopPropagation();
        openFrameViewer(href, value('alt'), link as HTMLElement, {
          backCloses: false,
        });
      }}
    >
      <Diagram
        src={href}
        image={resolve(value('image'))}
        darkImage={resolve(value('darkImage')) || undefined}
        alt={value('alt')}
        caption={value('caption') || undefined}
        width={value('width') || undefined}
        align={value('align') || undefined}
      />
      <div className="cms-diagram-tools">
        <DiagramLayoutOptions
          width={diagramWidth(value('width'))}
          align={value('align') || 'center'}
          onChange={(patch) => update(patch)}
        />
        <button
          type="button"
          className="cms-bookmark-refresh"
          aria-label="編輯互動圖"
          onClick={() => {
            setDraft(
              Object.fromEntries(
                DIAGRAM_FIELDS.map(([key]) => [key, value(key)])
              )
            );
            setEditing(true);
          }}
        >
          <Pencil size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/** Editor renderers and icons for registry components. */
const EDITORS: Record<string, { render: Renderer; icon: ReactNode }> = {
  GitHubCard: {
    render: GitHubBlock,
    icon: <BookMarked size={18} aria-hidden="true" />,
  },
  Diagram: {
    render: DiagramBlock,
    icon: <Network size={18} aria-hidden="true" />,
  },
  ArchifyDiagram: {
    render: ({ props, update }) => (
      <ArchifyDiagramBlock props={props} update={update} />
    ),
    icon: <Network size={18} aria-hidden="true" />,
  },
  Embed: {
    render: EmbedBlock,
    icon: <Clapperboard size={18} aria-hidden="true" />,
  },
  FinanceAccounts: {
    render: AccountsBlock,
    icon: <Wallet size={18} aria-hidden="true" />,
  },
  FinanceUpcoming: {
    render: UpcomingBlock,
    icon: <CalendarClock size={18} aria-hidden="true" />,
  },
  FinanceNetWorth: {
    render: NetWorthBlock,
    icon: <TrendingUp size={18} aria-hidden="true" />,
  },
  FinanceBudget: {
    render: BudgetBlock,
    icon: <PiggyBank size={18} aria-hidden="true" />,
  },
  FinanceGoals: {
    render: GoalsBlock,
    icon: <Target size={18} aria-hidden="true" />,
  },
  StockChart: {
    render: StockChartBlock,
    icon: <ChartLine size={18} aria-hidden="true" />,
  },
  LinkButtons: {
    render: LinkButtonsBlock,
    icon: <BookmarkIcon size={18} aria-hidden="true" />,
  },
  File: {
    render: attachmentBlock('File'),
    icon: <Paperclip size={18} aria-hidden="true" />,
  },
  Pdf: {
    render: attachmentBlock('Pdf'),
    icon: <FileText size={18} aria-hidden="true" />,
  },
  Audio: {
    render: attachmentBlock('Audio'),
    icon: <Music size={18} aria-hidden="true" />,
  },
  Bookmark: {
    render: BookmarkBlock,
    icon: <BookmarkIcon size={18} aria-hidden="true" />,
  },
  ThreadsCard: {
    render: ThreadsBlock,
    icon: <BookmarkIcon size={18} aria-hidden="true" />,
  },
  DatabaseView: {
    render: LinkedDatabase,
    icon: <Table2 size={18} aria-hidden="true" />,
  },
  LeetCodeStats: {
    render: LeetCodeStatsBlock,
    icon: <Activity size={18} aria-hidden="true" />,
  },
  TestCaseRunner: {
    render: TestCaseRunnerBlock,
    icon: <CheckSquare size={18} aria-hidden="true" />,
  },
  CodeSandbox: {
    render: CodeSandboxBlock,
    icon: <Play size={18} aria-hidden="true" />,
  },
  TableOfContents: {
    render: TocBlock,
    icon: <ListTree size={18} aria-hidden="true" />,
  },
};

export const componentIcon = (spec: ComponentSpec) => EDITORS[spec.name]?.icon;

function componentPlugin(spec: ComponentSpec) {
  const view = EDITORS[spec.name];
  function Block({
    attributes,
    element,
    children,
    blockId,
  }: PluginElementRenderProps) {
    const editor = useYooptaEditor();
    const props = componentProps(spec, element.props ?? {});
    const update = (next: Partial<ComponentProps>) =>
      editor.updateElement({
        blockId,
        type: element.type,
        props: { ...element.props, ...next },
      });
    return (
      <div
        {...attributes}
        className="cms-component-block"
        data-knowledge={spec.element}
      >
        <div contentEditable={false}>
          {view?.render({ props, update, editor, blockId })}
        </div>
        {children}
      </div>
    );
  }
  const defaults = Object.fromEntries(
    Object.entries(spec.props).map(([name, prop]) => [
      name,
      prop.type === 'boolean' ? false : (prop.default ?? ''),
    ])
  );
  return new YooptaPlugin<Record<string, SlateElement>>({
    type: spec.block,
    elements: {
      [spec.element]: {
        asRoot: true,
        render: Block,
        props: { nodeType: 'void', ...defaults },
      },
    },
    options: {
      display: {
        title: spec.slash.title,
        description: spec.slash.description,
        icon: view?.icon,
      },
    },
  });
}

export const COMPONENT_PLUGINS = COMPONENTS.map(componentPlugin);
