# 跨檔案操作與備份驗收

2026-11-10 核對 SYS04／SYS05。這份紀錄對照目前寫入路徑與具體後置條件；完成代表指定範圍的失敗可辨識、可依既有規則復原或人工核對，不代表整個工作區是多檔原子交易。

## SYS04：跨檔案操作

| 要求 | 實作與失敗後應保留的結果 | 驗證來源 |
| --- | --- | --- |
| 筆記改名／跨工作區移動 | `workspace-content-store.mjs`／`note-paths.mjs` 先保存移動日誌，索引決定採用哪一側；未提交稿保留在備份。來源、索引、日誌不一致時拒絕清理，未知 metadata 與穩定 ID 保留。 | `note-move-recovery.test.ts`：改名及移轉各在索引切換前／後 SIGKILL、確認遺失、唯讀與損壞日誌；`workspace-lock.test.ts`：活 writer 時讀取不得執行復原。`verify-workspace-paths.mjs`：兩瀏覽器的改名、移動、舊書籤與附件。 |
| 改名後的引用文字 | `link-rename-operations.mjs` 在主頁寫入前保存原範圍；引用的 revision 或主頁版本變更即停止。主頁成功不因引用失敗而回報整份儲存失敗，重啟不自動重送。 | `link-rename-operations.test.ts`：部分成功、外部變更、來源落盤後收據確認失敗、SIGKILL；`verify-notes-link-rename-recovery.mjs`：真實 EACCES、重啟零 POST、明確停止追蹤而 MDX 不變。 |
| 資料庫屬性改名／刪除 | `databases.mjs` 全列預檢，不覆蓋未知目的 key 或不支援格式；主 schema 使用起始 revision。部分成功保留已完成列，明示階段與不確定的當次寫入，操作收據可在重啟後核對。 | `databases.test.ts`：目的 key 衝突、外部 schema 變更、預設值、反向定義與失去確認；`database-operations.test.ts`：重啟範圍、SIGKILL、損壞與大量收據；`verify-notes-db-deletion.mjs`：真實磁碟失敗與明確重試。 |
| 雙向關聯與兩側 schema | 先核對反向定義及原始格式；正向先成功而反向失敗會報部分完成。明確核對按目前值比對 membership，不重播舊值。新增雙向欄位也保存兩側範圍，跨工作區雙向於任何 schema 改寫前拒絕。 | `databases.test.ts`：新增／移除反向連結中斷、其他連結與未知資料保留；`database-operations.test.ts`：兩側建立部分完成、跨工作區零寫入及單向保留；`verify-notes-db-relations.mjs`：兩瀏覽器明確核對、重整不修復、API 拒絕與選項狀態。 |
| CSV 等資料庫多次寫入 | `file-operation-receipts.mjs` 在每次來源準備階段保存預期版本；整個 callback 完成才標記 completed。新列也有收據，清單不把準備次數當總進度，不自動重新匯入。其他單檔 schema 設定沿用同樣 revision 檢查。 | `database-operations.test.ts`：既有批次 writer、預設 writer、讀取上限、持鎖及未知收據；`databases.test.ts`：CSV 欄位／資料與 5,000 列；`verify-notes-db-csv.mjs` 的既有匯入／匯出演練。 |
| 附件上傳／移轉 | `attachment-write.mjs` 完整暫存與 fsync 後原子建立；相同目的檔只有相同 bytes 可重用，不覆蓋既有內容。移轉先完成附件準備才進入頁面移動；部分準備會明示，完整副本保留。 | `attachment-write.test.ts`：真實唯讀、同名競爭、發布前／後 SIGKILL、symlink 與損壞內容；`attachment-api.test.ts`：HTTP 錯誤；`workspace-content-store.test.ts`：第二附件衝突及重建後明確操作。 |
| 公開快照／附件／選定清單 | `publication-store.mjs` 先建立並核對不可變內容，再以原子 JSON 切換 manifest。切換確認遺失不宣稱回滾；正常跨程序 writer 由 SQLite OS 鎖協調。私人來源不因發布失敗改寫。 | `publication-recovery.test.ts`：準備與切換前／後失敗、真實唯讀、損毀及 SIGKILL；`publication-lock.test.ts`：跨程序競爭與釋放；`verify-notes-publication-recovery.mjs`：重啟不重送、明確發布／撤下及穩定 URL。 |
| 復原入口自身不能隱藏錯誤 | 首次清單失敗不冒充空工作區；後續失敗明示舊結果。收據讀取限流，未知紀錄明確拒絕；停止追蹤只改私人紀錄。 | `verify-notes-catalog.mjs`：首次失敗、延遲與明確重讀零寫入；`database-operations.test.ts`：768 筆收據、128 描述符上限及八次並行請求；核對面板的雙瀏覽器驗證。 |

垃圾桶的移入、還原、永久刪除與公開撤下也保留既有獨立日誌／審閱保護。`trash-operations.test.ts`、`trash-review.test.ts`、`trash-recovery.test.ts` 覆蓋部分完成、原範圍／工作區、過期審閱、重啟及明確處理；它們沒有因這次稽核被移除或替換。

## SYS05：離線備份與空白目錄還原

`workspace-backup.mjs` 的 create／verify／restore／verify-restored 以全新目錄及最後寫入的完成清冊區分完整與部分副本。此次核對包含：

- `workspace-backup.test.ts` 逐檔核對來源清冊、SHA-256 與修改時間，還原頁面穩定 ID、舊路徑、父子連結、未知 MDX／frontmatter、附件、必要歷史、聊天與已刪聊天、財務及收據、工作區設定、公開與撤下快照。
- 排除 SQLite、敏感 API 設定與執行期暫存後，由財務 JSON 重建索引；既有及真正未完成的資料庫／連結改名收據往返後核對結果相同。明確停止追蹤只修改還原目錄，不修改原來源。
- 真實唯讀、SIGKILL、來源複製期間變動、清冊損毀／未知版本、缺檔／額外檔、symlink、越界／重複路徑均拒絕冒稱成功。不覆蓋已有目的地或已開始編輯的還原來源。
- `verify-workspace-backup.mjs` 實際停止合成服務、呼叫四個 CLI 分支、刪除衍生 DB 後啟動還原來源；Chromium／Firefox 讀取舊路徑、穩定連結、附件、固定公開快照及 390px，零自動 POST。
- [workspace-backup.md](./workspace-backup.md) 已寫明啟停與還原步驟、復原點、敏感設定另存、瀏覽器未送達草稿不在範圍，以及未加密私人備份和原有損毀／未完成操作的限制。

## 這次驗收的執行結果

完整 `rtk npm run test:run`：697 tests／128 files 通過；Astro check：0 errors／0 warnings，18 hints；notes build 通過。新增關聯與原資料庫功能的 Chromium／Firefox 驗證通過。最後重新執行 workspace-paths、publication-recovery 及 workspace-backup 的全部雙瀏覽器流程，均正常結束；備份演練也確認 CLI 四分支與來源清冊。

前一批已驗證的 link-rename-recovery、db-deletion、page-links 及 save-state 仍保留在驗證入口；此次完整模型測試含其後端。這份紀錄沒有將單一窄測試當作所有瀏覽器功能的重新全測。

## 適用限制

正常 writer 依既有協調鎖與 revision 保護；手動編輯原始檔案、離線遷移與備份仍須遵守停止服務規則。SIGKILL 不等同實體斷電測試，收據不是自動回滾，離線備份不是線上交易快照。完成此次驗收沒有操作真人來源、替文章發布新快照或部署網站。
