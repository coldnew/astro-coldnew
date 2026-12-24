import type { YooEditor, YooptaContentValue } from '@yoopta/editor';
import { markdown as yooptaMarkdown } from '@yoopta/exports';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  type Descendant as SlateDescendant,
  Editor as SlateEditor,
  Node as SlateNode,
  type Range as SlateRange,
  Transforms as SlateTransforms,
} from 'slate';
import { localDay } from '../../lib/local-day.mjs';
import {
  AI_EDITABLE_TYPES,
  captureBlockRange,
  replaceSelectedText,
} from './ai-scope';
import { uniqueId } from './browser-utils';
import type { Mode } from './editor-catalog';
import {
  buildFrontmatter,
  EMPTY_FORM,
  type FormState,
  type PostDetail,
} from './frontmatter-form';
import type { InlineAiResult } from './InlineAi';
import {
  type InlineAiTarget,
  type InlineAiTrigger,
  isEmptyParagraph,
} from './inline-ai';
import { loadMdx, type MdxSession, saveMdx } from './mdx-adapter';
import { fetchJson } from './request-utils';
import type { SelectionColorTarget } from './SelectionColorPicker';

type AiScope = {
  blockId: string;
  selectedText?: string;
  range?: SlateRange;
};

type InlineAiDeps = {
  mode: Mode;
  mdxSession: RefObject<MdxSession | null>;
  pageLocked: boolean;
  conflict: boolean;
  syntaxError: string;
  editor: YooEditor;
  liveMarkdown: () => string;
  annotationController: { close: () => void };
  setSelectionColors: Dispatch<SetStateAction<SelectionColorTarget | null>>;
  inlineAi: InlineAiTarget | null;
  setInlineAi: Dispatch<SetStateAction<InlineAiTarget | null>>;
  openInlineAiRef: RefObject<
    (trigger: InlineAiTrigger, scope?: AiScope) => boolean
  >;
  inlineSpaceDismissed: RefObject<string | null>;
  blocksSource: (ids: string[]) => string;
  syncingEditor: RefObject<boolean>;
  updateMarkdown: (value: string) => void;
  currentRef: RefObject<{
    markdown: string;
    form: FormState;
    selectedPath: string;
  }>;
  visualInvalid: RefObject<boolean>;
  selectedPath: string;
  form: FormState;
  workspaceDirectories: boolean;
  loadPosts: () => Promise<void>;
  selectPost: (path: string, options: { confirmed: true }) => Promise<boolean>;
  setStatus: Dispatch<SetStateAction<string>>;
};

/**
 * Inline AI in the editor: opening it on a selection, blocks or an empty
 * line, re-reading its target, and putting results into the note. Called on
 * every render of the notes app with that render's state.
 */
