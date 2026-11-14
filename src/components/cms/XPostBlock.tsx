import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { ImageDown, Languages, Link2, MessageSquare } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { XPostCard } from '../XPostCard';
import { XPostGrid } from '../XPostGrid';
import { type XPostLayout, xPostWidth } from '../x-post-layout';
import { CardOptions } from './CardOptions';
import { linkParagraph, replaceBlock } from './link-model';
import { xPostMediaUrls } from './page-context';
import { aiRequest } from './ServerSettings';
import { replaceGridCard } from './x-post-grid-model';
import {
  normalizeXPostUrl,
  setXPostLayout,
  setXPostMedia,
  setXPostTranslation,
  writeXPostCard,
  type XPostSnapshot,
} from './x-post-model';

function EditableCard({
  source,
  post,
  onUpdate,
  onPair,
  onUnlink,
}: {
  source: string;
  post: XPostSnapshot;
  onUpdate: (source: string) => void;
  onPair?: () => void;
  /** Turns the card back into a plain link to the post. */
  onUnlink?: () => void;
}) {
  const update = (patch: XPostLayout) =>
    onUpdate(setXPostLayout(source, patch).source);
  const [media, setMedia] = useState<{ busy: boolean; message: string }>({
    busy: false,
    message: '',
  });
  const [translating, setTranslating] = useState<{
    busy: boolean;
    message: string;
  }>({ busy: false, message: '' });
  /** Asks AI for a Traditional Chinese reading; the original stays as is. */
  const translate = async () => {
    setTranslating({ busy: true, message: '翻譯中…' });
    try {
      const result = await aiRequest<{
        post: XPostSnapshot;
        translationError?: string;
      }>('ai/twitter', {
        url: post.sourceUrl,
        summarize: false,
        translate: true,
      });
      if (result.translationError) {
        setTranslating({ busy: false, message: result.translationError });
        return;
      }
      if (!result.post.translation) {
        setTranslating({
          busy: false,
          message: '這則貼文已是繁體中文，不需要翻譯。',
        });
        return;
      }
      onUpdate(
        setXPostTranslation(source, {
          lang: result.post.lang,
          translation: result.post.translation,
        }).source
      );
      setTranslating({ busy: false, message: '已加入繁體中文翻譯' });
    } catch (error) {
      setTranslating({
        busy: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };
  /** Re-reads the post from X and attaches its photos and video to this card. */
  const refetchMedia = async () => {
    setMedia({ busy: true, message: '擷取中…' });
    try {
      const result = await aiRequest<{ post: XPostSnapshot }>('ai/twitter', {
        url: post.sourceUrl,
        summarize: false,
      });
      const count = result.post.photos?.length ?? 0;
      if (!count && !result.post.video) {
        setMedia({ busy: false, message: '這則貼文沒有圖片或影片。' });
        return;
      }
      onUpdate(setXPostMedia(source, result.post).source);
      setMedia({
        busy: false,
        message: [
          count ? `${count} 張圖片` : '',
          result.post.video
            ? result.post.video.startsWith('/blog/')
              ? '影片'
              : '影片（檔案過大，連到 X）'
            : '',
        ]
          .filter(Boolean)
          .join('、')
          .replace(/^/, '已加入 '),
      });
    } catch (error) {
      setMedia({
        busy: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };
  return (
    <>
      {post ? (
        <XPostCard
          {...post}
          {...xPostMediaUrls(post)}
          controls={
            <CardOptions
              label="貼文卡片排版"
              dialogLabel="貼文卡片排版設定"
              align={post.align}
              width={xPostWidth(
                post.width,
                Boolean(post.photos?.length && post.video)
              )}
              onChange={update}
            >
              {Boolean(post.photos?.length && post.video) && (
                <small>圖片與影片在寬版並排；精簡或窄螢幕改為上下排列。</small>
              )}
              <button
                type="button"
                disabled={media.busy}
                onClick={() => void refetchMedia()}
              >
                <ImageDown size={14} aria-hidden="true" /> 重新擷取圖片與影片
              </button>
              {media.message && <small role="status">{media.message}</small>}
              <button
                type="button"
                disabled={translating.busy}
                onClick={() => void translate()}
              >
                <Languages size={14} aria-hidden="true" />{' '}
                {post.translation ? '重新翻譯' : '翻譯成繁體中文'}
              </button>
              {post.translation && (
                <button
                  type="button"
                  disabled={translating.busy}
                  onClick={() => {
                    onUpdate(
                      setXPostTranslation(source, { translation: undefined })
                        .source
                    );
                    setTranslating({ busy: false, message: '已移除翻譯' });
                  }}
                >
                  移除翻譯
                </button>
              )}
              {translating.message && (
                <small role="status">{translating.message}</small>
              )}
              {onUnlink && (
                <button type="button" onClick={onUnlink}>
                  <Link2 size={14} aria-hidden="true" /> 改成一般連結
                </button>
              )}
              {onPair && (
                <>
                  <button type="button" onClick={onPair}>
                    與下一張貼文並排
                  </button>
                  <small>只合併緊鄰的卡片，請先將兩張卡片移到一起。</small>
                </>
              )}
            </CardOptions>
          }
        />
      ) : (
        <EmptyXPost onUpdate={onUpdate} />
      )}
    </>
  );
}
/** A new card from `/X 貼文`: paste the post's address, as with GitHub. */
function EmptyXPost({ onUpdate }: { onUpdate: (source: string) => void }) {
  const editor = useYooptaEditor();
  const [url, setUrl] = useState('');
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
  const fetchPost = async () => {
    try {
      normalizeXPostUrl(url);
    } catch (error) {
      setState({ busy: false, message: (error as Error).message });
      return;
    }
    const abort = new AbortController();
    controller.current = abort;
    setState({ busy: true, message: '擷取貼文中…' });
    try {
      const result = await aiRequest<{
        post: XPostSnapshot;
        translationError?: string;
      }>('ai/twitter', { url, summarize: false, translate }, abort.signal);
      if (abort.signal.aborted) return;
      onUpdate(writeXPostCard(result.post));
      if (result.translationError)
        setState({ busy: false, message: result.translationError });
    } catch (error) {
      if (!abort.signal.aborted)
        setState({
          busy: false,
          message: error instanceof Error ? error.message : String(error),
        });
    }
  };
  return (
    <form
      className="cms-x-post-empty"
      onSubmit={(event) => {
        event.preventDefault();
        void fetchPost();
      }}
    >
      <fieldset disabled={state.busy || editor.readOnly}>
        <input
          ref={field}
          type="url"
          required
          aria-label="X／Twitter 貼文網址"
          placeholder="貼上 X／Twitter 貼文網址：https://x.com/user/status/…"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onKeyDown={(event) => event.stopPropagation()}
          onPaste={(event) => event.stopPropagation()}
        />
        <label>
          <input
            type="checkbox"
            checked={translate}
            onChange={(event) => setTranslate(event.target.checked)}
          />
          翻譯成繁體中文
        </label>
        <button type="submit">{state.busy ? '擷取中…' : '建立卡片'}</button>
      </fieldset>
      {state.message && (
        <small role={state.busy ? 'status' : 'alert'}>{state.message}</small>
      )}
    </form>
  );
}
function XPostBlock({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const grouped = element.type === 'x-post-grid';
  const cards = grouped
    ? element.props?.cards
    : [{ source: element.props?.source, post: element.props?.post }];
  const action = (action: string) =>
    document.dispatchEvent(
      new CustomEvent('cms:x-post-layout', { detail: { blockId, action } })
    );
  const rendered = (cards || []).map((card: any, index: number) => (
    <EditableCard
      key={`${card.post?.sourceUrl}-${index === 0 ? 'first' : 'second'}`}
      {...card}
      onPair={grouped ? undefined : () => action('pair')}
      onUnlink={
        grouped || !card.post
          ? undefined
          : () => replaceBlock(blockId, linkParagraph(card.post.sourceUrl))
      }
      onUpdate={(source) => {
        if (editor.readOnly) return;
        const next = grouped
          ? replaceGridCard(String(element.props?.source), index, source)
          : setXPostLayout(source, {});
        editor.updateElement({
          blockId,
          type: element.type,
          props: { ...element.props, ...next },
        });
      }}
    />
  ));
  return (
    <div
      {...attributes}
      data-knowledge={grouped ? 'x-post-grid' : 'x-post'}
      className="cms-x-post-block"
    >
      <div contentEditable={false}>
        {grouped ? (
          <>
            <div className="cms-x-post-grid-toolbar">
              <span>兩張貼文並排 · 窄螢幕自動換行</span>
              <button type="button" onClick={() => action('split')}>
                拆成獨立卡片
              </button>
            </div>
            <XPostGrid>{rendered}</XPostGrid>
          </>
        ) : (
          rendered
        )}
      </div>
      {children}
    </div>
  );
}
export const KnowledgeXPostGrid = new YooptaPlugin<{
  'x-post-grid': SlateElement;
}>({
  type: 'XPostGrid',
  elements: {
    'x-post-grid': {
      render: XPostBlock,
      asRoot: true,
      props: { nodeType: 'void', source: '' },
    },
  },
  options: {
    display: { title: '兩張貼文並排', icon: <MessageSquare size={18} /> },
  },
});
export const KnowledgeXPost = new YooptaPlugin<{ 'x-post': SlateElement }>({
  type: 'XPostCard',
  elements: {
    'x-post': {
      render: XPostBlock,
      asRoot: true,
      props: { nodeType: 'void', source: '' },
    },
  },
  options: {
    display: { title: 'X／Twitter 貼文', icon: <MessageSquare size={18} /> },
  },
});
