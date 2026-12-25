import { type PluginElementRenderProps, useYooptaEditor } from '@yoopta/editor';
import {
  ImageIcon,
  ImagePlus,
  Maximize2,
  RefreshCw,
  Settings2,
  Text,
  Trash2,
  X,
} from 'lucide-react';
import { useContext, useEffect, useRef, useState } from 'react';
import { IMAGE_PICKER_ACCEPT, isVideoSrc } from '../../lib/image-files';
import {
  captionIncludesCredit,
  InlineLinks,
  imageCaptionParts,
} from '../InlineLinks';
import { rememberLinkedCopy } from './annotation-clipboard';
import { deleteEditorImage } from './editor-deletion';
import {
  ImageBlockFilesContext,
  ImageUploadContext,
  noteImageUrl,
  PagePathContext,
} from './page-context';
import { errorText } from './request-utils';

const clamp = (width: number) => Math.round(Math.max(10, Math.min(100, width)));

/** The model keeps the original URL; only the browser's img uses the private API. */
export function ImageBlock({
  element,
  attributes,
  children,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const props = element.props ?? {};
  const pagePath = useContext(PagePathContext);
  const upload = useContext(ImageUploadContext);
  const uploadMany = useContext(ImageBlockFilesContext);
  const src = noteImageUrl(String(props.src || ''), pagePath);
  const block = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const addInput = useRef<HTMLInputElement>(null);
  const captionInput = useRef<HTMLInputElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const options = useRef<HTMLDivElement>(null);
  const menuId = `image-options-${blockId}-${element.id}`;
  const advanced = !pagePath.endsWith('.md');
  // An empty standalone image (from /image) may take several files at once.
  const many =
    Boolean(uploadMany) &&
    advanced &&
    !props.src &&
    editor.getEditorValue()[blockId]?.type === 'Image';
  // A standalone photo can take more pictures: together they become a carousel.
  const canAdd =
    Boolean(uploadMany) &&
    advanced &&
    Boolean(props.src) &&
    editor.getEditorValue()[blockId]?.type === 'Image';
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showCaption, setShowCaption] = useState(Boolean(props.caption));
  const [captionDraft, setCaptionDraft] = useState(String(props.caption ?? ''));
  const [editingCaption, setEditingCaption] = useState(false);
  const composingCaption = useRef(false);
  const [sizeInput, setSizeInput] = useState('');
  const [draftWidth, setDraftWidth] = useState<number | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState(100);
  const [fields, setFields] = useState({
    src: '',
    alt: '',
    title: '',
    credit: '',
    creditUrl: '',
  });
  const drag = useRef<{
    x: number;
    pixels: number;
    available: number;
    side: number;
    width: number;
  } | null>(null);
  const align = props.align || 'center';
  const width = draftWidth ?? props.width;
  const update = (patch: Record<string, unknown>) =>
    editor.updateElement({
      blockId,
      type: element.type,
      match: (candidate) => candidate.id === element.id,
      props: { ...props, ...patch },
    });

  useEffect(() => {
    if (!composingCaption.current) setCaptionDraft(String(props.caption ?? ''));
  }, [props.caption]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: URL changes and explicit retries reset network state.
  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src, retry]);
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const available = block.current?.clientWidth || 1;
      setMeasuredWidth(
        clamp(
          ((figure.current?.getBoundingClientRect().width || available) /
            available) *
            100
        )
      );
    });
    if (block.current) observer.observe(block.current);
    if (figure.current) observer.observe(figure.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setSizeInput(props.width === undefined ? '' : String(props.width));
  }, [props.width]);
  const setWidth = (value: number) => {
    setDraftWidth(null);
    setSizeInput(String(value));
    if (value !== props.width) update({ width: value });
  };
  const replace = async (file: File) => {
    if (!upload || busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await upload(file);
      update({
        src: result.url,
        alt: props.alt || result.fileName.replace(/\.[^.]+$/, ''),
      });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  };
  const openOptions = (button: HTMLButtonElement) => {
    setSizeInput(String(props.width ?? measuredWidth));
    setFields({
      src: props.src || '',
      alt: props.alt || '',
      title: props.title || '',
      credit: props.credit || '',
      creditUrl: props.creditUrl || '',
    });
    const rect = button.getBoundingClientRect();
    if (options.current) {
      options.current.style.left = `${Math.max(12, Math.min(rect.right - 300, window.innerWidth - 312))}px`;
      const top = Math.max(
        56,
        Math.min(rect.bottom + 6, window.innerHeight - 500)
      );
      options.current.style.top = `${top}px`;
      options.current.style.maxHeight = `${Math.max(120, window.innerHeight - top - 12)}px`;
    }
  };
  const resize = (side: number) => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      const available = block.current?.clientWidth || 1;
      const pixels = figure.current?.getBoundingClientRect().width || available;
      drag.current = {
        x: event.clientX,
        pixels,
        available,
        side,
        width: clamp((pixels / available) * 100),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
      const start = drag.current;
      if (!start) return;
      const pixels =
        start.pixels +
        (event.clientX - start.x) * start.side * (align === 'center' ? 2 : 1);
      start.width = clamp((pixels / start.available) * 100);
      setDraftWidth(start.width);
    },
    onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => {
      const start = drag.current;
      if (!start) return;
      event.preventDefault();
      event.stopPropagation();
      drag.current = null;
      setDraftWidth(null);
      if (event.currentTarget.hasPointerCapture(event.pointerId))
        event.currentTarget.releasePointerCapture(event.pointerId);
      if (Math.abs(start.width - (start.pixels / start.available) * 100) >= 1)
        update({ width: start.width });
    },
    onPointerCancel: () => {
      drag.current = null;
      setDraftWidth(null);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === 'Escape') {
        drag.current = null;
        setDraftWidth(null);
        return;
      }
      const current = props.width ?? measuredWidth;
      const next =
        event.key === 'ArrowLeft'
          ? current - 5
          : event.key === 'ArrowRight'
            ? current + 5
            : event.key === 'Home'
              ? 10
              : event.key === 'End'
                ? 100
                : null;
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      update({ width: clamp(next) });
    },
  });

  return (
    <div
      {...attributes}
      className="cms-image-block"
      data-knowledge="image"
      data-image-id={element.id}
    >
      <div
        ref={block}
        className="cms-image-content"
        contentEditable={false}
        onCopyCapture={(event) => {
          if ((event.target as Element).closest('input, textarea')) return;
          const selection = window.getSelection();
          if (!selection || selection.isCollapsed || !selection.rangeCount)
            return;
          const range = selection.getRangeAt(0);
          if (!block.current?.contains(range.commonAncestorContainer)) return;
          const text = selection.toString();
          if (!text.trim()) return;
          const wrapper = document.createElement('div');
          wrapper.append(range.cloneContents());
          rememberLinkedCopy(text, wrapper.innerHTML);
          event.clipboardData.setData('text/plain', text);
          event.clipboardData.setData('text/html', wrapper.innerHTML);
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <figure
          ref={figure}
          contentEditable={false}
          className={`cms-image-figure${draftWidth !== null ? ' resizing' : ''}`}
          data-align={align}
          style={{
            width: width ? `${width}%` : 'fit-content',
            marginLeft: align === 'left' ? 0 : 'auto',
            marginRight: align === 'right' ? 0 : 'auto',
          }}
        >
          <div
            className="cms-image-frame"
            aria-busy={busy || (!loaded && !failed && Boolean(props.src))}
          >
            {src && !failed && isVideoSrc(src) ? (
              // biome-ignore lint/a11y/useMediaCaption: personal videos have no captions
              <video
                key={`${src}-${retry}`}
                src={`${src}#t=0.1`}
                aria-label={props.alt || '影片'}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={() => setLoaded(true)}
                onError={() => setFailed(true)}
                style={{ width: width ? '100%' : undefined, maxWidth: '100%' }}
              />
            ) : src && !failed ? (
              <button
                type="button"
                className="cms-image-open"
                aria-label="放大檢視圖片"
                onClick={() => viewer.current?.showModal()}
              >
                <img
                  key={`${src}-${retry}`}
                  src={src}
                  alt={props.alt || ''}
                  title={props.title || undefined}
                  draggable={false}
                  onLoad={() => setLoaded(true)}
                  onError={() => setFailed(true)}
                  style={{ width: width ? '100%' : undefined }}
                />
              </button>
            ) : (
              <div className="cms-image-placeholder">
                <ImageIcon size={24} aria-hidden="true" />
                <span>{props.src ? '圖片無法載入' : '新增圖片'}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => fileInput.current?.click()}
                >
                  {busy ? '上傳中…' : many ? '上傳圖片（可多選）' : '上傳圖片'}
                </button>
                {props.src && (
                  <button
                    type="button"
                    onClick={() => setRetry((value) => value + 1)}
                  >
                    重新載入
                  </button>
                )}
              </div>
            )}
            <div
              className="cms-image-toolbar"
              role="toolbar"
              aria-label="圖片操作"
            >
              {canAdd && (
                <button
                  type="button"
                  title="加圖片（與這張組成輪播）"
                  aria-label="加圖片"
                  disabled={busy}
                  onClick={() => addInput.current?.click()}
                >
                  <ImagePlus size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                title="替換圖片"
                aria-label="替換圖片"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              >
                <RefreshCw size={15} aria-hidden="true" />
              </button>
              {advanced && (
                <button
                  type="button"
                  className="cms-image-caption-button"
                  title="圖片說明"
                  aria-label="圖片說明"
                  onClick={() => {
                    setShowCaption(true);
                    setEditingCaption(true);
                    requestAnimationFrame(() => captionInput.current?.focus());
                  }}
                >
                  <Text size={15} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="cms-image-viewer-button"
                title="放大檢視"
                aria-label="放大檢視"
                disabled={!src || failed}
                onClick={() => viewer.current?.showModal()}
              >
                <Maximize2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="只刪除這張圖片"
                aria-label="刪除圖片"
                disabled={busy}
                onClick={() => deleteEditorImage(editor, blockId, element.id)}
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
              <button
                type="button"
                title="圖片排版與大小"
                aria-label="圖片設定"
                popoverTarget={menuId}
                onClick={(event) => openOptions(event.currentTarget)}
              >
                <Settings2 size={17} aria-hidden="true" />
              </button>
            </div>
            {advanced &&
              src &&
              !failed &&
              [-1, 1].map((side) => (
                <button
                  key={side}
                  type="button"
                  role="slider"
                  aria-label={
                    side < 0 ? '左側調整圖片寬度' : '右側調整圖片寬度'
                  }
                  aria-valuemin={10}
                  aria-valuemax={100}
                  aria-valuenow={draftWidth ?? props.width ?? measuredWidth}
                  className={`cms-image-resize ${side < 0 ? 'left' : 'right'}`}
                  {...resize(side)}
                />
              ))}
            {busy && (
              <div className="cms-image-progress" role="status">
                正在上傳圖片…
              </div>
            )}
          </div>
          {(showCaption || props.caption || props.credit) && (
            <figcaption>
              {(editingCaption || !captionDraft) && (
                <input
                  ref={captionInput}
                  aria-label="圖片說明文字"
                  placeholder="新增圖片說明…"
                  value={captionDraft}
                  onFocus={() => setEditingCaption(true)}
                  onCopyCapture={(event) => {
                    const input = event.currentTarget;
                    const selected = input.value.slice(
                      input.selectionStart ?? 0,
                      input.selectionEnd ?? 0
                    );
                    const credit = String(props.credit ?? '');
                    const creditUrl = String(props.creditUrl ?? '');
                    if (
                      !selected ||
                      !credit ||
                      !selected.includes(credit) ||
                      !/^https?:\/\//i.test(creditUrl)
                    )
                      return;
                    const index = selected.lastIndexOf(credit);
                    const wrapper = document.createElement('span');
                    wrapper.append(
                      document.createTextNode(selected.slice(0, index))
                    );
                    const link = document.createElement('a');
                    link.href = creditUrl;
                    link.textContent = credit;
                    wrapper.append(link);
                    wrapper.append(
                      document.createTextNode(
                        selected.slice(index + credit.length)
                      )
                    );
                    const html = wrapper.innerHTML;
                    rememberLinkedCopy(selected, html);
                    event.clipboardData.setData('text/plain', selected);
                    event.clipboardData.setData('text/html', html);
                    event.preventDefault();
                    event.stopPropagation();
                  }}
                  onChange={(event) => {
                    const value = event.target.value;
                    setCaptionDraft(value);
                    if (!composingCaption.current) update({ caption: value });
                  }}
                  onCompositionStart={() => {
                    composingCaption.current = true;
                  }}
                  onCompositionEnd={(event) => {
                    composingCaption.current = false;
                    const value = event.currentTarget.value;
                    setCaptionDraft(value);
                    update({ caption: value });
                  }}
                  onBlur={() => {
                    if (captionDraft !== String(props.caption ?? ''))
                      update({ caption: captionDraft });
                    if (!captionDraft) setShowCaption(false);
                    setEditingCaption(false);
                  }}
                />
              )}
              {editingCaption &&
                imageCaptionParts(
                  captionDraft,
                  String(props.credit ?? ''),
                  String(props.creditUrl ?? '')
                ).some((part) => part.href) && (
                  <div className="cms-image-caption-preview">
                    <InlineLinks
                      text={captionDraft}
                      credit={String(props.credit ?? '')}
                      creditUrl={String(props.creditUrl ?? '')}
                    />
                  </div>
                )}
              {!editingCaption && captionDraft && (
                <div className="cms-image-caption-preview">
                  <InlineLinks
                    text={captionDraft}
                    credit={String(props.credit ?? '')}
                    creditUrl={String(props.creditUrl ?? '')}
                  />
                  <button
                    type="button"
                    className="cms-image-caption-edit"
                    aria-label="編輯圖片說明"
                    onClick={() => {
                      setEditingCaption(true);
                      requestAnimationFrame(() =>
                        captionInput.current?.focus()
                      );
                    }}
                  >
                    編輯
                  </button>
                </div>
              )}
              {props.credit &&
              !captionIncludesCredit(captionDraft, String(props.credit)) ? (
                <span>
                  圖片來源：
                  {props.creditUrl &&
                  /^https?:\/\//i.test(String(props.creditUrl)) ? (
                    <a
                      href={String(props.creditUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {props.credit}
                    </a>
                  ) : (
                    props.credit
                  )}
                </span>
              ) : null}
            </figcaption>
          )}
          <input
            ref={fileInput}
            className="cms-file-input"
            type="file"
            accept={IMAGE_PICKER_ACCEPT}
            aria-label="替換圖片檔案"
            multiple={many}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.currentTarget.value = '';
              if (many && files.length > 1) uploadMany?.(blockId, files);
              else if (files[0]) void replace(files[0]);
            }}
          />
          {canAdd && (
            <input
              ref={addInput}
              className="cms-file-input"
              type="file"
              accept={IMAGE_PICKER_ACCEPT}
              aria-label="加圖片檔案"
              multiple
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.currentTarget.value = '';
                if (files.length) uploadMany?.(blockId, files);
              }}
            />
          )}
          {error && (
            <p className="cms-error" role="alert">
              {error}
            </p>
          )}
        </figure>
        <div
          ref={options}
          id={menuId}
          popover="auto"
          role="dialog"
          aria-label="圖片設定"
          contentEditable={false}
          className="cms-image-options"
          onMouseDown={(event) => {
            // The top-layer popover can extend below the editor. Its inputs
            // must not trigger Yoopta's blank-space paragraph insertion.
            // Keep the default action so inputs still receive native focus.
            event.stopPropagation();
          }}
        >
          <div className="cms-settings-heading">
            <strong>圖片設定</strong>
            <button
              type="button"
              aria-label="關閉圖片設定"
              popoverTarget={menuId}
              popoverTargetAction="hide"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          {advanced && (
            <div className="cms-image-layout">
              <strong>排版與大小</strong>
              <div
                className="cms-image-alignment"
                role="group"
                aria-label="圖片對齊"
              >
                {['left', 'center', 'right'].map((value, index) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={align === value}
                    onClick={() => update({ align: value })}
                  >
                    {['靠左', '置中', '靠右'][index]}
                  </button>
                ))}
              </div>
              <div
                className="cms-image-size-presets"
                role="group"
                aria-label="常用圖片寬度"
              >
                {[25, 50, 75, 100].map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={props.width === value}
                    onClick={() => setWidth(value)}
                  >
                    {value}%
                  </button>
                ))}
              </div>
              <form
                className="cms-image-custom-width"
                onSubmit={(event) => {
                  event.preventDefault();
                  const value = Number(sizeInput);
                  if (
                    !sizeInput.trim() ||
                    !Number.isInteger(value) ||
                    value < 10 ||
                    value > 100
                  )
                    return;
                  setWidth(value);
                }}
              >
                <label>
                  自訂寬度（%）
                  <input
                    type="number"
                    aria-label="自訂圖片寬度百分比"
                    placeholder="10–100"
                    min="10"
                    max="100"
                    step="1"
                    required
                    value={sizeInput}
                    onChange={(event) => setSizeInput(event.target.value)}
                  />
                </label>
                <button type="submit">套用寬度</button>
              </form>
              <button
                type="button"
                onClick={() => {
                  setShowCaption(true);
                  options.current?.hidePopover();
                  requestAnimationFrame(() => captionInput.current?.focus());
                }}
              >
                編輯圖片說明
              </button>
              <label>
                寬度{' '}
                <input
                  type="range"
                  aria-label="圖片寬度百分比"
                  min={10}
                  max={100}
                  value={props.width ?? measuredWidth}
                  onChange={(event) =>
                    update({ width: Number(event.target.value) })
                  }
                />
                {props.width ?? measuredWidth}%
              </label>
              <button
                type="button"
                aria-pressed={props.width === undefined}
                onClick={() => update({ width: undefined })}
              >
                原始尺寸
              </button>
            </div>
          )}
          <details className="cms-image-source-settings">
            <summary>圖片來源與替代文字</summary>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                update({
                  src: fields.src.trim(),
                  alt: fields.alt,
                  title: fields.title,
                  credit: fields.credit.trim(),
                  creditUrl: fields.creditUrl.trim(),
                });
                options.current?.hidePopover();
              }}
            >
              <label>
                圖片網址
                <input
                  aria-label="圖片網址"
                  value={fields.src}
                  onChange={(event) =>
                    setFields({ ...fields, src: event.target.value })
                  }
                />
              </label>
              <label>
                替代文字
                <input
                  aria-label="圖片替代文字"
                  value={fields.alt}
                  onChange={(event) =>
                    setFields({ ...fields, alt: event.target.value })
                  }
                />
              </label>
              <label>
                提示文字
                <input
                  aria-label="圖片提示文字"
                  value={fields.title}
                  onChange={(event) =>
                    setFields({ ...fields, title: event.target.value })
                  }
                />
              </label>
              <label>
                圖片來源名稱
                <input
                  aria-label="圖片來源名稱"
                  value={fields.credit}
                  onChange={(event) =>
                    setFields({ ...fields, credit: event.target.value })
                  }
                />
              </label>
              <label>
                圖片來源網址
                <input
                  type="url"
                  aria-label="圖片來源網址"
                  value={fields.creditUrl}
                  onChange={(event) =>
                    setFields({ ...fields, creditUrl: event.target.value })
                  }
                />
              </label>
              <button type="submit">套用圖片設定</button>
            </form>
          </details>
        </div>
        <dialog
          ref={viewer}
          className="cms-image-viewer"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            if (event.target === event.currentTarget) viewer.current?.close();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.stopPropagation();
          }}
        >
          <button
            type="button"
            aria-label="關閉圖片檢視"
            onClick={() => viewer.current?.close()}
          >
            <X size={22} aria-hidden="true" />
          </button>
          {src && <img src={src} alt={props.alt || ''} />}
        </dialog>
      </div>
      {children}
    </div>
  );
}
