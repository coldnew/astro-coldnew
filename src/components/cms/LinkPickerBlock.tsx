import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { GitHubCardData } from '../../lib/github-card';
import {
  componentByName,
  componentProps,
  writeComponent,
} from './component-registry';
import {
  LINK_CARD_LABEL,
  linkAddress,
  linkKind,
  linkParagraph,
  replaceBlock,
} from './link-model';
import { aiRequest } from './ServerSettings';
import { xPostCardSource } from './x-post-card-source';
import type { XPostSnapshot } from './x-post-model';

type BookmarkData = {
  url: string;
  title: string;
  description: string;
  site: string;
  image?: string;
};

async function postJson<T>(route: string, body: unknown, signal: AbortSignal) {
  const response = await fetch(route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || '無法讀取這個網址');
  return payload as T;
}

/** The finished card for an address, as MDX. */
async function cardSource(
  url: string,
  translate: boolean,
  signal: AbortSignal,
  summarize = false
): Promise<{ source: string; warning?: string }> {
  const kind = linkKind(url);
  if (kind === 'x') {
    const result = await aiRequest<{
      post: XPostSnapshot;
      summary?: string;
      summaryError?: string;
      translationError?: string;
    }>('ai/twitter', { url, summarize, translate }, signal);
    return {
      source: xPostCardSource(result.post, result.summary),
      warning: result.summaryError || result.translationError,
    };
  }
  if (kind === 'github') {
    const result = await postJson<{ card: GitHubCardData; warning?: string }>(
      '/api/workspace/github',
      { url },
      signal
    );
    const spec = componentByName('GitHubCard');
    if (!spec) throw new Error('GitHub 卡片無法使用');
    return {
      source: writeComponent(
        spec,
        componentProps(spec, result.card as Record<string, unknown>)
      ),
      warning: result.warning,
    };
  }
  if (kind === 'threads') {
    const result = await postJson<{ bookmark: BookmarkData }>(
      '/api/workspace/bookmark',
      { url },
      signal
    );
    const spec = componentByName('ThreadsCard');
    if (!spec) throw new Error('Threads 貼文卡片無法使用');
    const card = result.bookmark;
    const title = card.title || '';
    const match = title.match(/^(.*)\\s*\\(@([^)]+)\\)\\s*on Threads$/i);
    const handle = match ? `@${match[2].trim()}` : '';
    return {
      source: writeComponent(
        spec,
        componentProps(spec, {
          url: card.url,
          description: card.description,
          author: '',
          handle,
          image: card.image ?? '',
        })
      ),
    };
  }
  const result = await postJson<{ bookmark: BookmarkData }>(
    '/api/workspace/bookmark',
    { url },
    signal
  );
  const spec = componentByName('Bookmark');
  if (!spec) throw new Error('書籤卡片無法使用');
  const card = result.bookmark;
  return {
    source: writeComponent(
      spec,
      componentProps(spec, {
        url: card.url,
        title: card.title,
        description: card.description,
        site: card.site,
        image: card.image ?? '',
      })
    ),
  };
}

/**
 * `/連結`: paste an address, then keep it as a link in the text or make it
 * a card (an X post, a GitHub repository, or a bookmark for any page).
 * The block itself is never saved; it becomes what was chosen.
 */
function LinkPicker({
  attributes,
  children,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const [draft, setDraft] = useState('');
  const [translate, setTranslate] = useState(true);
  const [state, setState] = useState({ busy: false, message: '' });
  const field = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (editor.readOnly) return;
    const timer = window.setTimeout(() => field.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [editor]);
  const url = linkAddress(draft);
  const kind = url ? linkKind(url) : undefined;
  const asLink = () => {
    if (!url) {
      setState({ busy: false, message: '請貼上 http(s) 網址' });
      return;
    }
    replaceBlock(blockId, linkParagraph(url));
  };
  const asCard = async (summarize = false) => {
    if (!url) {
      setState({ busy: false, message: '請貼上 http(s) 網址' });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setState({ busy: true, message: '讀取中…' });
    try {
      const { source } = await cardSource(
        url,
        translate,
        abort.signal,
        summarize
      );
      if (!abort.signal.aborted) replaceBlock(blockId, source);
    } catch (error) {
      if (!abort.signal.aborted)
        setState({
          busy: false,
          message: error instanceof Error ? error.message : String(error),
        });
    }
  };
  return (
    <div {...attributes} data-knowledge="link-picker">
      <form
        contentEditable={false}
        className="cms-link-picker"
        onSubmit={(event) => {
          event.preventDefault();
          asLink();
        }}
      >
        <fieldset disabled={state.busy || editor.readOnly}>
          <Link2 size={16} aria-hidden="true" />
          <input
            ref={field}
            type="url"
            aria-label="連結網址"
            placeholder="貼上網址：X 貼文、GitHub repo 或任何網頁…"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setState({ busy: false, message: '' });
            }}
            onKeyDown={(event) => event.stopPropagation()}
            onPaste={(event) => event.stopPropagation()}
          />
          <button type="submit" disabled={!url}>
            連結
          </button>
          <button type="button" disabled={!url} onClick={() => void asCard()}>
            {state.busy ? '讀取中…' : kind ? LINK_CARD_LABEL[kind] : '卡片'}
          </button>
          {kind === 'x' && (
            <button
              type="button"
              disabled={!url}
              onClick={() => void asCard(true)}
            >
              ✦ 轉為卡片並整理
            </button>
          )}
          {kind === 'x' && (
            <label>
              <input
                type="checkbox"
                checked={translate}
                onChange={(event) => setTranslate(event.target.checked)}
              />
              翻譯成繁體中文
            </label>
          )}
        </fieldset>
        {state.message && (
          <small role={state.busy ? 'status' : 'alert'}>{state.message}</small>
        )}
      </form>
      {children}
    </div>
  );
}

export const KnowledgeLinkPicker = new YooptaPlugin<{
  'link-picker': SlateElement;
}>({
  type: 'LinkPicker',
  elements: {
    'link-picker': {
      render: LinkPicker,
      asRoot: true,
      props: { nodeType: 'void' },
    },
  },
  options: {
    display: { title: '連結', icon: <Link2 size={18} /> },
  },
});
