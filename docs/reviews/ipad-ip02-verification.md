# IP02 螢幕鍵盤與可視範圍

2026-11-14：功能已實作；WebKit 模擬通過，尚未取得實體 iPad Safari 驗收結果。所有自動化編輯只使用隔離暫存工作區。

## 實作

- `menu-placement.ts`：依 visualViewport 的四邊定位；游標已在可視範圍外也能放回畫面內，選單放不下時採空間較大的一側並限制高度。
- `/`、`@`、`[[`、`:`、文字格式工具列、跨段調色入口與色盤隨可視範圍變動重新定位。區塊操作選單沿用前一步的 visualViewport 限制。色盤不再被手機固定底部樣式覆蓋。
- 文字格式工具列追蹤原生選取，沿用原有格式按鈕，保留區塊多選入口；選取與既有 MDX 儲存格式不變。
- `KeyboardViewport.tsx`：粗指標裝置、未縮放且可視高度減少超過 100px 時，於聚焦／輸入／鍵盤 resize 後保留游標上下 16px 空間。先捲動內層容器，再捲動頁面；跳過非折疊選取、組字中與對話框。不監聽閱讀捲動來強制拉回游標。鍵盤收起移除暫時頁尾空間。

## 自動驗證

- `rtk npm run notes:build`：通過。
- `rtk npm run verify:ipad`：WebKit iPad Pro 11 直向／橫向，及 507／678／1024px Split View；模擬 visualViewport 高度 220–300px、offsetTop 10–60px，驗證 `/`、`@`、`[[`、區塊選單、格式工具列與色盤留在可視範圍，色盤可捲動；輸入游標可見、手動閱讀捲動不被拉回、鍵盤收起後復原。
- `rtk proxy node scripts/verify/verify-notes-colors.mjs`：Chromium／Firefox，含 390px、鍵盤／Escape、選取還原、單次 Undo、儲存、過期來源與唯讀保護，通過。
- `rtk proxy node scripts/verify/verify-cms-knowledge.mjs`：編輯、儲存、歷史、預覽、27 個 RWD 情境與手機側欄操作通過。
- `rtk proxy npx vitest run src/components/cms/menu-placement.test.ts src/components/cms/mdx-adapter.test.ts`：74 tests 通過。
- 修改檔案 Biome 通過。Astro check 仍受既有未追蹤 `_xrt.test.ts` 的兩個型別錯誤阻擋，本次未更動該檔。
- 已檢視 `agent-screenshots/ip02-iPad-Pro-11-keyboard.png`；截圖由測試產生，未納入 Git。

模擬只覆寫 visualViewport 幾何與事件，不會開啟真正的螢幕鍵盤，不能替代實機選取、輸入法或 Safari 自動捲動驗收。

## iPad Safari 待驗收

只使用暫存筆記，直向／橫向各做一次：

1. 在長文最後一段點入並輸入，確認游標持續位於鍵盤上方；收起鍵盤後沒有殘留頁尾空白。
2. 在靠近鍵盤的段落輸入 `/`、`@`、`[[`、`:smile`，確認選單完整可見、可捲動及選取；保持選單開啟時收起／重開鍵盤。
3. 選字後開啟格式工具列、顏色選單與區塊操作選單；確認未被鍵盤遮住，變更顏色、關閉及 Undo 後選取與內容正確。
4. 鍵盤開啟時手動捲動閱讀，確認畫面不持續拉回舊游標；回到輸入後再次保持游標可見。
5. 注音組字期間確認畫面不被程式反覆捲動；完成選字後游標可見。
6. 使用浮動／分離鍵盤與 Split View 補驗。浮動鍵盤若未縮小 visualViewport，瀏覽器沒有提供遮擋矩形，本次無法據此判斷其位置。

結果：尚未執行，IP02 保持未勾選。
