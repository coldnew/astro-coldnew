import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { imageCarouselVariant } from '../../lib/image-carousel';
import { ImageBlock } from './ImageBlock';
import './ImageCarousel.css';

function ImageCarouselBlock({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const variant = imageCarouselVariant(element.props?.variant) ?? 'basic';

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
