# 工作區離線備份與空白目錄還原

備份把來源逐檔複製到私人目錄，保存 SHA-256、大小與修改時間；`backup.json` 是最後寫入的完成清冊。這是離線工具，不能提供服務運行中的跨檔案快照。先等筆記顯示已儲存，再停止筆記服務、遷移及其他會寫入來源的程式；`--offline` 表示已完成這一步，不是自動停止服務。

## 自動備份到 NAS（設定 → 備份）

筆記伺服器開著時，會依「設定 → 伺服器 → 備份」的頻率（關閉、每 6 小時、每天、每週）自己做一份新備份，預設放到 `~/SynologyDrive/私人/notes-backups/notes-YYYY-MM-DD-HHMMSS/`，Synology Drive 再同步到 NAS。設定存在 `workspace/backup-settings.json`：

```json
{ "frequency": "daily", "keep": 7, "destination": "/Users/<you>/SynologyDrive/私人/notes-backups" }
```

- 伺服器每 10 分鐘檢查一次；最新一份完成備份比頻率還舊時才做新的，重開伺服器不會重複備份。
- 伺服器運作中備份時不停止服務：複製完後再逐檔核對雜湊，期間只要有任何檔案變動（例如剛好存了筆記）就丟掉這份、30 秒後重試，最多 3 次。完成清冊標示 `consistency: "unchanged"`。
- 每份都用 `verify` 核對過才算完成；超過「保留份數」的最舊完成備份會刪除（NAS 的資源回收筒仍會保留一段時間）。沒有 `backup.json` 的半套資料夾不會被當成備份，也不會被自動刪除以外的流程使用。
- 備份資料夾必須已經存在；找不到時不會自己建立，失敗會寫進「錯誤紀錄」並顯示在備份頁。
- `NOTES_BACKUP=0` 可讓某台伺服器不跑自動備份。

列出設定裡那個資料夾的完成備份：

```sh
rtk npm run workspace:backup -- list
```


讀取 `workspace/` 與發布目錄，沿用 `WORKSPACE_DIR`／`PUBLICATION_DIR`。

發布目錄若在工作區裡面（預設 `workspace/publications/blog`），只隨工作區備份一次。目的地的父目錄須已存在，目的地本身須不存在，且不能與來源互相包含。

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

`--from latest` 會用備份頁設定的資料夾裡最新的一份完成備份：

```sh
rtk npm run workspace:backup -- restore --from latest --to ~/notes-restored --offline
rtk npm run workspace:backup -- verify-restored --from latest --to ~/notes-restored
```

也可以指定某一份：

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
# 發布目錄在工作區裡（現在的預設）：
rtk proxy env WORKSPACE_DIR=~/notes-restored/workspace PUBLICATION_DIR=~/notes-restored/workspace/publications/blog rtk npm run notes:start
# 舊備份的發布目錄在外面：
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
