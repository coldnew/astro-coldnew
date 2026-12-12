/**
 * A `pageerror` listener that collects app errors into `errors`.
 *
 * WebKit reports a same-origin request cut off by a navigation as an
 * "access control checks" error even when the app handles the rejection;
 * those are not app errors. Anything else is.
 *
 * @param {string[]} errors
 * @param {string} origin the notes server origin
 */
export const appErrors = (errors, origin) => (error) => {
  const aborted =
    /due to access control checks\.?$/.test(error.message) &&
    error.message.includes(`${new URL(origin).host}/api/`);
  if (!aborted) errors.push(error.message);
};
