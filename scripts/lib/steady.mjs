import { setTimeout as delay } from 'node:timers/promises';

/**
 * Waits until `predicate(arg)` holds in the page and still holds `ms` later.
 * The editor can move focus or the caret a moment after an action (a
 * click's own selection update, slate-react retrying a focus); on a slow
 * runner that lands after a check has already moved on.
 */
export async function untilSteady(
  page,
  predicate,
  arg,
  { ms = 300, timeout = 15000 } = {}
) {
  const end = Date.now() + timeout;
  for (;;) {
    await page.waitForFunction(predicate, arg, {
      timeout: Math.max(1, end - Date.now()),
    });
    await delay(ms);
    if (await page.evaluate(predicate, arg)) return;
    if (Date.now() > end) throw new Error('Condition did not stay true');
  }
}

/**
 * Lets the editor's deferred caret update land: Yoopta's focusBlock puts
 * the selection back on a timeout and then a frame after a click, a tap or
 * a block move. A person's next key comes later than that; a script's
 * does not, and the late update then undoes its selection or takes focus.
 */
export const settleFocus = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        setTimeout(() =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
      )
  );
