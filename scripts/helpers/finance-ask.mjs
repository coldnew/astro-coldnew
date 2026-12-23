/**
 * Answers the finance app's in-page confirm/prompt dialogs (src/components/cms/finance/ask.ts),
 * as `page.on('dialog')` did for window.confirm/prompt. `answer(message, value)`
 * returns the text to enter (prompts), true to confirm or false to cancel;
 * by default it confirms and keeps the suggested text.
 */
export async function installFinanceAsk(
  page,
  answer = (_message, value) => value ?? true
) {
  await page.exposeFunction('__answerFinanceAsk', answer);
  await page.addInitScript(() => {
    const seen = new WeakSet();
    const inspect = () => {
      const dialog = document.querySelector('dialog.fin-ask[open]');
      if (!dialog || seen.has(dialog)) return;
      seen.add(dialog);
      const input = dialog.querySelector('input');
      void window
        .__answerFinanceAsk(
          dialog.querySelector('p')?.textContent ?? '',
          input ? input.value : null
        )
        .then((choice) => {
          if (!dialog.isConnected) return;
          if (input && typeof choice === 'string') input.value = choice;
          dialog
            .querySelector(
              choice === false ? '[value="cancel"]' : '[value="ok"]'
            )
            ?.click();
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
