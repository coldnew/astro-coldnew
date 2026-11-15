/** Reserved local references must never reach a saved or published document. */
export const hasUnresolvedOfflineReferences = (value: unknown) =>
  typeof value === 'string' && /offline-attachment:[a-f0-9-]{36}/i.test(value);
