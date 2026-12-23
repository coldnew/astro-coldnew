# IP04 區塊長按拖曳

2026-11-14：觸控長按與自動捲動已實作。實體 iPad Safari 尚未驗收，所有自動化只使用暫存工作區。

## 行為與實作

- 點段落顯示現有 ＋／⋮⋮；短點 ⋮⋮ 仍開區塊選單，可用上移／下移作為替代。
- 觸控按住 ⋮⋮ 500ms 才開始拖曳。啟動前移動超過 8px 或頁面已捲動即取消，保留瀏覽器原生捲動；多指觸控取消，保留縮放。
- 拖曳啟動後顯示狀態與插入線，在 visualViewport 頂／底 64px 內逐漸加速捲動（短視窗縮小邊緣區）；先捲動可捲動的祖先容器，再捲動頁面。
- 放開才呼叫原有 `editor.moveBlock`，使用 batch history，單次 Undo 可復原。放開在原位置不新增排序歷史；離開內容水平範圍不提交。
- Escape、touchcancel、多指、失焦、視窗尺寸或編輯內容變更均取消；取消不變更原文。
- 上游 `@yoopta/ui` 的 `BlockDndContext` 固定使用 5px PointerSensor，沒有感測器設定介面。因此只攔截觸控把手的啟動，以原生非 passive touchmove 在啟動後阻止原生捲動；滑鼠與鍵盤沿用原有 DnD。
- 自動捲動時上游會移除離開畫面的浮動把手，觸控後續仍可能以舊元素為目標。保留舊把手的 move／end／cancel 收尾，避免事件無法冒泡到 document；停止後移除全部監聽器與預覽。

## 自動驗證

- `rtk npm run notes:build` 通過。
- `rtk npm run verify:ipad`：WebKit iPad Pro 11 直／橫向，確認短點選單、上移／下移、500ms 前短滑不啟動、不阻止預設捲動；長按後移動排序、單次 Undo；靠邊自動捲動超過 50px、插入線仍可見、捲動後放開提交與一次 Undo、touchcancel／Escape 不改原文。既有 IP01／IP02／IP12 及 Split View 檢查通過。
- `rtk proxy node scripts/verify/verify-notes-dnd.mjs`：Chromium／Firefox 原有滑鼠拖曳、⋮⋮ 點擊、Shift 多選、複製、顏色與轉換通過。
- `rtk proxy node scripts/verify/verify-cms-knowledge.mjs`：編輯／歷史／預覽、27 個 RWD 情境與手機側欄通過。
- 定位、MDX、轉換、多選移動與邊緣捲動共 84 tests 通過；修改檔 Biome 與 diff check 通過。
- Astro check 仍受既有未追蹤 `_xrt.test.ts` 兩個型別錯誤阻擋，本次未改動。
- 已檢視 `agent-screenshots/ip04-iPad-Pro-11-drag.png`；截圖未納入 Git。

WebKit 行動模擬無法產生可信任的長按拖曳或原生手指捲動，本次用合成 touch lists／pointerdown 驗證程式事件與實際頁面捲動。這不等於實機 Safari 手勢驗收。

## 實機待辦

以暫存長文在直向／橫向各測試：短點 ⋮⋮、從把手直接滑動捲頁、長按後上下排序、靠頂／底自動捲動、把原區塊捲出畫面後放開或取消、單次 Undo、雙指縮放、旋轉／切換 App、外接鍵盤 Escape、短點選單的上移／下移。確認沒有意外開選單、原生捲動誤排序或拖曳狀態殘留。

IP04 的 WebKit 模擬驗收已完成；實機結果尚未取得，依上述清單另行補驗。
