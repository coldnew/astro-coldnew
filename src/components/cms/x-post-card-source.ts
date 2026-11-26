import { writeXPostCard, type XPostSnapshot } from './x-post-model';

/** The source card only; AI notes live in private annotations. */
export function xPostCardSource(post: XPostSnapshot) {
  return writeXPostCard(post);
}
