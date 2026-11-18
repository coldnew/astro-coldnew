import { aiTextToMdx } from './ai-text';
import { writeXPostCard, type XPostSnapshot } from './x-post-model';

/** An X post card, followed by the AI's notes on it when there are any. */
export function xPostCardSource(post: XPostSnapshot, summary = '') {
  const card = writeXPostCard(post);
  return summary.trim()
    ? `${card}\n\n### AI 整理\n\n${aiTextToMdx(summary)}`
    : card;
}
