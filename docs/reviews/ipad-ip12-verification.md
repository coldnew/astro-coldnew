# IP12 觸控跨段選取

2026-11-14：觸控替代操作已實作，實體 iPad Safari 尚待驗收。自動化只編輯隔離暫存筆記。

## 操作

- 點段落 → ⋮⋮ →「多選區塊」，再點區塊或左側 40px 選取鈕加入／取消；螢幕下方顯示數量與操作列。
- 選取文字後，觸控格式工具列提供「選取整段」與「延伸到下一段（整段）」；後者進入整段多選，操作列可繼續延伸。
- 可複製為 MDX、刪除、轉換、上移／下移、移成新頁面；沿用既有資料模型與儲存路徑。移動／轉換／刪除可各用一次 Undo 復原。
- 按取消或 Escape 結束多選；切頁或文件重載不保留舊區塊 ID。選取模式不攔截一般模式的原生文字長按。

WebKit 模擬中，跨獨立 contenteditable 的 `setBaseAndExtent` 無法可靠地保留下一段文字，因此未提供部分文字跨段選取。UI 明確標示「整段」，以區塊多選替代；不以桌面 DOM Range 成功宣稱 Safari 已支援。遇到選取中原文更新、區塊消失，會移除已不存在的選取 ID。

## 驗證

- `rtk npm run notes:build` 通過。
- `rtk npm run verify:ipad`：WebKit iPad Pro 11 直／橫向，實際點選三段、取消再選、逐段延伸、複製內容、批次上下移與 Undo、刪除與 Undo、三段轉標題與 Undo、取消／Escape、存檔重載，及既有 IP02 鍵盤／Split View 驗證通過。
- `rtk proxy node scripts/verify/verify-notes-dnd.mjs`：Chromium／Firefox 的拖曳、⋮⋮ 點擊、Shift 多選、MDX 複製、調色與轉換通過。
- `rtk proxy node scripts/verify/verify-cms-knowledge.mjs`：編輯／歷史／預覽、27 個 RWD 情境與手機側欄通過。
- `rtk proxy npx vitest run src/components/cms/touch-block-selection.test.ts src/components/cms/menu-placement.test.ts src/components/cms/block-convert.test.ts src/components/cms/mdx-adapter.test.ts`：82 tests 通過，包括連續／不連續移動、邊界、唯讀與單次復原。
- 修改檔 Biome 與 diff check 通過。Astro check 受既有未追蹤 `_xrt.test.ts` 兩個型別錯誤阻擋。
- 已檢視 `agent-screenshots/ip12-iPad-Pro-11-selection.png`；截圖未納入 Git。

## 實機待辦

在暫存筆記直向／橫向各操作：原生長按選字、選取整段、延伸整段、⋮⋮ 多選三段、手指捲動不改選取、取消一段、複製貼到另一筆記、多段移動／轉換／刪除與 Undo、收起鍵盤、旋轉與 Split View。確認操作列完整可用，無誤觸拖曳或不預期開鍵盤。

實機結果尚未取得，IP12 保持未勾選。IP04 的長按拖曳與自動捲動不在本次交付範圍。
