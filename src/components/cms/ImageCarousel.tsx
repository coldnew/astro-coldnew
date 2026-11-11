import { type SlateElement, YooptaPlugin } from '@yoopta/editor';
import { ImageBlock } from './ImageBlock';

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
      render: ({ attributes, children, element }) => (
        <div {...attributes} className="cms-image-carousel">
          <div contentEditable={false} className="cms-image-carousel-label">
            輪播・{element.children.length} 張圖片
          </div>
          <div className="cms-image-carousel-track">{children}</div>
        </div>
      ),
    },
    image: { render: ImageBlock, props: { nodeType: 'void' } },
  },
  options: { display: { title: '圖片輪播' } },
});
