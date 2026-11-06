# 筆記內的財務資料

正文與檢視設定繼續存 MDX；帳戶、交易、分錄、行情與同步紀錄放在私人 workspace/data/finance.sqlite，依 workspace ID 隔離。SQLite 不進 Git，預設不匯出到 blog。單台 Node 24 筆記伺服器持有本機資料庫，瀏覽器只使用伺服器 API。

第一批交付 146–151：同幣收支與轉帳、月度分類圖、連回筆記、JSON 匯出／SQLite 備份、台股觀察清單與手動盤後同步。不是完整 MoneyWiz：CSV 匯入、週期帳單、投資成本與背景排程另依 152–156 實作。

## 資料與一致性

金額經字串解析成最小貨幣單位整數，拒絕浮點金額與超出安全範圍，TWD/USD 兩位、JPY 零位。帳戶以幣別獨立；不同幣別不直接加總。收入／支出只有一個正／負分錄，轉帳同一交易含兩個等額反向分錄；同幣轉帳不列收支。期初餘額存帳戶且不列收入。金額、分錄與狀態更新在同一 SQLite transaction 內提交，外鍵／約束不可省略。

交易使用穩定 UUID、revision 衝突檢查與重送 ID；刪除採 soft delete，可還原，餘額／報表排除已刪紀錄。筆記關聯由伺服器依 path 解析穩定 page ID 與 workspace，不信任客戶端提供其他工作區的關聯。筆記檔與 SQLite 沒有跨資源原子交易，因此不在新增收支時修改 MDX 或自動建立筆記。

## 備份與遷移

PRAGMA user_version 管理順序遷移，拒絕未支援的較新版本。使用 Node SQLite backup API 產生一致的備份，不直接複製 WAL 中的資料庫；支援下載完整工作區 JSON，SQL 內部 backup 僅由維護工具提供。還原先用維護 CLI 驗證完整性並保留舊資料，不在網頁提供任意路徑或無確認覆蓋。備份須包含 MDX 與附件，單獨的財務備份不等於整個工作區備份。

## 筆記與公開邊界

MDX `<FinanceView month="2026-11" />` 是私人資料檢視，不複製收支到每篇筆記。Yoopta 共用檢視與圖表，私人預覽只讀；未知／動態屬性維持來源。第一版禁止包含 FinanceView 的文章發布，直到 156 有明確選取與快照機制；靜態渲染元件不得讀 SQLite、呼叫私人 API 或帶上私人紀錄。

## 行情

第一版只支援 TWSE 上市股票的官方日成交資料，不把盤後快照標成即時。只追蹤使用者輸入的四至六位上市股票代號；下載一份全市場資料，在伺服器解析／驗證後只更新觀察清單。記錄 provider、交易日、fetchedAt、失敗狀態；失敗保留上次成功資料。行情只影響估值參考，不改寫使用者交易。無自動外送筆記／AI 模型或券商帳戶串接。

參考：[Node 24 SQLite](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html)、[SQLite 使用情境](https://sqlite.org/whentouse.html)、[TWSE OpenAPI](https://openapi.twse.com.tw/)。
