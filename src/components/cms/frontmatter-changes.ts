/**
 * Only the frontmatter fields the user changed. Unchanged fields are left out
 * so the server keeps the file's own values byte for byte (for example a
 * full ISO date or a one-item list the form would otherwise normalize).
 */
export function changedFrontmatter(
  next: Record<string, unknown>,
  loaded: Record<string, unknown> | null
): Record<string, unknown> {
  if (!loaded) return next;
  return Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(loaded[key])
    )
  );
}
