# 架構說明

這份文件寫給要改程式的人：資料怎麼流、每個目錄負責什麼、新增東西要碰哪些檔案。產品與資料模型的取捨見 `docs/notes-system-architecture.md`。

## 原則

- MDX 檔案與照片是資料本身；任何快取或索引（記憶體中的頁面清單、`page-index`、之後的 SQLite）都必須能刪掉後從檔案重建。
- 未知 frontmatter 與不支援的 MDX 原樣保留（adapter 的 raw-source 區塊），不重寫。
- 新文件預設私人。存檔、設為公開、部署是三個分開的動作。私人工作區（理財、日記等功能）的筆記不會進入 coldnew.github.io。

## 資料流

```
workspace/pages/**/*.mdx ──► content-store（列表快取，依 mtime/size/inode 失效）
        ▲                        │
        │ 原子寫入＋revision     ├─► page-index（連結、標題、待辦、日期）
        │                        ├─► databases（資料庫檢視）
   page-routes（存檔 API）       └─► daily-notes（每日筆記、日記）
        ▲
        │ /api/workspace/*（= /api/cms/* 的別名）
        │
save-actions ◄── mdx-adapter（MDX ↔ Yoopta 區塊）◄── Yoopta 編輯器（CmsApp）
```

- 存檔：`save-actions.ts` 帶著 base revision 送出；伺服器檢查 revision、原子寫入，回傳短收據（內容雜湊），用戶端比對雜湊才算存好（INC07）。失敗時本機草稿（`use-draft-recovery.ts`，IndexedDB）保留，衝突走 `conflict-actions.ts` 的三方比較。
- 發布：`publish/` 把選定頁面的選定版本快照到 `workspace/publications/blog`；`scripts/export-blog.mjs` 只讀快照，產生 `.generated/content/blog`，Astro 只讀這裡。export 會拒絕私人工作區的筆記。
- AI：`scripts/ai/` 只透過伺服器的頁面工具讀寫（AIST01／02），寫入走同一條存檔路徑。

## 目錄

| 位置 | 負責 |
|---|---|
| `scripts/notes-server.ts` | 筆記伺服器入口：HTTPS、登入、靜態檔、把請求交給 `workspace-api` |
| `scripts/workspace/` | `workspace-api.mjs`（組合所有路由）、工作區登錄、路徑、預覽、備份、監看 |
| `scripts/api/` | 路由檔，每檔 `create<Area>Routes()` 回傳 `{ method, path, handler }[]` |
| `scripts/content/` | 檔案層：`content-store`、`page-index`、`databases`、`daily-notes`、附件、原子寫入 |
| `scripts/publish/` | 發布快照、SEO、IndexNow、發版工具 |
| `scripts/finance/` | 帳本（每個工作區一份純文字來源，SQLite 只當可重建的查詢層） |
| `scripts/ai/`、`scripts/integrations/` | AI 代理與工具；書籤、GitHub、X、LeetCode、行情 |
| `scripts/verify/` | Playwright 瀏覽器檢查（`verify-*.mjs`），共用 `scripts/lib/notes-harness.mjs` |
| `src/components/cms/` | 筆記 App（React）。`CmsApp.tsx` 是外殼；`FinanceApp.tsx`＋`finance/`、`DiaryApp.tsx` 是同一個 App 的不同入口 |
| `src/styles/` | 依區域分檔的 CSS，只用既有自訂屬性 |
| `astro/mdx/`、`src/pages/` | Blog 的 MDX 編譯與公開路由 |
| `notes/` | 筆記 App 的 HTML 入口、離線閱讀頁、退役用的 service worker（只負責清掉舊 PWA） |

## App 與工作區功能

一個建置（`dist-notes`）服務多個主畫面 App：`/app`（入口）、`/notes`（`/note`）、`/finance`、`/diary`（`/journal`）。`notes-history.ts` 依網址決定 `LAUNCHER`／`FINANCE_APP`／`DIARY_APP`；`asset-routes.mjs` 為每個 App 提供各自的 manifest 與圖示。

工作區功能（`src/lib/workspace-features.ts`：刷題、理財、日記）決定 `/` 選單顯示哪些區塊、哪些 App 列出這個工作區。`PRIVATE_FEATURES` 中的功能會讓工作區永遠私人，具發布能力的 Blog 不能開啟。

三個概念分開看：

- **工作區＝存放與隱私的邊界**：檔案放在哪個資料夾、能不能發布（只有 Blog 能）。
- **App＝看資料的方式**：每個 App 依自己的資料設計導覽，不共用筆記的頁面樹。筆記用頁面樹；帳本用分頁與帳戶（`FinanceSidebar`）；日記用回顧、今天、搜尋與日子清單（`DiarySidebar`）。手機上都是同一種分頁列（中間是主要動作），桌面上是各自的側欄，頂端的工作區切換、搜尋、設定與垃圾桶共用。
- **區塊＝共用元件**：股價、帳戶、圖表等區塊可以放進任何筆記；App 的資料不是頁面時，筆記那邊只放入口（例如理財工作區首頁的「帳本」列）。

新增 App 時：在 `notes-history.ts` 加網址判斷與 `ownWorkspace` 規則、給它自己的側欄與分頁列，資料仍存放在工作區的純文字檔案裡。

## 新增東西

**區塊（自閉合 MDX 元件）**：在 `src/components/cms/component-registry.ts` 加一筆 `ComponentSpec`（名稱、props、`/` 選單文字、snippet、附件欄位），再加編輯器的渲染元件與 Blog 端元件（`src/mdx-components.tsx`）。adapter、`/` 選單、原始碼補完、Blog 建置與發布快照都讀這份清單。有子內容或特殊插入方式的區塊（Callout、圖片）仍在 `editor-catalog.tsx` 的 `YOOPTA_SLASH_ITEMS` 與 `mdx-adapter.ts`。只屬於某功能的區塊在 `slash-complete.ts` 的 `slashFeature` 對應。

**卡片（書籤、GitHub、X）**：抓取與快取在 `scripts/integrations/*-service.mjs`，經 `scripts/api/card-routes.mjs` 提供；圖片用 `sharp`，一律在首次使用時載入。

**API**：新增 `scripts/api/<area>-routes.mjs` 匯出 `create<Area>Routes(deps)`，在 `workspace-api.mjs` 建立並加入 `dispatchRoutes` 序列。路徑寫 `/api/cms/...`，用戶端用 `/api/workspace/...` 別名。讀寫頁面一律經 `store`，不直接碰檔案；指定工作區時先 `workspaces.require`。旁邊放 `<area>-routes.test.ts`。

**檢查**：單元測試與程式放在一起（`*.test.ts`，`rtk npm run test:fast`）。瀏覽器流程寫成 `scripts/verify/verify-notes-<name>.mjs`，用 `notes-harness` 建暫存工作區與伺服器，絕不碰真實 `workspace/`；本機以 `TEST_BROWSER=chromium` 執行。iPhone 才有的問題（鍵盤、合成、主畫面 App）另外在 Carryseed 模擬器上確認。

## 記憶體

伺服器以 `--max-old-space-size=384 --max-semi-space-size=4` 啟動。`sharp` 與頁面預覽（`@mdx-js/mdx`、React 伺服器渲染）在首次使用時才載入。筆記全文快取在記憶體只佔幾 MB；資料量到數萬頁時，再依 `docs/notion-roadmap.md` 加可重建的 SQLite 快取。
