/** A slow full listing must not replace later single-page updates or deletions. */
export function mergeCatalogSnapshot<T extends { id: string }>(
  snapshot: T[],
  current: T[],
  changedSince: Set<string>
): T[] {
  const newer = new Map(
    current
      .filter((post) => changedSince.has(post.id))
      .map((post) => [post.id, post])
  );
  const included = new Set(snapshot.map((post) => post.id));
  return [
    ...snapshot.flatMap((post) =>
      changedSince.has(post.id)
        ? newer.has(post.id)
          ? [newer.get(post.id) as T]
          : []
        : [post]
    ),
    ...[...newer.values()].filter((post) => !included.has(post.id)),
  ];
}
