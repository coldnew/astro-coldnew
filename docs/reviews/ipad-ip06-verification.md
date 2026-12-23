# IP06 中文輸入法保護

2026-11-14：程式與自動化驗證已完成；實體 iPad Safari 的注音、倉頡、手寫輸入仍待確認，IP06 保持未勾選。只編輯隔離暫存工作區。

## 行為

- 組字期間，候選字的 Enter／Backspace／Delete／方向鍵／Tab 不交給應用程式或 Yoopta 快捷處理；保留瀏覽器與輸入法的原生預設行為。
- `ImeComposition` 同時追蹤 compositionstart／compositionend、isComposing、keyCode=229。提交後保護一個動畫 frame；若此時出現非組字 Enter，阻止它再新增一段，正常 Enter 在下一 frame 恢復。
- `/`、`@`、`[[`、`:` 與 Markdown 快捷不在組字中觸發。組字開始關閉舊選單，完成後等 Slate 更新才讀取最終文字，再開啟符合的功能選單；不把 IME 提交的 `**粗體**` 自動轉換格式。
- 切頁、模式切換、失焦、新一輪組字使舊提交回呼失效。程式碼、資料庫輸入框與 CodeMirror 不參與正文的選單重算。

## 自動驗證

- `rtk proxy node scripts/verify/verify-notes-emoji.mjs`：Chromium、Firefox、WebKit、WebKit iPad Pro 11 直／橫向。
- Chromium 使用 CDP 的原生 IME composition buffer，確認 `/標題`、`@`、`[[`、`:smile`、`**粗體**` 組字中不開功能選單，提交後才處理。Firefox／WebKit 以合成 composition／候選鍵事件驗證狀態，再以原生文字插入提交；不是實體中文輸入法。
- 確認未附 isComposing 的候選鍵不改變段落、原生預設行為仍可執行、229 不插入新段、compositionend 先到時的確認 Enter 被消耗、普通 Enter 恢復；提交文字精確出現一次，前後段落完整。
- 延用既有 Emoji 檢查：中文名稱、短碼、延遲載入、時間／未知名稱／Escape。
- Firefox 的 Playwright `insertText` 本身會發出提交事件；測試追蹤是否已收到 compositionend，避免再帶同一份 data 發送第二次提交。建立新 fixture 後等待目前的 catalog API 完成，避免 WebKit 把測試導航中斷的 fetch 誤報為 access-control error。
- `rtk proxy npx vitest run src/components/cms/ime-composition.test.ts src/components/cms/page-link-trigger.test.ts src/components/cms/markdown-shortcuts.test.ts src/components/cms/slash-complete.test.ts`：21 tests 通過，包含舊提交回呼與新組字／切頁的失效判斷。
- `verify-notes-link.mjs`、`verify-cms-knowledge.mjs`（27 個 RWD 情境）、notes build、修改檔 Biome、diff check 通過。
- Astro check 受既有未追蹤 `_xrt.test.ts` 的兩個型別錯誤阻擋，本次未改動。

## 實機待辦

以暫存筆記在 iPad Safari 直向／橫向各確認：

1. 注音／倉頡／手寫輸入「中文測試」，Enter 只確認候選字，不多插入一段；之後再按一次 Enter 正常換段。
2. 段首、段中與列表內組字時按 Backspace／Delete，確認只更正組字，不吃掉前文或合併前一段。
3. 組字中輸入 `/`、`@`、`[[`、`:` 與 Markdown 符號，確認選單與格式不搶輸入；完成後需要的選單才出現。
4. 候選字用方向鍵／Tab 操作時，不改縮排、不選取功能選單。
5. 快速開始第二輪組字、點到另一段或另一頁、切換原始碼／視覺模式，確認沒有舊選單突然出現；存檔重載後文字完整且不重複。

實機結果尚未取得，不以合成事件代稱注音／倉頡／手寫驗收。
