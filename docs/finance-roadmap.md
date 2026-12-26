# 理財：從筆記裡的收支到 MoneyWiz 等級的個人財務

> 歷史規劃（2026-11）。F01–F16 已完成；之後帳本改為獨立的 `/finance` App（[理財重新設計](finance-redesign.md)），來源改存各工作區的 `.finance/`（[帳本的純文字格式](finance-plain-text-plan.md)），也加入了 AI 記帳。下文保留原規劃。

目標：一個完整、好用的私人理財功能（帳戶、記帳、預算、帳單、報表、淨資產、多幣別、投資、對帳、匯入），同時保持這個系統的原則——資料是可讀、可 diff、可用 Git 還原的檔案，並且和筆記自然結合。

## 參考

**MoneyWiz**（[官網](https://www.wiz.money/)、[App Store](https://apps.apple.com/us/app/moneywiz-2027-personal-finance/id1511185140)、[報表說明](https://support.wiz.money/hc/en-us/articles/360010325814-Report-basics)、[Windows Central 評測](https://www.windowscentral.com/moneywiz-windows-app-review)）的核心：

- 帳戶分類型（現金、銀行、信用卡、儲蓄、投資、貸款、資產），淨資產＝資產－負債。
- 交易有付款對象、分類（含子分類）、標籤、備註、狀態；可分割到多個分類；跨幣轉帳帶匯率。
- 預算：依帳戶／分類設定期間額度，自動追蹤剩餘，可結轉。
- 排程交易：固定帳單、薪資、房貸等週期規則，到期提醒或自動入帳，也用於未來現金流預測。
- 報表：現金流、收支、分類支出、趨勢、淨資產、付款對象等數十種，可選期間與篩選。
- 投資：持股、買賣、股利、成本與損益，和其他帳戶一起計入淨資產。
- 對帳：簡易（勾選已結清）與進階（對帳單期初／期末餘額）。

**Notion 理財範本**（[Bricks](https://www.thebricks.com/resources/how-to-create-a-personal-finance-dashboard-in-notion)、[Matthias Frank](https://matthiasfrank.de/en/notion-budget-tracker/)、[Grizzly Templates](https://www.grizzlytemplates.com/blog/ultimate-guide-notion-financial-tracker-personal-finance)、[Notion Finance Tracker](https://www.notionfinancetracker.com/blog/notion-budget-template)）都是同一個結構：Transactions、Accounts、Categories／Budget 三個（或加上 Recurring、Goals）資料庫互相關聯，用 rollup 算帳戶餘額與分類實際支出，用篩選檢視做「本月」與月結頁。優點是能和日記、月度回顧放在一起；缺點是公式脆弱、沒有真正的雙式記帳、沒有匯率與投資、週期交易要靠外掛。

## 怎麼導入

我們取 MoneyWiz 的**模型與功能**、Notion 的**呈現與整合方式**：

1. **資料**：繼續以 `workspace/finance/ledger.json` 為來源（Git 可還原、可讀的 JSON，依 workspace 隔離），SQLite 只是可重建的索引。來源升級為有版本的格式，舊檔自動補上新欄位；所有金額仍是最小貨幣單位整數、雙式分錄，轉帳兩邊相等。
2. **理財 App**：側欄新增「理財」全頁檢視（和頁面庫、待辦同級），分頁為總覽、交易、帳戶、預算、帳單、投資、報表。交易表格沿用資料庫檢視的手感（篩選、排序、分組、行內編輯、批次操作）。
3. **筆記中的區塊**：透過元件 registry 把理財放進任何頁面——本月收支（既有 `<FinanceView>`）、預算進度、淨資產、帳戶餘額、即將到期的帳單、報表。月度回顧、每日筆記都能直接嵌入；發布時一律不公開（156 才處理明確選取的公開快照）。
4. **記帳要快**：⌘K「記一筆」與理財頁的快速輸入，付款對象自動完成並記住上次的分類／帳戶；交易可連到筆記（收據、旅行記錄），筆記頁會列出相關收支。
5. **不做**：銀行／券商自動連線（無可信的台灣開放 API，且涉及憑證）；AI 自動分類留待之後，以可檢視的規則（付款對象關鍵字 → 分類）取代。

## 任務

見 [tasks.md](tasks.md) 的「理財（MoneyWiz 等級）」F01–F16。順序：先打好模型（F01–F02），再做理財 App 與記帳（F03–F05），然後預算、帳單、報表、淨資產、多幣別、投資、對帳、匯入、筆記區塊、規則；152–156 併入對應任務。
