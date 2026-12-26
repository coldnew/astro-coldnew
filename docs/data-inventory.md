# 資料清冊：來源、衍生與敏感資料

> 這是 SYS01（2026-11-07）的快照，之後有變：發布目錄預設是 `W/publications/blog`；帳本已搬到 `W/pages/<工作區>/.finance/`（`ledger.json` 改名 `.migrated`）。新增的伺服器資料有 `W/auth.json`（密碼雜湊、登入、passkey、捷徑權杖、`lockMinutes`，敏感）、`W/card-cache.json`（可重建）、`W/logs/errors.jsonl`、`W/market-settings.json`、`W/finance/inbox/`、`logo-cache/`、`W/pages/_github/`；瀏覽器端新增 IndexedDB `notes-offline-reading`、`notes-offline-attachments`、`notes-offline-photos`，Cache Storage `notes-shell-v1-*`、`notes-photos-v1`，以及 localStorage `notes-offline-workspaces`、`notes-lock-status`、`notes-lock-active`。

> 2026-11-11 更新：`workspace/` 已移出原始碼 repo（`.gitignore` 忽略整個目錄），改為獨立的私人 Git repo（`workspace/.git`，規則見 `workspace/.gitignore`）。下表的「Git 追蹤」對工作區來源而言指工作區 repo；已公開快照、manifest 與附件移至 `workspace/publications/blog/`，同屬工作區 repo；原始碼 repo 的歷史已改寫移除 `workspace/` 與 `publications/`。GitHub CI 不再建置正式網站，`verify:release` 由每次部署（deploy.sh）在本機以真實內容執行。原始碼 repo 先前推送的歷史仍含工作區內容，是否改寫歷史另行決定。

盤點日期：2026-11-07（SYS01）。依據為當時程式碼；路徑規則見 `scripts/workspace/workspace-paths.mjs`。之後新增儲存位置時必須同步更新本表，SYS05 的備份／復原演練以本表為範圍。

- **W** = `WORKSPACE_DIR`（預設 `workspace/`），頁面在 `W/pages`。
- **P** = `PUBLICATION_DIR`（預設 `publications/blog`）。
- **B** = 使用者指定、位於 W／P 外且原本不存在的離線備份目錄。
- 分類：**來源**＝遺失就無法重建；**衍生**＝可由來源重建；**執行期**＝中斷恢復用的暫存狀態。
- 「Git」欄依 `.gitignore` 實測（`git check-ignore`）。

## 伺服器端

