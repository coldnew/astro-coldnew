import type { PluginElementRenderProps } from '@yoopta/editor';

/** Keep linked text selectable in Slate; a plain click edits the note. */
export function EditableLink({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const url = typeof element.props?.url === 'string' ? element.props.url : '';
  const safe =
    /^(?:https?:|mailto:|tel:|\/|#)/i.test(url) && !/^\/\//.test(url);
  return (
    <a
      {...attributes}
      data-element-type="link"
      href={safe ? url : undefined}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      onClick={(event) => {
        if (!event.metaKey && !event.ctrlKey) event.preventDefault();
      }}
    >
      {children}
    </a>
  );
}
