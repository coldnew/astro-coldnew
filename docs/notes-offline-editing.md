# 離線 MDX 草稿與重連核對（OFF02）

離線時，主編輯器照常可寫：每次儲存先存成 `notes-drafts` 的待同步草稿，回到線上後由 OFF05 自動送出（見第 5 點）。日記離線新開的一天也一樣，存成帶 `daily` 的新草稿，連線後建立那一天的頁面，只建立一次（含同一視窗重新載入或重新登入之後；檢查：`verify-notes-diary-offline-sync.mjs`）。離線新增的照片存在 `notes-offline-photos`，連線後自動上傳（`offline-photos.ts`）。

以下是 OFF02 的離線畫面：可編輯已下載的頁面正文。離線輸入只保存至既有的 `notes-drafts`，不送出伺服器寫入、不發布、不另建草稿資料庫。離線閱讀副本保持不變；編輯器與原始基準分開，未知 MDX 與 frontmatter 不因離線編輯而重寫。

## 使用方式

1. 先在安全環境下載頁面，進入離線閱讀入口並選取該頁。
2. 點「編輯此頁離線草稿」。初版為 16px 的 MDX 正文輸入框；可透過 [OFF03 附件佇列](./notes-offline-attachments.md) 選取圖片或檔案。
3. 輸入後等待「已保存至此裝置，待同步；尚未儲存到伺服器」。這代表 IndexedDB 已確認，不代表伺服器已儲存。保存失敗時文字仍留在輸入框，可重試或下載包含目前文字與原始基準的 JSON 備份；請保留視窗。
4. 重新整理後選回頁面，可繼續該分頁的草稿。新視窗需明確選擇「繼續這份離線草稿」，會在自己的位置建立副本，保留原分頁版本。
5. **自動同步（OFF05）**：恢復連線並開啟工作區後（啟動 5 秒、`online` 事件、每 10 分鐘），`offline-sync.ts` 會把「只改正文、沒有待傳附件」的離線草稿以原始基準 revision 直接儲存；`requestId` 使用草稿自己的 `version`，回應遺失後重送會由伺服器重播同一筆，不會寫兩次。伺服器回 409（筆記已在別處變更、已鎖定或回收）或任何錯誤時，草稿保持原狀，走下面的手動核對。成功後只以 `deleteIf` 移除完全相同的草稿，另一視窗後續修改保留。
   主編輯器裡未儲存就離開的新筆記，連線後也會自動建立，並以收據重播避免重複。
   **離線新增筆記（OFF07）**：離線畫面的「＋ 新增筆記」以標題與 MDX 正文寫入 `notes-drafts`（`page: new:…`、`offlineNew` 標記，工作區取最後使用的 `notes-workspace`），每次輸入都保存至此裝置。下次同步以 `buildFrontmatter` 加建立／更新時間送出建立請求（不帶 path，`requestId` 同樣是草稿 version，預設私人），成功才移除草稿。這類草稿不列在工作區首頁的「未儲存的新筆記」，避免同一則被手動與自動各建一次；離線新增暫不支援附件。
   手動：連線後點「連線後核對並同步這份草稿」，進入既有本機草稿預覽。確認內容後按「載入這份草稿」。來源基準相同時接續工作區自動儲存；遠端版本不同時停在比較，不會直接寫回，包含非重疊的遠端變更。
6. 比較畫面保留原始基準、本機及磁碟版本。可手動合併並確認儲存，或依既有復原操作另存私人筆記。來源回收／移往其他工作區時只進入復原模式；來源鎖定則拒絕載入同步，原草稿仍保留。儲存回應遺失時沿用同一個 requestId 核對，不提前移除離線原稿。
7. 只有正常儲存流程核對伺服器確認後，才退役所選草稿的精確版本。閱讀副本不會提前更新，需另行下載最新版本。

閱讀副本被移除後，草稿仍可從離線入口的「待同步的離線草稿」查閱與帶回工作區；缺少完整閱讀副本時不開始新的離線編輯。編輯期間停用頁面切換與副本移除，避免尚未落盤的文字因介面切換而消失。未可靠保存時同步連結不顯示，離開頁面也會請求瀏覽器警告。

## 可靠性與相容邊界

- `initializeDraftSession` 沿用正常工作區的 Web Lock／owner／handoff。離線可寫位置為該獨佔 session 的 `offline-edit:` 前綴，不與正常編輯器共用一個可寫 key，也不接管其他分頁的紀錄。
- 新草稿使用同一個 IndexedDB store 的 durable-only `createIfAbsent`；更新使用既有 `replaceIf`，逐筆比較完整快照。快速輸入略過排隊中的過期文字，最新內容確認前不顯示已保存。儲存不允許記憶體 fallback 冒充可靠保存。
- 草稿保留完整 `base`、`baseRevision`、穩定頁面 ID、工作區及未知 metadata。讀取自己的舊草稿不改用新下載副本的基準；其他分頁只有明確複製，不覆寫原紀錄。
- `offlineEdit` 是帶版本的標記；未知版本、缺基準、待確認 receipt、合併提案或保留副本不猜測編輯。一般草稿清理及 INC06 的自動續作均排除此標記，必須先走人工核對入口。
- 重連沿用 `resumeLocalDraft` 的穩定 ID 重讀，以及正常 requestId／revision／不可變請求、重試收據與三方比較。沒有第二套離線同步 POST 或 last-write-wins。
- 同步或人工合併確認後，只清理仍符合所選 key／version 的離線祖先。另一視窗後續修改、獨立分支及合併前的保留備份不隨之刪除。
- 註記「待同步」不是備份保證；瀏覽器可清除裝置資料。沒有跨裝置草稿搬移；OFF03 佇列的附件需明確操作上傳，也不自動切換 HTTP／HTTPS origin。

實作依據：`src/components/cms/offline-edit-draft.ts:9`、`src/components/cms/OfflineDraftEditor.tsx:13`、`src/components/cms/note-drafts.ts:230`、`src/components/cms/CmsApp.tsx` 的 `resumeLocalDraft` 與合併確認流程。OFF01 的閱讀副本與 Cache Storage 界線見 [離線閱讀說明](./notes-offline.md)。

## 驗證

```sh
rtk proxy npx --yes --package=node@24 -c 'rtk npm run notes:build'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-offline-editing.mjs'
```

測試使用隔離來源、真實 IndexedDB／Service Worker，切斷現有網路代理連線；Chromium／Firefox／WebKit 驗證離線保存、重整／新視窗分支、模擬配額失敗與目前文字備份、明確載入前零寫入、同基準收據確認、遠端衝突與手動合併。Chromium 另驗鎖定、回收、改名、工作區移動及閱讀副本移除後的草稿存續。真實 iPad 憑證信任、主畫面重開、休眠與注音輸入仍待實機驗收，不將桌面 WebKit 當作實機結果。
