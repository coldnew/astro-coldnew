// @ts-check
export class ContentError extends Error {
  /**
   * @param {string} message
   * @param {number} [status] HTTP status the request handler answers with
   */
  constructor(message, status = 400) {
    super(message);
    this.status = status;
    /**
     * A machine-readable reason some callers set, such as `ENOENT`.
     * @type {string | undefined}
     */
    this.code;
  }
}
