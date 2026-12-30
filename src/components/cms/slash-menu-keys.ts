import type { KeyboardEvent } from 'react';
import { type Editor, Node as SlateNode, Transforms } from 'slate';
import { type SlashCommandItem, slashItemsFor } from './editor-catalog';
import { slashCompletion } from './slash-complete';

type SlashMenu = { search: string; selected: number };

/**
 * Keys while the / menu is open: arrows move, Enter applies, Tab completes
 * the typed name, Escape closes; other keys re-read the typed search.
 */
export function handleSlashMenuKey(
  event: KeyboardEvent,
  {
    slate,
    search,
    selected,
    filtered,
    available,
    setMenu,
    apply,
    close,
    resync,
  }: SlashMenu & {
    /** The Slate editor of the block holding the slash. */
    slate: Editor | undefined;
    filtered: SlashCommandItem[];
    available: readonly SlashCommandItem[];
    setMenu: (patch: (current: SlashMenu) => Partial<SlashMenu>) => void;
    apply: (item: SlashCommandItem) => void;
    close: () => void;
    resync: () => void;
  }
) {
  // Keys that confirm an IME candidate belong to the IME, not the menu.
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    setMenu((current) => ({
      selected:
        filtered.length > 0 ? (current.selected + 1) % filtered.length : 0,
    }));
    return;
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault();
    setMenu((current) => ({
      selected:
        filtered.length > 0
          ? (current.selected - 1 + filtered.length) % filtered.length
          : 0,
    }));
    return;
  }

  if (event.key === 'Enter') {
    // The last keystroke may not have reached the menu yet: filter by the
    // text as it is now, keeping the highlighted item when nothing changed.
    // Read the editor's model, as Tab does: the page's text can lag a
    // render behind it, and Enter would then pick from the full list.
    const text = slate ? SlateNode.string(slate) : '';
    const live =
      text.lastIndexOf('/') >= 0
        ? text.slice(text.lastIndexOf('/') + 1).trimStart()
        : search;
    const item =
      live === search ? filtered[selected] : slashItemsFor(live, available)[0];
    if (item) {
      event.preventDefault();
      // Lists would otherwise also start a new item on this Enter.
      event.stopPropagation();
      apply(item);
    }
    return;
  }

  if (event.key === 'Tab' && !event.shiftKey) {
    // Tab completes the typed name, as in a shell: /lin → /link.
    // It never indents or leaves the note while the menu is open.
    event.preventDefault();
    event.stopPropagation();
    const text = slate ? SlateNode.string(slate) : '';
    const slash = text.lastIndexOf('/');
    if (!slate || slash < 0 || !slate.selection) return;
    const live = text.slice(slash + 1);
    const items = live === search ? filtered : slashItemsFor(live, available);
    const highlighted = items[live === search ? selected : 0];
    // A complete /tag opens its picker; partial names still complete.
    if (
      highlighted?.id === 'PageTags' &&
      /^(tag|tags|標籤)$/i.test(live.trim())
    ) {
      apply(highlighted);
      return;
    }
    const completion = slashCompletion(
      live,
      live === search ? filtered : slashItemsFor(live, available),
      live === search ? selected : 0
    );
    if (!completion) return;
    Transforms.insertText(slate, completion.text.slice(live.trim().length));
    const nextSearch = completion.text;
    const nextSelected = Math.max(
      0,
      slashItemsFor(nextSearch, available).findIndex(
        (item) => item.id === completion.item.id
      )
    );
    setMenu(() => ({ search: nextSearch, selected: nextSelected }));
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    close();
    return;
  }

  resync();
}

type LinkMenuState = {
  blockId: string;
  path: number[];
  start: number;
  selected: number;
};

/**
 * Keys for the open `[[` / `@` / `:` / `#` menu: arrows move, Enter or Tab
 * picks (or closes an empty menu), Escape dismisses this trigger. Returns
 * whether the key was handled.
 */
export function handleLinkMenuKey<M extends LinkMenuState, C>(
  event: KeyboardEvent<HTMLElement>,
  menu: M,
  choices: C[],
  actions: {
    setMenu: (menu: M | null) => void;
    choose: (choice: C) => void;
    dismiss: (trigger: string) => void;
  }
) {
  const count = choices.length;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (count)
      actions.setMenu({
        ...menu,
        selected:
          (menu.selected + (event.key === 'ArrowDown' ? 1 : -1) + count) %
          count,
      });
    return true;
  }
  if (event.key === 'Enter' || event.key === 'Tab') {
    const choice = choices[menu.selected];
    if (choice) {
      event.preventDefault();
      event.stopPropagation();
      actions.choose(choice);
      return true;
    }
    // Nothing to choose: the key keeps its usual meaning.
    actions.setMenu(null);
    return true;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    actions.dismiss(`${menu.blockId}:${menu.path.join()}:${menu.start}`);
    actions.setMenu(null);
    return true;
  }
  return false;
}
