// @ts-check
/**
 * Route tables for the workspace API.
 *
 * A domain module exports `create<Domain>Routes(services)` returning an array
 * of routes. The request handler dispatches each table at the position its
 * `if` blocks used to occupy, inside the handler's try/catch, so precedence
 * between domains and the shared error format stay where they were.
 *
 * @typedef {{ req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, url: URL }} RouteContext
 * @typedef {{
 *   method?: string,
 *   path: string | ((pathname: string) => boolean),
 *   handler: (context: RouteContext) => unknown,
 * }} Route
 */

/**
 * Returned by a handler that matched but did not answer, so later routes and
 * the rest of the request handler still get the request.
 */
export const PASS = Symbol('pass');

/**
 * Runs the first matching route, in table order. A route without `method`
 * matches every method; `path` is an exact pathname or a predicate. Resolves
 * to true when a handler took the request (the caller must return), false
 * when nothing matched or every match returned PASS. Handler errors
 * propagate to the caller.
 *
 * @param {Route[]} routes
 * @param {RouteContext} context
 */
export async function dispatchRoutes(routes, context) {
  const { pathname } = context.url;
  for (const route of routes) {
    if (route.method && route.method !== context.req.method) continue;
    if (
      typeof route.path === 'string'
        ? route.path !== pathname
        : !route.path(pathname)
    )
      continue;
    if ((await route.handler(context)) !== PASS) return true;
  }
  return false;
}
