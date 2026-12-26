# 完整發布流程：公開快照、自動部署與固定網址

2026-11-07 的設計。之後已實作：發布會排入持久部署佇列，網站回應這次的 build-info 後才確認上線（見文末「PUB01 稽核」）。部署目標仍寫死在 `deploy.sh`，沒有設定頁。下文「需求與現況」描述的是 2026-11 的狀態。

## 需求與現況

使用者在文章上按「發布／更新發布版本」，預期的是選定版本最後能到 GitHub Pages，而不是只更新本機快照。系統必須能設定 GitHub Pages repo Git URL、部署分支與網站網址，並持續追蹤每篇文章發布到哪裡；MDX 檔案或標題改名不能改掉既有公開網址。

目前 `publication-store.mjs` 已做一部分：以穩定 pageId 找前次公開／撤稿記錄，優先沿用原 exportPath，manifest 保存 sourcePath、snapshot、exportPath 與 url。改名安全性不是從零建立；缺少的是完整操作驗證、可設定部署目標、持久部署工作與每頁「已在線上確認的版本／位置」。`deploy.sh` 仍硬編碼 repo／master 且由人另外執行；現有 publication status 只比較本機快照，不能代表 GitHub 已上線。（之後：發布呼叫 `deployer.request()` 排入部署佇列，狀態由 `deployer.pages()` 讀取網站實際上線的版本，見 `publication-routes.mjs`。）

第一版範圍是單人、一個 Blog 對應一個設定好的 GitHub Pages 目標。資料以 siteId 設計，方便未來延伸，但不先開放一頁同時發布多站，也不支援任意 shell 部署指令。

## 使用者流程

1. 首次在設定中心填入 repo Git URL、分支、Pages 網站 URL／base path，檢查認證、讀寫權限、Pages 狀態與部署範圍，再明確啟用「發布後自動部署」。啟用這個模式代表之後按發布就授權這個既定目標的部署，不再每篇重複要求額外 push 確認。
2. 新筆記仍私人；普通儲存只存工作內容，不產生公開快照或部署。
3. 發布前預覽正文、metadata、附件與公開依賴；按發布後建立不可變快照、更新期望版本並持久排入部署佇列。未配置目標時不能假稱文章已上線，可明確提供「只建立本機公開快照」。
4. 顯示排隊、建置、驗證、推送、等待 Pages、核對線上版本等階段；關閉瀏覽器或伺服器重啟不丟工作。
5. 只有線上版本證據符合該工作才顯示「已上線」，並提供文章網址、部署 commit／workflow、時間及此版本內容。推送成功但 workflow 失敗、尚未部署或 CDN 舊版，都不能標成成功。
6. 已公開文章的後續普通儲存不立即公開；使用者再次按更新發布版本才送出。撤稿／回復舊公開版本也走同一條部署流程，完成前清楚標示線上仍是舊版。

## 設定與憑證

- 部署 profile 包含 siteId、repo Git URL、部署 branch、Pages URL／base path、認證參照、自動部署模式與設定 revision；與 AI 設定分開，整合 SET04／SET08 的作用範圍。
- 網站 URL 與 Git repo URL 是不同欄位；支援使用者／組織站、project site 及自訂域名所需的 origin／base path 檢查。不能只從 repo 名稱盲目推導正式網址，也不能在切換 repo 時把舊紀錄改成新 repo。
- 第一版限定明確允許的 GitHub HTTPS／SSH remote 格式，不接受任意 Git remote helper、本機路徑或 shell 片段；呼叫 git 使用結構化參數，避免字串拼接指令。
- 金鑰／token 不放 URL、不回傳前端、不寫進公開產物、一般匯出或日誌。採用的 SSH agent／部署金鑰／token 方案先驗證可用性，僅保存安全的認證參照及必要私人設定；不能從 AI 憑證借用。
- 檢查 Pages 已啟用及目標分支／workflow 相符。若尚未配置，提供具體狀態與設定步驟；不在儲存設定時擅自建立 repo、改 DNS、變更 Pages 設定或推送。
- 同步範圍限定為專用部署 repo／已確認擁有的輸出範圍；先預覽新增／修改／刪除，保護 `.git`、必要 CNAME 等設定。不得拿使用者任意 repo 執行全目錄 `rsync --delete`，也不自動 force push。

## 發布位置與版本模型

建議保留三種資料，避免「想發布」與「真的上線」混在一起：

| 資料 | 內容 | 真相／保存方式 |
| --- | --- | --- |
| 公開來源與網址綁定 | siteId＋pageId、固定 route／exportPath、舊 alias、期望 snapshot；sourcePath 僅作可更新定位提示 | 版本化 JSON／公開快照來源，可進 Git；沿用並遷移現有 manifest，不改舊 URL |
| 部署意圖與佇列 | jobId、siteId、目標設定 revision、精確 manifest digest／各頁 snapshot、建置版本、步驟、重試與錯誤 | 伺服器持久操作資料，不能只存在 React state／記憶體；可用 JSON 日誌／outbox，SQLite 僅作有恢復來源的索引或佇列實作選項 |
| 已部署收據 | jobId、repo／branch／網站設定快照、來源版本、artifact digest、Git commit、workflow、各頁 snapshot／實際 URL、verifiedAt | 無秘密的不可變 JSON 記錄，可進 Git；方便查核與重建「已上線」狀態。當前線上版本仍需核對，不能只讀歷史收據就保證網站未被外部改動 |

