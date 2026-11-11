import type { YooEditor } from '@yoopta/editor';
import { Editor as SlateEditor, type Range as SlateRange } from 'slate';
import { type GitHubCardData, githubRepository } from '../../lib/github-card';
import { componentByName, writeComponent } from './component-registry';
import { loadMdx } from './mdx-adapter';

/**
 * The repository a right-click can turn into a GitHub card: the selected
 * text itself when it is a repository URL, else the link under the
 * selection. Issues, profiles and file URLs are not cards.
 */
export function githubCandidate(selectedText: string, linkUrl = '') {
  for (const value of [selectedText.trim(), linkUrl.trim()]) {
    if (!value || /\s/.test(value)) continue;
    try {
      return githubRepository(value).url;
    } catch {
      /* Not a repository root. */
    }
  }
}

/** Card props from a fetched card; empty values are left out of the MDX. */
export function cardProps(url: string, card?: Partial<GitHubCardData>) {
  const props: Record<string, string | true> = { url };
  for (const [key, value] of Object.entries(card ?? {})) {
    if (key === 'url') continue;
    if (value === true) props[key] = true;
    else if (typeof value === 'string' && value) props[key] = value;
  }
  return props;
}

export function githubCardBlock(props: Record<string, string | true>) {
  const spec = componentByName('GitHubCard');
  if (!spec) throw new Error('GitHub 卡片元件不存在');
  const block = Object.values(loadMdx(writeComponent(spec, props)).value)[0];
  if (!block || block.type !== spec.block)
    throw new Error('無法建立 GitHub 卡片');
  return block;
}

/**
 * Inserts the card for the selection in `blockId`. A paragraph that holds
 * nothing but the link becomes the card; otherwise the text is kept and the
 * card goes right below it, so no words are lost.
 */
export function insertGitHubCard(
  editor: YooEditor,
  blockId: string,
  range: SlateRange | undefined,
  props: Record<string, string | true>
) {
  const current = editor.getEditorValue()[blockId];
  const slate = editor.blockEditorsMap[blockId];
  if (!current || !slate) throw new Error('找不到原本的段落');
  const block = githubCardBlock(props);
  const whole = SlateEditor.string(slate, []).trim();
  const selected = range ? SlateEditor.string(slate, range).trim() : '';
  const replace =
    current.type === 'Paragraph' &&
    Boolean(whole) &&
    (whole === selected || githubCandidate(whole) === props.url);
  const at = current.meta.order;
  editor.batchOperations(() => {
    if (replace) editor.deleteBlock({ blockId });
    editor.insertBlock(block.type, {
      at: replace ? at : at + 1,
      elements: block.value[0] as any,
    });
  });
  return { replaced: replace };
}

/** Repository details from the notes server; the card still works without. */
export async function fetchGitHubCard(url: string) {
  try {
    const response = await fetch('/api/workspace/github', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(15000),
    });
    const result = (await response.json()) as {
      card?: GitHubCardData;
      warning?: string;
      error?: string;
    };
    if (!response.ok || !result.card)
      return {
        props: cardProps(url),
        warning: result.error || '無法擷取 GitHub repo。',
      };
    if (
      githubRepository(result.card.url).url.toLowerCase() !== url.toLowerCase()
    )
      return { props: cardProps(url), warning: 'GitHub repo 身分未能確認。' };
    return {
      props: cardProps(result.card.url, result.card),
      warning: result.warning,
    };
  } catch (reason) {
    return {
      props: cardProps(url),
      warning: reason instanceof Error ? reason.message : String(reason),
    };
  }
}
