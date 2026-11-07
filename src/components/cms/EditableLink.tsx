import type { PluginElementRenderProps } from '@yoopta/editor';

/** `detail: { id, peek }`: open a `page:` link in the main view or the side peek. */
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
          : url
      }
      onClick={(event) => {
        // page: links open inside the app; ⌥-click peeks at the side.
        if (
          url.startsWith('page:') &&
          (event.metaKey || event.ctrlKey || event.altKey)
        ) {
          event.preventDefault();
          window.dispatchEvent(
            new CustomEvent(PAGE_LINK_EVENT, {
              detail: { id: url.slice(5), peek: event.altKey },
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
