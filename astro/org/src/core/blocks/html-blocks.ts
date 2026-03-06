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
    // Strip #+HTML: prefix and remove whitespace between HTML tags
    let converted = htmlContent.trim();
    converted = converted.replace(/>\s+</g, '><');
    converted = converted.replace(/\bclass="/g, 'className="');
    converted = converted.replace(/<br>/g, '<br />');
    if (converted.trim()) {
      context.htmlBlocks.push({
        html: converted,
        index: context.htmlBlocks.length,
      });
      return `${MARKERS.HTML_BLOCK}${context.htmlBlocks.length - 1}`;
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
 * Convert HTML string to JSX-compatible syntax
 */
function htmlToJsx(html: string): string {
  let result = html;
  // Convert class to className
  result = result.replace(/class="/g, 'className="');
  // Convert self-closing tags to JSX style
  result = result.replace(/<br>/g, '<br />');
  result = result.replace(/<hr>/g, '<hr />');
  // Convert img tags
  result = result.replace(
    /<img([^>]*)>/g,
    (match, attrs) => '<img' + attrs + ' />'
  );
  // Convert input tags
  result = result.replace(
    /<input([^>]*)>/g,
    (match, attrs) => '<input' + attrs + ' />'
  );
  return result;
}

/**
 * Restore HTML blocks in markdown
 * Convert HTML to JSX syntax
 */
export function restoreHtmlBlocks(
  markdown: string,
  context: BlockContext
): string {
  let result = markdown;

  // Replace markers with JSX-compatible HTML
  result = result.replace(
    new RegExp(`${MARKERS.HTML_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      const html = context.htmlBlocks[blockIndex]?.html || '';

      // Convert HTML comments to JSX comments
      const jsxComment = html.replace(
        /<!--([\s\S]*?)-->/g,
        (_, content) => `{/*${content}*/}`
      );

      // If it was a pure HTML comment, return just the JSX comment
      if (/^\s*<!--[\s\S]*?-->\s*$/.test(html)) {
        return jsxComment + '\n';
      }

      // Otherwise convert the whole HTML block to JSX
      const jsx = htmlToJsx(html);
      return jsx + '\n';
    }
  );

  // Replace JSX markers
  result = result.replace(
    new RegExp(`${MARKERS.JSX_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      return context.jsxBlocks[blockIndex]?.jsx || '';
    }
  );

  return result;
}
