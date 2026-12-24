// @ts-check
import { ContentError } from '../content/content-errors.mjs';

/**
 * A JSON request body. Text that is not JSON is refused with 400 here, where
 * the body is parsed, so a `SyntaxError` thrown for any other reason still
 * reaches the shared error handler as a server error.
 *
 * @param {string} text the raw request body
 * @param {{ empty?: string }} [options] text used when the body is empty
 * @returns {unknown}
 */
export function parseJsonBody(text, { empty } = {}) {
  try {
    return JSON.parse(text || (empty ?? text));
  } catch (error) {
    if (error instanceof SyntaxError)
      throw new ContentError('請求內容不是有效的 JSON。', 400);
    throw error;
  }
}

/**
 * A request body that must be a JSON object. `null`, arrays and other values
 * are refused with 400 before a route reads fields from them, as is text that
 * is not JSON. Typed `any`, as `JSON.parse` is: each service checks the
 * fields it reads.
 *
 * @param {string} text the raw request body
 * @param {{ empty?: string }} [options] text used when the body is empty
 * @returns {any}
 */
export function parseJsonObject(text, options) {
  return requireJsonObject(parseJsonBody(text, options));
}

/**
 * The parsed body, once it is known to be a JSON object.
 *
 * @param {unknown} value
 * @returns {Record<string, any>}
 */
export function requireJsonObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ContentError('請求內容必須是 JSON 物件。', 400);
  return /** @type {Record<string, any>} */ (value);
}
