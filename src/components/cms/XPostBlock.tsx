import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { ImageDown, MessageSquare, Settings2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { XPostCard } from '../XPostCard';
import { XPostGrid } from '../XPostGrid';
import type { XPostLayout } from '../x-post-layout';
import { xPostMediaUrls } from './page-context';
import { aiRequest } from './ServerSettings';
import { replaceGridCard } from './x-post-grid-model';
import {
  setXPostLayout,
  setXPostMedia,
  type XPostSnapshot,
} from './x-post-model';

function EditableCard({
  source,
  post,
  menuKey,
  onUpdate,
  onPair,
}: {
  source: string;
  post: XPostSnapshot;
  menuKey: string;
  onUpdate: (source: string) => void;
  onPair?: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const menuId = `x-post-layout-${menuKey}`;
  const update = (patch: XPostLayout) =>
    onUpdate(setXPostLayout(source, patch).source);
  const [media, setMedia] = useState<{ busy: boolean; message: string }>({
    busy: false,
    message: '',
  });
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
            <>
              <button
                type="button"
                className="cms-x-post-layout-button"
                aria-label="貼文卡片排版"
                title="貼文卡片排版"
                popoverTarget={menuId}
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  if (panel.current) {
                    panel.current.style.left = `${Math.max(12, Math.min(box.right - 230, window.innerWidth - 242))}px`;
                    const top = Math.max(
                      12,
                      Math.min(box.bottom + 6, window.innerHeight - 340)
                    );
                    panel.current.style.top = `${top}px`;
                    panel.current.style.maxHeight = `${window.innerHeight - top - 12}px`;
                  }
                }}
              >
                <Settings2 size={14} />
              </button>
              <div
                ref={panel}
                id={menuId}
                popover="auto"
                role="dialog"
                aria-label="貼文卡片排版設定"
                className="cms-x-post-layout-panel cms-workspace-surface"
              >
                <strong>卡片排版</strong>
                <span>對齊</span>
                <div
                  className="cms-x-post-align"
                  role="group"
                  aria-label="卡片對齊"
                >
                  {(
                    [
                      ['left', '靠左'],
                      ['center', '置中'],
                      ['right', '靠右'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={(post.align || 'left') === value}
                      onClick={() => update({ align: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label>
                  卡片寬度
                  <select
                    aria-label="卡片寬度"
                    value={post.width || 'compact'}
                    onChange={(event) =>
                      update({
                        width: event.target.value as XPostLayout['width'],
                      })
                    }
                  >
                    <option value="compact">精簡（440px）</option>
                    <option value="wide">寬版（640px）</option>
                    <option value="full">填滿欄寬</option>
                  </select>
                </label>
                <button
                  type="button"
                  disabled={media.busy}
                  onClick={() => void refetchMedia()}
                >
                  <ImageDown size={14} aria-hidden="true" /> 重新擷取圖片與影片
                </button>
                {media.message && <small role="status">{media.message}</small>}
                {onPair && (
                  <>
                    <button type="button" onClick={onPair}>
                      與下一張貼文並排
                    </button>
                    <small>只合併緊鄰的卡片，請先將兩張卡片移到一起。</small>
                  </>
                )}
              </div>
            </>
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
      menuKey={`${blockId}-${index}`}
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
