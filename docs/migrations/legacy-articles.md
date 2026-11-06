# 舊站文章回遷

來源：`/Users/coldnew/Workspace/coldnew.github.io/source/_posts`，對應 `coldnew/coldnew.github.io` 的舊文章。

114 篇中新增 107 篇 MDX，另外 7 篇已存在，保留本專案較新的內容、ID 與發布網址。新文章放在 `workspace/pages/blog/<標題>.mdx`，依現有規則保留中文、英文字母小寫與同名避讓。預設 `published: false`，不更新 `publications/blog/manifest.json`，也不部署。

每篇以 `hexo-<abbrlink>` 為穩定 ID，frontmatter 保存日期、更新時間、標籤、分類、原有自訂欄位、舊 abbrlink、alias 與 `legacySource`。完整來源雜湊、實體路徑、既有文章對應、排除區段與附件對照見 [legacy-articles.json](legacy-articles.json)。舊網址保存在 metadata；私人匯入不產生公開路由或重新導向，公開網址仍須經既有發布流程設定。

## 語法與原文

- 先以既有 legacy 工具在忽略目錄離線轉換，沒有新增 Org runtime、轉換器或雙向編輯支援。
- 離線準備時保護 source blocks，轉換完成後還原。114 篇的 445 個可匯出程式碼區塊比對一致；只移除共同縮排與 Org 字面逃脫，不把 `$$`、反斜線、diff、C 註解當作字串替換語法。
- 原稿 `noexport`／COMMENT 章節依舊排除，章節名稱記入 audit，原始內容仍保存在舊 repo，不把原本隱藏的草稿意外帶入文章。
- 31 組純圖片排版改為 `ImageGrid`／`ImageGridItem`；混合程式碼、表格或下載欄依原順序排列，不依賴 Bootstrap。既有 7 篇不為了套用這次規則而重寫。
- 提示改為 Markdown alerts；解答的 JavaScript 顯示按鈕改為 `<details>`；YouTube 使用 `VideoEmbed`；本機影片保留標準 `<video>` 與正確閉合的 `<source />`。
- 終端機 HTML 著色改為文字 code fence，從原 HTML 解碼正文，不保留舊事件處理器。Slideshare 保留原簡報與作者連結，移除依賴舊腳本／樣式的播放器。
- 可辨識的 46 個站內文章連結改為 `page:ID`；帶錨點或不在本次來源中的外部舊網址保留。章節連結改為 Markdown 錨點。

- 摘要分界 `{/* more */}` 在編輯器中以小型可展開 metadata 顯示，未編輯時逐字保留。

## 附件

複製實際引用的 751 個附件，合計 319,314,497 bytes，約 304.5 MiB；未引用檔案與 `.DS_Store` 不加入。附件存於 `workspace/pages/blog/legacy-assets/<sha256>.<ext>`，相同內容共用檔案，每份都驗證 SHA-256，原始資料不重新壓縮。摘要分界 `{/* more */}` 在編輯器中以小型可展開 metadata 顯示，未編輯時逐字保留。

修復舊文中省略文章資料夾的影片路徑，以及 Wandboard 文章兩個過期資料夾名。無副檔名下載檔保留原始位元組並命名 `.bin`。`.py`、`.sh`、`.pcd`、`.ini`、`.patch`、`.h`、`.bin` 已加入不可變發布附件的擷取格式，避免日後發布時漏掉下載檔。圖片／影片與下載內容都只由使用者明確發布後進入公開快照。

## 驗證與重跑

```sh
rtk npm run verify:legacy-articles
rtk npm run test:run
rtk npm run build
```

驗證腳本以遷移清單核對附件、文件連結、107 篇編輯器逐字往返與真正私人預覽（含語法高亮）。雙瀏覽器測試使用獨立本機服務，阻擋全部寫入請求，檢查圖片並排、解答展開、影片與 390／768／1440px；外部網站／播放器的可用性不作離線驗證。這是遷移時的來源清單，後續作者有意修改正文或附件後，應以新的筆記內容為準，不用舊清單覆蓋。

本次經審閱的中間 MDX 留在本機忽略目錄；若要重跑同一份輸入，先預檢，再加 `--apply`：

```sh
rtk proxy node scripts/migrations/import-legacy-mdx.mjs \
  --converted agent-screenshots/old-posts-normalized \
  --assets-root agent-screenshots/old-posts-mdx \
  --inventory agent-screenshots/old-post-sources.json \
  --notes-root workspace/pages \
  --report-file docs/migrations/legacy-articles.json
```

匯入器只接受 MDX 與來源 inventory，不接受 Org。全部參照驗證通過後才建立內容定址附件，再以 exclusive create 建立文章；中斷可重跑。既有 ID／abbrlink／標題會保留，已匯入文章之後的作者編輯不覆蓋；原始來源雜湊改變時要求人工檢查。實際重跑新增 0 篇，ID、正文與來源清單不變。在其他機器還原這次成果只需 Git 內已提交的 MDX／附件，不需要重新轉換舊來源。

驗收：277 個單元測試、107 篇私人預覽、107 篇精確編輯往返、751 個附件雜湊、Chromium／Firefox RWD 通過；公開建置仍只有原有 34 篇快照、124 個頁面，未公開新匯入文章。原始 114 個來源檔、原有 Blog 文件與發布快照保持不變；其他未提交的工作區、財務及編輯器變更不納入本次遷移提交。

本機 Node 24 服務已更新。ZeroTier 的 Blog 工作區列出 145 篇，其中新增 `hexo-` 來源 107 篇；實際私人預覽、app 與 JS／CSS 均回 HTTP 200。再次核對遷移前的 232 個既有 Blog／publication 檔案，雜湊全數一致；沒有 push 或遠端部署。
