import {
  type PluginElementRenderProps,
  type SlateElement,
  YooptaPlugin,
} from '@yoopta/editor';
import { MessageSquare } from 'lucide-react';
import { XPostCard } from '../XPostCard';
import { noteImageUrl } from './page-context';
import type { XPostSnapshot } from './x-post-model';

function XPostBlock({
  attributes,
  children,
  element,
}: PluginElementRenderProps) {
  const post = element.props?.post as XPostSnapshot | undefined;
  return (
    <div {...attributes} data-knowledge="x-post" className="cms-x-post-block">
      <div contentEditable={false}>
        {post ? (
          <XPostCard
            {...post}
            avatar={noteImageUrl(post.avatar || '', '') || undefined}
          />
        ) : (
          <p>請從 AI 助手匯入 X／Twitter 貼文。</p>
        )}
      </div>
      {children}
    </div>
  );
}
export const KnowledgeXPost = new YooptaPlugin<{ 'x-post': SlateElement }>({
  type: 'XPostCard',
  elements: {
    'x-post': {
      render: XPostBlock,
      asRoot: true,
      props: { nodeType: 'void', source: '' },
    },
  },
  options: {
    display: { title: 'X／Twitter 貼文', icon: <MessageSquare size={18} /> },
  },
});
