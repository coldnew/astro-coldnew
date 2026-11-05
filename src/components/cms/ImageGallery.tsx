import { type SlateElement, YooptaPlugin } from '@yoopta/editor';
import { ImageBlock } from './ImageBlock';

/** Static wrapper labels stay read-only; image edits preserve their original JSX. */
export const ImageGallery = new YooptaPlugin<{
  'image-gallery': SlateElement;
  'image-cell': SlateElement;
  image: SlateElement;
}>({
  type: 'ImageGallery',
  elements: {
    'image-gallery': {
      asRoot: true,
      children: ['image-cell'],
      render: ({ attributes, children, element }) => (
        <div {...attributes} className="note-image-grid-shell">
          <div
            className="cms-image-gallery note-image-grid"
            style={{
              gridTemplateColumns: `repeat(${element.props?.columns || 1}, minmax(0, 1fr))`,
            }}
          >
            {children}
          </div>
        </div>
      ),
    },
    'image-cell': {
      children: ['image'],
      render: ({ attributes, children, element }) => (
        <div {...attributes} className="cms-image-cell note-image-cell">
          {element.props?.label && (
            <div
              contentEditable={false}
              className="cms-image-cell-label note-image-cell-title"
            >
              {element.props.label}
            </div>
          )}
          {children}
        </div>
      ),
    },
    image: { render: ImageBlock, props: { nodeType: 'void' } },
  },
  options: { display: { title: '圖片群組' } },
});
