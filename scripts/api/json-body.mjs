// @ts-check
import { ContentError } from '../content-errors.mjs';

/**
 * A request body that must be a JSON object. `null`, arrays and other values
 * are refused with 400 before a route reads fields from them. Text that is
 * not JSON still throws the parser's error, as before.
 *
 * @param {string} text the raw request body
 * @param {{ empty?: string }} [options] text used when the body is empty
 * @returns {Record<string, unknown>}
 */
export function parseJsonObject(text, { empty } = {}) {
  return requireJsonObject(JSON.parse(text || (empty ?? text)));
}

/**
 * The parsed body, once it is known to be a JSON object.
 *
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
export function requireJsonObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ContentError('請求內容必須是 JSON 物件。', 400);
  return /** @type {Record<string, unknown>} */ (value);
}
