import { MARKERS } from '../constants';
import type { BlockContext } from './types';

/**
 * Process HTML blocks in org content
 * Directly transforms #+HTML: lines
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
        return converted;
      }
    }
    return '';
  });

  return result;
}

/**
 * Add newline after HTML closing tags followed by indented content
 */
export function restoreHtmlBlocks(
  markdown: string,
  context: BlockContext
): string {
  return markdown.replace(/>(\s+)(\*\*|###|`)/g, '>\n$2');
}