| 位置 | 內容 | 分類 | Git | 寫入方式 | 缺檔／損毀時 |
|---|---|---|---|---|---|
| `W/pages/<ws>/**/*.mdx` | 頁面正文與 frontmatter（id、parentId、position、資料庫 schema 與列的 `properties`、垃圾桶 `deletedAt`／`deletedWith`） | 來源 | 追蹤 | `content-store.mjs`：`wx` 暫存檔、比對 sha256 revision、rename／link；同頁序列化 | 單頁解析失敗只影響該頁 |
| `W/pages/<ws>/<頁面>/` | 頁面附件（圖片 12 MB、檔案 50 MB） | 來源 | 追蹤 | `attachment-write.mjs`：0600 隱藏暫存檔、完整寫入與 fsync、同目錄 link 原子建立且不覆蓋、fsync 目錄；併發撞名逐一重選 | 準備失敗無最終檔；建立後確認失敗回 503，完整檔保留並要求檢查；MDX 不由上傳修改 |
| `W/pages/_twitter/`、`W/pages/_bookmarks/` | 以 sha256 命名的 X 媒體與書籤圖 | 來源（原站可能已消失） | 追蹤 | 同上原子建立；沿用既有檔前逐位元組核對，損毀／symlink 拒絕而不覆蓋 | 對應圖片遺失或損壞時需自備份復原 |
| `W/pages/**/.<uuid>.tmp` | 附件中斷的隱藏暫存檔 | 執行期，非完成附件 | 忽略 | 正常退出清除，SIGKILL 可能殘留；不回傳 URL，附件 API 拒絕隱藏路徑 | 不會自動發布或搬為正式附件；備份不應將其冒充完成來源 |
| `W/pages/.layout.json` | 版面格式版本 | 來源 | 追蹤 | `atomicNoteJson` | 缺檔＝舊平面版面；損毀＝409 要求自 Git 還原 |
| `W/pages/.paths.json` | 舊路徑 → 頁面 id 轉址 | 來源 | 追蹤 | 共用 durable `atomicJson`；改名切換前比對起始 bytes，保留未知欄位 | 缺檔＝空；損毀＝409。須與 `.layout.json` 一起還原 |
| `W/pages/meta.json`（及資料夾內 `meta.json`） | 手寫發布規則 | 來源 | 追蹤 | 程式不寫 | 損毀會拋錯 |
| `W/pages/.legacy-import.json` | 一次性匯入標記 | 來源（小） | 追蹤 | `init-workspace.mjs` | 缺檔時匯入只補不存在的檔案 |
| `W/operations/saves/<uuid>.json` | 儲存請求確認紀錄（請求雜湊、頁面 ID、預期／完成 revision 與階段，不含正文或 frontmatter 內容） | 執行期，私人 | 忽略 | 0600 暫存檔＋fsync／rename／目錄 fsync；實際寫入前準備確認 | 由 MDX 核對既有請求；損毀或結果不確定時拒絕盲目重送，已刪除的確認結果不自動重建；此紀錄不是文件備份 |
| `W/operations/trash/<uuid>.json` | 回收／永久刪除操作意圖與完成階段（只有 ID、路徑、標題、版本與狀態，不含正文） | 執行期，私人 | 忽略 | 0600 暫存檔、fsync、rename；先記錄再變更檔案 | 缺檔只失去未完成操作的追蹤，不重建或自動重做刪除；格式不相容顯示錯誤；讀取對照 MDX／公開 manifest，重試前核對版本 |
| `W/operations/databases/<uuid>.json` | 資料庫跨檔操作收據（操作類別／欄位名稱、來源範圍、寫入前與預期 revision，不含正文／欄位值） | 執行期，私人 | 忽略 | 0600 暫存＋fsync／rename／目錄 fsync；每次來源寫入前持久化；SQLite 僅協調 writer | 重開資料庫逐項核對目前版本，不自動重播；停止追蹤保留 reviewed 紀錄，不改來源；損毀明確報錯；完整離線備份保留 |
| `W/pages/.move.json` | 移動／改名日誌 | 執行期 | 忽略 | 0600 暫存、fsync、rename、目錄 fsync | 復原先核對不同路徑、ID、revision、索引選擇；不一致保留原檔與意圖。未提交目標以原子建立的完整副本保存到 `W/backups/note-move-*`，確認後才移除暫置目標；清理失敗回 `NOTE_MOVE_INCOMPLETE` |
| `W/pages/.workspace-writer.sqlite`（及 `-*`） | workspace-title 讀取／寫入／復原的空協調交易，不存筆記或索引 | 執行期 | 忽略 | 與發布共用 SQLite OS 鎖；每次 store 操作前取得、完成／失敗 close、SIGKILL 自動釋放 | 競爭回 `WORKSPACE_BUSY`／503，不能把活 writer 當中斷復原；缺失來源根目錄不自動重建。協調檔損毀／symlink／hardlink 拒絕操作，停全部 writer 後才可刪除重建；備份排除 |
| `W/workspaces.json` | 工作區清單與發布設定 | 來源 | 追蹤 | `atomicJson`（0600 隱藏暫存、fsync、rename、目錄 fsync） | 缺檔＝內建 personal／blog；損毀會拋出原始錯誤 |
| `W/chats/*.mdx` | AI 對話（可能含送給模型的筆記內容） | 來源 | 追蹤 | `chat-store.mjs`：`wx`＋rename | — |
| `W/chats/.deleted/` | 已刪除對話 | 來源（可捨棄） | 忽略 | rename 移入 | 目前沒有清空機制 |
| `W/history/<hash>/<時間>-<id>.mdx` | 頁面版本檢查點（儲存前完整 MDX；預設 10 分鐘一份，每頁保留 100 份） | 來源（無法重建） | 忽略 | `note-history.mjs`：`wx`＋rename | 缺檔＝無歷史 |
| `W/finance/ledger.json`、`manifest.json` | 財務來源（v10） | 來源，私人財務 | 追蹤 | `finance-source.mjs`：0600 暫存檔、fsync、rename、fsync 目錄，在 SQLite 交易提交前寫入 | 缺檔或損毀時拒絕讀寫，要求自 Git 還原，不從索引反寫 |
| `W/finance/receipts/<sha256>.*` | 收據影像／PDF | 來源，私人財務 | 追蹤（本次修正；原本被忽略） | `finance-api.mjs`：`wx`＋rename；無交易引用時刪除 | 交易顯示收據遺失 |
| `W/data/finance.sqlite`（含 `-wal`／`-shm`） | 財務查詢索引（schema 12） | 衍生 | 忽略 | 來源 digest 改變時自動重建；`npm run finance:rebuild` | 刪除後下次開啟重建；schema 比程式新則 409 |
| `W/server-settings.json` | AI 端點、模型、**API 金鑰**、系統提示 | 敏感設定 | 忽略 | `ai-service.mjs`：0600、`wx`＋rename、revision 檢查 | 缺檔＝預設；損毀會拋錯 |
| `W/backups/` | 財務 SQLite 備份、版面遷移前副本、移動恢復副本 | 執行期備份 | 忽略 | 各工具建立 | 不參與執行 |
| `P/manifest.json` | 公開頁面 → 快照、撤稿清單 | 來源 | 追蹤 | 0600 隱藏暫存、fsync、rename、目錄 fsync；同程序佇列＋SQLite 跨程序寫入鎖，切換前核對起始 bytes | 缺檔＝空；JSON／版本／entry 不相容回 `PUBLICATION_MANIFEST_INVALID`，保留原文並要求備份核對 |
| `P/snapshots/<sha256>.json`、`P/assets/<sha256>.*` | 不可變公開快照與附件 | 來源 | 追蹤 | 完整暫存、fsync、link 原子建立；既有檔逐位元組核對，拒絕損毀／symlink，不覆蓋 | 完整快照準備後才切換 manifest；未選入的快照／附件不自動公開 |
| `P/**/.*.tmp` | JSON／不可變檔寫入暫存 | 執行期 | 忽略 | 正常失敗清除；SIGKILL 可殘留隱藏準備檔 | 不被 manifest 指定、不由 export 掃描選入；不是已完成來源，備份應排除 |
| `P/.publication-writer.sqlite`（及 `-*`） | 發布 writer 的空 SQLite 協調交易，不含正文、清單或歷史 | 執行期 | 忽略 | SQLite `BEGIN IMMEDIATE`／OS 鎖；完成／失敗 close，SIGKILL 後 OS 釋放 | 缺檔可重建，備份排除；損毀停止寫入但不影響唯讀清單。只有停止全部 writer 後才能移除，不可在寫入中刪除鎖檔 |
| `B/workspace/`、`B/publications/` | 離線備份來源，含歷史／已刪對話／操作恢復與原備份副本 | 備份，私人 | 放在 repo 外 | 排他建立目錄與檔案、逐檔 SHA-256／大小／修改時間、fsync | 不修改原來源；中斷副本保留，沒有完成清冊不能當作成功 |
| `B/backup.json` | 版本化範圍、時間、來源清冊與雜湊 | 備份清冊，私人 | 同上 | 檔案全數核對、再次比對來源後才 atomicJson 寫入 | `workspace:backup verify` 檢查缺檔／損毀／額外檔／symlink／路徑；不修復原本損毀的來源 |
| 新還原目錄的 `restore.json` | 備份清冊 digest、確認檔數與時間，不含正文 | 還原確認 | 同上 | 新目錄全部寫入及 fsync 後最後寫入 | `verify-restored` 可獨立核對；沒有有效標記不可啟動半套還原 |

