/** Appearance: follow the system, or force light or dark. Stored per browser. */
export type ThemePreference = 'system' | 'light' | 'dark';
export const THEME_KEY = 'notes-theme';

export function readThemePreference(value: string | null): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean) {
  return preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
}

/** Sets `class="dark"` and `data-theme` on <html>; the editor theme reads both. */
export function applyTheme(
  preference: ThemePreference,
  root = document.documentElement
) {
  const systemDark =
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = resolveTheme(preference, systemDark);
  root.classList.toggle('dark', theme === 'dark');
  root.dataset.theme = theme;
  root.ownerDocument
    ?.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#191919' : '#ffffff');
  return theme;
}

/**
 * Inline in the HTML head so the first paint already has the right theme.
 * Keep in sync with applyTheme (covered by theme.test.ts).
 */
export const THEME_BOOT_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.dataset.theme=d?'dark':'light'}catch(e){}`;
