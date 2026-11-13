import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { useContext, useRef, useState } from 'react';
import { imageCarouselVariant } from '../../lib/image-carousel';
import { ImageBlock } from './ImageBlock';
import { imageProps } from './image-model';
import { ImageUploadContext } from './page-context';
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
  const [adding, setAdding] = useState(false);
  const variant = imageCarouselVariant(element.props?.variant) ?? 'basic';

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length || !upload || editor.readOnly) return;
    setAdding(true);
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
    } catch (err) {
      // swallow; editor status handled elsewhere
    } finally {
      setAdding(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  return (
    <div {...attributes} className="cms-image-carousel" data-variant={variant}>
      <div contentEditable={false} className="cms-image-carousel-label">
        <span>輪播・{element.children.length} 張圖片</span>
        <label className="cms-image-carousel-style">
          樣式
          <select
            aria-label="輪播樣式"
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
              accept="image/*"
              multiple
              hidden
              onChange={(event) => handleFiles(event.target.files)}
            />
          </>
        )}
      </div>
      <div className="cms-image-carousel-track">{children}</div>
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