## 衍生輸出（可刪除重建）

| 位置 | 重建方式 |
|---|---|
| `.generated/content` | `npm run blog:export`（dev／build 會自動執行），由 P 產生 |
| `dist-notes/` | `npm run notes:build` |
| `dist/` | `npm run build` |
| `cache/` | 舊 org → MDX 轉換輸出 |
| 記憶體快取：頁面索引、書籤 metadata、X 貼文 LRU、發布 digest | 重新啟動即重建；目前沒有磁碟上的搜尋索引 |

## 瀏覽器端

| 儲存 | 鍵 | 內容 | 遺失影響 |
|---|---|---|---|
| IndexedDB `notes-drafts`（store `drafts`） | `頁面|分頁 session` | **尚未存到伺服器的草稿**，是這些文字唯一的副本 | 未儲存內容遺失；瀏覽器拒絕儲存時只存在記憶體 |
| sessionStorage | `notes-draft-session`、`cms-recovery` | 分頁 session id、重整恢復資訊 | 只影響本分頁恢復 |
| localStorage | `notes-workspace`、`notes-recently-opened`、`notes-last-visited`、`notes-sidebar-hidden`、`notes-theme`、`notes-library-prefs`、`cms-collapsed-pages` | 偏好與導覽狀態 | 回到預設，無資料損失 |

Blog 公開站另有 `blog-theme`、`docs-sidebar-collapsed`，與筆記資料無關。

## 規則

