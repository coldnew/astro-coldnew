import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { Mail } from 'lucide-react';
import { MailCard } from '../MailCard';
import { CardOptions } from './CardOptions';
import { setMailCardLayout } from './mail-model';

export function MailBlock({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const mail = element.props?.mail;
  const align = mail?.align ?? 'left';
  const width = mail?.width ?? 'compact';
  return (
    <div {...attributes} data-knowledge="mail" className="cms-mail-block">
      <div contentEditable={false}>
        <div className="cms-mail-toolbar">
          {mail && (
            <CardOptions
              label="郵件卡片排版"
              dialogLabel="郵件卡片排版設定"
              align={align}
              width={width}
              onChange={(patch) => {
                if (!mail || editor.readOnly) return;
                const next = setMailCardLayout(
                  String(element.props?.source ?? ''),
                  {
                    align: patch.align,
                    width: patch.width,
                  }
                );
                editor.updateElement({
                  blockId,
                  type: element.type,
                  props: { ...element.props, ...next, mail: next.mail },
                });
              }}
            />
          )}
        </div>
        {mail ? (
          <MailCard
            from={mail.from}
            subject={mail.subject}
            date={mail.date}
            text={mail.text}
            lang={mail.lang}
            translation={mail.translation}
            align={align}
            width={width}
          />
        ) : null}
      </div>
      {children}
    </div>
  );
}

export const KnowledgeMail = new YooptaPlugin<{ mail: SlateElement }>({
  type: 'MailCard',
  elements: {
    mail: {
      render: MailBlock,
      asRoot: true,
      props: { nodeType: 'void', source: '' },
    },
  },
  options: {
    display: { title: '郵件', icon: <Mail size={18} /> },
  },
});
