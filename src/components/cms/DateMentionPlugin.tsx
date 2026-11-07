import { type PluginElementRenderProps, YooptaPlugin } from '@yoopta/editor';
import { formatDay, isValidDay } from '../../lib/date-mention';

/** An inline, non-editable date chip; the MDX holds `<Date value="…" />`. */
function DateChip({ attributes, children, element }: PluginElementRenderProps) {
  const value = String(element.props?.value ?? '');
  return (
    <span {...attributes} className="note-date" data-date={value}>
      <time contentEditable={false} dateTime={value} title={value}>
        @{isValidDay(value) ? formatDay(value) : value}
      </time>
      {children}
    </span>
  );
}

export const DateMention = new YooptaPlugin<{ 'date-mention': never }>({
  type: 'DateMention',
  elements: {
    'date-mention': {
      render: DateChip,
      props: { nodeType: 'inlineVoid', value: '' },
    },
  },
  options: { display: { title: '日期', description: '日期提及' } },
} as never);