1. **Git 是主要的版本與異地備份。** 追蹤所有「來源」，但不追蹤衍生資料、執行期狀態與敏感設定。`server-settings.json` 永遠不進 Git；匯出設定時遮蔽金鑰。
2. **私人不等於不進 Git。** 財務 ledger、收據與私人頁面都進本機 Git；是否推送到遠端由使用者決定（SYS06），推送前要提醒其中含私人財務與筆記。
3. **版本歷史與聊天垃圾桶不進 Git。** `W/history/` 是 Git 之外的細粒度檢查點，數量大且與 Git 歷史重複；由 SYS05 的完整備份涵蓋，遺失只失去檢查點，不失去目前內容。
4. **衍生資料可直接刪除。** 復原時不需要備份 `finance.sqlite`、`.generated/`、`dist-notes/`；啟動或對應命令會重建。
5. **成對還原。** `.layout.json` 與 `.paths.json` 一起還原；`ledger.json` 與 `receipts/` 一起還原；`P/manifest.json` 與 `P/snapshots/`、`P/assets/` 一起還原。
6. **未儲存草稿只在瀏覽器。** 它不在任何伺服器備份範圍內；SYS02 需要讓這個狀態對使用者可見。

## 盤點發現（待後續任務處理）

- 已修正：`W/history/` 雖不進 Git，已由 `workspace:backup` 完整保存；還原以穩定頁面 ID 讀取同一份私人歷史。
- `W/chats/.deleted/` 沒有清空機制：與垃圾桶一致處理（可在 SYS04 一併設計）。
- 2026-11-09：圖片／一般附件／X 與書籤圖已改為完整暫存後原子建立；併發、真實唯讀目錄與 SIGKILL 邊界已驗證。其他跨檔案一致性仍屬 SYS04。
- 2026-11-09：跨工作區附件複製亦沿用原子建立，保留 MDX 的目的檔名；中途失敗不移動筆記或刪除完整副本，以 `ATTACHMENT_TRANSFER_INCOMPLETE` 回報已核對數量。重開後明確重試逐檔核對，來源變動或不同目標內容須人工處理，不靜默覆蓋。
- 2026-11-09：資料庫屬性改名保留在 MDX 中，先檢查所有列的未知目的 key／原始格式，再逐列及逐 schema 寫入。部分完成以 `DATABASE_SCHEMA_PARTIAL` 回報並保留已寫內容，主 schema 以起始 revision 核對；目前沒有此操作的持久化日誌，硬中斷後仍須比對原始列與相關 schema，不可把它當成整組原子交易或盲目重試（SYS04 待續）。
- `workspaces.json`、`server-settings.json`、`meta.json` 損毀時拋出原始錯誤，而不是可行動的 409 訊息：SYS04（設定檔另見 SET02）。
- 已提供 `workspace:backup create／verify／restore／verify-restored`，範圍與復原步驟見 [workspace-backup.md](./workspace-backup.md)。服務與外部 writer 須先停止，`--offline` 是操作前提的明確聲明；不是線上跨檔交易。
- 已修正：`W/finance/receipts/` 原本被 `.gitignore` 排除，與程式註解「Git 保留歷史」不符，現已納入追蹤。

2026-11-08（TR09）：回收操作紀錄位於 `W/operations/trash/`，在公開根目錄之外；恢復時與工作區來源及公開快照一同保存可延續未完成操作追蹤。這些紀錄不是頁面／快照的備份；完成或隱藏紀錄亦不代表線上站點已更新。

2026-11-09：雙向關聯 cell 以目前正向值核對各反向列，逐次 revision 檢查並保留無關資料；部分失敗回 `DATABASE_RELATION_PARTIAL`。重開後須明確按「核對」，不自動重送；沒有持久化操作日誌或整組回滾，仍屬 SYS04 待續。

2026-11-09：資料庫屬性刪除先核對全列格式，使用起始 schema revision，部分失敗以 `DATABASE_SCHEMA_PARTIAL` 回報已確認列數；保留完整寫入，不自動續做。雙向欄位刪除保留 partner 的欄位與資料並轉單向，既有未解析關聯 ID 不因編輯其他連結而清除。實際 EACCES／重啟／明確再操作已在隔離目錄驗證；仍沒有這類 schema 操作的持久化日誌。

2026-11-10：公開快照準備失敗回 `PUBLICATION_PREPARATION_FAILED`，清單切換／撤下未確認回 `PUBLICATION_WRITE_UNCONFIRMED`；重啟讀取 manifest，不掃描孤立檔案自動發布或重送。真實 EACCES 與清單切換前後 SIGKILL 已驗證，完整副本保留。後續已補 SQLite 跨程序寫入鎖，所有 publication store writer 在準備前取得；競爭回 `PUBLICATION_BUSY`／409，不排隊重送。手動編輯檔案的工具不遵守此鎖，bytes 檢查仍保留；程序中斷測試不等同斷電實測。

2026-11-10：workspace-title store 連讀取也可能執行日誌復原，因此所有讀／寫都共用跨程序協調鎖；活 writer 期間不會由另一程序清理日誌或暫置目標。工作區與發布的協調檔都不存來源、不進備份；手動檔案編輯、舊平面 store 與離線遷移不由這個 workspace-title 鎖協調，仍需各自的版本檢查與離線前提。
