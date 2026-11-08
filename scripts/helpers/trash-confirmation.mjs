/** Keep broad regression flows automatic; feature tests return null to inspect manually. */
export async function installTrashConfirmation(page, choose = () => true) {
  await page.exposeFunction('__chooseTrashConfirmation', choose);
  await page.addInitScript(() => {
    const seen = new WeakSet();
    const inspect = () => {
      const dialog = document.querySelector('dialog.cms-trash-confirm[open]');
      if (!dialog || seen.has(dialog)) return;
      seen.add(dialog);
      void window
        .__chooseTrashConfirmation(dialog.textContent)
        .then((choice) => {
          if (choice === null || !dialog.isConnected) return;
          dialog
            .querySelector(
              choice ? '[data-trash-confirm]' : '[data-trash-cancel]'
            )
            ?.click();
          window.__trashConfirmationsHandled =
            (window.__trashConfirmationsHandled ?? 0) + 1;
        });
    };
    new MutationObserver(inspect).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
  });
}

export async function runTrashConfirmation(page, action) {
  const before = await page.evaluate(
    () => window.__trashConfirmationsHandled ?? 0
  );
  await action();
  await page.waitForFunction(
    (count) => (window.__trashConfirmationsHandled ?? 0) > count,
    before
  );
}