export function createInlineAiActions({
  mode,
  mdxSession,
  pageLocked,
  conflict,
  syntaxError,
  editor,
  liveMarkdown,
  annotationController,
  setSelectionColors,
  inlineAi,
  setInlineAi,
  openInlineAiRef,
  inlineSpaceDismissed,
  blocksSource,
  syncingEditor,
  updateMarkdown,
  currentRef,
  visualInvalid,
  selectedPath,
  form,
  workspaceDirectories,
  loadPosts,
  selectPost,
  setStatus,
}: InlineAiDeps) {
  /**
   * Opens inline AI for a selection, one or more blocks, or an empty line. Without a
   * scope it uses the editor's selection or caret, else the last block.
   */
  const openInlineAi = (
    trigger: InlineAiTrigger,
    scope?: {
      blockId?: string;
      blockIds?: string[];
      document?: boolean;
      selectedText?: string;
      range?: SlateRange;
    }
  ) => {
    if (
      mode !== 'visual' ||
      !mdxSession.current ||
      pageLocked ||
      conflict ||
      syntaxError
    )
      return false;
    const value = editor.getEditorValue();
    if (scope?.document) {
      const first = Object.values(value).sort(
        (a, b) => a.meta.order - b.meta.order
      )[0];
      const body = liveMarkdown();
      if (!first || !body.trim() || body === '\0') return false;
      annotationController.close();
      setSelectionColors(null);
      setInlineAi({
        kind: 'document',
        blockId: first.id,
        text: body,
        body,
        trigger,
      });
      return true;
    }
    const selectedOrders = editor.path.selected ?? [];
    const scopedIds =
      scope?.blockIds ??
      (selectedOrders.length > 1
        ? Object.values(value)
            .filter((block) => selectedOrders.includes(block.meta.order))
            .map((block) => block.id)
        : []);
    const selectedBlocks = [...new Set(scopedIds)]
      .map((id) => value[id])
      .filter((block) => block !== undefined)
      .sort((a, b) => a.meta.order - b.meta.order);
    if (selectedBlocks.length > 1) {
      const blockIds = selectedBlocks.map((block) => block.id);
      annotationController.close();
      setSelectionColors(null);
      setInlineAi({
        kind: 'blocks',
        blockId: blockIds.at(-1) ?? '',
        blockIds,
        text: blocksSource(blockIds),
        body: liveMarkdown(),
        trigger,
      });
      return true;
    }
    let blockId: string | undefined = scope?.blockId ?? selectedBlocks[0]?.id;
    let text = scope?.selectedText ?? '';
    let range = scope?.range;
    const selection = window.getSelection();
    const root = editor.refElement;
    const inside = (node: Node | null | undefined) =>
      Boolean(node && root?.contains(node));
    const blockOf = (node: Node | null | undefined) =>
      (node instanceof Element
        ? node
        : node?.parentElement
      )?.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset.yooptaBlockId;
    if (!blockId && selection?.rangeCount && inside(selection.anchorNode)) {
      const current = selection.getRangeAt(0);
      blockId = blockOf(current.endContainer);
      if (
        blockId &&
        !selection.isCollapsed &&
        inside(current.startContainer) &&
        inside(current.endContainer)
      ) {
        text = selection.toString();
        range = captureBlockRange(editor, blockId, text);
      }
    }
    if (!blockId && typeof editor.path.current === 'number')
      blockId = Object.values(value).find(
        (block) => block.meta.order === editor.path.current
      )?.id;
    if (!blockId)
      blockId = Object.values(value).sort(
        (a, b) => b.meta.order - a.meta.order
      )[0]?.id;
    const block = blockId ? value[blockId] : undefined;
    if (!block) return false;
    const slate = editor.blockEditorsMap[block.id];
    const empty =
      !text.trim() &&
      isEmptyParagraph(block.type, slate?.children ?? block.value);
    const kind = text.trim() ? 'selection' : empty ? 'empty' : 'block';
    let blockText = '';
    if (kind === 'block') {
      try {
        blockText = saveMdx(
          { [block.id]: block },
          mdxSession.current,
          (blocks) => yooptaMarkdown.serialize(editor, blocks)
        ).trim();
      } catch {
        blockText = slate ? SlateNode.string(slate) : '';
      }
    }
    annotationController.close();
    setSelectionColors(null);
    setInlineAi({
      kind,
      blockId: block.id,
      text: kind === 'selection' ? text : blockText,
      range: kind === 'selection' ? range : undefined,
      body: liveMarkdown(),
      trigger,
    });
    return true;
  };
  openInlineAiRef.current = openInlineAi;
  const openScopedAi = (scope: {
    blockId: string;
    selectedText?: string;
    range?: SlateRange;
  }) => openInlineAi('menu', scope);
  const openBlocksAi = (ids: string[]) =>
    openInlineAi('menu', { blockIds: ids });
  const openSelectionAi = () => {
    openInlineAi('toolbar');
  };
  const closeInlineAi = (reason: 'discard' | 'applied') => {
    const target = inlineAi;
    setInlineAi(null);
    if (!target || reason !== 'discard') return;
    if (target.trigger === 'space')
      inlineSpaceDismissed.current = target.blockId;
    // Focus returns at once, so the next key lands in the note.
    if (editor.getEditorValue()[target.blockId])
      editor.focusBlock(target.blockId, { waitExecution: false });
  };
  /**
   * Re-reads the target when a request starts: the note may have changed
   * since inline AI opened (e.g. the /ai text was just removed).
   */
  const refreshInlineAi = () => {
    const target = inlineAi;
    if (!target || !mdxSession.current) return null;
    const body = liveMarkdown();
    const block = editor.getEditorValue()[target.blockId];
    const slate = editor.blockEditorsMap[target.blockId];
    if (!block || !slate) return null;
    let next: InlineAiTarget = { ...target, body };
    if (target.kind === 'document') {
      next.text = body;
    } else if (target.kind === 'blocks') {
      const ids = target.blockIds ?? [];
      if (ids.length < 2 || ids.some((id) => !editor.getEditorValue()[id]))
        return null;
      next.text = blocksSource(ids);
    } else if (target.kind === 'block') {
      try {
        next.text = saveMdx(
          { [block.id]: block },
          mdxSession.current,
          (blocks) => yooptaMarkdown.serialize(editor, blocks)
        ).trim();
      } catch {
        next.text = SlateNode.string(slate);
      }
    } else if (target.kind === 'selection' && target.range) {
      try {
        if (SlateEditor.string(slate, target.range) !== target.text)
          next = { ...next, range: undefined };
      } catch {
        next = { ...next, range: undefined };
      }
    }
    setInlineAi(next);
    return next;
  };
  /** Puts parsed AI blocks at `at`, optionally replacing selected blocks. */
  const insertAiBlocks = (
    source: string,
    at: number,
    remove?: string | string[]
  ) => {
    if (!mdxSession.current) return '';
    const addition = loadMdx(source, mdxSession.current.format);
    const blocks = Object.values(addition.value).sort(
      (a, b) => a.meta.order - b.meta.order
    );
    if (!blocks.length) return '';
    const current = editor.getEditorValue();
    const removeIds = (Array.isArray(remove) ? remove : remove ? [remove] : [])
      .filter((id) => current[id])
      .sort((a, b) => current[b].meta.order - current[a].meta.order);
    const insertAt = removeIds.length
      ? Math.min(...removeIds.map((id) => current[id].meta.order))
      : at;
    for (const [id, block] of addition.session.originals)
      mdxSession.current.originals.set(id, {
        ...block,
        prefix: '\n\n',
        order: -2,
      });
    let last = '';
    syncingEditor.current = true;
    try {
      editor.batchOperations(() => {
        for (const id of removeIds) editor.deleteBlock({ blockId: id });
        blocks.forEach((block, index) => {
          last = editor.insertBlock(block.type, {
            at: insertAt + index,
            blockData: { id: block.id, value: block.value },
          });
        });
      });
      updateMarkdown(
        saveMdx(editor.getEditorValue(), mdxSession.current, (all) =>
          yooptaMarkdown.serialize(editor, all)
        )
      );
    } finally {
      syncingEditor.current = false;
    }
    return last;
  };
  /** 取代 or 插入 an inline AI result; returns an error, or '' when applied. */
  const applyInlineAi = (
    result: InlineAiResult,
    place: 'replace' | 'insert'
  ): string => {
    const target = inlineAi;
    if (!target || !mdxSession.current) return '這篇筆記目前無法編輯';
    if (pageLocked) return '筆記已鎖定，無法套用';
    if (
      liveMarkdown() !== target.body ||
      currentRef.current.markdown !== target.body ||
      visualInvalid.current ||
      conflict
    )
      return '筆記已變更，請再試一次以取得最新結果';
    const block = editor.getEditorValue()[target.blockId];
    const slate = editor.blockEditorsMap[target.blockId];
    if (!block || !slate) return '原本的區塊已不存在';
    let parsed: YooptaContentValue = {};
    try {
      parsed = loadMdx(result.mdx, mdxSession.current.format).value;
    } catch {
      return 'AI 結果無法加入筆記，請複製文字後手動編輯';
    }
    const blocks = Object.values(parsed).sort(
      (a, b) => a.meta.order - b.meta.order
    );
    if (!blocks.length) return 'AI 沒有產生可加入的內容';
    if (target.kind === 'blocks') {
      const ids = target.blockIds ?? [];
      const selected = ids.map((id) => editor.getEditorValue()[id]);
      if (ids.length < 2 || selected.some((item) => !item))
        return '選取的區塊已變更，請重新選取';
      const orders = selected.map((item) => item.meta.order);
      const last =
        place === 'replace'
          ? insertAiBlocks(result.mdx, Math.min(...orders), ids)
          : insertAiBlocks(result.mdx, Math.max(...orders) + 1);
      if (!last) return 'AI 結果無法加入筆記';
      requestAnimationFrame(() =>
        editor.focusBlock(last, { waitExecution: false })
      );
      return '';
    }
    const single =
      blocks.length === 1 && blocks[0].type === 'Paragraph'
        ? structuredClone(
            (blocks[0].value[0] as { children: SlateDescendant[] }).children
          )
        : null;
    if (place === 'replace') {
      if (target.kind === 'selection') {
        if (blocks.some((candidate) => candidate.type === 'Image'))
          return '圖片區塊請選擇「插入下方」';
        const range = target.range;
        if (!range || !AI_EDITABLE_TYPES.has(block.type))
          return '這段選取無法直接取代，請改用插入下方';
        if (SlateEditor.string(slate, range) !== target.text)
          return '選取範圍已變更，請重新選取';
        SlateEditor.withoutNormalizing(slate, () => {
          if (single) SlateTransforms.insertNodes(slate, single, { at: range });
          else replaceSelectedText(slate, range, result.text);
        });
        return '';
      }
      if (target.kind === 'block') {
        if (single && AI_EDITABLE_TYPES.has(block.type)) {
          SlateEditor.withoutNormalizing(slate, () => {
            SlateTransforms.insertNodes(slate, single, {
              at: SlateEditor.range(slate, []),
            });
          });
          return '';
        }
        const last = insertAiBlocks(result.mdx, block.meta.order, block.id);
        if (last)
          requestAnimationFrame(() =>
            editor.focusBlock(last, { waitExecution: false })
          );
        return last ? '' : 'AI 結果無法加入筆記';
      }
    }
    const last =
      target.kind === 'empty'
        ? insertAiBlocks(result.mdx, block.meta.order, block.id)
        : insertAiBlocks(result.mdx, block.meta.order + 1);
    if (!last) return 'AI 結果無法加入筆記';
    requestAnimationFrame(() =>
      editor.focusBlock(last, { waitExecution: false })
    );
    return '';
  };
  const saveAiArticleDraft = async (
    result: InlineAiResult
  ): Promise<string> => {
    const target = inlineAi;
    if (!target || target.kind !== 'document' || !selectedPath)
      return '請先開啟文章再建立另一版本草稿';
    if (pageLocked || conflict || visualInvalid.current)
      return '目前無法建立草稿，請先排除編輯問題';
    if (liveMarkdown() !== target.body) return '文章已變更，請重新產生另一版本';
    const body = result.mdx.trim();
    if (!body) return 'AI 沒有產生可儲存的草稿';
    try {
      if (!Object.keys(loadMdx(body, 'mdx').value).length)
        return 'AI 沒有產生可編輯的內容';
    } catch {
      return 'AI 結果無法載入 Yoopta，請調整後再試';
    }
    const title = `${form.title.trim() || '未命名文章'}（AI 草稿）`;
    try {
      const payload = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/page',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            path: workspaceDirectories ? undefined : `note-${uniqueId()}.mdx`,
            frontmatter: {
              ...buildFrontmatter({
                ...EMPTY_FORM,
                workspaceId: form.workspaceId,
                title,
                date: localDay(),
                tags: form.tags,
                category: form.category,
              }),
              published: false,
            },
            markdown: `${body}\n`,
          }),
        }
      );
      await loadPosts();
      const opened = await selectPost(payload.post.path, { confirmed: true });
      if (!opened) setStatus(`已建立私人草稿「${title}」，可從頁面清單開啟`);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  };
  return {
    openInlineAi,
    openScopedAi,
    openBlocksAi,
    openSelectionAi,
    closeInlineAi,
    refreshInlineAi,
    insertAiBlocks,
    applyInlineAi,
    saveAiArticleDraft,
  };
}