以 `(siteId, pageId)` 作為穩定綁定，不以檔名或標題為鍵。首次發布預設產生 readable route，檢查碰撞後固定。檔名／標題／資料夾／工作區變動只更新來源定位，發布時按 ID 找頁；刪掉筆記、ID 不存在或跨工作區後狀態不明時，不能猜成同名新頁發布。

改名與複製不同：複製產生新 ID 且預設私人，不繼承舊網址。撤稿保留 route 預約與歷史；重新發布同 ID 沿用網址。另一頁不能自動搶占撤稿或歷史 alias。使用者真的要改公開網址，應另走預覽、衝突檢查、舊 alias 與轉址測試；GitHub Pages 純靜態環境不宣稱有任意伺服器 301 能力。

## 佇列與產物一致性

- 公開快照與部署意圖之間需要可恢復的 outbox／日誌：若在任一步驟斷電，啟動時可核對期望 manifest 並找回未送出的工作，不出現「已發布但永久沒排程」。
- 每個部署目標序列執行，並以實際 repo／branch／輸出範圍避免互相覆蓋；相同意圖有 idempotency key。短時間多次發布可合併尚未開始的工作，但保留被取代狀態；執行中的工作固定 snapshot 集合，不偷偷讀最新 working tree。
- 建置使用固定程式版本、依賴鎖檔、公開 manifest 及資產集合，在隔離目錄完成，不把未提交私人筆記、服務設定或其他開發修改一起提交／上傳。
- artifact、build-info、公開 manifest digest 與部署 receipt 對得上；只在專用部署 checkout 提交產物，不能對來源 workspace 做 git add -A。
- 若新版已上線，遲到的舊工作不能覆蓋 live 版本紀錄；推送遇到外部更新須重新核對，不 force push。失敗保留目前線上版本、錯誤及可重試工作，不把失敗回寫成成功。
- 停用自動部署、變更目標、撤稿及取消時要定義對排隊／執行中工作的影響；設定變動不能將舊工作靜默推送到新 repo。

## 驗收與交付

使用隔離 workspace、本機 bare Git repo／假 GitHub API 做主要驗證，避免每次測試都推正式站。GitHub 目標驗證另以明確設定及授權進行。涵蓋發布→關閉瀏覽器→重啟→建置→push／workflow／CDN 核對，並測認證失敗、遠端分歧、離線、中斷、重試、快速重複發布及舊工作遲到。

以同一頁做改標題／檔名／移資料夾／跨 workspace／撤稿重發演練，驗證 pageId 不變時既有 URL 按政策保持，圖檔可載入，內部連結與 metadata／canonical／RSS／sitemap 一致。複製頁不繼承網址，草稿及私人資料不進產物。每個小 task 獨立 commit；本文件本身不實作功能。

## PUB01 稽核（2026-12-25）

對照上面的設計，現況如下（以本機實際資料核對，未修改任何發布資料）。

| 資料 | 位置 | 責任 | 現況 |
|---|---|---|---|
| manifest | `workspace/publications/blog/manifest.json`（`version: 1`，進 Git） | pageId → `exportPath`／`url`／`snapshot`／`sourcePath`／`publishedAt`；網址的唯一來源 | 150 篇，key 一律等於 pageId（34 篇沿用 `legacy:` id），pageId 與 url 皆無重複 |
| withdrawn | manifest 內 `withdrawn` | 撤稿頁保留原網址與最後公開快照，再發布沿用原 `exportPath`，可「恢復先前的公開版本」（SYS09） | 4 篇 |
| snapshot | `snapshots/<digest>.json`（不可變，內容定址） | 正文、metadata、附件清單的公開版本；匯出與預覽只讀快照 | 154 個引用全部存在；另有 155 個舊版本無人引用（3.9 MB） |
| job／live | `.generated/blog-deploy/state.json`（runtime，不進 Git） | 單一部署佇列、步驟與 log；`live` 只在網站回應這次 build-info 後才寫入各頁 snapshot | `live.entries` 150 篇全部等於 manifest 的 snapshot |
| 部署收據 | 部署 repo 的 commit（SYS10） | 記錄實際建置的來源 commit 與工作樹是否乾淨 | 沒有獨立的收據檔 |

- **網址不重算**：`export-blog.mjs` 直接用 manifest 的 `exportPath`／`url`，改檔名或標題不會改網址；舊 slug 的轉址由 `legacy-redirects.mjs` 負責。設計當時的 142 篇現為 150 篇，全部可按 pageId 對照。
- **已有能力**：穩定 pageId、撤稿保留網址、恢復公開版本、持久部署佇列、上線確認、發布前差異（SYS08）、私人工作區不能匯出。
- **缺口**：
  1. 部署目標仍寫死在 `deploy.sh`（repo `coldnew/coldnew.github.io`、分支 `master`），不能從設定改。
  2. 部署收據只在部署 repo 的 commit 訊息，`state.json` 不進 Git；遺失 `.generated` 後可由下一次部署的 build-info 重建 live，但歷史收據要從部署 repo 的 Git log 找。
  3. 無人引用的舊快照沒有清理；目前很小，不必處理。若要清，只能刪不在 manifest、withdrawn、`live.entries` 與執行中 job 的快照。
- **版本遷移／復原規則**：manifest 讀取時只接受 `version: 1`，其他版本拒絕讀取而不是猜測（`publication-store.mjs`）。未來 `version: 2` 必須：先寫遷移函式把 v1 逐欄轉換並保留所有 pageId、`exportPath`、`url`；寫入前把原檔另存 `manifest.v1.json`；遷移後比對每頁 url 與 snapshot 不變才換檔（原子 rename）。復原就是把 `manifest.v1.json` 換回，快照目錄是內容定址、只增不改，所以不需要另外還原。
