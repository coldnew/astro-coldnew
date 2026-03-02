import { MARKERS } from '../constants';
import type { BlockContext } from './types';

/**
 * Process HTML and JSX blocks in org content
 */
export function processHtmlBlocks(
  content: string,
  context: BlockContext
): string {
  let result = content;

  result = result.replace(/^#\+html:\s*(.*)$/gim, (_, htmlContent: string) => {
    if (htmlContent) {
      let converted = htmlContent.replace(/\bclass="/g, 'className="');
      converted = converted.replace(/<br>/g, '<br />');
      if (converted.trim()) {
        context.htmlBlocks.push({
          html: converted,
          index: context.htmlBlocks.length,
        });
        return `${MARKERS.HTML_BLOCK}${context.htmlBlocks.length - 1}`;
      }
    }
    return '';
  });

  result = result.replace(/^#\+jsx:\s*(.*)$/gim, (_, jsxContent: string) => {
    if (jsxContent.trim()) {
      context.jsxBlocks.push({
        jsx: jsxContent,
        index: context.jsxBlocks.length,
      });
      return `${MARKERS.JSX_BLOCK}${context.jsxBlocks.length - 1}`;
    }
    return '';
  });

  return result;
}

/**
 * Restore HTML and JSX blocks in markdown
 */
export function restoreHtmlBlocks(
  markdown: string,
  context: BlockContext
): string {
  let result = markdown;

  result = result.replace(
    new RegExp(`${MARKERS.HTML_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      const block = context.htmlBlocks[blockIndex];
      return block ? block.html : '';
    }
  );

  result = result.replace(
    new RegExp(`${MARKERS.JSX_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      const block = context.jsxBlocks[blockIndex];
      return block ? block.jsx : '';
    }
  );

  return result;
}
