import type { PluginElementRenderProps } from '@yoopta/editor';

/**
 * `detail: { id, fragment, peek }`: open a `page:` link (or a `#heading` on
 * this page, with an empty id) in the main view or the side peek.
 */
export const PAGE_LINK_EVENT = 'cms:page-link';

/** Keep linked text selectable in Slate; a plain click edits the note. */
export function EditableLink({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const url = typeof element.props?.url === 'string' ? element.props.url : '';
  let safe = false;
  try {
    safe =
      Boolean(url.trim()) &&
      ['http:', 'https:', 'mailto:', 'tel:', 'page:'].includes(
        new URL(url, 'https://notes.invalid/').protocol
      );
  } catch {
    /* Invalid URLs remain editable text. */
  }
  return (
    <a
      {...attributes}
      data-element-type="link"
      href={safe ? url : undefined}
      target="_blank"
      rel="noopener noreferrer"
      title={
        url.startsWith('page:')
          ? '⌘／Ctrl 點擊開啟頁面，⌥／Alt 點擊在側邊預覽'
          : url.startsWith('#')
            ? '⌘／Ctrl 點擊捲動到這個標題'
            : url
      }
      onClick={(event) => {
        // page: links open inside the app; ⌥-click peeks at the side.
        if (
          (url.startsWith('page:') || url.startsWith('#')) &&
          (event.metaKey || event.ctrlKey || event.altKey)
        ) {
          event.preventDefault();
          const [id, fragment = ''] = url.replace(/^page:/, '').split(/#(.*)/s);
          window.dispatchEvent(
            new CustomEvent(PAGE_LINK_EVENT, {
              detail: { id, fragment, peek: event.altKey && Boolean(id) },
            })
          );
          return;
        }
        if (!event.metaKey && !event.ctrlKey) event.preventDefault();
      }}
    >
      {children}
    </a>
  );
}
