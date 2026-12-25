import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { useContext, useEffect, useRef, useState } from 'react';
import { imageCarouselVariant } from '../../lib/image-carousel';
import { MEDIA_PICKER_ACCEPT } from '../../lib/image-files';
import { ImageBlock } from './ImageBlock';
import { imageProps } from './image-model';
import { ImageUploadContext } from './page-context';
import { errorText } from './request-utils';
import './ImageCarousel.css';

function ImageCarouselBlock({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const upload = useContext(ImageUploadContext);
  const fileInput = useRef<HTMLInputElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const [adding, setAdding] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const variant = imageCarouselVariant(element.props?.variant) ?? 'basic';

  // Mirror the preview's coverflow look inside the editor.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when child count changes
  useEffect(() => {
    const track = trackRef.current;
    if (!track || variant !== 'coverflow') {
      if (track) {
        for (const slide of track.children) {
          if (slide instanceof HTMLElement) {
            slide.style.removeProperty('transform');
            slide.style.removeProperty('opacity');
            slide.style.removeProperty('z-index');
            delete slide.dataset.carouselActive;
          }
        }
      }
      return;
    }
    const slides = [...track.children].filter(
      (c): c is HTMLElement => c instanceof HTMLElement
    );
    const active = 0;
    slides.forEach((slide, i) => {
      const distance = Math.abs(i - active);
      if (i === active) {
        slide.dataset.carouselActive = 'true';
        slide.style.transform = 'rotateY(0deg) scale(1)';
        slide.style.opacity = '1';
        slide.style.zIndex = '100';
      } else {
        delete slide.dataset.carouselActive;
        const rotation = i < active ? 32 : -32;
        slide.style.transform = `rotateY(${rotation}deg) scale(${Math.max(0.72, 1 - distance * 0.12)})`;
        slide.style.opacity = String(Math.max(0.36, 1 - distance * 0.28));
        slide.style.zIndex = String(100 - distance);
      }
    });
  }, [variant, element.children.length]);

  // Mirror the preview's thumbnails strip inside the editor.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run when child count changes
  useEffect(() => {
    const track = trackRef.current;
    const thumbs = thumbsRef.current;
    if (!track || !thumbs) return;
    if (variant !== 'thumbnails') {
      thumbs.replaceChildren();
      thumbs.hidden = true;
      return;
    }
    const images = [...track.children]
      .map((child) =>
        child instanceof HTMLElement
          ? child.querySelector<HTMLImageElement>('img')
          : null
      )
      .filter((img): img is HTMLImageElement => img !== null);
    if (images.length <= 1) {
      thumbs.replaceChildren();
      thumbs.hidden = true;
      return;
    }
    thumbs.hidden = false;
    thumbs.replaceChildren(
      ...images.map((img, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        const description = img.alt.trim();
        button.setAttribute(
          'aria-label',
          `顯示第 ${index + 1} 張，共 ${images.length} 張${description ? `：${description}` : ''}`
        );
        button.setAttribute('aria-current', String(index === 0));
        const thumbnail = img.cloneNode(false) as HTMLImageElement;
        thumbnail.alt = '';
        thumbnail.setAttribute('aria-hidden', 'true');
        thumbnail.removeAttribute('srcset');
        thumbnail.removeAttribute('sizes');
        thumbnail.loading = 'lazy';
        const source = img.currentSrc || img.getAttribute('src');
        if (source) thumbnail.src = source;
        button.append(thumbnail);
        return button;
      })
    );
  }, [variant, element.children.length]);

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length || !upload || editor.readOnly) return;
    setAdding(true);
    setUploadError('');
    try {
      for (const file of Array.from(files)) {
        const image = await upload(file);
        editor.insertElement({
          blockId,
          type: 'image',
          at: 'end',
          props: {
            ...imageProps(
              image.url,
              image.fileName
                .replace(/\.[^.]+$/, '')
                .replace(/[-_]+/g, ' ')
                .trim()
            ),
            nodeType: 'void',
          },
        });
      }
    } catch (error) {
      setUploadError(
        error instanceof Error ? errorText(error) : '圖片上傳失敗，請重試。'
      );
    } finally {
      setAdding(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <div {...attributes} className="cms-image-carousel" data-variant={variant}>
      <div contentEditable={false} className="cms-image-carousel-label">
        <span>
          {variant === 'side-by-side' ? '並排' : '輪播'}・
          {element.children.length} 張圖片
        </span>
        <label className="cms-image-carousel-style">
          樣式
          <select
            aria-label="圖片排列樣式"
            disabled={editor.readOnly}
            value={variant}
            onChange={(event) => {
              const next = imageCarouselVariant(event.currentTarget.value);
              if (!next || editor.readOnly) return;
              editor.updateElement({
                blockId,
                type: element.type,
                match: (candidate) => candidate.id === element.id,
                props: { ...element.props, variant: next },
              });
            }}
          >
            <option value="basic">基本滑動</option>
            <option value="coverflow">3D Coverflow</option>
            <option value="thumbnails">縮圖導覽</option>
            <option value="side-by-side">並排</option>
          </select>
        </label>
        {!editor.readOnly && (
          <>
            <button
              type="button"
              className="cms-image-carousel-add"
              disabled={adding || !upload}
              onClick={() => fileInput.current?.click()}
            >
              {adding ? '上傳中…' : '＋ 新增圖片'}
            </button>
            <input
              ref={fileInput}
              type="file"
              aria-label="輪播新增圖片"
              accept={MEDIA_PICKER_ACCEPT}
              multiple
              hidden
              onChange={(event) => handleFiles(event.target.files)}
            />
          </>
        )}
      </div>
      {uploadError && (
        <p className="cms-error" role="alert" contentEditable={false}>
          {uploadError}
        </p>
      )}
      <div ref={trackRef} className="cms-image-carousel-track">
        {children}
      </div>
      <div ref={thumbsRef} className="cms-image-carousel-thumbs" hidden />
    </div>
  );
}

/**
 * Several images that the blog shows one at a time. In the editor they sit
 * side by side in a strip so each one can still be edited or removed.
 */
export const ImageCarousel = new YooptaPlugin<{
  'image-carousel': SlateElement;
  image: SlateElement;
}>({
  type: 'ImageCarousel',
  elements: {
    'image-carousel': {
      asRoot: true,
      children: ['image'],
      render: ImageCarouselBlock,
    },
    image: { render: ImageBlock, props: { nodeType: 'void' } },
  },
  options: { display: { title: '圖片輪播' } },
});
