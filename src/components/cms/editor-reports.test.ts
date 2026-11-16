import type { YooEditor } from '@yoopta/editor';
import { describe, expect, it } from 'vitest';
import {
  flushBlockReports,
  ignoreSupersededReports,
  unreportedBlocks,
} from './editor-reports';

type Nodes = { text: string }[];
type Remote = { revision: string; text: string };

/**
 * The editor as the app sees it in a browser with `scheduler.postTask`: Slate
 * holds typed text at once, the document and `onChange` follow from a queue.
 */
function workspace(base: Remote, guarded = true) {
  const id = 'block';
  const slate = { children: [{ text: base.text }] as Nodes };
  const value: Record<
    string,
    { id: string; value: Nodes; meta: { order: number } }
  > = { [id]: { id, value: slate.children, meta: { order: 0 } } };
  const deferred: (() => void)[] = [];
  const reports: string[] = [];
  const app = { recorded: base.text, revision: base.revision, dirty: false };
  const editor = {
    blockEditorsMap: { [id]: slate },
    getEditorValue: () => value,
    updateBlock: (block: string, data: { value?: Nodes; meta?: object }) => {
      if (!value[block]) return;
      if (data.value) value[block].value = data.value;
      if (data.meta) Object.assign(value[block].meta, data.meta);
      // CmsApp.onEditorChange: differing text is recorded and marks the page dirty.
      const text = value[id].value.map((node) => node.text).join('');
      reports.push(text);
      if (text === app.recorded) return;
      app.recorded = text;
      app.dirty = true;
    },
  } as unknown as YooEditor;
  if (guarded) ignoreSupersededReports(editor);
  const live = () => slate.children.map((node) => node.text).join('');
  return {
    app,
    editor,
    reports,
    live,
    order: () => value[id].meta.order,
    /** A keystroke: Slate changes now, Yoopta queues the report. */
    edit(text: string) {
      const typed: Nodes = [{ text }];
      slate.children = typed;
      deferred.push(() => editor.updateBlock(id, { value: typed as never }));
    },
    type(text: string) {
      this.edit(live() + text);
    },
    runDeferred() {
      for (const report of deferred.splice(0)) report();
    },
    /** syncRemotePage once the newer revision has been read. */
    receive(remote: Remote, flush = true) {
      if (flush) flushBlockReports(editor);
      if (app.dirty) return 'conflict' as const;
      const loaded: Nodes = [{ text: remote.text }];
      slate.children = loaded;
      value[id].value = loaded;
      app.recorded = remote.text;
      app.revision = remote.revision;
      return 'adopted' as const;
    },
    /** What autosave would send, or nothing for a clean page. */
    save: () =>
      app.dirty ? { revision: app.revision, text: app.recorded } : undefined,
  };
}

const base = { revision: 'r1', text: 'Base.' };
const remote = { revision: 'r2', text: 'Remote.' };

describe('a remote revision arriving around local typing', () => {
  it('replaces a page nobody typed in, without a conflict', () => {
    const page = workspace(base);
    expect(page.receive(remote)).toBe('adopted');
    page.runDeferred();
    expect(page.live()).toBe('Remote.');
    expect(page.save()).toBeUndefined();
  });

  it('keeps typing that preceded the read but was not reported yet', () => {
    const page = workspace(base);
    page.type(' Mine.');
    // The read starts and resolves before the background report runs.
    expect(page.app.dirty).toBe(false);
    expect(page.receive(remote)).toBe('conflict');
    page.runDeferred();
    expect(page.live()).toBe('Base. Mine.');
    expect(page.save()).toEqual({ revision: 'r1', text: 'Base. Mine.' });
  });

  it('keeps typing that arrived while the read was in flight', () => {
    const page = workspace(base);
    const read = Promise.resolve(remote);
    page.type(' Mi');
    page.type('ne.');
    return read.then((post) => {
      expect(page.receive(post)).toBe('conflict');
      page.runDeferred();
      expect(page.save()).toEqual({ revision: 'r1', text: 'Base. Mine.' });
    });
  });

  it('keeps typing between the response and the decision to adopt', async () => {
    const page = workspace(base);
    const post = await Promise.resolve(remote);
    page.type(' Mine.');
    expect(page.receive(post)).toBe('conflict');
    expect(page.app.revision).toBe('r1');
    expect(page.live()).toBe('Base. Mine.');
  });

  it('bases typing after adoption on the adopted revision', () => {
    const page = workspace(base);
    expect(page.receive(remote)).toBe('adopted');
    page.type(' Mine.');
    page.runDeferred();
    expect(page.save()).toEqual({ revision: 'r2', text: 'Remote. Mine.' });
  });

  it('does not let reports queued before adoption restore the old text', () => {
    const page = workspace(base);
    page.type('x');
    page.edit('Base.');
    // Typed and deleted again: nothing local to keep, two reports still queued.
    expect(page.receive(remote)).toBe('adopted');
    page.runDeferred();
    expect(page.live()).toBe('Remote.');
    expect(page.app.recorded).toBe('Remote.');
    expect(page.save()).toBeUndefined();
  });

  it('shows the hole each part closes', () => {
    // Neither part: the read wins, then queued reports save old text as r2.
    const neither = workspace(base, false);
    neither.type(' Mine.');
    expect(neither.receive(remote, false)).toBe('adopted');
    neither.runDeferred();
    expect(neither.live()).toBe('Remote.');
    expect(neither.save()).toEqual({ revision: 'r2', text: 'Base. Mine.' });
    // Flushing without the guard still loses the remote text to queued reports.
    const unguarded = workspace(base, false);
    unguarded.type('x');
    unguarded.edit('Base.');
    expect(unguarded.receive(remote)).toBe('adopted');
    unguarded.runDeferred();
    expect(unguarded.save()).toEqual({ revision: 'r2', text: 'Base.' });
  });
});

describe('block reports', () => {
  it('lists and reports only blocks whose Slate content is ahead', () => {
    const page = workspace(base);
    expect(unreportedBlocks(page.editor)).toEqual([]);
    expect(flushBlockReports(page.editor)).toEqual([]);
    expect(page.reports).toEqual([]);
    page.type(' Mine.');
    expect(unreportedBlocks(page.editor)).toEqual(['block']);
    expect(flushBlockReports(page.editor)).toEqual(['block']);
    expect(page.reports).toEqual(['Base. Mine.']);
    expect(unreportedBlocks(page.editor)).toEqual([]);
  });

  it('applies only the report that matches the live block', () => {
    const page = workspace(base);
    page.type('a');
    page.type('b');
    page.type('c');
    page.runDeferred();
    expect(page.reports).toEqual(['Base.abc']);
    expect(page.app.recorded).toBe('Base.abc');
  });

  it('keeps metadata from a report whose value was superseded', () => {
    const page = workspace(base);
    page.type('a');
    page.editor.updateBlock('block', {
      value: [{ text: 'stale' }] as never,
      meta: { order: 3 } as never,
    });
    expect(page.order()).toBe(3);
    expect(page.app.recorded).toBe('Base.');
    page.editor.updateBlock('block', { meta: { order: 1 } as never });
    expect(page.order()).toBe(1);
    // A block that no longer exists is left to the editor to reject.
    page.editor.updateBlock('gone', { value: [{ text: 'x' }] as never });
    expect(page.app.recorded).toBe('Base.');
  });
});
