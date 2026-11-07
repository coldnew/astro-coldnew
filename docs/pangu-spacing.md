# 盤古之白：建置時的中西文間距

2026-11-07，僅研究與規劃，尚未安裝套件或實作。

## 需求與建議決策

發布文章應自動在中文與英文之間加入空格，例如 `使用Notion整理MDX筆記` → `使用 Notion 整理 MDX 筆記`。中西文數字邊界亦納入規則評估，例如 `支援3種模式` → `支援 3 種模式`。產出的 HTML 自身具有空格；停用 JavaScript、停用 CSS 或改用系統字體後，文字仍保留合理分隔。這項排版不新增讀者端 JavaScript，不能依賴載入後掃描 DOM。

建議採「建置時 AST 文字轉換＋受控的間距規則」。評估 pangu.js 的 Node 純文字功能為候選核心，但不是直接把整份 MDX 交給它處理。最終選型須通過語料測試與套件評估；不預設自製大量 regex，也不盲目採用最新版的所有額外功能。

原始 MDX、frontmatter、公開快照內容、檔名、page ID、slug、連結與標題錨點不因排版回寫。這是呈現層衍生結果，不是批次修訂歷史文章。設定開關如有需要，依 SET04 定義為閱讀／產出偏好，不能因調整間距自動儲存或部署。

## 字體、CSS 與 pangu.js 的差別

| 選項 | 能做到什麼 | 是否產生文字空格 | 適用判斷 |
| --- | --- | --- | --- |
| 字體字寬／OpenType GPOS | 支援的字體與 shaping 環境可調整 glyph 定位／字距 | 不會將 U+0020 插入 HTML | 可改善視覺，但依賴字體、fallback 與排版環境；本專案不以換字體作為可靠的自動分隔方案 |
| CSS text-autospace | 由瀏覽器處理中西文視覺間距，不需 JS | 不改底層文字，純文字複製也不因此多空格 | 可作編輯器的漸進增強；必須實測支援及已存在空格的行為，不能當作靜態文字正規化的唯一保障 |
| 建置時 pangu 純文字處理 | 在 Node 執行文字規則，再輸出有空格的 HTML | 可以 | 優先評估；需要 AST 邊界、排除規則、版本鎖定及副作用測試 |
| 瀏覽器 pangu／MutationObserver | 載入後修改 DOM | 可以，但依賴 runtime | 不採用；不符合此次要求，也可能造成閃動、選取及 hydration 問題 |

字體方案的限制是本專案的工程判斷，並非宣稱任何字體都無法做上下文定位。OpenType 有 contextual positioning，但它不等於在來源文字加入空格。CSS 是另一個可行的零 JS 排版方案；之所以優先建置轉換，是為了同時保障最終 HTML、文字擷取與不同閱讀環境。

## 整合位置與重要邊界

現有 `astro.config.mjs` 的 MDX remark／rehype 管線、`astro/mdx/src/integration.ts`、`scripts/workspace-preview.tsx` 是候選整合點；文章標題／列表／TOC／metadata 與 React 元件 props 則可能不經同一條正文管線，必須各自盤點，不能加一個文字節點 visitor 就宣稱全站完成。

