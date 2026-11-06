import {
  type PluginElementRenderProps,
  type SlateElement,
  useYooptaEditor,
  YooptaPlugin,
} from '@yoopta/editor';
import { Table2 } from 'lucide-react';
import { useContext } from 'react';
import { FinancePanel } from './FinancePanel';
import { setFinanceView } from './finance-model';
import { PagePathContext } from './page-context';

function FinanceBlock({
  attributes,
  children,
  element,
  blockId,
}: PluginElementRenderProps) {
  const editor = useYooptaEditor();
  const pagePath = useContext(PagePathContext);
  return (
    <div {...attributes} data-knowledge="finance">
      <div contentEditable={false}>
        <FinancePanel
          path={pagePath}
          month={element.props?.month}
          currency={element.props?.currency}
          readOnly={editor.readOnly}
          onViewChange={(patch) => {
            if (editor.readOnly) return;
            const next = setFinanceView(
              String(element.props?.source || '<FinanceView />'),
              patch
            );
            editor.updateElement({
              blockId,
              type: element.type,
              props: { ...element.props, ...next },
            });
          }}
        />
      </div>
      {children}
    </div>
  );
}
export const KnowledgeFinance = new YooptaPlugin<{
  'finance-view': SlateElement;
}>({
  type: 'FinanceView',
  elements: {
    'finance-view': {
      render: FinanceBlock,
      asRoot: true,
      props: { nodeType: 'void', source: '<FinanceView />' },
    },
  },
  options: { display: { title: '財務資料', icon: <Table2 size={18} /> } },
});
