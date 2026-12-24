# IP09 iPad 圖片入口與 HEIC

2026-11-14：圖片分類、HEIC 上傳轉換與錯誤處理已實作。實體 iPad 的系統選取器、相機與跨 App 拖放尚待驗收，IP09 保持未勾選。

## 行為

- 檔案提供者未填 MIME、或填 application/octet-stream 時，依 PNG／JPG／JPEG／GIF／WebP／AVIF／SVG／HEIC／HEIF 副檔名辨識圖片。選取、貼上與拖入共用分類，不再把這些照片誤當一般附件。
- 已明確宣告的 PDF 等非圖片 MIME 不因 `.jpg` 檔名改判。系統已把照片轉為 JPEG、但檔名仍是 `.HEIC` 時，保留 JPEG 位元組並正規化副檔名。
- 圖片選取器保留 `image/*` 並加入 `.heic,.heif`，不以 capture 強制只開相機。可用的「照片／拍照／檔案」入口由實際 iPadOS 決定。
- 多張圖片沿用既有輪播，順序不變；輪播新增失敗時顯示錯誤，已存在圖片仍保留。
- HEIC／HEIF 轉為 `.jpg` 後寫入原有附件位置；輸入與轉換後仍受 12 MB 上限限制。這條路徑儲存 JPEG 顯示版本，不保留上傳的 HEIC 原始位元組或 metadata。iPad 上的原始檔案不由上傳流程刪除。
- 優先使用 sharp；安裝的 libvips 沒有 HEVC 解碼器時，Mac 使用 `/usr/bin/sips` 在私有暫存目錄轉換，再正規化方向與移除顯示副本 metadata。暫存檔於成功／失敗後清理。
- 沒有可用解碼器的平台回 415，提示改用 JPEG／PNG；損壞 HEIC 亦回可讀錯誤。轉換成功前不寫入附件，也不改寫筆記原文。

## 驗證

- `scripts/fixtures/image.heic` 是由程式產生的 4×3 純色圖片轉成的真正 HEIC，並非改副檔名的 JPEG。當前 Mac 的 sharp 不可直接解 HEVC，原生 sips 轉換成功；Node 24.14.0 的實際服務執行環境亦確認輸出 JPEG 4×3。
- `rtk proxy npx vitest run scripts/content/attachment-api.test.ts src/lib/image-files.test.ts`：8 tests 通過。涵蓋空 MIME、octet-stream、大小寫副檔名、明確 MIME 優先、真 HEIC 轉 JPEG、損壞 HEIC 不產生附件及 unknown MDX／frontmatter 原文保留。非 Mac 且無解碼器時驗證 415，不假稱支援轉換。
- `rtk npm run verify:ipad`：WebKit iPad Pro 11 直／橫向，選兩張空／通用 MIME 圖片成輪播、真 HEIC 預覽可解碼、空 MIME PNG 拖入、壞 HEIC 的輪播錯誤提示、既有圖片保留、重載後圖片與自訂 frontmatter 保留。保留既有鍵盤／輸入法／拖曳／多選與 Split View 驗證。
- `rtk proxy node scripts/verify/verify-notes-images.mjs`：既有圖片往返、替換、貼上／拖放、預覽、輪播與手機操作通過。
- `rtk proxy node scripts/verify/verify-notes-image-input.mjs`：Chromium／Firefox 1280／390px 的圖片欄位焦點、字面輸入、套用與原文保留通過。
- notes build、修改檔 Biome、diff check 通過。Astro check 仍只有既有未追蹤 `_xrt.test.ts` 的兩個型別錯誤。

瀏覽器的 setInputFiles／合成 drop 不會操作真正的 iPad 系統選單或跨 App 手勢。Mac 上真正解碼 HEIC 的結果，也不代替 iPad 原生照片的方向、色彩與相機流程驗收。

## 實機待辦

依 [iPad Safari 回歸清單 A01–A03](./ipad-safari-checklist.md#照片檔案與相機ip09)，分別從照片、檔案、相機選取，測試取消、多張輪播、跨 App 拖入；從檔案選真正的 HEIC 原檔，確認方向、色彩、預覽與儲存重載。照片選取器自動提供 JPEG 不等同原始 HEIC 測試通過。

實機結果尚未取得；IP09 仍保留待驗收。
