# 盤古之白：以原生排版為優先

2026-11-07，僅研究與規劃，未安裝套件或修改網站／編輯器 CSS。此版取代先前以 build-time pangu 為預設的建議，執行任務仍為 tasks.md 的 PG01–PG08。

## 修正後的結論

如果目標是「中英文閱讀時有適當間距，而且發布頁不需要 JavaScript」，就不必要求 HTML 中真的插入 U+0020。CSS `text-autospace: normal` 已是符合這個需求的候選主方案：以靜態 CSS 控制排版，不修改正文、MDX、DOM textContent、標題錨點或選取文字。

先前把「零前端 JS」延伸成「停用 CSS 後 HTML 仍必須含實體空格」是過度推導，並非使用者已確定的需求。後者只在需要純文字匯出／RSS／複製結果也有空格，或需要支援不相容閱讀器時，才值得作為獨立要求。

因此建議：先驗證並規劃 CSS 原生間距，不導入 pangu 為預設依賴；保留原本手動空格，不批次增加或移除。若閱讀效果已足夠，也不必為了「盤古之白」名稱再多加一層處理。

## 字體、視覺間距與實體空格

| 方案 | 文字內容是否改變 | 零前端 JS | 本專案定位 |
| --- | --- | --- | --- |
| 字體字形留白／字寬／GPOS | 不改 | 是 | 可能已看起來有距離，但依字體、fallback 與邊界而異；不以換字體作為唯一保證，也不假設看到的空隙已是完整中西文間距 |
| CSS text-autospace: normal | 不改，由排版引擎產生間距 | 是 | 優先驗證及採用的方向，發布時隨靜態 CSS 產出即可 |
| 建置時 AST＋pangu | 改變輸出文字，可能連複製／搜尋字串一起改變 | 是 | 特定文字匯出或舊環境相容需求的條件式選項，不是視覺排版的必要前提 |
| 瀏覽器 pangu／MutationObserver | 載入後改 DOM | 否 | 不採用，不符合需求 |

OpenType 可以調整 glyph 定位，但不是文字分隔字元。CSS 規範則明確將這項間距視為排版，要求不影響底層文字與純文字複製。實體空格與原生間距的寬度及換行行為可能不同，不能只看 HTML 有沒有空格來判定閱讀品質。

## 官方相容性與實際測試

MDN browser-compat-data 查閱結果：基本屬性自 Chrome 140、Firefox 145、Safari 18.4 支援，但預設值均註記為 `no-autospace`，不能因規範 initial value 為 normal 就依賴瀏覽器預設。細項 keyword 的支援也不同，所以先選 `normal`，不以 `auto`、`replace` 或完整 ideograph-* 組合為必要條件。這是查閱當時資料，實作前仍需重查。

以本機 Playwright 在獨立測試頁、停用頁面 JavaScript、32px Arial＋系統 CJK fallback 測得：

| 引擎 | 無空格字串，no-autospace 寬度 | 同字串，normal 寬度 | 原文／selection | 結果 |
| --- | --- | --- | --- | --- |
| Chromium 147.0.7727.15 | 350.34px | 366.34px | 都是 `中文English中文123中文` | 無 JS 即產生間距 |
| Firefox 148.0.2 | 350.38px | 366.38px | 同上 | 無 JS 即產生間距 |

- 跨 `<strong>` 的 `中文<strong>English</strong>中文`，normal 比 no-autospace 寬 8px，兩個引擎均可觀察到間距。
- 已有實體空格的 `中文 English 中文 123 中文`，normal 與 no-autospace 寬度相同：Chromium 385.91px、Firefox 385.92px；這組樣本沒有疊加第二層間距。不能籠統宣稱「CSS＋空格一定雙倍」；但原有空格可能比原生間距更寬，因此也不承諾兩種來源外觀完全一樣。
- Chromium 不接受本次測試的 `ideograph-alpha ideograph-numeric` 組合；Firefox 雖 CSS.supports 回 true，該組合在本次樣本沒有觀察到增距。CSS.supports 不能替代實際排版量測，`normal` 在兩者有實際效果。
- 本機 Blog 的 `.prose` 在兩引擎實際 computed value 為 no-autospace，現有樣式也未設定此屬性。現在看到的字形空隙不能直接歸因為已啟用原生自動間距。
- WebKit 執行檔未安裝，沒有完成本機 WebKit／真實 Safari／iOS 測試，不把官方相容資料當成本站已驗收。測試只檢查 textContent 與 selection string，沒有實際讀取系統剪貼簿；複製語意另依規範說明。
- 本次量測只涵蓋代表樣本，並非已完成 code、MathML、IME、所有 MDX 元件或換行驗收。測試截圖與原始結果置於忽略的 agent-screenshots/autospace-*，未改寫使用者筆記。

## 下一步的實作方向（尚未執行）

在 Blog 正文、標題及必要的閱讀元件定義靜態 CSS 政策，私人預覽與 Yoopta 以相同閱讀目標驗證。技術區域明確停用 autospace，至少涵蓋 pre／code、終端輸出、Mermaid、MathML 與編輯器 textarea／高亮 overlay，避免畫面和游標位置不一致。跨元素邊界是否增距也受 inline formatting context、邊框／padding 影響，要用真正元件測試，不能只測純 span。

不修改原始 MDX、公開快照、程式碼、URL、metadata、slug、heading ID 或 TOC href。因文字未變，不需為 spacing 另做 metadata 轉換、全文搜尋索引重建、SSR props 改寫或 hydration 補丁；仍須驗證既有流程沒有受 CSS 影響。

不相容瀏覽器可先退化為原本的可讀文字，不加入 runtime polyfill。只有確認需要支援特定舊閱讀器，或使用者明確要求複製／RSS／純文字匯出包含實體空格，才啟動有邊界的建置／匯出轉換；pangu 僅處理可見純文字，不能直接跑整份 Markdown／MDX。保留原空格也不代表要主動把所有文章重新整理一次。

SEO／AEO 不在此新增「一定要有 U+0020」的驗收條件；目前研究沒有證據支持把這種格式化視為搜尋排名或 AI 引用的必要條件。

## 參考資料

- [CSS Text 4：text-autospace](https://www.w3.org/TR/css-text-4/#text-autospace-property)：normal、中西文間距、已有空格、底層文字與複製語意。
- [MDN 相容資料原始檔](https://github.com/mdn/browser-compat-data/blob/main/css/properties/text-autospace.json)：各瀏覽器版本、初始值差異與細項支援。
- [OpenType GPOS](https://learn.microsoft.com/en-us/typography/opentype/spec/gpos)：字形定位能力。
- [pangu.js 官方文件](https://github.com/vinta/pangu.js#nodejs)：若未來需要建置時實體空格，應遵守其不直接處理 Markdown 的限制。
