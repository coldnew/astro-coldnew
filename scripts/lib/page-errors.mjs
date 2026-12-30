/**
 * A `pageerror` listener that collects app errors into `errors`.
 *
 * WebKit reports a same-origin request cut off by a navigation as an
 * "access control checks" error even when the app handles the rejection,
 * and Firefox and Chromium report a code chunk whose load a reload cut off as
 * "error loading" / "Failed to fetch dynamically imported module"; those are not app errors.
 * (A chunk that really fails still breaks what the check asserts.)
 * Anything else is.
 *
 * @param {string[]} errors
 * @param {string} origin the notes server origin
 */
export const appErrors = (errors, origin) => (error) => {
  const { host } = new URL(origin);
  const aborted =
    (/due to access control checks\.?$/.test(error.message) &&
      error.message.includes(`${host}/api/`)) ||
    // Firefox and Chromium word a reload-cut module load differently.
    (/^(error loading|Failed to fetch) dynamically imported module: /.test(
      error.message
    ) &&
      error.message.includes(`${host}/assets/`));
  if (!aborted) errors.push(error.message);
};
