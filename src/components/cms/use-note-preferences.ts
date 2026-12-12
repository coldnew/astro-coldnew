import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_PREFERENCES,
  type NotePreferences,
  normalizePreferences,
  sidebarSections,
} from '../../lib/note-preferences';
import { aiRequest } from './ServerSettings';

/** Sidebar items this browser hid before preferences moved to the server. */
const LEGACY_SIDEBAR_KEY = 'notes-sidebar-hidden';

function legacySidebar() {
  try {
    return sidebarSections(
      JSON.parse(localStorage.getItem(LEGACY_SIDEBAR_KEY) ?? '[]')
    );
  } catch {
    return [];
  }
}

async function fetchPreferences(): Promise<NotePreferences> {
  try {
    const { preferences } = await aiRequest<{ preferences: unknown }>(
      'preferences'
    );
    return normalizePreferences(preferences);
  } catch {
    // Offline or an older server: the defaults still give a working app.
    return DEFAULT_PREFERENCES;
  }
}

/**
 * Preferences shared by every browser of this notes server. `ready`
 * settles once they are read (for the start page); `save` sends a change
 * and keeps what the server returns.
 */
export function useNotePreferences() {
  const [ready] = useState(fetchPreferences);
  const [preferences, setPreferences] =
    useState<NotePreferences>(DEFAULT_PREFERENCES);
  // Shown at once; the server's answer replaces it, a failure puts it back.
  const save = useCallback(async (patch: Partial<NotePreferences>) => {
    let previous: NotePreferences | undefined;
    setPreferences((current) => {
      previous = current;
      return { ...current, ...patch };
    });
    try {
      const result = await aiRequest<{ preferences: unknown }>(
        'preferences',
        patch
      );
      const next = normalizePreferences(result.preferences);
      setPreferences(next);
      return next;
    } catch (error) {
      if (previous) setPreferences(previous);
      throw error;
    }
  }, []);
  useEffect(() => {
    let live = true;
    void ready.then(async (loaded) => {
      if (!live) return;
      setPreferences(loaded);
      // One-time move of sidebar items hidden in this browser.
      const legacy = legacySidebar();
      if (!legacy.length || loaded.sidebarHidden.length) return;
      try {
        await save({ sidebarHidden: legacy });
        localStorage.removeItem(LEGACY_SIDEBAR_KEY);
      } catch {
        /* Kept locally; the next load tries again. */
      }
    });
    return () => {
      live = false;
    };
  }, [ready, save]);
  return { preferences, ready, save };
}
