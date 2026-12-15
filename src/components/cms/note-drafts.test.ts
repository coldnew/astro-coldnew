import { describe, expect, it } from 'vitest';
import {
  decideDraft,
  draftKey,
  draftSession,
  memoryDraftStore,
  type NoteDraft,
  obsoleteDrafts,
} from './note-drafts';

const draft = (patch: Partial<NoteDraft>): NoteDraft => ({
  key: draftKey(patch.page ?? 'p1', patch.session ?? 's1'),
  page: 'p1',
  session: 's1',
  workspaceId: 'w',
  path: 'w/a.mdx',
  baseRevision: 'r1',
  markdown: 'edited',
  form: { title: 'A' },
  updatedAt: '2026-11-06T01:00:00Z',
  ...patch,
});
const page = {
  id: 'p1',
  revision: 'r1',
  markdown: 'saved',
  form: { title: 'A' },
};

describe('decideDraft', () => {
  it('reads a predecessor without granting it the current writer slot', () => {
    const previous = draft({ session: 'previous' });
    expect(decideDraft([previous], page, 'writer', 'previous')).toMatchObject({
      action: 'offer',
      draft: { session: 'previous' },
    });
    const owned = draft({ session: 'writer', markdown: 'current writer' });
    expect(
      decideDraft([previous, owned], page, 'writer', 'previous')
    ).toMatchObject({ action: 'restore', draft: { session: 'writer' } });
    expect(
      decideDraft([{ ...previous, retained: true }], page, 'writer', 'previous')
        .action
    ).toBe('offer');
    expect(
      decideDraft(
        [{ ...previous, baseRevision: 'old' }],
        page,
        'writer',
        'previous'
      ).action
    ).toBe('offer');
  });
  it('resumes a lone draft whose writer is gone, as after iOS kills the app', () => {
    const dead = draft({ session: 'dead' });
    const gone = (s: string) => s === 'dead';
    expect(decideDraft([dead], page, 'writer', undefined, gone)).toMatchObject({
      action: 'restore',
      draft: { session: 'dead' },
    });
    // Live writers, unknown liveness, stale bases and competing drafts still ask.
    expect(decideDraft([dead], page, 'writer').action).toBe('offer');
    expect(
      decideDraft([dead], page, 'writer', undefined, () => false).action
    ).toBe('offer');
    expect(
      decideDraft(
        [{ ...dead, baseRevision: 'old' }],
        page,
        'writer',
        undefined,
        gone
      ).action
    ).toBe('offer');
    expect(
      decideDraft(
        [dead, draft({ session: 'other', markdown: 'other edit' })],
        page,
        'writer',
        undefined,
        () => true
      ).action
    ).toBe('offer');
  });
  it('does not retire an unapplied future merge just because the source matches disk', () => {
    const proposal = draft({
      markdown: page.markdown,
      form: page.form,
      mergeDraft: { version: 9, opaque: 'keep' },
    });
    expect(decideDraft([proposal], page, 's1').action).toBe('offer');
    expect(obsoleteDrafts([proposal], page)).toEqual([]);
  });
  it('offers retained drafts without auto-restoring or cleaning even a pending own request', () => {
    const retained = draft({
      retained: true,
      pendingSave: { opaque: true },
      baseRevision: page.revision,
      markdown: page.markdown,
      form: page.form,
    });
    expect(decideDraft([retained], page, 's1').action).toBe('offer');
    expect(obsoleteDrafts([retained], page)).toEqual([]);
    const identical = { ...retained, pendingSave: undefined };
    expect(decideDraft([identical], page, 's1').action).toBe('offer');
    expect(obsoleteDrafts([identical], page)).toEqual([]);
  });
  it('restores silently only for the same tab and server version', () => {
    expect(decideDraft([draft({})], page, 's1')).toMatchObject({
      action: 'restore',
    });
    expect(decideDraft([draft({})], page, 'other-tab')).toMatchObject({
      action: 'offer',
      stale: false,
    });
    expect(
      decideDraft([draft({ baseRevision: 'r0' })], page, 's1')
    ).toMatchObject({ action: 'offer', stale: true });
  });

  it('ignores drafts identical to the saved page and other pages', () => {
    expect(decideDraft([draft({ markdown: 'saved' })], page, 's1')).toEqual({
      action: 'none',
    });
    expect(decideDraft([draft({ page: 'p2' })], page, 's1')).toEqual({
      action: 'none',
    });
  });

  it('prefers this tab, otherwise the newest, and counts the rest', () => {
    const drafts = [
      draft({ session: 'a', updatedAt: '2026-11-06T01:00:00Z' }),
      draft({ session: 'b', updatedAt: '2026-11-06T03:00:00Z' }),
    ];
    expect(decideDraft(drafts, page, 'x')).toMatchObject({
      action: 'offer',
      draft: { session: 'b' },
      others: 1,
    });
    expect(decideDraft(drafts, page, 'a')).toMatchObject({
      action: 'restore',
      draft: { session: 'a' },
    });
  });

  it('finds drafts already covered by a save', () => {
    const drafts = [draft({ markdown: 'saved' }), draft({ session: 's2' })];
    expect(obsoleteDrafts(drafts, page).map((d) => d.session)).toEqual(['s1']);
  });
});

