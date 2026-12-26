# 可由 Git 還原的筆記與財務來源

## 來源與索引

- `workspace/pages/<workspaceId>/`：各工作區的標題檔名 MDX、筆記 metadata、附件與垃圾桶。`.layout.json`／`.paths.json` 也應加入 Git；詳見 [工作區目錄](workspace-layout.md)。
- `workspace/workspaces.json`：自訂工作區定義；未建立此檔時使用內建工作區。
- `workspace/pages/<workspaceId>/.finance/`：該工作區的完整財務來源（帳戶、交易與分錄、已刪紀錄、行情、觀察清單與同步狀態），一行一筆的 JSONL 與 CSV，格式見 [帳本的純文字格式](finance-plain-text-plan.md)。
- `workspace/finance/manifest.json`：來源格式與模式。`source: "split"`（目前）讀各工作區的 `.finance/`；舊模式讀單一 `workspace/finance/ledger.json`（`npm run finance:join` 可切回）。搬遷留下的 `ledger.json.migrated` 與舊收據 `finance/receipts/` 仍保留。
- `workspace/data/finance.sqlite`：可丟棄、可重建的查詢索引，不進 Git。

財務資料不是從筆記中重複的金額或圖表反推；MDX 保存 `<FinanceView>` 等區塊設定，`.finance/` 保存完整帳目。因此還原需要 MDX／附件／工作區定義與 finance 來源一起還原。

## 寫入與當機復原

每次財務讀寫先取得 SQLite writer lock，確認來源格式、完整性與雜湊；Git 還原使來源改變時，先用來源重建索引；偵測到其他 SQLite connection 變更索引時，也重新以來源校正，不把外部 SQL 修改反向匯出。每次變更先在 SQLite transaction 內計算，再把有變動的來源檔寫入同目錄暫存檔、fsync、逐一原子 rename、fsync 目錄，最後才 COMMIT SQLite。來源寫入失敗會回滾索引；若在來源落盤後、索引 COMMIT 前當機，下次操作由來源重建，已存在 ID 可供重送去重。

SQLite 不作為來源的反向修復依據。已登記的來源遺失、JSON 損壞、未知版本、Git 合併衝突、分錄缺損／不平衡與跨工作區引用都會拒絕讀寫，不回傳過期索引或覆蓋來源。寫入前再檢查一次來源雜湊；Git 操作與手動編輯仍應避免和正在提交的交易同時執行。

完整 JSON 以固定欄位與穩定 ID 排序，沒有每次匯出的時間戳，讀取／重建不改寫來源。金額是最小幣別單位整數，刪除狀態／revision／重送雜湊保留；不可只恢復一半的交易／分錄。

## 初始化、遷移與重建

```sh
rtk npm run finance:init
rtk npm run finance:check
rtk npm run finance:rebuild
```

`finance:init` 用於首次建立來源或將舊資料庫遷移為來源。遷移前停止舊版筆記服務；既有非空 v1／v2 DB 會先以 SQLite backup API 備份到忽略的 `workspace/backups/`，再匯出來源。既有 DB 與來源不同時拒絕自動選邊。資料庫 schema 目前為 v16、來源格式 v14；啟動時依序升級，拒絕較新的未知版本。

`finance:check` 只驗證現有來源，不建立空帳目。`finance:rebuild` 要求來源檔存在，強制重新索引；刪掉 DB 後，下次啟動／首次財務操作也會自動重建。手動移除 DB／WAL／SHM 前先停止服務；損壞的 DB 不會自動刪除，先保留它再以完整來源重建。

來源遺失或合併失敗時，先在 Git 找回完整的 finance 目錄，再執行 check／rebuild。若來源已落盤而客戶端尚未收到成功，不要換 ID 重記同一筆；先重新載入，原 ID 的同內容請求可去重。

## Git 與靜態發布

筆記、附件、工作區定義及 finance 來源可進 Git；資料庫／WAL／SHM、暫存、備份、`server-settings.json`（含 API 金鑰）與 `market-settings.json`（含 Tiingo 金鑰）繼續忽略。工作區 Git 每天自動提交一次 `pages/*/.finance/`（訊息 `finance: 每日帳本備份`）。除了這個每日提交，程式不會自動 push；Git 只保護實際已提交的版本。私人資料進入本機 Git 歷史不等於 Blog 發布；公開網站仍只讀 publication 快照，含任何 `Finance*` 區塊的文章都禁止發布。

```sh
rtk git add workspace/pages workspace/finance/manifest.json
rtk git add workspace/workspaces.json  # 有自訂工作區檔案時
rtk git commit -m 'docs(notes): save workspace sources'
```

提交前用 `rtk git diff --cached --stat` 檢查範圍。伺服器金鑰設定仍需獨立保管，不能靠 Git 復原。

新增持久財務資料表／欄位時，必須同步更新來源格式、完整匯出／匯入與驗證及復原測試；不能只寫入 SQLite，否則不符合可重建索引的約定。來源不可用時，介面收起上次報表並顯示復原提示；修復後可重新載入，不會把過期畫面當作目前資料。
