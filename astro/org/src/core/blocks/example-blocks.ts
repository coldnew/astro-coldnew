import { MARKERS } from '../constants';
import type { BlockContext } from './types';

/**
 * Process example blocks in org content
 * Converts #+BEGIN_EXAMPLE ... #+END_EXAMPLE to code blocks
 */
export function processExampleBlocks(
  content: string,
  context: BlockContext
): string {
  let result = content;

  result = result.replace(
    /#\+begin_example\s*\n([\s\S]*?)#\+end_example/gi,
    (_, blockContent: string) => {
      context.exampleBlocks.push({ content: blockContent });
      return `${MARKERS.EXAMPLE_BLOCK}${context.exampleBlocks.length - 1}`;
    }
  );

  return result;
}

/**
 * Restore example blocks in markdown
 * Converts markers back to fenced code blocks
 */
export function restoreExampleBlocks(
  markdown: string,
  context: BlockContext
): string {
  return markdown.replace(
    new RegExp(`${MARKERS.EXAMPLE_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      const block = context.exampleBlocks[blockIndex];
      if (!block) return '';

      // Strip common leading whitespace
      const trimmed = block.content.replace(/^\n+/, '').replace(/\n+$/, '');
      const lines = trimmed.split('\n');
      const minIndent = Math.min(
        ...lines
          .filter((line: string) => line.trim())
          .map((line: string) => line.match(/^(\s*)/)?.[1]?.length || 0)
      );
      const dedented = lines
        .map((line: string) => line.slice(minIndent))
        .join('\n');

      // Escape special markdown characters
      const escaped = dedented.replace(/@/g, '\\@').replace(/~/g, '\\~');

      return `\`\`\`text\n${escaped}\n\`\`\``;
    }
  );
}
