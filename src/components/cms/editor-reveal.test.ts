import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  restoreScroll,
  revealInEditor,
  visualEditorRoot,
} from './editor-reveal';

/** Queued animation frames, run one at a time by the test. */
let frames: Array<() => void> = [];
const frame = () => frames.shift()?.();

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => {
    frames.push(callback);
    return frames.length;
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Block = {
  textContent: string | null;
  querySelector: (selector: string) => unknown;
  scrollIntoView: ReturnType<typeof vi.fn>;
  classList: {
    add: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };
};

const block = (textContent: string | null, heading = false): Block => ({
  textContent,
  querySelector: () => (heading ? {} : null),
  scrollIntoView: vi.fn(),
  classList: { add: vi.fn(), remove: vi.fn() },
});

/** A page whose blocks can change between frames. */
const stubPage = (blocks: Block[]) => {
  const page = { blocks };
  const timers: Array<{ run: () => void; delay: number }> = [];
  const querySelectorAll = vi.fn(() => page.blocks);
  vi.stubGlobal('document', { querySelectorAll });
  vi.stubGlobal('window', {
    setTimeout: (run: () => void, delay: number) => timers.push({ run, delay }),
  });
  return { page, timers, querySelectorAll };
};

describe('visualEditorRoot', () => {
  it('looks up the visual editor element', () => {
    const root = {};
    const querySelector = vi.fn(() => root);
    vi.stubGlobal('document', { querySelector });
    expect(visualEditorRoot()).toBe(root);
    expect(querySelector).toHaveBeenCalledWith('.cms-editor .yoopta-editor');
  });
});

describe('revealInEditor', () => {
  it('waits a frame, then shows and flashes the first block with the text', () => {
    const [intro, first, second] = [
      block('Intro'),
      block('About Ｒｅａｃｔ hooks'),
      block('More react'),
    ];
    const { timers, querySelectorAll } = stubPage([intro, first, second]);
    revealInEditor('REACT');
    expect(querySelectorAll).not.toHaveBeenCalled();
    frame();
    expect(querySelectorAll).toHaveBeenCalledWith('[data-yoopta-block-id]');
    expect(first.scrollIntoView).toHaveBeenCalledWith({ block: 'center' });
    expect(first.classList.add).toHaveBeenCalledWith('cms-search-hit');
    expect(intro.scrollIntoView).not.toHaveBeenCalled();
    expect(second.scrollIntoView).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
    // The flash is removed two seconds later.
    expect(timers).toHaveLength(1);
    expect(timers[0].delay).toBe(2000);
    expect(first.classList.remove).not.toHaveBeenCalled();
    timers[0].run();
    expect(first.classList.remove).toHaveBeenCalledWith('cms-search-hit');
  });

  it('matches the first block for an empty term', () => {
    const first = block(null);
    stubPage([first, block('text')]);
    revealInEditor('');
    frame();
    expect(first.scrollIntoView).toHaveBeenCalled();
  });

  it('matches only the heading itself for a heading target', () => {
    const [mention, partial, heading] = [
      block('Setup'),
      block('Setup notes', true),
      block('  SETUP ', true),
    ];
    stubPage([mention, partial, heading]);
    revealInEditor(' setup', true);
    frame();
    expect(mention.scrollIntoView).not.toHaveBeenCalled();
    expect(partial.scrollIntoView).not.toHaveBeenCalled();
    expect(heading.scrollIntoView).toHaveBeenCalled();
  });

  it('keeps looking while the page renders', () => {
    const { page } = stubPage([]);
    const late = block('needle');
    revealInEditor('needle');
    frame();
    frame();
    expect(frames).toHaveLength(1);
    page.blocks = [late];
    frame();
    expect(late.scrollIntoView).toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });

  it('gives up after three seconds', () => {
    stubPage([block('other')]);
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    revealInEditor('needle');
    now.mockReturnValue(3999);
    frame();
    expect(frames).toHaveLength(1);
    now.mockReturnValue(4000);
    frame();
    expect(frames).toHaveLength(0);
  });
});

describe('restoreScroll', () => {
  const stubWindow = (scrollHeight: number, innerHeight: number) => {
    const root = { scrollHeight };
    const scrollTo = vi.fn();
    vi.stubGlobal('document', { documentElement: root });
    vi.stubGlobal('window', { innerHeight, scrollTo });
    return { root, scrollTo };
  };

  it('scrolls on the next frame when the position is reachable', () => {
    const { scrollTo } = stubWindow(1500, 500);
    restoreScroll(1000);
    expect(scrollTo).not.toHaveBeenCalled();
    frame();
    expect(scrollTo).toHaveBeenCalledWith(0, 1000);
    expect(frames).toHaveLength(0);
  });

  it('waits until the page has grown tall enough', () => {
    const { root, scrollTo } = stubWindow(1499, 500);
    restoreScroll(1000);
    frame();
    frame();
    expect(scrollTo).not.toHaveBeenCalled();
    root.scrollHeight = 1500;
    frame();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(0, 1000);
  });

  it('scrolls anyway on the 32nd frame', () => {
    const { scrollTo } = stubWindow(600, 500);
    restoreScroll(1000);
    for (let count = 0; count < 31; count++) frame();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(frames).toHaveLength(1);
    frame();
    expect(scrollTo).toHaveBeenCalledWith(0, 1000);
    expect(frames).toHaveLength(0);
  });
});
