/**
 * Ask the browser to keep this site's storage (unsent drafts, offline entries
 * and photos in IndexedDB) instead of clearing it when the device is low on
 * space. Asks only while not yet persisted; a refusal is fine.
 */
export async function persistStorage(storage = navigator.storage) {
  try {
    if (!storage?.persist || (await storage.persisted?.())) return;
    await storage.persist();
  } catch {
    /* Best effort: storage keeps working without the guarantee. */
  }
}
