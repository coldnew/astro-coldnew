# 帳本的純文字格式

狀態：已實作（2026-12-23）。帳本的來源是各工作區的 `pages/<工作區>/.finance/`；`workspace/finance/manifest.json` 為 `source: "split"`。`npm run finance:join` 可搬回單一 `ledger.json`，`finance:split` 再搬出。寫入、當機復原與檢查指令見 [finance-storage](finance-storage.md)。

## 搬遷前（2026-12-23 以前）

- 來源檔是 `workspace/finance/ledger.json`（約 400 KB）：所有工作區的帳混在同一個 JSON，以每列的 `workspace` 欄位區分。`manifest.json` 記錄格式（`notes-finance`，來源版本 14）。
- `data/finance.sqlite` 只是快取：`finance-source.mjs` 用 SHA-256 比對來源檔，變了就整份重新匯入；每次寫入把整個資料庫 dump 成 JSON、原子寫回（`persist`）。寫入前會確認來源檔沒有在期間被改過。
- 工作區的 Git 每天自動提交一次（`workspace-api.mjs`，提交 `finance/ledger.json`、`manifest.json`、`receipts`，訊息 `finance: 每日帳本備份`）。

所以帳本已經是「文字檔為準、SQLite 為快取」，問題在於：

1. 不在工作區裡：複製、匯出或搬走一個工作區的資料夾時，帳不會跟著走。
2. 一個大檔：任何一筆變動都重寫整份；兩台裝置同時記帳時，合併衝突落在同一個檔案。
3. 難以直接閱讀或編輯：一筆交易散在 `transactions` 與 `postings` 兩個陣列，股價 879 列和交易混在一起。

## 目標格式

每個工作區一個隱藏資料夾 `workspace/pages/<工作區>/.finance/`。`content-store` 本來就略過 `.` 開頭的檔案與資料夾，筆記列表、搜尋與發布都不會看到它。

```text
pages/<工作區>/.finance/
  manifest.json            格式與來源版本
  accounts.jsonl           一行一個帳戶
  categories.jsonl
  rules.jsonl  budgets.jsonl  goals.jsonl  schedules.jsonl  …（其他小表）
  transactions/2026-12.jsonl  一行一筆交易，postings 與 splits 放在同一行
  trades.jsonl
  prices/2330.csv          date,price,open,high,low,volume,source
  watchlist.jsonl
  rates.jsonl
  sync.json                市場同步時間（每天變動，與帳目分開）
```

- 每行一筆、依固定欄位排序（交易依日期再依 id），Git diff 和合併以一筆為單位。
- 交易與它的 postings 寫在同一行，打開一個檔就看得到完整的一筆帳。
- 股價用 CSV，一個代號一個檔，可以用試算表打開。
- 列裡不再寫 `workspace` 欄位，由資料夾決定。
- 收據檔案（內容雜湊命名）：搬入後新收據存在 `.finance/receipts/`，舊收據留在 `finance/receipts/`，兩處都會讀取。

## 程式改動

只動讀寫來源檔的那一層（`finance-source.mjs` 的 `read`／`persist`／`initialize`）；SQLite 結構、`finance-store/*` 的查詢、API 與前端都不變。

- `read`：掃描各工作區的 `.finance/`，把每個檔案的雜湊組成整體雜湊；組回目前的 `FinanceSource` 物件後照舊驗證、匯入。
- `persist`：dump 後依工作區與檔案切開，只重寫內容有變的檔案（每個檔各自原子寫入）。寫入前仍比對整體雜湊，偵測期間被外部修改。
- 跨檔原子性：先寫完全部暫存檔再逐一 rename；中途當機最多留下快取較舊，下次 `refresh` 依來源重建，與現在相同的保證。

## 搬遷

1. 備份：`ledger.json`、`manifest.json`、`finance.sqlite` 先複製到 `backups/`。
2. 轉換指令 `scripts/finance/finance-move.mjs`（格式在 `scripts/finance/finance-split.mjs`）：讀 `ledger.json` → 驗證 → 寫出各工作區的 `.finance/`。
3. 來回驗證：把切開的檔案組回來，與原本的 `ledger.json` 逐表比對必須完全相同，不同就中止、不改任何檔案。
4. 切換：`workspace/finance/manifest.json` 改為 `source: "split"`；`ledger.json` 改名為 `ledger.json.migrated` 保留，不刪除。
5. 還原：`--join` 把各工作區的檔案組回 `ledger.json`，並刪除 `.finance` 檔案。

## 測試

- 單元：切開再組回、只重寫有變的檔案、外部修改偵測、損壞或有合併衝突的單一檔案（錯誤訊息指出是哪個檔）。
- 既有的 `finance-store`、`finance-api` 測試全部照舊通過（它們走 SQLite，不受影響）。
- 12 支 `verify-notes-finance*` 回歸檢查。
- 確認 `.finance/` 不出現在筆記列表、搜尋、AI 讀頁與 Blog 發布結果裡。

## 風險

- 帳本私密：`.finance/` 在 `pages/<工作區>/` 底下，任何新的匯出或分享功能都必須略過 `.` 開頭的路徑；會加一個測試鎖住發布與匯出不含 `.finance`。
- 每日 Git 備份的路徑清單要改為 `pages/*/.finance/`，提交訊息照舊。
- 示範資料（`finance-demo.mjs`）走伺服器 API，自動寫成目前的格式。
- 版本：每個工作區的 `.finance/manifest.json` 各自記錄版本，讀取時各自升級再合併；下次寫入時全部寫成目前版本。
- 發布：`publication-store.mjs` 拒絕連到 `.` 開頭路徑的附件；匯出（`note-export.mjs`）略過 `.` 開頭的項目，兩者都有測試鎖住。

## 分批提交

1. 新格式的讀寫與單元測試（尚未啟用）。
2. 轉換腳本與來回驗證。
3. 啟用新格式、搬遷使用者的資料（先備份）。
4. 每日備份路徑與示範資料。
