import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { readThemePreference, resolveTheme, THEME_BOOT_SCRIPT } from './theme';

test('preferences resolve against the system setting', () => {
  expect(readThemePreference(null)).toBe('system');
  expect(readThemePreference('nonsense')).toBe('system');
  expect(readThemePreference('dark')).toBe('dark');
  expect(resolveTheme('system', true)).toBe('dark');
  expect(resolveTheme('system', false)).toBe('light');
  expect(resolveTheme('light', true)).toBe('light');
  expect(resolveTheme('dark', false)).toBe('dark');
});

test('the boot script matches applyTheme and is in both HTML shells', () => {
  for (const [stored, systemDark, expected] of [
    [null, true, 'dark'],
    [null, false, 'light'],
    ['light', true, 'light'],
    ['dark', false, 'dark'],
  ] as const) {
    const classes = new Set<string>();
    const root = {
      classList: {
        toggle: (name: string, on: boolean) =>
          on ? classes.add(name) : classes.delete(name),
      },
      dataset: {} as Record<string, string>,
    };
    new Function('localStorage', 'matchMedia', 'document', THEME_BOOT_SCRIPT)(
      { getItem: () => stored },
      () => ({ matches: systemDark }),
      { documentElement: root }
    );
    expect(root.dataset.theme).toBe(expected);
    expect(classes.has('dark')).toBe(expected === 'dark');
  }
  const root = path.join(__dirname, '../../..');
  expect(readFileSync(path.join(root, 'notes/index.html'), 'utf8')).toContain(
    THEME_BOOT_SCRIPT
  );
  expect(
    readFileSync(path.join(root, 'scripts/workspace/workspace-api.mjs'), 'utf8')
  ).toContain('THEME_BOOT_SCRIPT');
});
