import { htmlToJsx } from 'html-to-jsx-transform';
import { MARKERS } from '../constants';
import type { BlockContext } from './types';

/**
 * Process export HTML blocks in org content
 */
export function processExportHtmlBlocks(
  content: string,
  context: BlockContext
): string {
  let result = content;
  let exportHtmlIndex = 0;

  result = result.replace(
    /#\+begin_export html(.*)?\s*\n([\s\S]*?)#\+end_export/g,
    (_, properties: string, html: string) => {
      // Check for :noexport: property
      if (properties?.trim().includes(':noexport:')) {
        return '';
      }

      context.exportHtmlBlocks.push({
        html: html.trim(),
        index: exportHtmlIndex,
      });
      return `${MARKERS.EXPORT_HTML_BLOCK}${exportHtmlIndex++}`;
    }
  );

  return result;
}

/**
 * Process generic export blocks in org content
 * Uses a manual parser to handle nested #+end_export correctly
 * and ignores markers inside code blocks
 */
export function processExportBlocks(
  content: string,
  context: BlockContext
): string {
  let result = '';
  let exportIndex = 0;
  let pos = 0;
  let inCodeBlock = false;

  while (pos < content.length) {
    // Track code block state
    const nextCodeBlock = content.indexOf('```', pos);
    const nextBegin = content.indexOf('#+begin_export', pos);

    // Determine what comes next
    let nextPos = -1;
    let nextType = '';

    if (nextCodeBlock !== -1 && (nextPos === -1 || nextCodeBlock < nextPos)) {
      nextPos = nextCodeBlock;
      nextType = 'code';
    }
    if (nextBegin !== -1 && (nextPos === -1 || nextBegin < nextPos)) {
      nextPos = nextBegin;
      nextType = 'begin';
    }

    if (nextPos === -1) {
      // No more markers, add remaining content
      result += content.slice(pos);
      break;
    }

    if (nextType === 'code') {
      // Toggle code block state
      inCodeBlock = !inCodeBlock;
      result += content.slice(pos, nextPos + 3);
      pos = nextPos + 3;
      continue;
    }

    // Found #+begin_export
    if (inCodeBlock) {
      // Inside code block, just copy it
      result += content.slice(pos, nextPos + 1);
      pos = nextPos + 1;
      continue;
    }

    // Parse the begin_export line
    const lineEnd = content.indexOf('\n', nextPos);
    if (lineEnd === -1) break;

    const line = content.slice(nextPos, lineEnd);
    const match = line.match(/#\+begin_export (\w+)(.*)?/);
    if (!match) {
      result += content.slice(pos, nextPos + 1);
      pos = nextPos + 1;
      continue;
    }

    const type = match[1];
    const properties = match[2] || '';

    // Skip html type as it needs special JSX conversion
    if (type === 'html') {
      result += content.slice(pos, lineEnd + 1);
      pos = lineEnd + 1;
      continue;
    }

    // Check for :noexport: property
    if (properties.trim().includes(':noexport:')) {
      // Find the matching end tag and skip the entire block
      const contentStart = lineEnd + 1;
      const endPos = content.indexOf('#+end_export', contentStart);
      if (endPos !== -1) {
        result += content.slice(pos, nextPos); // Add content before block
        pos = endPos + '#+end_export'.length;
      } else {
        result += content.slice(pos, lineEnd + 1);
        pos = lineEnd + 1;
      }
      continue;
    }

    // Add content before this block
    result += content.slice(pos, nextPos);

    // Find the matching #+end_export by counting nesting levels
    // but ignore those inside code blocks (```)
    const contentStart = lineEnd + 1;
    let nestLevel = 1;
    let searchPos = contentStart;
    let blockContent = '';
    let codeBlockState = false;

    while (nestLevel > 0 && searchPos < content.length) {
      const nextCode = content.indexOf('```', searchPos);
      const nextNestBegin = content.indexOf('#+begin_export', searchPos);
      const nextNestEnd = content.indexOf('#+end_export', searchPos);

      // Find the nearest marker
      let nearestPos = -1;
      let nearestType = '';

      if (nextCode !== -1 && (nearestPos === -1 || nextCode < nearestPos)) {
        nearestPos = nextCode;
        nearestType = 'code';
      }
      if (
        nextNestBegin !== -1 &&
        (nearestPos === -1 || nextNestBegin < nearestPos)
      ) {
        nearestPos = nextNestBegin;
        nearestType = 'begin';
      }
      if (
        nextNestEnd !== -1 &&
        (nearestPos === -1 || nextNestEnd < nearestPos)
      ) {
        nearestPos = nextNestEnd;
        nearestType = 'end';
      }

      if (nearestPos === -1) {
        // No closing tag found
        break;
      }

      if (nearestType === 'code') {
        codeBlockState = !codeBlockState;
        searchPos = nearestPos + 3;
      } else if (nearestType === 'begin' && !codeBlockState) {
        nestLevel++;
        searchPos = nearestPos + '#+begin_export'.length;
      } else if (nearestType === 'end' && !codeBlockState) {
        nestLevel--;
        if (nestLevel === 0) {
          blockContent = content.slice(contentStart, nearestPos);
          searchPos = nearestPos + '#+end_export'.length;
        } else {
          searchPos = nearestPos + '#+end_export'.length;
        }
      } else {
        searchPos = nearestPos + 1;
      }
    }

    // Store the block
    context.exportBlocks.push({
      content: blockContent.trim(),
      type: type,
      index: exportIndex,
    });
    result += `${MARKERS.EXPORT_BLOCK}${exportIndex++}`;
    pos = searchPos;
  }

  return result;
}

/**
 * Restore export HTML blocks in markdown
 */
export function restoreExportHtmlBlocks(
  markdown: string,
  context: BlockContext
): string {
  return markdown.replace(
    new RegExp(`${MARKERS.EXPORT_HTML_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      const block = context.exportHtmlBlocks[blockIndex];
      if (!block) return '';

      return htmlToJsx(block.html);
    }
  );
}

/**
 * Restore generic export blocks in markdown
 */
export function restoreExportBlocks(
  markdown: string,
  context: BlockContext
): string {
  return markdown.replace(
    new RegExp(`${MARKERS.EXPORT_BLOCK}(\\d+)`, 'g'),
    (_, index: string) => {
      const blockIndex = parseInt(index, 10);
      const block = context.exportBlocks[blockIndex];
      if (!block) return '';

      return block.content;
    }
  );
}