describe('storage helpers', () => {
  it('copies a reviewed predecessor into retained recovery without moving its active slot', async () => {
    const store = memoryDraftStore();
    const original = draft({ pendingSave: { version: 99 } });
    const backup = draft({
      session: 'retained:copy',
      retained: true,
      pendingSave: original.pendingSave,
    });
    await store.put(original);
    expect(await store.archiveIf(original, backup, true)).toBe(true);
    expect(
      (await store.list()).find((item) => item.key === original.key)
    ).toEqual(original);
    await store.put({ ...original, markdown: 'newer original branch' });
    expect(
      await store.archiveIf(
        original,
        draft({ session: 'retained:stale', retained: true }),
        true
      )
    ).toBe(false);
    expect(
      (await store.list()).find((item) => item.key === backup.key)
    ).toEqual(backup);
  });
  it('archives only the expected record into an independent slot without overwriting edits', async () => {
    const store = memoryDraftStore();
    const original = draft({});
    const retained = draft({ session: 'retained:backup', retained: true });
    await store.put(original);
    await store.put({ ...original, markdown: 'newer' });
    expect(await store.archiveIf(original, retained)).toBe(false);
    const latest = (await store.list())[0];
    expect(
      await store.archiveIf(latest, { ...retained, markdown: latest.markdown })
    ).toBe(true);
    expect((await store.list()).map((draft) => draft.session)).toEqual([
      'retained:backup',
    ]);
    await store.put({ ...original, markdown: 'editing disk version' });
    expect((await store.list()).find((draft) => draft.retained)?.markdown).toBe(
      'newer'
    );
    expect(
      await store.archiveIf(
        { ...original, markdown: 'editing disk version' },
        retained
      )
    ).toBe(false);
    expect(
      (await store.list()).find((draft) => draft.session === 's1')?.markdown
    ).toBe('editing disk version');
  });
  it('never retires an unconfirmed request just because its text is on disk', () => {
    const pending = draft({ markdown: 'saved', pendingSave: { version: 99 } });
    expect(obsoleteDrafts([pending], page)).toEqual([]);
    expect(
      decideDraft([pending], { ...page, revision: 'newer' }, 's1')
    ).toMatchObject({
      action: 'offer',
      draft: { pendingSave: { version: 99 } },
    });
  });

  it('retires only unchanged draft records and preserves newer edits in the same session', async () => {
    const store = memoryDraftStore();
    const original = draft({});
    await store.put(original);
    await store.put({ ...original, markdown: 'newer' });
    expect(await store.deleteIf(original)).toBe(false);
    const [latest] = await store.list();
    expect(latest.markdown).toBe('newer');
    expect(await store.deleteIf(latest)).toBe(true);
    expect(await store.list()).toEqual([]);
  });
  it('keeps one draft per page and session', async () => {
    const store = memoryDraftStore();
    await store.put(draft({ markdown: 'one' }));
    await store.put(draft({ markdown: 'two' }));
    await store.put(draft({ session: 's2' }));
    expect((await store.list()).map((d) => [d.session, d.markdown])).toEqual([
      ['s1', 'two'],
      ['s2', 'edited'],
    ]);
    await store.delete(draftKey('p1', 's1'));
    expect(await store.list()).toHaveLength(1);
  });

  it('reuses a tab session and survives blocked storage', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    };
    expect(draftSession(storage)).toBe(draftSession(storage));
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {},
    };
    expect(draftSession(blocked)).toMatch(/volatile$/);
  });
});
