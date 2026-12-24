// @ts-check
import { ContentError } from './content-errors.mjs';

const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s)/;

/**
 * Checks or unchecks the GFM task on `line` (1-based, in the page body).
 * The line must still be that task; anything else is a conflict, so a stale
 * task list never edits the wrong line.
 *
 * @param {string} markdown
 * @param {number} line
 * @param {boolean} checked
 * @param {string} [expectedText]
 */
export function toggleTaskLine(markdown, line, checked, expectedText = '') {
  const lines = markdown.split('\n');
  const current = lines[line - 1];
  const match = current === undefined ? null : TASK.exec(current);
  if (!match) throw new ContentError('這一行已不是待辦，請重新整理', 409);
  if (expectedText && !current.includes(expectedText.slice(0, 40)))
    throw new ContentError('待辦內容已變更，請重新整理', 409);
  lines[line - 1] =
    match[1] +
    (checked ? 'x' : ' ') +
    match[3] +
    current.slice(match[0].length);
  return lines.join('\n');
}
