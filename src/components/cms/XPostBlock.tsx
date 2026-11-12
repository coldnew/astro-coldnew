import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { ImageDown, Languages, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { XPostCard } from '../XPostCard';
import { XPostGrid } from '../XPostGrid';
import type { XPostLayout } from '../x-post-layout';
import { CardOptions } from './CardOptions';
import { xPostMediaUrls } from './page-context';
import { aiRequest } from './ServerSettings';
import { replaceGridCard } from './x-post-grid-model';
import {
  setXPostLayout,
  setXPostMedia,
  setXPostTranslation,
  type XPostSnapshot,
} from './x-post-model';

function EditableCard({
  source,
  post,
  onUpdate,
  onPair,
}: {
  source: string;
  post: XPostSnapshot;
  onUpdate: (source: string) => void;
  onPair?: () => void;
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
              width={post.width}
              onChange={update}
            >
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
        <p>請從 AI 助手匯入 X／Twitter 貼文。</p>
      )}
    </>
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
