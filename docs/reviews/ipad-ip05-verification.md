# IP05 文字選取與 Safari 原生選單

2026-11-14：已實作觸控工具列避讓與原生 contextmenu 委派；Safari 原生選單／放大鏡／把手的實際畫面尚待 iPad 驗收，IP05 保持未勾選。

## 行為

- 觸控裝置的格式工具列優先在選取下方，距選取底部至少 32px；下方不夠時改到上方，預留至少 80px 給原生選單。桌面仍偏好上方 8px。
- 沿用 visualViewport 的高度、位移與縮放後寬度限制。工具列可捲動；若剩餘安全空間小於一列控制，或選取已離開可見範圍，就隱藏，避免把工具列壓回選取把手上。可捲回選取處，或由 ⋮⋮ 使用區塊操作。
- touchstart 時暫時隱藏工具列，直到所有手指放開／取消後 250ms 再顯示；工具列按鈕自身的觸控不會讓它提前消失。僅用 passive listeners 觀察，不取消選字、捲動或多指縮放的預設行為；失焦亦清除暫時狀態。
- 工作區的全域 contextmenu 不再先取消編輯器委派事件。iPad 寬度（>640px）的可編輯文字及連結若來自觸控，兩層自訂選單都讓給 Safari，並保留原生預設行為。滑鼠／觸控板右鍵與鍵盤選單維持自訂操作，⋮⋮ 與非文字區塊仍沿用既有入口。≤640px 的手機長按入口維持既有行為。

Safari 不提供原生選單的座標與開關狀態；32／80px 是避讓策略，不是對所有 iPadOS 原生選單位置的保證。原生選單可能因語言、選取內容與螢幕邊緣改變方向，仍須實機補驗。

依據：[ViewportToolbar.tsx](../../src/components/cms/ViewportToolbar.tsx)、[selection-toolbar-placement.ts](../../src/components/cms/selection-toolbar-placement.ts)、[EditorContextMenu.tsx](../../src/components/cms/EditorContextMenu.tsx)、[WorkspaceContextMenu.tsx](../../src/components/cms/WorkspaceContextMenu.tsx)。

## 驗證入口

```sh
rtk npm run notes:build
rtk proxy npx vitest run src/components/cms/selection-toolbar-placement.test.ts src/components/cms/menu-placement.test.ts
rtk proxy env IPAD_CHECK=selection node scripts/verify/verify-notes-ipad.mjs
rtk proxy node scripts/verify/verify-notes-ipad.mjs
rtk proxy node scripts/verify/verify-notes-colors.mjs
rtk proxy node scripts/verify/verify-notes-context.mjs
rtk npx astro check
```

- 12 個定位 tests：下方優先、把手間距、上方保留空間、鍵盤空間不足、選取離開畫面、桌面位置與 visualViewport 位移。
- WebKit iPad Pro 11 直／橫向專項：下方工具列與間距、雙指／剩一指／取消時的隱藏恢復、事件未被 preventDefault、選取文字保留、文字與連結 contextmenu 未被取消、工具列可觸控套用粗體、滑鼠右鍵仍有自訂選單、儲存重載與後文保留。
- 完整 verify:ipad 通過，包含既有鍵盤幾何、IP07 外接鍵盤事件、拖曳、多選、圖片、Split View 507／678／1024px 與慢速開頁。
- Chromium／Firefox 的顏色、選取、鍵盤、Undo、390px 色盤，以及段落／連結／程式碼輸入框／側欄／空白處／對話框／手機右鍵回歸通過。
- notes build、修改檔 Biome、Astro check 通過（0 errors、0 warnings、18 hints）。測試只用隔離工作區。

合成觸控事件只能證明程式沒有取消事件、狀態能恢復；不會真的操作 Safari 選取把手、放大鏡、原生選單或縮放頁面。Playwright 的 mouse 事件也不代表已連接真正觸控板。

## 實機待辦

依 [Safari 回歸清單 C04、C08](./ipad-safari-checklist.md#核心操作)，直／橫向分別長按選字、拖曳兩端把手、使用拷貝／查詢／翻譯，在畫面頂／底部與螢幕鍵盤開啟時觀察兩種選單；雙指縮放、捲動及旋轉後確認選取與控制可用。遇到原生選單出現在下方時，記錄重疊位置與 iPadOS 版本，不能以預留距離直接判定通過。
