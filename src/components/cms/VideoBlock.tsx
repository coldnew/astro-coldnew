import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { Play, Settings2, Square, Trash2, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { youtubeVideo } from '../../lib/video-embed';
import { VideoEmbed } from '../VideoEmbed';
import { deleteEditorBlocks } from './editor-deletion';

function VideoBlock({
  attributes,
  element,
  children,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const props = element.props ?? {};
  const url = String(props.url || '');
  const title = String(props.title || 'YouTube 影片');
  const caption = String(props.caption || '');
  const [interactive, setInteractive] = useState(false);
  const [fields, setFields] = useState({ url, title, caption });
  const [error, setError] = useState('');
  const settings = useRef<HTMLDetailsElement>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setFields({ url, title, caption });
    setInteractive(false);
  }, [url, title, caption]);
  const toggle = () => {
    setInteractive((value) => !value);
    if (!interactive)
      requestAnimationFrame(() =>
        root.current?.querySelector('iframe')?.focus()
      );
  };
  return (
    <div
      {...attributes}
      className="cms-video-block"
      data-knowledge="video-embed"
      data-interactive={interactive}
    >
      <div ref={root} contentEditable={false}>
        <div className="cms-video-player">
          <VideoEmbed
            url={url}
            title={title}
            caption={caption}
            interactive={interactive}
          />
          {url && !interactive && (
            <button
              type="button"
              className="cms-video-shield"
              aria-label="啟用影片互動"
              onClick={toggle}
            >
              <span>
                <Play size={16} />
                啟用影片互動
              </span>
            </button>
          )}
          <div className="cms-video-toolbar">
            {url && (
              <button
                type="button"
                aria-label={interactive ? '結束影片互動' : '啟用影片互動'}
                title={interactive ? '結束影片互動' : '啟用影片互動'}
                onClick={toggle}
              >
                {interactive ? <Square size={15} /> : <Play size={15} />}
              </button>
            )}
            <button
              type="button"
              aria-label="開啟影片設定"
              title="影片設定"
              onClick={() => {
                if (settings.current)
                  settings.current.open = !settings.current.open;
              }}
            >
              <Settings2 size={15} />
            </button>
            <button
              type="button"
              aria-label="刪除影片區塊"
              title="刪除影片區塊"
              onClick={() => deleteEditorBlocks(editor, [blockId])}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>
        <details className="cms-video-settings" ref={settings} open={!url}>
          <summary>影片設定</summary>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (fields.url && !youtubeVideo(fields.url.trim())) {
                setError('請使用有效的 YouTube 影片網址');
                return;
              }
              editor.updateElement({
                blockId,
                type: element.type,
                props: { ...props, ...fields, url: fields.url.trim() },
              });
              setError('');
              if (settings.current) settings.current.open = false;
            }}
          >
            <label>
              影片網址
              <input
                aria-label="影片網址"
                value={fields.url}
                placeholder="https://www.youtube.com/watch?v=…"
                onChange={(event) =>
                  setFields({ ...fields, url: event.target.value })
                }
              />
            </label>
            <label>
              影片標題
              <input
                aria-label="影片標題"
                value={fields.title}
                onChange={(event) =>
                  setFields({ ...fields, title: event.target.value })
                }
              />
            </label>
            <label>
              影片說明
              <input
                aria-label="影片說明"
                value={fields.caption}
                onChange={(event) =>
                  setFields({ ...fields, caption: event.target.value })
                }
              />
            </label>
            {error && <p role="alert">{error}</p>}
            <button type="submit">套用影片設定</button>
          </form>
        </details>
      </div>
      {children}
    </div>
  );
}

export const KnowledgeVideo = new YooptaPlugin<{ 'video-embed': SlateElement }>(
  {
    type: 'VideoEmbed',
    elements: {
      'video-embed': {
        asRoot: true,
        render: VideoBlock,
        props: {
          nodeType: 'void',
          url: '',
          title: 'YouTube 影片',
          caption: '',
        },
      },
    },
    options: {
      display: {
        title: '嵌入影片',
        description: 'YouTube 影片',
        icon: <Video size={18} />,
      },
    },
  }
);
