# 離線附件佇列（OFF03）

在完整下載頁面的離線 MDX 編輯器，用檔案選擇器新增圖片或附件。原始檔先保存至此瀏覽器的 IndexedDB，草稿再保存附件參照與暫存連結；成功前不表示伺服器已儲存。若草稿保存失敗，獨立保留的檔案可在重開後重新加入。拖放／貼上與 HEIC 轉檔不在這輪範圍；不支援的副檔名上傳會明確失敗，原檔仍可備份。

連線後按上傳，逐檔顯示進度、失敗與確認結果。可以停止，重試只傳尚未確認的項目；這個佇列沒有背景重試（主編輯器離線新增的照片則另由 `offline-photos.ts` 自動上傳）。上傳期間輸入的文字會保留。全部確認且草稿可靠保存後，才顯示核對同步入口。遠端正文改變仍走 OFF02 人工比較；附件上傳成功不代表正文同步成功。來源鎖定、回收或移往其他工作區會拒絕上傳，保留本機資料。

單檔最多 20 MiB，每份草稿最多 64 MiB／128 個附件，此瀏覽器佇列合計最多 256 MiB。容量上限不是瀏覽器配額保證；儲存不足時保留既有正文與檔案，拒絕新增。JSON 草稿備份包含參照，不包含檔案內容，請另用每個檔案的下載按鈕備份原始檔。

## 儲存、清除與更新

- 草稿沿用 `notes-drafts`，原始 ArrayBuffer 存於 `notes-offline-attachments`。相同 origin／瀏覽器設定檔的分頁可明確複製草稿，沿用不可變原檔；不同裝置、瀏覽器或 HTTP／HTTPS origin 不共用佇列。
- 寫入原檔與建立／複製草稿使用共同 Web Lock；全佇列容量另在同一 IDB 寫入 transaction 原子檢查。原檔保存時記錄 owner，草稿參照保存失敗也不會被當成可清除資料。
- 離線入口的附件管理提供逐檔下載與兩階段清除。清除前重新核對所有草稿；仍有參照或 owner 草稿的檔案不移除。未知格式、草稿庫不可讀或缺少跨分頁 Web Lock 時拒絕清除。上傳完成不自動移除原檔；需先處理相關本機草稿，再明確清除。移除草稿中的附件也不立即刪除原檔。
- 此應用目前沒有帳號登出流程；關閉視窗不清除資料。瀏覽器的清除網站資料會刪除閱讀副本、草稿與佇列，無法從本機恢復。瀏覽器也可能自行回收儲存空間，重要內容須另外備份。
- Service Worker 更新只更新 UI，不清除 IndexedDB。API、正文與佇列內容不進入 UI Cache Storage（看過的照片另存在 `notes-photos-v1`）；等待舊分頁關閉才啟用新版。

## 伺服器與發布

伺服器核對穩定頁面 UID、目前工作區與可寫狀態，驗證完整 SHA-256 後以 `_offline/<資料夾>/<雜湊>.<副檔名>` 不覆寫方式落盤；資料夾是頁面 UID（符合 `[a-zA-Z0-9_-]{1,128}` 時），否則是 `p` 加 40 位 SHA-256。同一頁面、內容與副檔名的重試／並行上傳得到同一路徑，即使先前已提交而回應遺失也不新增副本。改名不依賴舊標題路徑。

未確認的 `offline-attachment:` 參照同時由草稿載入、伺服器儲存與發布閘門拒絕。已確認連結可在私人預覽載入，正式發布時沿用 snapshot 資產收集與路徑重寫。清除本機佇列不刪除伺服器附件。

實作依據：`src/components/cms/offline-attachment-store.ts:112`、`src/components/cms/OfflineAttachmentPanel.tsx:1`、`src/components/cms/OfflineAttachmentInventory.tsx:1`、`scripts/api/upload-routes.mjs` 的 `/api/cms/upload/offline`、`scripts/publish/publication-store.mjs` 的發布閘門（`src/lib/offline-attachment-refs.ts` 的 `hasUnresolvedOfflineReferences`）。

## 驗證

`rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-offline-attachments.mjs'` 使用隔離工作區與 Chromium／Firefox／WebKit。覆蓋離線重開、配額失敗、草稿失敗後原檔回收、備份、多視窗保護、伺服器提交後丟棄回應、部分失敗、停止、重啟後重試、獨立分支、正文同步與圖片預覽、遠端修改／鎖定及安全清除。網路故障由實際代理注入，包含 Service Worker 控制下的 WebKit。

真實 iPad 的 HTTPS 信任、主畫面重開、休眠與裝置配額仍待 OFF03-D；HTTP（非 HTTPS）入口沒有離線功能，不將桌面模擬當作實機驗收。
