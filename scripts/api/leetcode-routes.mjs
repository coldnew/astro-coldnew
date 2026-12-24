// @ts-check
/** @import { RouteServices } from './route-services' */
import {
  runCodeAgainstCases,
  runSandbox,
  runWasmSandbox,
} from '../integrations/leetcode-runner.mjs';
import { parseJsonObject } from './json-body.mjs';
import { PASS } from './route-table.mjs';

/**
 * LeetCode routes: the daily problem, looking a question up, importing it
 * into the workspace problem database, and running code against cases.
 *
 * @param {Pick<RouteServices, 'leetcode' | 'leetcodeImporter' | 'withSource' | 'detail' | 'getRequestBody' | 'sendJson'>} services
 * @returns {import('./route-table.mjs').Route[]}
 */
export function createLeetcodeRoutes({
  leetcode,
  leetcodeImporter,
  withSource,
  detail,
  getRequestBody,
  sendJson,
}) {
  return [
    {
      // GET and POST both answer; any other method passes.
      path: (pathname) =>
        pathname === '/api/cms/leetcode/daily' ||
        pathname === '/api/workspace/leetcode/daily',
      handler: async ({ req, res }) => {
        if (req.method !== 'GET' && req.method !== 'POST') return PASS;
        const daily = await leetcode.fetchDailyProblem();
        sendJson(res, 200, daily);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/leetcode',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        sendJson(res, 200, {
          question: await leetcode.fetchQuestion(
            payload.url || payload.slug || ''
          ),
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/leetcode/import',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const result = await withSource(() =>
          leetcodeImporter.importQuestion(payload)
        );
        sendJson(res, 200, {
          post: detail(result.post),
          question: result.question,
          targetDatabase: detail(result.targetDatabase),
          alreadyExisted: result.alreadyExisted,
        });
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/leetcode/run',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const runResult = await runCodeAgainstCases({
          lang: payload.lang || 'javascript',
          code: payload.code || '',
          cases: payload.cases || [],
          timeoutMs: payload.timeoutMs || 2000,
        });
        sendJson(res, 200, runResult);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/leetcode/sandbox',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const sandboxResult = await runSandbox({
          lang: payload.lang || 'javascript',
          code: payload.code || '',
          stdin: payload.stdin || '',
          timeoutMs: payload.timeoutMs || 2000,
        });
        sendJson(res, 200, sandboxResult);
        return;
      },
    },
    {
      method: 'POST',
      path: '/api/cms/leetcode/wasm',
      handler: async ({ req, res }) => {
        const payload = parseJsonObject(await getRequestBody(req));
        const wasmResult = await runWasmSandbox({
          lang: payload.lang || 'c',
          code: payload.code || '',
          stdin: payload.stdin || '',
          timeoutMs: payload.timeoutMs || 2000,
        });
        sendJson(res, 200, wasmResult);
        return;
      },
    },
  ];
}
