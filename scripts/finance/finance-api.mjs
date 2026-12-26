// @ts-check

import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from '../content/content-store.mjs';
import { createMarketSettings } from '../integrations/market-settings.mjs';
import { createFinanceInbox } from './finance-inbox.mjs';
import { reviewMarkdown, reviewTitle } from './finance-review-note.mjs';
import { RECEIPT_FILE } from './finance-source.mjs';
import { createFinanceStore, financeMonth } from './finance-store.mjs';

/**
 * @import { FinancePayload } from './finance-types'
 * @import { ContentStore } from '../content/note-types'
 * @import { createWorkspaceRegistry } from '../workspace/workspace-registry.mjs'
 */

/** The finance index store the API opens on first use. */
/** @typedef {Awaited<ReturnType<typeof createFinanceStore>>} FinanceStore */

/** @type {Record<string, string>} */
const RECEIPT_TYPES = {
  '.jpg': 'jpg',
  '.jpeg': 'jpg',
  '.png': 'png',
  '.webp': 'webp',
  '.gif': 'gif',
  '.pdf': 'pdf',
};
/** @type {Record<string, string>} */
const RECEIPT_MIME = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
};

/**
 * Held Taiwan (TWD) and US (USD) symbols join the watchlist, so a sync
 * prices them.
 *
 * @param {FinanceStore} finance
 * @param {string} workspace
 */
function watchHeld(finance, workspace) {
  for (const item of finance.investments(workspace, '').holdings)
    if (
      (item.currency === 'TWD' && /^[0-9][A-Z0-9]{3,5}$/.test(item.symbol)) ||
      (item.currency === 'USD' && /^[A-Z][A-Z0-9.-]{0,9}$/.test(item.symbol))
    )
      try {
        finance.addSymbol(workspace, item.symbol);
      } catch {
        // Full watchlist or an unsupported symbol: priced by hand.
      }
}

/** @returns {never} */
const unavailable = (/** @type {string} */ message) => {
  throw new ContentError(message, 503);
};

/**
 * Private, page-scoped API. The MDX page decides workspace membership.
 * @param {string} root
 * @param {Pick<ContentStore, 'read' | 'list'>} notes
 * @param {Pick<ReturnType<typeof createWorkspaceRegistry>, 'require'>} workspaces
 * @param {{ generate?: import('./finance-inbox.mjs').Generate, limits?: () => Promise<{ attempts: number, delay: number }>, save?: (payload: { frontmatter: Record<string, unknown>, markdown: string }) => Promise<{ path: string }> }} [options]
 *   `generate`: the finance model (local only), for 待確認's background reading
 */
