import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { MessageSquare, Settings2 } from 'lucide-react';
import { useRef } from 'react';
import { XPostCard } from '../XPostCard';
import type { XPostLayout } from '../x-post-layout';
import { noteImageUrl } from './page-context';
import { setXPostLayout, type XPostSnapshot } from './x-post-model';

function XPostBlock({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const panel = useRef<HTMLDivElement>(null);
  const menuId = `x-post-layout-${blockId}-${element.id}`;
  const update = (patch: XPostLayout) => {
    if (editor.readOnly) return;
    const next = setXPostLayout(String(element.props?.source || ''), patch);
    editor.updateElement({
      blockId,
      type: element.type,
      props: { ...element.props, ...next },
    });
  };
  const post = element.props?.post as XPostSnapshot | undefined;
  return (
    <div {...attributes} data-knowledge="x-post" className="cms-x-post-block">
      <div contentEditable={false}>
        {post ? (
          <XPostCard
            {...post}
            avatar={noteImageUrl(post.avatar || '', '') || undefined}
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
                      panel.current.style.top = `${Math.max(12, Math.min(box.bottom + 6, window.innerHeight - 230))}px`;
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
                </div>
              </>
            }
          />
        ) : (
          <p>請從 AI 助手匯入 X／Twitter 貼文。</p>
        )}
      </div>
      {children}
    </div>
  );
}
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
