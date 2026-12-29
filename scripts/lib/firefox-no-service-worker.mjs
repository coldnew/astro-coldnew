/**
 * Playwright's Firefox driver can lose its page (`frames.js … childFrames`)
 * when the notes service worker serves a later `/app` navigation, and under
 * load it fails checks that have nothing to do with offline support. Checks
 * that do not test the service worker hide it from every page in Firefox.
 *
 * The `dom.serviceWorkers.enabled` pref is not used: in Firefox it also stops
 * `page.route` from intercepting requests.
 */
const hide = () => {
  delete Navigator.prototype.serviceWorker;
};

/** Hides the service worker from pages of a context (e.g. a persistent one). */
export async function hideServiceWorker(context) {
  await context.addInitScript(hide);
  return context;
}

/**
 * Makes every context of a Firefox browser hide the service worker,
 * including the one `browser.newPage()` creates. Other browsers are
 * returned unchanged.
 *
 * It also asks for gzip, not Brotli: Firefox reads Brotli bodies fine, but
 * Playwright's Firefox driver cannot (`response.json()` fails with
 * NS_ERROR_FAILURE), and the notes server compresses its JSON.
 */
export function withoutServiceWorker(browser) {
  if (browser.browserType().name() !== 'firefox') return browser;
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options = {}) => {
    const context = await newContext({
      ...options,
      extraHTTPHeaders: {
        'accept-encoding': 'gzip, deflate',
        ...options.extraHTTPHeaders,
      },
    });
    await context.addInitScript(hide);
    // CI's macOS runner is several times slower than a desktop in Firefox.
    if (process.env.CI) context.setDefaultTimeout(60000);
    return context;
  };
  return browser;
}