export function createFinanceApi(
  root,
  notes,
  workspaces,
  { generate, limits, save } = {}
) {
  /** @type {Promise<FinanceStore> | undefined} */
  let pending;
  const store = () =>
    (pending ??= createFinanceStore(root).catch((error) => {
      pending = undefined;
      throw error;
    }));
  const market = createMarketSettings(root);
  /** The Tiingo key for a sync: the settings page's, else the environment's. */
  const keys = async () => ({ TIINGO_API_KEY: await market.tiingoKey() });
  /**
   * Receipts sit with the ledger: in the workspace's `.finance/receipts/`
   * once it is split, else the shared `finance/receipts/`.
   * @param {FinanceStore} finance
   * @param {string} workspace
   */
  const receiptFolder = (finance, workspace) =>
    finance.sourceFile.endsWith('.finance')
      ? path.join(root, 'pages', workspace, '.finance', 'receipts')
      : path.join(root, 'finance', 'receipts');
  /**
   * Saves receipt bytes under their hash and links them to a transaction.
   *
   * @param {string} workspace
   * @param {unknown} transactionId
   * @param {unknown} givenName
   * @param {Buffer} bytes
   */
  async function saveReceipt(workspace, transactionId, givenName, bytes) {
    const finance = await store();
    const name =
      String(givenName ?? '')
        .trim()
        .slice(0, 200) || '收據';
    const extension = RECEIPT_TYPES[path.extname(name).toLowerCase()];
    if (!extension)
      throw new ContentError('收據只接受 JPG、PNG、WebP、GIF 或 PDF', 415);
    if (!bytes.length) throw new ContentError('檔案是空的', 400);
    const file = `${createHash('sha256').update(bytes).digest('hex')}.${extension}`;
    const folder = receiptFolder(finance, workspace);
    await mkdir(folder, { recursive: true });
    const target = path.join(folder, file);
    const temporary = `${target}.${randomUUID()}.tmp`;
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, target);
    return {
      entry: finance.addReceipt(workspace, {
        transactionId: String(transactionId ?? ''),
        file,
        name,
        size: bytes.length,
      }),
    };
  }
  // 待確認: sentences and photos read in the background (FIN-AI04).
  const inbox = generate
    ? createFinanceInbox({
        dir: path.join(root, 'finance', 'inbox'),
        generate,
        limits,
        // Names only, read when the item is: no balances or history.
        context: async (workspace) => {
          const { accounts, categories } = (await store()).overview(workspace);
          return {
            accounts: accounts
              .filter((/** @type {any} */ item) => !item.archived)
              .map((/** @type {any} */ { id, name }) => ({ id, name })),
            categories: categories
              .filter((/** @type {any} */ item) => !item.archived)
              .map((/** @type {any} */ { path, kind }) => ({ path, kind })),
          };
        },
      })
    : null;
  /** The last daily update, for 設定 → 行情. shortcut: memory only, empty after a restart. */
  /** @type {{ at: string, workspaces: { workspace: string, prices: string, rates: string }[] } | null} */
  let lastAuto = null;
  /** The last daily ledger backup (workspace Git), for 設定 → 行情. */
  /** @type {{ at: string, state: string, message: string } | null} */
  let lastBackup = null;
  /** Rates already fetched today, by workspace. */
  /** @type {Map<string, string>} */
  const ratesDay = new Map();
  const needInbox = () => inbox ?? unavailable('背景整理需要理財 AI 模型');
  return {
    /** Picks up 待確認 items left from before a restart. */
    resumeInbox: () => inbox?.resume(),
    /** Server-wide market data settings, without the key itself. */
    marketSettings: async () => ({
      ...(await market.publicSettings()),
      lastAuto,
      lastBackup,
    }),
    /** @param {{ at: string, state: string, message: string }} result */
    noteBackup: (result) => {
      lastBackup = result;
    },
    /** @param {Record<string, unknown>} payload */
    saveMarketSettings: (payload) => market.save(payload),
    /**
     * Checks the saved Tiingo key with one request for SPY's latest close.
     *
     * @param {typeof fetch} [fetchImpl]
     */
    async testTiingo(fetchImpl = fetch) {
      const { tiingoQuotes } = await import('./finance-tiingo.mjs');
      const [quote] = await tiingoQuotes([{ symbol: 'SPY', name: 'SPY' }], {
        key: await market.tiingoKey(),
        fetchImpl,
      });
      return { ok: true, symbol: 'SPY', date: quote.tradeDate };
    },
    /**
     * @param {URL} url
     * @param {string | undefined} method
     * @param {FinancePayload} payload the parsed JSON body (`{}` for GET)
     */
    async handle(url, method, payload) {
      const pagePath =
        method === 'GET' ? url.searchParams.get('path') : payload.path;
      const workspaceParam =
        method === 'GET'
          ? url.searchParams.get('workspace')
          : payload.workspace;
      // A note decides its workspace; the finance app names one directly.
      let page = null;
      if (pagePath || !workspaceParam) {
        page = await notes.read(pagePath);
        if (page.frontmatter.deletedAt)
          throw new ContentError('請先還原筆記再使用財務資料', 409);
      }
      const workspace = page ? page.workspaceId : String(workspaceParam);
      await workspaces.require(workspace);
      const finance = await store();
      const route = url.pathname.replace('/api/cms/finance', '');
      if (method === 'GET' && route === '') {
        const month = financeMonth(url.searchParams.get('month'));
        const snapshot = finance.snapshot(workspace, month);
        const pages = new Map(
          (await notes.list()).filter((p) => !p.deletedAt).map((p) => [p.id, p])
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
      if (method === 'GET' && route === '/inbox')
        return needInbox().list(workspace);
      if (method === 'POST' && route === '/inbox')
        return needInbox().add(workspace, payload);
      // A queued photo, for a card moved into the keypad to keep its receipt.
      if (method === 'GET' && route === '/inbox/photo') {
        const id = url.searchParams.get('id');
        const item = await needInbox().find(workspace, id);
        return {
          name: item.name || '收據.jpg',
          data: (await needInbox().photo(workspace, id)).toString('base64'),
        };
      }
      if (method === 'POST' && route === '/inbox/retry')
        return needInbox().retry(workspace, payload.id);
      if (method === 'POST' && route === '/inbox/remove')
        return needInbox().remove(workspace, payload.id);
      // A confirmed receipt card: its photo joins the saved transaction.
      if (method === 'POST' && route === '/inbox/attach')
        return saveReceipt(
          workspace,
          payload.transactionId,
          (await needInbox().find(workspace, payload.id)).name,
          await needInbox().photo(workspace, payload.id)
        );
      if (method === 'GET' && route === '/overview')
        return finance.overview(workspace);
      if (method === 'GET' && route === '/transactions') {
        // Widened: the query params are strings, `deleted` becomes a boolean
        // below, and `query` checks each filter it reads.
        const filters = /** @type {FinancePayload} */ (
          Object.fromEntries(url.searchParams)
        );
        delete filters.path;
        delete filters.workspace;
        // A note's own transactions ("相關收支").
        if (filters.linked === '1') {
          if (!page) throw new ContentError('需要筆記路徑', 400);
          filters.pageId = page.id;
        }
        delete filters.linked;
        filters.deleted = filters.deleted === '1';
        const result = finance.query(workspace, filters);
        const pages = new Map(
          (await notes.list()).filter((p) => !p.deletedAt).map((p) => [p.id, p])
        );
        return {
          ...result,
          entries: result.entries.map((entry) => ({
            ...entry,
            pagePath: pages.get(entry.pageId)?.path ?? null,
            pageTitle: pages.get(entry.pageId)?.frontmatter?.title ?? null,
          })),
        };
      }
      if (method === 'GET' && route === '/budgets')
        return finance.budgetReport(
          workspace,
          financeMonth(url.searchParams.get('month')),
          url.searchParams.get('currency') || 'TWD'
        );
      if (method === 'POST' && route === '/budgets')
        return { budget: finance.setBudget(workspace, payload) };
      if (method === 'POST' && route === '/budgets/delete')
        return finance.deleteBudget(workspace, payload.id);
      if (
        method === 'POST' &&
        (route === '/import/preview' || route === '/import/commit')
      ) {
        const { buildImportRows, guessMapping, parseCsvText } = await import(
          './finance-import.mjs'
        );
        const records = parseCsvText(payload.csv);
        if (records.length < 2)
          throw new ContentError('檔案沒有資料列（第一列需要是欄位名稱）', 400);
        if (records.length > 5001)
          throw new ContentError('一次最多匯入 5000 列', 400);
        const [header, ...body] = records;
        const mapping = payload.mapping ?? guessMapping(header);
        const rows = buildImportRows(body, mapping, {
          dateFormat: payload.dateFormat || 'auto',
          sign: payload.sign || 'income-positive',
        });
        if (route === '/import/commit')
          return finance.commitImport(workspace, {
            accountId: payload.accountId,
            rows,
            fileName: payload.fileName ?? '',
          });
        return {
          header,
          mapping,
          rows: finance.previewImport(workspace, {
            accountId: payload.accountId,
            rows,
          }),
        };
      }
      if (method === 'GET' && route === '/tags')
        return { tags: finance.tags(workspace) };
      if (method === 'POST' && route === '/tags/rename')
        return finance.renameTag(workspace, payload);
      if (method === 'GET' && route === '/payees')
        return { payees: finance.payees(workspace) };
      if (method === 'POST' && route === '/payees/rename')
        return finance.renamePayee(workspace, payload);
      if (method === 'GET' && route === '/goals')
        return { goals: finance.goals(workspace) };
      if (method === 'POST' && route === '/goals')
        return { goal: finance.createGoal(workspace, payload) };
      if (method === 'POST' && route === '/goals/update')
        return { goal: finance.updateGoal(workspace, payload) };
      if (method === 'POST' && route === '/goals/delete')
        return finance.deleteGoal(workspace, payload.id);
      if (method === 'POST' && route === '/rules')
        return { rule: finance.createRule(workspace, payload) };
      if (method === 'POST' && route === '/rules/delete')
        return finance.deleteRule(workspace, payload.id);
      if (method === 'POST' && route === '/rules/apply')
        return finance.applyRules(workspace);
      if (method === 'GET' && route === '/imports')
        return { imports: finance.importList(workspace) };
      if (method === 'POST' && route === '/imports/undo')
        return finance.undoImport(workspace, payload.id);
      if (method === 'GET' && route === '/reconcile')
        return finance.reconcileSummary(
          workspace,
          url.searchParams.get('accountId') ?? '',
          url.searchParams.get('date') ?? ''
        );
      if (method === 'POST' && route === '/reconcile')
        return finance.finishReconcile(workspace, payload);
      if (method === 'GET' && route === '/investments')
        return finance.investments(
          workspace,
          url.searchParams.get('accountId') || ''
        );
      if (method === 'GET' && route === '/investments/performance')
        return finance.performance(
          workspace,
          url.searchParams.get('months'),
          url.searchParams.get('accountId') || '',
          undefined,
          url.searchParams.get('range') || ''
        );
      if (method === 'GET' && route === '/investments/prices')
        return {
          prices: finance.priceHistory(
            workspace,
            url.searchParams.get('symbols'),
            url.searchParams.get('limit') ?? undefined,
            url.searchParams.get('from') ?? ''
          ),
        };
      if (method === 'POST' && route === '/trades')
        return { trade: finance.createTrade(workspace, payload) };
      if (method === 'POST' && route === '/trades/delete')
        return finance.deleteTrade(workspace, payload.id);
      if (method === 'POST' && route === '/prices')
        return finance.setPrice(workspace, payload);
      if (method === 'POST' && route === '/prices/sync') {
        watchHeld(finance, workspace);
        const { syncMarkets } = await import('./finance-market.mjs');
        return syncMarkets(finance, workspace, fetch, await keys());
      }
      if (method === 'GET' && route === '/rates')
        return finance.rateList(workspace);
      if (method === 'POST' && route === '/settings')
        return finance.setBaseCurrency(workspace, payload.baseCurrency);
      if (method === 'POST' && route === '/rates')
        return finance.setRate(workspace, payload);
      if (method === 'POST' && route === '/rates/delete')
        return finance.deleteRate(workspace, payload);
      if (method === 'POST' && route === '/rates/fetch')
        return finance.fetchRates(workspace, {
          currencies: Array.isArray(payload.currencies)
            ? payload.currencies
            : [],
        });
      // FIN-REV02: the review as a private note, once per period.
      if (method === 'POST' && route === '/review/note') {
        if (!save) throw new ContentError('無法建立筆記', 503);
        const review = finance.review(workspace, {
          period: payload.period,
          at: payload.at,
          currency: String(payload.currency || 'TWD'),
        });
        const key = `${review.period}:${review.at}:${review.currency}`;
        const existing = (await notes.list()).find(
          (page) =>
            !page.deletedAt &&
            page.workspaceId === workspace &&
            page.frontmatter.financeReview === key
        );
        // An existing note may hold the reader's own thoughts: never rewritten.
        if (existing) return { path: existing.path, created: false };
        const page = await save({
          frontmatter: {
            title: reviewTitle(review.at),
            workspaceId: workspace,
            financeReview: key,
            icon: '📊',
          },
          markdown: reviewMarkdown(review),
        });
        return { path: page.path, created: true };
      }
      if (method === 'GET' && route === '/review')
        return finance.review(workspace, {
          period: url.searchParams.get('period'),
          at: url.searchParams.get('at'),
          currency: url.searchParams.get('currency') || 'TWD',
        });
      if (method === 'GET' && route === '/reports')
        return finance.reports(workspace, {
          from: url.searchParams.get('from'),
          to: url.searchParams.get('to'),
          currency: url.searchParams.get('currency') || 'TWD',
        });
      if (method === 'GET' && route === '/schedules')
        return {
          schedules: finance.schedules(workspace),
          upcoming: finance.upcoming(workspace, {
            days: Number(url.searchParams.get('days')) || 30,
          }),
        };
      if (method === 'GET' && route === '/schedules/calendar')
        return {
          occurrences: finance.calendar(
            workspace,
            url.searchParams.get('month')
          ),
        };
      if (method === 'POST' && route === '/schedules')
        return { schedule: finance.createSchedule(workspace, payload) };
      if (method === 'POST' && route === '/schedules/update')
        return { schedule: finance.updateSchedule(workspace, payload) };
      if (method === 'POST' && route === '/schedules/delete')
        return finance.deleteSchedule(workspace, payload.id);
      if (method === 'POST' && route === '/schedules/post')
        return { entry: finance.postOccurrence(workspace, payload) };
      if (method === 'POST' && route === '/schedules/settle')
        return finance.settleOccurrence(workspace, payload);
      if (method === 'POST' && route === '/schedules/reopen')
        return finance.reopenOccurrence(workspace, payload);
      if (method === 'POST' && route === '/schedules/run')
        return finance.runSchedules(workspace);
      if (method === 'POST' && route === '/accounts/update')
        return { account: finance.updateAccount(workspace, payload) };
      if (method === 'POST' && route === '/accounts/delete')
        return finance.deleteAccount(workspace, payload.id);
      if (method === 'POST' && route === '/categories')
        return { category: finance.createCategory(workspace, payload) };
      if (method === 'POST' && route === '/categories/update')
        return { category: finance.updateCategory(workspace, payload) };
      if (method === 'POST' && route === '/categories/delete')
        return finance.deleteCategory(workspace, payload);
      if (method === 'POST' && route === '/transactions/update')
        return { entry: finance.updateTransaction(workspace, payload) };
      if (method === 'POST' && route === '/transactions/status')
        return finance.setStatus(workspace, payload);
      if (method === 'POST' && route === '/accounts')
        return { account: finance.createAccount(workspace, payload) };
      if (method === 'POST' && route === '/transactions')
        return {
          entry: finance.createTransaction(workspace, payload, page?.id ?? ''),
        };
      if (method === 'POST' && route === '/transaction-state')
        return { entry: finance.setDeleted(workspace, payload) };
      if (method === 'GET' && route === '/watchlist')
        return { watchlist: finance.watchlist(workspace) };
      if (method === 'POST' && route === '/watchlist') {
        if (payload.active === false)
          finance.removeSymbol(workspace, payload.symbol);
        else finance.addSymbol(workspace, payload.symbol);
        return { ok: true };
      }
      if (method === 'POST' && route === '/prices/backfill') {
        const { backfillPrices } = await import('./finance-history.mjs');
        return backfillPrices(finance, workspace, { env: await keys() });
      }
      if (method === 'POST' && route === '/sync') {
        const { syncMarkets } = await import('./finance-market.mjs');
        return syncMarkets(finance, workspace, fetch, await keys());
      }
      throw new ContentError('Not found', 404);
    },
    /**
     * Saves a receipt (image or PDF) for a transaction, content-addressed.
     * @param {URL} url
     * @param {Buffer} bytes
     */
    async uploadReceipt(url, bytes) {
      const workspace = url.searchParams.get('workspace') ?? '';
      await workspaces.require(workspace);
      return saveReceipt(
        workspace,
        url.searchParams.get('transactionId'),
        url.searchParams.get('name'),
        bytes
      );
    },
    /**
     * A stock's logo, fetched once by the server (only the ticker is sent)
     * and cached beside the ledger.
     *
     * @param {URL} url
     */
    async readLogo(url) {
      const workspace = url.searchParams.get('workspace') ?? '';
      await workspaces.require(workspace);
      const { readAccountLogo, readLogo } = await import('./finance-logos.mjs');
      const account = url.searchParams.get('account');
      if (account) {
        const source = (await store()).accountLogo(workspace, account);
        if (!source) throw new ContentError('這個帳戶沒有標誌', 404);
        return readAccountLogo(
          path.join(root, 'finance', 'logo-cache'),
          source
        );
      }
      return readLogo(
        path.join(root, 'finance', 'logo-cache'),
        url.searchParams.get('symbol') ?? ''
      );
    },
    /** @param {URL} url */
    async readReceipt(url) {
      const workspace = url.searchParams.get('workspace') ?? '';
      await workspaces.require(workspace);
      const file = url.searchParams.get('file') ?? '';
      const finance = await store();
      if (!RECEIPT_FILE.test(file) || !finance.receiptIn(workspace, file))
        throw new ContentError('找不到這張收據', 404);
      // shortcut: receipts are not moved by finance:split / finance:join, so both folders are read; move them if one folder should go.
      const shared = path.join(root, 'finance', 'receipts', file);
      const own = path.join(
        root,
        'pages',
        workspace,
        '.finance',
        'receipts',
        file
      );
      const [first, second] = finance.sourceFile.endsWith('.finance')
        ? [own, shared]
        : [shared, own];
      const bytes = await readFile(first).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
        return readFile(second);
      });
      return {
        bytes,
        // `RECEIPT_FILE` matched, so the name has an extension.
        type: RECEIPT_MIME[/** @type {string} */ (file.split('.').pop())],
      };
    },
    /** @param {FinancePayload} payload */
    async removeReceipt(payload) {
      await workspaces.require(payload.workspace);
      const finance = await store();
      const { used, usedHere } = finance.removeReceipt(
        payload.workspace,
        payload
      );
      // The file goes when nothing refers to it (Git keeps its history; see docs/data-inventory.md).
      const folder = receiptFolder(finance, payload.workspace);
      const shared = folder === path.join(root, 'finance', 'receipts');
      if (!(shared ? used : usedHere) && RECEIPT_FILE.test(payload.file))
        await rm(path.join(folder, payload.file), { force: true });
      return { ok: true };
    },
    /**
     * Daily close sync for workspaces with a watchlist: once per weekday
     * after the Taiwan market closes (14:30 Taipei), which also picks up
     * the US closes of the night before. Only TWSE's public full-market
     * file and the US tickers are requested; nothing about the ledger is
     * sent.
     * @param {{ now?: Date, fetchImpl?: typeof fetch }} [options]
     */
    async autoSync({ now = new Date(), fetchImpl = fetch } = {}) {
      const taipei = new Date(now.getTime() + 8 * 3600 * 1000);
      const day = taipei.toISOString().slice(0, 10);
      const minutes = taipei.getUTCHours() * 60 + taipei.getUTCMinutes();
      const weekday = taipei.getUTCDay();
      if (weekday === 0 || weekday === 6 || minutes < 14 * 60 + 30)
        return { synced: [] };
      // Turned off in 設定 → 行情: prices are then synced by hand only.
      if (!(await market.read()).autoSync) return { synced: [], off: true };
      const finance = await store();
      const { syncMarkets } = await import('./finance-market.mjs');
      const env = await keys();
      const synced = [];
      /** @type {{ workspace: string, prices: string, rates: string }[]} */
      const report = [];
      for (const row of finance.syncCandidates()) {
        // 理財示範's prices are generated; real quotes would break them.
        if (row.demo) continue;
        const last = row.succeededAt
          ? new Date(new Date(row.succeededAt).getTime() + 8 * 3600 * 1000)
              .toISOString()
              .slice(0, 10)
          : '';
        const entry = { workspace: row.workspace, prices: '', rates: '' };
        // Once a day; a failed attempt waits an hour before retrying.
        if (
          last !== day &&
          !(
            row.attemptedAt &&
            now.getTime() - Date.parse(row.attemptedAt) < 3600_000
          )
        ) {
          try {
            watchHeld(finance, row.workspace);
            const result = await syncMarkets(
              finance,
              row.workspace,
              fetchImpl,
              env
            );
            synced.push(row.workspace);
            entry.prices = `已更新 ${result.updated} 檔${result.error ? `；${result.error}` : ''}`;
          } catch (error) {
            // Also recorded in market_sync by syncMarkets.
            entry.prices = `失敗：${error instanceof Error ? error.message : error}`;
          }
          // A few months of past closes a day until history is complete.
          const { backfillPrices } = await import('./finance-history.mjs');
          await backfillPrices(finance, row.workspace, {
            fetchImpl,
            env,
            budget: 6,
          }).catch(() => {});
        }
        // Today's exchange rates for the workspace's other currencies.
        if (ratesDay.get(row.workspace) !== day) {
          const currencies = [
            ...new Set(
              finance
                .overview(row.workspace)
                .accounts.filter((/** @type {any} */ item) => !item.archived)
                .map((/** @type {any} */ item) => item.currency)
            ),
          ];
          try {
            const { saved } = await finance.fetchRates(row.workspace, {
              fetchImpl,
              currencies,
            });
            ratesDay.set(row.workspace, day);
            entry.rates = saved ? `已更新 ${saved} 種匯率` : '';
          } catch (error) {
            entry.rates = `匯率失敗：${error instanceof Error ? error.message : error}`;
          }
        }
        if (entry.prices || entry.rates) report.push(entry);
      }
      if (report.length)
        lastAuto = { at: now.toISOString(), workspaces: report };
      return { synced };
    },
    /**
     * @param {{ workspaceId: string }} page
     * @param {string} month
     */
    async snapshot(page, month) {
      return (await store()).snapshot(page.workspaceId, month);
    },
    async close() {
      if (pending) (await pending).close();
    },
  };
}
