# 工作區離線備份與空白目錄還原

備份把來源逐檔複製到私人目錄，保存 SHA-256、大小與修改時間；`backup.json` 是最後寫入的完成清冊。這是離線工具，不能提供服務運行中的跨檔案快照。先等筆記顯示已儲存，再停止筆記服務、遷移及其他會寫入來源的程式；`--offline` 表示已完成這一步，不是自動停止服務。

## 建立與核對

讀取 `workspace/` 與發布目錄，沿用 `WORKSPACE_DIR`／`PUBLICATION_DIR`。

> 已知問題（2026-12-26）：發布目錄的預設值已改為 `workspace/publications/blog`，位於工作區裡面，會被下面的「不能互相包含」擋下；真實工作區還有 `auth.json`、`card-cache.json`、`logs/` 等尚未分類的位置。所以目前對真實工作區執行 `create` 會失敗，要等工具更新；檢查 `verify:workspace-backup` 用的是分開的暫存目錄，所以仍會通過。目的地的父目錄須已存在，目的地本身須不存在，且不能與兩個來源互相包含。

```sh
rtk npm run workspace:backup -- create --to /secure-backups/notes-2026-11-10 --offline
rtk npm run workspace:backup -- verify --from /secure-backups/notes-2026-11-10
```

自訂來源時，把環境變數傳給同一命令：

```sh
rtk proxy env WORKSPACE_DIR=/data/notes PUBLICATION_DIR=/data/publications rtk npm run workspace:backup -- create --to /secure-backups/notes-2026-11-10 --offline
```

來源在複製前後都會核對檔案清冊與雜湊，發現變動便拒絕寫入完成清冊。這能偵測變動，不能取代離線前提，也不能排除任意外部 writer 的所有競爭。新增而未分類的來源位置會使備份失敗，不會默默略過。

| 包含 | 保存內容 |
| --- | --- |
| `workspace/pages/` | 正文、未知 MDX／frontmatter、所有附件、`meta.json`、`.layout.json`、`.paths.json`、匯入標記及移動日誌 |
| `workspace/history/` | 完整私人版本檢查點，包括無法由目前正文重建的舊內容 |
| `workspace/chats/` | 對話及 `.deleted/` 中的已刪對話 |
| `workspace/finance/` | manifest、`ledger.json.migrated`、收據及其他現存來源（帳本本身已搬到 `pages/<工作區>/.finance/`，隨 `pages/` 備份） |
| `workspace/workspaces.json` | 工作區 ID、名稱與發布設定 |
| `workspace/operations/` | 儲存、垃圾桶、資料庫及改名連結的恢復紀錄與逐次收據，和相同版本的來源一起保存 |
| `workspace/backups/` | 原有遷移與移動恢復副本，避免遺失只存在副本中的內容 |
| `publications/` | manifest、所有不可變快照與附件，包括撤下及未選入的完整版本 |

預設排除 `server-settings.json`、`.env`／`.env.*`、Git 內部資料、`workspace/data/` 衍生索引、writer SQLite 鎖、隱藏 `.tmp` 及可辨識的聊天暫存。已列出的敏感檔名在子目錄中也排除；API 設定與金鑰須另外安全保存。正文或聊天內自行寫入的私人資料不會被改寫或去識別化。備份沒有加密，包含私人財務與對話，不是公開發布產物。

備份不包含瀏覽器 IndexedDB 裡尚未送達伺服器的草稿、sessionStorage 或偏好，也不包含程式碼、套件及部署收據以外的外部 GitHub 狀態。已在備份前遺失的附件或舊版本無法憑此重建。檔案修改時間以毫秒保存，還原後的最近編輯排序不會全部變成還原時間。

## 還原到全新目錄

```sh
rtk npm run workspace:backup -- restore --from /secure-backups/notes-2026-11-10 --to /data/recovered-notes --offline
rtk npm run workspace:backup -- verify-restored --from /secure-backups/notes-2026-11-10 --to /data/recovered-notes
```

還原先完整驗證備份，再以排他方式建立目的地。它不接受已存在的目錄，即使目錄是空的，也不合併或覆蓋真人工作區。成功後得到：

```text
recovered-notes/
  workspace/
  publications/
  restore.json
```

來源的 bytes、穩定 ID、父子／頁面連結、舊路徑索引與公開版本選擇都原樣保留；目錄使用 0700、檔案使用 0600。`restore.json` 是最後寫入的確認標記。`verify-restored` 是獨立唯讀核對：檢查確認標記與來源清冊、雜湊、修改時間一致；後續已有編輯時會報告不再等同原備份，不會覆寫目前內容。確認成功後，用相同版本的程式啟動還原來源：

```sh
rtk proxy env WORKSPACE_DIR=/data/recovered-notes/workspace PUBLICATION_DIR=/data/recovered-notes/publications rtk npm run notes:start
```

`data/finance.sqlite` 不在備份內，財務服務會由 JSON 重建。啟動後核對頁面、舊連結、附件、歷史、財務與收據、對話及公開／撤下狀態，再決定是否改用這份來源。不要用匯入命令重新發布舊文章；還原公開快照也不代表已重新部署網站。原工作區保持原狀，可隨時停止新服務後切回。

## 失敗與可接受的損失範圍

- 沒有有效 `backup.json` 的目錄不是完成備份；不能因檔案看似齊全便當作成功。清冊不能解析、版本不支援、缺檔、雜湊不符、額外檔案、symlink、越界或重複路徑都會阻止還原。
- 備份／還原中途失敗或程序被終止，已複製的副本保留。不要把半套還原啟動成工作區，也不要覆蓋原目的地重試；先保留並檢查，再改用全新目錄。程序中斷後仍可用原完整備份重新還原。
- 清冊或確認標記可能已完整寫入、但回應確認失敗時，先用 `verify` 核對備份、`verify-restored` 核對還原。工具不宣稱回滾，也不自動重播。檔案與目錄有 fsync；SIGKILL 測試不等同實體斷電測試。
- 復原點是這次離線備份，不包含其後的編輯或瀏覽器未儲存草稿。此流程不還原 API 金鑰與系統權限／ACL，也不修復原本已損毀的 MDX、財務來源或未完成操作；原始資料與恢復紀錄會保留，交由既有保護核對。

## 隔離演練

```sh
rtk npm run verify:workspace-backup
```

此命令建立合成工作區，停止合成服務後實際呼叫 CLI 建立／驗證／還原至空目錄，再啟動還原服務。驗證來源逐檔一致、歷史、垃圾桶、已刪對話、收據、財務 SQLite 重建、固定公開快照與撤下狀態，並以 Chromium／Firefox 讀取舊路徑、頁面連結、附件、390px 頁面與公開快照，確認零自動寫入。它不讀寫真人工作區，也不連線部署目標。
