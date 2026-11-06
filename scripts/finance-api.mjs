import { ContentError } from './content-store.mjs';
import { createFinanceStore, financeMonth } from './finance-store.mjs';

/** Private, page-scoped API. The MDX page decides workspace membership. */
export function createFinanceApi(root, notes, workspaces) {
  let pending;
  const store = () =>
    (pending ??= createFinanceStore(root).catch((error) => {
      pending = undefined;
      throw error;
    }));
  return {
    async handle(url, method, payload) {
      const pagePath =
        method === 'GET' ? url.searchParams.get('path') : payload.path;
      const page = await notes.read(pagePath);
      if (page.deletedAt)
        throw new ContentError('請先還原筆記再使用財務資料', 409);
      await workspaces.require(page.workspaceId);
      const finance = await store();
      const workspace = page.workspaceId;
      const route = url.pathname.replace('/api/cms/finance', '');
      if (method === 'GET' && route === '') {
        const month = financeMonth(url.searchParams.get('month'));
        const snapshot = finance.snapshot(workspace, month);
        const pages = new Map(
          (await notes.list())
            .filter((p) => p.workspaceId === workspace && !p.deletedAt)
            .map((p) => [p.id, p])
        );
        return {
          ...snapshot,
          entries: snapshot.entries.map((entry) => ({
            ...entry,
            pagePath: pages.get(entry.pageId)?.path ?? null,
            pageTitle: pages.get(entry.pageId)?.frontmatter?.title ?? null,
          })),
        };
      }
      if (method === 'GET' && route === '/export')
        return finance.exportData(workspace);
      if (method === 'POST' && route === '/accounts')
        return { account: finance.createAccount(workspace, payload) };
      if (method === 'POST' && route === '/transactions')
        return {
          entry: finance.createTransaction(workspace, payload, page.id),
        };
      if (method === 'POST' && route === '/transaction-state')
        return { entry: finance.setDeleted(workspace, payload) };
      if (method === 'POST' && route === '/watchlist') {
        if (payload.active === false)
          finance.removeSymbol(workspace, payload.symbol);
        else finance.addSymbol(workspace, payload.symbol);
        return { ok: true };
      }
      if (method === 'POST' && route === '/sync') {
        const { syncTwse } = await import('./finance-market.mjs');
        return syncTwse(finance, workspace);
      }
      throw new ContentError('Not found', 404);
    },
    async snapshot(page, month) {
      return (await store()).snapshot(page.workspaceId, month);
    },
    async close() {
      if (pending) (await pending).close();
    },
  };
}
