# 情境批注 v2 驗收

日期：2026-11-08。正式設計見 [annotations-v2.md](../annotations-v2.md)，任務見 [tasks.md](../tasks.md)。此表區分程式／瀏覽器證據與仍未取得的實機證據。

## 已有證據

| 任務 | 驗證入口與範圍 | 結果 |
| --- | --- | --- |
| CA01 相容模型 | `annotations.test.ts`：舊紀錄、未知欄位、預設私人、局部修訂、獨立完成狀態 | 通過 |
| CA02 文字投影 | `annotation-projection.test.ts`、`mdx-adapter.test.ts`：中文／emoji、格式／連結、重複、移動、交疊、目前序列化位置與重載 | 通過；不猜測跨區塊／特殊元件 |
| CA03 新增 | `verify:annotations`：滑鼠拖選、右鍵、快捷鍵、MDX source、取消零永久寫入、重載草稿 | Chromium／Firefox 通過 |
| CA04 閱讀與定位 | 同上：卡片無 textarea、引句鍵盤回原文、區塊標記回卡片、Esc 焦點返回；80 章長文定位 | 通過 |
| CA05 整理與修復 | 同上：完成／重開、外部改寫後待定位、明確重新連結；定位模型不猜歧義 | 通過 |
| CA06 輔助欄 | 同上：目錄／批注／AI 互斥切換、390px、20 則清單；摘要獨立元件 | 自動化通過；實機鍵盤／讀屏仍未驗收 |
| CA07 公開選擇 | `verify:summary`：集中勾選／取消、未知欄位保留、發布與部署分離 | Chromium／Firefox 通過 |
| CA08 靜態註解 | `remark-annotations.test.ts`、`public-annotations.test.ts`、`publication-store.test.ts`、`verify:annotation-static` 正式 Astro 建置；雙瀏覽器停用 JS，註解與返回連結、原文刪除拒絕新快照、舊快照不變 | 通過；不輸出私人批注與定位前後文，章節 URL 不變 |
| CA09 保存保護 | `verify:annotations`：503 保留與重試、同則外部更新不覆蓋、刪除 Undo 保持原紀錄 | 通過；沒有將正文歷史宣稱為 metadata 歷史 |
| CA10 交付 | 隔離工作區、假 AI provider、正式 notes build、長文與固定快照；不改真人筆記／部署 | 自動化通過；實機 gate 仍開放 |

全套單元測試已通過 103 files／498 tests，Astro check 為 0 errors／0 warnings。全域 lint 的既有阻擋是未修改的 `scripts/verify-notes-templates.mjs:159` 排版；本次修改檔另跑 Biome。測試腳本使用臨時工作區，不需真實 AI 金鑰。

## 本輪追加的版面檢查

原先批注面板直接掛在含 `container-type` 的正文容器裡。固定定位不能只由 CSS 宣告推定正確；長文截圖顯示欄首可能被捲出畫面。面板改以 portal 掛到 body，驗證長文返回後旁欄 y=0、高度等於 viewport；邊框改用 root 主題變數，避免依賴正文繼承的變數。

觸控模擬另檢查展開後高度增加、關閉可觸達且至少 44×44px。這抓到 header 的 36px 規則蓋過手機樣式，已針對 header 修正。Chromium／Firefox 實測通過。這些測試仍不代表真實虛擬鍵盤或讀屏驗收。

畫面記錄：[桌面](./assets/annotations-v2-runtime-desktop.png)、[手機寬度](./assets/annotations-v2-runtime-mobile.png)。

`rtk npm run verify:annotation-static` 使用臨時工作區、公開快照、generated content、Astro cache 與 dist，跑真正的 Astro pipeline。案例包含標題文字與中文 emoji 段落的批注，核對章節 URL、註解／返回連結與產物私人資料排除，並以停用 JS 的 Chromium 390px 閱讀實際 HTML。完成後移除臨時產物，不替換真人 Blog 的 dist，也不部署。

## AU04-H：實體手機驗收步驟

1. 用實體手機開啟工作區，建立一篇私人測試頁，加入標題與數段正文。記錄裝置、OS、瀏覽器版本、直／橫向與縮放。
2. 用手指選取單段文字，建立帶引用的批注。開啟虛擬鍵盤後，確認引用、輸入框、關閉與儲存可達；必要捲動應在面板內完成。
3. 保留未儲存文字，旋轉裝置、展開／收合面板，再關閉／重開；內容不得丟失。重載後確認草稿復原，取消不得建立永久空白批注。
4. 在長文中點引用返回原文，再由標記回卡片；正文與面板不應互相搶捲動。確認 20 則清單可讀與關閉可達。
5. 確認儲存後引用與想法仍在，私人狀態未改變。測試頁保留或由使用者明確刪除，不操作既有真人文章。

## AU09-H：真實讀屏驗收步驟

1. 啟用 VoiceOver 或 TalkBack；記錄 OS、瀏覽器與讀屏版本。從工具列開啟批注，確認標籤、完成狀態、引用與想法可區分。
2. 以讀屏導覽編輯一則批注；焦點應進入輸入框。儲存成功與失敗訊息須可被得知，關閉後焦點返回批注入口。
3. 找到已完成與待定位檢視，操作重新開啟、重新連結、刪除與復原；焦點不能困在已收起的選單。
4. 在發布區讀取集中公開清單；選項名稱應能辨識對應內容。僅儲存不得被朗讀為已公開或已部署。
5. 開啟固定公開快照，使用註解連結與返回原文；確認導覽位置與內容能被辨識。

## 待填實機紀錄

| 環境 | 項目 | 結果／證據 |
| --- | --- | --- |
| 尚未提供裝置 | AU04-H | 未驗證；不可用桌面 viewport／觸控模擬代替 |
| 尚未提供讀屏環境 | AU09-H | 未驗證；不可用 DOM label／焦點斷言代替 |

以上兩項仍阻止 CA06／CA10 整項完成；不得因自動化通過而自動勾選。