1. 先用 fixture 定義可轉換的可見文字，再決定 remark／rehype 與元件資料投影的位置；間距政策共用，解析與 DOM 邊界仍由各載體負責。
2. 不使用整份 Markdown／MDX／HTML 的 regex 取代。pangu 官方也不建議把 Markdown 文件直接交給文字 spacing API；標記、程式碼與屬性可能被破壞。
3. 一般段落、標題、清單、表格儲存格、註腳、連結標籤，以及已知元件的敘述文字可處理。金額、單位、標點、全形字與特殊符號先訂規則，不能順便改寫程式或資料。
4. 程式碼區塊、行內 code 的內容、eix／ANSI／終端逐字輸出、Mermaid、TeX／MathML、script／style、JSX／ESM／expression、URL／email／檔案路徑、DOM id、href／src、schema 識別值及不支援 MDX 都必須保護。對行內 code，可在外側 prose 補空格，但 code 本身與複製結果不變。
5. 必須處理 inline 元素兩側邊界，例如 `使用**React**開發`、`閱讀[MDX](url)文件`、`安裝` 後接 inline code 再接中文；不能只對各 text node 個別轉換，也不能跨段落／表格格子硬插空格。已有空格、換行、NBSP、全形空格與換行規則要明確處理。
6. heading 的原始文字決定既有 slug／id；呈現標題與 TOC 標籤可以加空格，href／錨點不能改。先核對 heading IDs 外掛的先後次序，再測重複標題與 `page:ID#heading`。不藉這次排版重新產生 URL。
7. X 卡、書籤、圖說、LinkButtons、Callout 等元件不一定在 AST 中展開；敘述 props 需白名單，外部逐字引文／識別文字要定義保留政策，動態 expression 不執行。預設不能遍歷所有 string props，避免改到網址或原始資料。
8. 公開標題／列表／摘要／RSS／OG／JSON-LD／搜尋資料的顯示文字應一致；identifier、數值及 canonical 不變。只使用 active 公開快照，不產生新的發布內容或讀取私人工作區補資料。
9. 轉換要可重複執行而不累積空格，也不能任意把半形標點改成全形。評估的 pangu 版本若帶額外標點、AI 或 browser 功能，必須確認能隔離；不下載模型、不呼叫 AI、不啟用 DOM 自動處理。
10. SSR 與 hydration 必須使用同一份已排版資料。不能最後全域改 HTML、卻讓 React 用未排版 props 接管，重現 hydration mismatch。也不能因 client import 共用 helper，把 Node 的 pangu 引擎打進讀者端 bundle。

## 編輯器與預覽

第一批優先保證正式靜態文章；私人預覽應共用呈現規則。Yoopta 輸入時不偷偷插字，不破壞中文 IME、游標位置、選取或 undo。可先評估 CSS text-autospace 作為非破壞式顯示增強，但須測試與實際空格、code 排除及字體 fallback 的互動；此做法與發布 HTML 真正插入空格是不同層次，文件應說明。

若未來需要「整理來源空格」，另做使用者明確觸發、有差異預覽與單次 undo 的格式化功能；不是這批自動回寫 MDX 的理由。

## 驗收樣本

- 中英／數字緊貼、已正確空格、純中文、純英文、emoji、繁體罕用字與不同標點；重跑不增加間距。
- 粗體／斜體／連結／註腳／行內 code 跨節點邊界；code、網址、TeX 與未知 MDX 逐字保留。
- 標題與 TOC 顯示一致，既有 slug、heading ID、query/hash、引用與舊連結不變。
- 圖說／元件文字、公開摘要／RSS／OG／JSON-LD／搜尋文字按既定政策一致。
- 停用 JS 與 CSS 後讀取產出 HTML，正文確有 U+0020；複製 prose 有分隔，複製 code 不變。
- Chromium／Firefox、390／1440px、深淺主題與 fallback 字體；必要時用可取得的 WebKit 補驗。頁面 hydration 無錯誤，不增加 spacing runtime／MutationObserver／模型下載／外部請求。
- MDX、frontmatter、公開快照來源及附件雜湊不變，四篇草稿仍排除；沒有為此新增發布、改文章日期或部署。

## 參考資料

- [CSS Text 4：text-autospace](https://www.w3.org/TR/css-text-4/#text-autospace-property)：視覺間距與底層文字／複製語意的差別。
- [OpenType GPOS](https://learn.microsoft.com/en-us/typography/opentype/spec/gpos)：字形定位能力，不是來源文字正規化。
- [pangu.js 官方文件](https://github.com/vinta/pangu.js#nodejs)：Node 純文字使用方式，以及不直接處理 Markdown 的限制。查閱時 README 使用 spaceText；實作時須以選定 release 的 API、授權與測試為準，不沿用舊 API 假設。
