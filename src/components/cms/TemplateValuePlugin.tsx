import { type PluginElementRenderProps, YooptaPlugin } from '@yoopta/editor';
import { isTemplateValueName, TEMPLATE_VALUES } from '../../lib/templates';

/** A placeholder chip in a template page; filled in when the template is used. */
function Placeholder({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const name = String(element.props?.name ?? '');
  return (
    <span
      {...attributes}
      className="note-template-value"
      data-template-value={name}
    >
      <span contentEditable={false}>
        {`{${isTemplateValueName(name) ? TEMPLATE_VALUES[name] : name}}`}
      </span>
      {children}
    </span>
  );
}

export const TemplateValue = new YooptaPlugin<{ 'template-value': never }>({
  type: 'TemplateValue',
  elements: {
    'template-value': {
      render: Placeholder,
      props: { nodeType: 'inlineVoid', name: '' },
    },
  },
  options: { display: { title: '範本欄位', description: '套用範本時填入' } },
} as never);
