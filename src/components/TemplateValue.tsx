import { isTemplateValueName, TEMPLATE_VALUES } from '../lib/templates';

/** A placeholder in a published template: shown as its name. */
export function TemplateValue({ name }: { name?: string }) {
  return (
    <span className="note-template-value">
      {`{${isTemplateValueName(name) ? TEMPLATE_VALUES[name] : (name ?? '')}}`}
    </span>
  );
}
