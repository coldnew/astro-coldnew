# 筆記內的財務資料

> 第一版設計（2026-11）。資料與一致性、公開邊界兩節仍是現行規則；其餘描述第一版範圍，之後已擴充：帳本是獨立的 `/finance` App（見 [理財重新設計](finance-redesign.md)），來源改存各工作區的 `.finance/`（見 [帳本的純文字格式](finance-plain-text-plan.md)），交易可直接編輯，並有每日自動同步、價格歷史、持股與 TPEx／美股行情。

正文與檢視設定繼續存 MDX；帳戶、交易、分錄、行情與同步紀錄以私人的 `workspace/pages/<工作區>/.finance/` 為來源，依工作區隔離。JSON 與 MDX／附件可進 Git；`workspace/data/finance.sqlite` 僅為可重建索引，不進 Git。單台 Node 24 筆記伺服器持有索引，瀏覽器只使用伺服器 API。完整寫入／遷移／復原規則見 [finance-storage.md](finance-storage.md)。

第一批交付 146–151：同幣收支與轉帳、月度分類圖、連回筆記、JSON 匯出／SQLite 備份、台股觀察清單與手動盤後同步。不是完整 MoneyWiz：CSV 匯入、週期帳單、投資成本與背景排程另依 152–156 實作。

## 資料與一致性

金額經字串解析成最小貨幣單位整數，拒絕浮點金額與超出安全範圍，TWD/USD 兩位、JPY 零位。帳戶以幣別獨立；不同幣別不直接加總。收入／支出只有一個正／負分錄，轉帳同一交易含兩個等額反向分錄；同幣轉帳不列收支。期初餘額存帳戶且不列收入。金額、分錄與狀態更新在同一 SQLite transaction 內提交，外鍵／約束不可省略。

交易使用穩定 UUID、revision 衝突檢查與重送 ID；刪除採 soft delete，可還原，餘額／報表排除已刪紀錄。筆記關聯由伺服器依 path 解析穩定 page ID 與 workspace，不信任客戶端提供其他工作區的關聯。筆記檔與 SQLite 沒有跨資源原子交易，因此不在新增收支時修改 MDX 或自動建立筆記。

## 備份與遷移

PRAGMA user_version 管理順序遷移，拒絕未支援的較新版本。使用 Node SQLite backup API 產生一致的備份，不直接複製 WAL 中的資料庫；支援下載完整工作區 JSON，SQL 內部 backup 僅由維護工具提供。還原先用維護 CLI 驗證完整性並保留舊資料，不在網頁提供任意路徑或無確認覆蓋。備份須包含 MDX 與附件，單獨的財務備份不等於整個工作區備份。

## 筆記與公開邊界

MDX `<FinanceView month="2026-11" />` 是私人資料檢視，不複製收支到每篇筆記。Yoopta 共用檢視與圖表，私人預覽只讀；未知／動態屬性維持來源。包含任何 `Finance*` 區塊的文章都禁止發布（`publication-store.mjs` 的 `assertNoFinanceBlocks`，`export-blog.mjs` 也檢查）；靜態渲染元件不得讀 SQLite、呼叫私人 API 或帶上私人紀錄。

## 行情

第一版只支援 TWSE 上市股票的官方日成交資料，不把盤後快照標成即時。只追蹤使用者輸入的四至六位上市股票代號；下載一份全市場資料，在伺服器解析／驗證後只更新觀察清單。記錄 provider、交易日、fetchedAt、失敗狀態；失敗保留上次成功資料。行情只影響估值參考，不改寫使用者交易。無自動外送筆記／AI 模型或券商帳戶串接。

美股（2026-12 決策）：觀察清單也接受以字母開頭的美股代號（例如 `VT`、`BRK.B`），收盤價來自 [Tiingo](https://www.tiingo.com/documentation/end-of-day) 的日線 API，幣別 USD。金鑰在「設定 → 行情」填寫，存在工作區的 `market-settings.json`（權限 0600、不進工作區備份、不回傳給瀏覽器；未設定時才用伺服器環境變數 `TIINGO_API_KEY`），同一頁可測試連線與關閉每日自動同步；只送出代號，不送帳本資料。Tiingo 免費方案僅限個人使用，因此美股價格只用於私人理財，不放進可公開的「股價走勢」區塊。同步與台股合併為每個交易日 14:30（台北）之後一次，美股取前一晚收盤；一個來源失敗時另一個仍會更新，失敗者保留上次價格並顯示錯誤。持有中的 USD 美股會在「更新收盤價」時自動加入觀察清單，價格寫入價格歷史（來源 `Tiingo`），用於持股市值、投資表現與月底淨資產。

參考：[Node 24 SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html)、[SQLite 使用情境](https://sqlite.org/whentouse.html)、[TWSE OpenAPI](https://openapi.twse.com.tw/)。

## 使用方式與目前限制

在已儲存的筆記輸入 `/finance` 選「財務資料」，或在 MDX 插入 `<FinanceView />`。月份／報表幣別保存在 MDX；紀錄則先落盤至 JSON 來源，再提交 SQLite 索引。不同幣別分開看，所有金額顯示幣別代碼。新增紀錄連回目前筆記；轉帳需兩個同幣帳戶。表格最多顯示該月最近 200 筆，但報表包含該月全部有效紀錄，完整紀錄可匯出 JSON。資料庫屬於工作區，移動筆記不會搬動帳目；筆記刪除也不會刪除相關交易。

交易更正目前採刪除後重建，勾選「包含已刪除」可以還原。編輯器 undo 只影響 MDX 設定／區塊，不能撤銷帳目。觀察代號可移除，重新加入會保留上次行情；最多 100 檔。同步由使用者點擊，最少間隔 30 秒；目前只接 TWSE 上市盤後，尚無背景排程、歷史價格與持倉計算。

備份：`npm run finance:backup` 產生私人 workspace/backups/*.sqlite；`npm run finance:verify-backup -- <檔案>` 檢查完整性與外鍵。網頁 JSON 匯出只包含目前工作區；SQLite 備份包含此伺服器所有工作區的財務資料。現在應先從 Git 還原 MDX／附件／工作區與 finance 來源，執行 `rtk npm run finance:check`、`rtk npm run finance:rebuild`。SQLite 備份保留供舊版救援，不得拿它反向覆蓋已存在的 JSON 來源；不要在服務運作時覆蓋資料庫檔案。尚無網頁匯入／還原精靈。

DB schema v2 增加觀察清單 active 狀態，移除不抹除舊行情；v3 增加來源雜湊，舊資料先備份並遷移為 JSON 來源。啟動時拒絕較新的未知版本。
