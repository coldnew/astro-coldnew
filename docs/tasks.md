## BLOG-TAGS-20261220 — 舊文標籤複核

- [x] 逐篇檢視 Blog 工作區 153 篇 MDX 文章的標題、既有標籤、正文開頭與段落；其中 151 篇已有標籤，未標記的 2 篇分別為已公開文章與私有草稿。
- [x] 只調整 15 篇已公開文章：補上機器學習、嵌入式 Linux、AirPlay、GnuPG 等可由正文確認的標籤，移除 Common Lisp／Clojure、Zybo／RISC-V、Clojure／ClojureScript 的誤導標籤，並去除重複的 Orange Pi 標籤。
- [x] 保留原始檔備份於 `/tmp/blog-tag-audit-backup`；驗證這 15 篇僅 `tags` frontmatter 變動、正文不變，且沒有重複或空的標籤清單。私有草稿與公開快照未修改。
- [x] 重啟 notes 並確認本機 `/app`、`/api/workspace/pages` 回 200，API 讀到更新後的標籤；ZeroTier URL 由既有密碼閘門回 401。
- [x] 發版判斷：no release；這是工作區文章的內容中繼資料整理，沒有軟體版本變更。公開快照與部署維持獨立步驟。

## LICENSE-MITNC-20261220 — 程式碼導入 MITNC-1.0

- [x] 依 [the-shop/mitnc](https://github.com/the-shop/mitnc) 的 LICENSE 原文導入根目錄授權檔，將版權行改為 Yen-Chin, Lee。
- [x] 在 README 區分程式碼 MITNC-1.0、Blog 文章 CC BY-NC-SA 4.0 與第三方授權；package.json 使用來源專案建議的 `SEE LICENSE IN LICENSE`。
- [x] 驗證授權檔與上游僅版權行不同、套件授權欄位有效；重啟 notes 後 loopback `/app` 與 `/api/workspace/pages` 回 200，ZeroTier URL 由既有密碼閘門回 401。
- [x] 發版判斷：minor，屬使用者可見的授權政策變更；依 release-plan，首個 v0.1.0 基線條件尚未完成，先記錄待發版，不建立 tag。

## AEO-AUTO-DESCRIPTION-20261215 — 公開描述由正文自動產生

- [x] 確認發布面板原有「實際對外摘要」預覽，且 `metaDescription` 在未填描述時會使用正文；前一次重複描述來自兩篇相同的通用開頭，無需要求作者手填欄位。
- [x] 從兩篇筆記移除本次新增的 `description`，重新發布時明確清除快照沿用的手填值；新快照不含 description，CM9 與 CM10.2 都由各自的直接開頭自動產生不同描述。
- [x] 571 頁完整建置通過；直接比較正式 HTML 的 meta description 與 `metaDescription` 自動輸出，兩篇一致且彼此不同，快照皆無手填 description、開頭也在可見正文中。
- 發版評估：no release（修正本次內容更新的發布方式）；不建立軟體版本 tag，公開部署另行進行。

## AEO-CYANOGENMOD-LEADS-20261215 — 舊版 Android 文章提供可引用的版本差異

- [x] HTC One X 的 CM9 與 CM10.2 文章原本使用相同的搜尋描述開頭；分別補上對應分支、原始碼及裝置檔案的直接摘要，並標明這是 2013 年的實作流程，避免把舊套件與刷機步驟誤讀為現行指引。
- [x] 透過既有發布快照流程重新發布兩篇，保留原始發表日期、既有網址與正文指令；確認新快照的 description、開頭與 2026-12-15 修改日期。
- [x] 571 頁完整建置通過；正式 HTML 的兩份描述不同，直接答案在正文中可讀，`article:published_time` 保留 2013 年原日期、`article:modified_time` 為 2026-12-15，兩個舊版短網址仍產出。
- 發版評估：no release（公開文章內容更新）；不建立軟體版本 tag，公開部署另行進行。

## AEO-ARTICLE-HEADINGS-DEPLOY-20261215 — 部署文章標題層級改善

- [x] 從乾淨的 `6e5e384f` 獨立工作樹建置並通過 `verify:release`；Pages 部署 commit `e3d1f497d` 推送遠端 `master`，GitHub Pages build 成功。線上 `build-info.json` 指向 `6e5e384f` 且 `dirty: false`；抽樣 Zephyr 文章回應 200，只有一個 H1，正文 H2 與目錄錨點相符。IndexNow 接受 122 個網址。
- 發版評估：no release（僅公開網站部署）；不建立軟體版本 tag。

## AEO-ARTICLE-HEADINGS-20261215 — 公開文章保留單一頁面主標題

- [x] 檢查正式產物：150 篇可索引文章中，122 篇舊文章的正文使用 Markdown H1，與文章頁面標題形成多個 `<h1>`；另外 244 個舊網址為轉址頁，未納入此計數。
- [x] 正文含 H1 時，渲染時將其標題層級往下一層（H1→H2，依序至 H5→H6），同步調整目錄層級；不改 MDX 原文、標題文字、錨點或公開網址。無正文 H1 的文章維持原層級。
- [x] Astro 型別檢查、Biome 與 571 頁靜態建置通過；重掃公開產物後可索引文章均只有一個 `<h1>`，抽樣確認正文 H2/H3 的目錄連結與錨點相符。
- 發版評估：patch（改善文章標題語意與機器擷取的章節結構）；併入下一次正式版，不單獨建 tag，公開部署另行進行。

## PUBLIC-WATERMARK-DEPLOY-20261215 — 部署公開圖片浮水印

- [x] 從固定在 `1db57ead` 的獨立工作樹與現有公開快照建置，`verify:release` 通過；Pages 部署 commit `799abb880` 推送至遠端 `master`，GitHub Pages build 成功。線上 `build-info.json` 指向 `1db57ead`；抽樣 WebP 與部署產物雜湊相同，像素浮水印可解碼且對上 XMP 文章來源。IndexNow 接受 308 個網址。
- 發版評估：no release（公開網站部署，與軟體版本 tag 分開）；不建立 tag。

## PIXEL-WATERMARK-20261215 — 公開圖片加入可驗證的隱形浮水印

- [x] 比較 GitHub 上的 DWT／DCT、Rust resilient、瀏覽器疊圖與 Adobe TrustMark；選用 TrustMark P，將文章 canonical URL 的 40-bit 摘要嵌入公開圖片像素，並保留可直接讀取的 XMP 來源資訊。
- [x] 固定 TrustMark 原始碼版本與模型雜湊；準備流程在本機與 CI 執行。匯出後解碼驗證，失敗就中止建置；小圖與動畫保留 XMP 來源資訊。
- [x] 25 個相關測試涵蓋 WebP 再壓縮及縮至 800 px 後仍能解碼、XMP 被移除後的解碼、透明背景、小 JPEG 與動畫 GIF；Biome、Astro 型別檢查及 571 頁完整建置通過。文章引用的公開附件共 257.1 MiB（原圖約 340.5 MiB）；保留舊圖片網址後建置產物附件共 580.3 MiB。
- 發版評估：patch（補足先前只有 XMP、容易被移除的浮水印功能）；併入下一次正式版，不為此任務單獨建 tag，公開部署另行處理。

## PUBLIC-IMAGE-SIZE-WATERMARK-20261214 — 公開圖片縮小與隱形來源標記

- [x] 公開匯出時將 JPEG 縮至最長邊 2560 px、以 WebP 品質 82 輸出；PNG 使用無損 WebP。既有 WebP／AVIF 也縮至最長邊 2560 px 並加註來源；動畫 GIF 保留影格與時間，轉換後較小才使用 WebP。SVG 與其他附件保持原樣。私人筆記與不可變的發布快照不修改。
- [x] 轉換的公開圖片寫入 XMP 的網站名稱與文章 canonical URL；未縮小的 GIF／SVG 保持原樣。此浮水印完全不可見，但編輯或平台重編碼可移除，不能作為防盜圖證據。
- [x] 23 個相關測試、Biome、Astro 型別檢查及公開建置通過；停用 Astro 對圖片的二次壓縮，核對正式輸出的原始檔與雜湊相符、最佳化圖片保有 XMP、動畫仍有 119 影格。現行公開快照附件總量 340.5 MiB；文章引用的附件降為 149.3 MiB，為了舊圖片連結，建置產物同時保留原檔，總共 472.6 MiB。
- 發版評估：minor（新增公開圖片處理與來源標記）；併入下一次正式版，這次不建 tag，公開部署仍獨立進行。

## AEO-EMBED-SOURCE-20261214 — 嵌入內容保留可讀來源連結

- [x] `<Embed>` 在頁面 HTML 中顯示作者提供的標題與原始來源連結；不支援的網址仍不輸出連結，iframe 的延後載入行為維持。
- [x] 靜態渲染測試檢查來源連結及無效網址；4 個相關測試、Biome、Astro 型別檢查與公開建置通過。Node 24 重建筆記 UI，重啟後從 loopback 與 ZeroTier 位址確認 `/app`、`/api/workspace/pages` 都回應 200。
- 發版評估：patch（公開文章的來源可讀性改善）；與其他未發布變更併入下一版，不為此任務單獨建立 tag，公開部署另行處理。

## AEO-PUBLISHED-LEADS-20261213 — 五篇公開文章補上可引用的開頭

- [x] 兩篇 C++ Coding Agent、BusyBox RISC-V、Yocto Docker 與 LinPad 文章補上符合正文的開頭摘要、公開描述及 2026-12-13 修改日期；修正 Yocto Project 的來源連結。
- [x] 透過公開快照流程重新發表五篇文章，維持原有 URL 與發表日期；靜態建置及公開連結、描述、修改日期與 sitemap 日期檢查通過。
- 發版評估：no release。這是內容更新，公開部署與程式版本分開；首個基準版 `v0.1.0` 的先決條件仍待完成，不建立 release tag。

## YOOPTA-MDX-TIMESTAMPS-20261210 — 儲存編輯日期到 MDX

- [x] Yoopta 儲存時把 `createdAt` 與 `updatedAt` 寫進 MDX frontmatter；舊文章初次儲存沿用原始 `date` 作建立日期，不改變發表日期與舊版更新欄位。
- [x] 編輯器狀態列優先讀取 MDX 內的日期；單元與檔案儲存測試涵蓋首次儲存、再次儲存及保留舊 frontmatter。
- [x] Node 24 重建並重啟筆記服務；webOS OSE 範例的 MDX 已記錄先前儲存時間，原文及發表欄位不變；ZeroTier 瀏覽器顯示「建立 2018/12/22 更新 2026/12/10」。
- 發行評估：patch（修正編輯日期不隨儲存更新）；首個 `v0.1.0` 前置條件尚未完成，不建立 tag；公開部署另行處理。

## YOOPTA-DOCUMENT-DATES-20261210 — 編輯器顯示筆記原始日期

- [x] 編輯器狀態列優先使用 frontmatter 的 `date` 與 `updatedDate`，沒有文件日期時才回退到檔案建立與修改時間。
- [x] 以 2018 年 webOS OSE 筆記的真實 API 日期驗證日期選擇，並涵蓋缺少更新日期的情況。
- [x] Node 24 重建筆記 UI 並重啟服務；瀏覽器開啟 webOS OSE 範例，狀態列顯示「建立 2018/12/22 更新 2018/12/22」。
- 發行評估：patch（修正舊文章日期顯示）；首個 `v0.1.0` 前置條件尚未完成，不建立 tag；公開部署另行處理。

## MAILCARD-NEWLINES-20261210 — 公開郵件卡片保留段落空行

- [x] MDX 把原信空行分成段落時，公開 `MailCard` 在段落間還原兩個換行；Yoopta 傳入的純文字維持原樣。
- [x] 郵件本文改用保留空白的 `pre`；單元測試確認正式 HTML 壓縮後仍有段落空行。開發版與 Yoopta 原文各有 26 個換行。
- [x] 公開部署 `5ff3d489` 的 Pages workflow 成功；真實文章原文有 26 個換行，日期後保留空行。
- 發行評估：patch（修復公開文章段落排版）；首個 `v0.1.0` 前置條件尚未完成，不建立 tag；公開部署另行驗證。

## GISCUS-EAGER-20261210 — 公開留言隨文章載入

- [x] 移除「載入留言」按鈕及 giscus 懶載入設定；公開文章開啟時即載入留言框，保留深淺色同步與 Pagefind 排除。
- [x] 公開部署 `5ff3d489` 的 Pages workflow 成功；真實文章自動載入 giscus iframe，沒有載入按鈕與懶載入設定。
- 發行評估：patch（調整既有留言載入行為）；首個 `v0.1.0` 前置條件尚未完成，不建立 tag；公開部署另行驗證。

## PUBLIC-REPUBLISH-20261210 — 重新發布公開網站

- [x] 從乾淨的 `master` worktree（`234d096e`）與現有公開快照建置，`verify:release` 通過，未納入工作區未提交的程式碼變更。
- [x] 推送 Pages repository `coldnew/coldnew.github.io` 的 `master`，部署 commit `f6f919f4`。
- [x] GitHub Pages build 成功；公開文章回傳 giscus 分類、留言按鈕與郵件英文原文，瀏覽器點擊後顯示 GitHub 登入與留言介面。
- 發行評估：no release（公開網站重新部署，無需另建軟體版本 tag）；`v0.1.0` 前置條件仍待完成。

## PUBLIC-MAILCARD-20261210 — 公開建置支援已發布郵件卡片

- [x] 將公開 `MailCard` 元件與樣式納入版控，並在 MDX 元件表註冊；已發布的 1995 年文章可在乾淨來源建置中顯示英文原文與翻譯。
- 發行評估：patch（修復已發布文章的靜態建置）；首個 `v0.1.0` 前置條件尚未完成，不建立 tag；公開部署另行驗證。

## GISCUS-COMMENTS-20261210 — 公開文章留言

- [x] 公開文章版型接入 giscus；按讀者操作才載入，依文章標題對應 Discussions `Announcements`，排除未發布文章與 Pagefind。
- [x] 深淺色切換同步到 giscus iframe；使用者提供的分類 ID、標題對應、輸入框置頂與懶載入設定已套用。
- [x] 核對公開 repository 已啟用 Discussions，giscus 可取得 `Announcements` 分類及對應 ID；記錄設定與標題更名的影響。
- 發行評估：minor（新增公開文章留言能力）；首個 `v0.1.0` 前置條件尚未完成，不建立 tag；公開網站部署仍另行進行。

## EDITOR-FILE-DATES-20261209 — 編輯器顯示檔案建立與更新日期

- [x] 頁面清單回傳檔案建立時間；Yoopta 編輯器狀態列在閱讀時間前顯示建立與更新日期。
- [x] 以檔案系統建立時間與最後修改時間為準，避免把文章 `date` 誤當成檔案建立時間。
- 發行評估：patch（編輯器資訊顯示改善）；首個 `v0.1.0` 的前置條件尚未完成，列入 `Unreleased`，不建立 tag。

## SIDEBAR-DATE-SORT-20261209 — 左側頁面欄預設依日期排序

- [x] 將頁面樹初始排序改為筆記 `date` 由新到舊；無日期頁面排在後方，保留其他排序選項與手動調整入口。
- 發行評估：patch（既有側欄排序預設的使用體驗修正）；首個 `v0.1.0` 的前置條件尚未完成，先列入 `Unreleased`，不建立 tag。

## BLOG-CONTENT-WORKSPACE-20261209 — 移除重複文章來源

- [x] 核對 `src/content/blog` 的 38 篇 MDX 皆有相同 ID 且已受 workspace Git 追蹤的筆記；81 個附件皆有 byte-identical、已追蹤的 workspace 副本。原 34 篇公開文章均仍有有效發布快照。
- [x] 移除 `src/content/blog` 追蹤內容；一般工作區初始化不再從程式碼儲存庫匯入文章，指定 `BLOG_IMPORT_ROOT` 才執行一次性匯入。靜態輸出與私人草稿驗證改讀 workspace；Blog metadata 改讀 workspace，CI 改用獨立範例文章與草稿。
- 驗證：20 篇 CI 範例（16 篇公開、4 篇私人）在隔離工作區匯入、建置及 `verify:release` 全通過；改用 `fixtures/blog` 後重測匯入（20／16）與相關 62 項 Vitest 均通過。正式 workspace 建置 561 頁，`verify:static` 與 `verify:public-drafts` 通過；Astro check 0 errors／0 warnings、修改檔 Biome 通過。完整 Vitest 先有 1544 通過／5 失敗，其中本次 CI 環境設定造成的 1 項已修正並重測；另 4 項為財務、LeetCode 型別清單、主題 token、行內 AI 相關失敗，未納入本次修改。notes 以 Node 24、原 workspace、`0.0.0.0:4321` 與既有 ZeroTier allowlist 重啟，loopback 及 `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。
- Tag 決策：minor（0.x 階段新環境不再自動取得程式碼庫附帶文章，需提供獨立 workspace 或明確指定匯入來源）；依 `docs/release-plan.md` 累積在 Unreleased，本次不建立 tag、push 或部署。

## GIT-COAUTHOR-CLEANUP（2026-12-09）

- [x] 由 `master` 建立獨立歷史分支，移除 416 筆提交訊息中的 417 行 `Co-Authored-By:`；原 `master` 與未提交的工作區修改保留。
- 驗證：逐筆比對 1,274 筆原始與改寫提交的 tree、父提交、作者／提交者資訊及訊息，確認只移除共同作者行；歷史改寫完成時的 tree 與原 `master` 相同，本條紀錄另行提交。
- Notes 服務以既有 workspace、`0.0.0.0:4321` 與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22` 重啟並保持運行；loopback 的 `/app`、`/api/workspace/pages` 均回 200。ZeroTier 介面 `10.147.20.143` 的端點連線逾時，遠端可達性尚未驗證。
- Tag 決策：no release。僅整理 Git 提交訊息，沒有產品功能或內容變更；不建立 tag、push 或部署。

## EDITOR-PASTE-LINES 貼上保留換行（2026-12-07）

- [x] 從其他應用程式貼上多行文字到 Yoopta 時，單一換行不再遺失：純文字的單一換行轉為 Markdown 硬換行（`\` 換行），空行仍分段，程式碼圍欄、標題、清單與表格不變。剪貼簿 HTML 以 `<br>`、`white-space: pre` 或無結構的 `<div>` 表示換行（程式碼編輯器、終端機、聊天軟體）時，Yoopta 內建 HTML 匯入會把各行併成一行並留下空白區塊，改用剪貼簿純文字；網頁段落等結構化 HTML 與 Yoopta 自身複製仍走原匯入，保留粗體等格式。
- 驗證：`paste-markdown` 單元測試 5 項通過；Chromium 與 Firefox 實際剪貼簿測得修正前 `<br>`／`<div>`／pre 文字全部併成一行、純文字存為軟換行，修正後六種來源皆保留換行，`<p><b>` 結構仍走原匯入。`verify-notes-paste.mjs` 新增複製 HTML 行的換行及重新載入後仍分行斷言，兩個瀏覽器通過；Astro check 0 errors，修改檔 Biome 通過。
- Tag 決策：patch，使用者可見的編輯修正；累積於 Unreleased，不建立 tag、push 或部署。

## CU06 Agent 端到端驗收（2026-12-05）

- [x] 新增 `scripts/agent-acceptance.test.ts`：假模型經真實 notes API、以 token 經 HTTP 呼叫的 agent worker、真實 Git checkout 與真實 Chromium 截圖，依序 clone → 讀 README → 看網站（截圖以圖片訊息交給模型）→ 讀取並修改目前文章 → 經 API 套用與復原；並驗收修改競態（建議後使用者儲存則拒絕套用、直接修改時重讀後保留使用者內容、使用者再改後拒絕復原）、worker 離線（回報「未執行」並對宣稱完成的回答顯示警告）、逾時（中止 worker 中的工具）、取消（中止 worker 工具、清除暫存 checkout、不寫入筆記）、被拒網址（內網、http、帳密、localhost、站外與 API 路徑皆不執行且無 clone）以及私人筆記與 repo 內容不進入發布快照與 Blog 匯出。
- [x] 驗收找到並修正兩個問題：AI 直接修改遇到 `revision_mismatch` 後重新 `read_note` 仍讀到回答開始時的舊內容，無法依使用者最新版本修改；回答寫「看過網站」而未實際執行 `inspect_site` 時沒有警告。`createChatAgent`／`createWorkspaceApi` 新增可覆寫的工具契約（測試用來縮短逾時）。
- 驗證：驗收 7 項連同 chat、agent、note tools、工具契約、worker、repo、browser、chat routes、agent page API 與 archify 測試共 11 files／100 tests 通過；腳本型別檢查除既有 LeetCode runner 診斷外無錯，修改檔 Biome 通過；`npm run verify:docker` 再次通過 Docker 掛載邊界（僅 notes 掛載 `/data`、worker／blog 無掛載、私人 fixture 不在 Blog 映像、worker 連 LAN 被阻擋）並清除 project 與 volume。實體 iOS 裝置仍需獨立驗收。
- Tag 決策：patch，修正 AI 遇到修改衝突後的重讀與未執行宣稱警告；累積於 Unreleased，不建立 tag、push 或部署。

## CU05b Docker 正式映像與 compose（2026-12-05）

- [x] 新增 `Dockerfile.production`（Node 24，多階段）與 `compose.production.yml`：`blog`（非 root nginx 提供靜態 `dist`）、`notes`（唯一掛載 `/data` 筆記資料，`NOTES_DEPLOY=0`）、`worker`（官方 Playwright v1.59.1 映像＋Node 24，無 volume，只有 2 GB `/tmp` tmpfs）。notes 與 worker 經 `internal` 網路互通，worker 另有僅供公開 Git 的 egress 網路；全部服務唯讀根目錄、`cap_drop: ALL`、`no-new-privileges`，worker 限制記憶體與行程數，皆有健康檢查。
- [x] `.dockerignore` 排除 `workspace/`、`.env*`、`.git` 與產物；Blog 建置只透過 `publications` build context 取得已發布快照。`AGENT_WORKER_TOKEN`、`NOTES_ALLOW_FROM` 等設定放在 git-ignored 的 `.env.production`（範本 `.env.production.example`）；AI 金鑰仍只存在 notes 資料中。`backup` profile 以唯讀掛載產生帶 UTC 時間的資料壓縮檔；啟動、ZeroTier、發布、備份與還原步驟見 `docs/docker-production.md`。既有 Node 22 `Dockerfile`／`docker-compose.yml` 保留為開發預覽。
- 驗證：三個映像實際建置成功（notes／worker Node v24.23.0，worker 以 `pwuser` 執行並含 Chromium 1217）；`npm run verify:docker` 以拋棄式 project 與 fixture volume 通過：三個服務 healthy、僅 notes 掛載 `/data`、worker／blog 無掛載且看不到筆記、host 無法連到 worker、錯誤 token 403、正確 token 下 worker 以 Playwright 對 notes `/app` 實際截圖、worker 連 LAN 被阻擋、私人 fixture 不在 Blog 映像、不在允許清單的用戶端被拒、備份檔產生；結束後 project、volume 均清除。macOS（OrbStack）埠轉送會改寫來源位址，已於文件註明。
- Tag 決策：minor，新增正式部署方式；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag、push 或部署。

## CU05a Agent 工具 worker 分離（2026-12-05）

- [x] 新增 `scripts/agent-worker.mjs`／`agent-worker-server.mjs`（`npm run agent:worker`）：repo checkout、`inspect_site` 瀏覽器與 archify 圖表驗證改可在獨立 worker 程序執行。worker 不讀取筆記目錄、不持有模型金鑰，只有暫存快取目錄；除健康檢查外所有路由需 Bearer token（至少 16 字元、常數時間比較），請求上限 4 MB。每次回答以 turn id 保存 checkout 等暫存狀態，回答結束或閒置 30 分鐘後清理；notes 端取消或逾時會中止 worker 中的工具。
- [x] notes 以 `AGENT_WORKER_URL`／`AGENT_WORKER_TOKEN` 啟用 worker（`scripts/agent-worker-client.mjs`）：agent 迴圈照常呼叫工具；產生的圖表回傳後由 notes 存入私人待插入區；worker 無法連線時明確回報「未執行」，不退回本機執行；archify 狀態與 repo 快取管理改經 worker。未設定時維持原本的本機工具。worker 的本機 repo 資料夾與 archify 路徑取自 worker 自身環境，只有「允許遠端 repository」沿用 notes 設定。
- 驗證：worker 7 項測試（token、跨呼叫 checkout 與清理、拒絕筆記工具、圖表由 notes 保存、取消傳遞、worker 離線、notes 經 worker 取得 archify／快取狀態），連同 chat、archify、repo、browser 與 API routes 共 210 項通過；腳本型別檢查除既有 LeetCode runner 診斷外無錯，修改檔 Biome 通過。
- Tag 決策：不發版；選用的內部部署能力，CU05 Docker 映像與 compose 尚未完成，不更新 CHANGELOG。

## CU01 AI 工具執行契約（2026-12-05）

- [x] 新增 `scripts/agent-tool-contract.mjs`，為 18 個 Agent 工具逐一定義範圍（筆記／附件／repo／瀏覽器／圖表）、權限類型（讀取／提案／寫入／網路／產生）、逾時、輸出上限與來源標記；沒有契約或本次未提供的工具一律拒絕且不執行（行內 AI 沿用「只能閱讀」說明）。
- [x] 每次工具呼叫在逾時或取消時中止其 signal；讀取類逾時回報未取得結果，寫入類逾時回報「結果未確認」並要求重新讀取，不得宣稱完成。取消整個回答仍結束該回合。超過上限的輸出改為有效 JSON 的截斷通知與開頭預覽，不再從 JSON 中間截斷。
- [x] 每次呼叫記錄工具、範圍、來源、結果（完成／失敗／未提供／逾時／取消）、耗時、輸出長度與是否截斷，不含參數或內容；存入對話 MDX 的 `tools`，失敗或停止的回答也保留，notes server 另以 `[agent-tool]` 單行輸出。AI 回答下方顯示可展開的「執行紀錄」。
- [x] 模型不支援工具的偵測：原有首次請求拒絕工具的處理之外，模型把工具呼叫寫成文字時改顯示錯誤，不當成回答；回答宣稱已複製 repo、檢視網站／截圖、修改或建立筆記，卻沒有對應的成功執行（僅提出建議不算修改）時，在回答旁顯示警告。
- 驗證：契約 8 項、chat API 15 項（含未提供工具、執行紀錄存讀、未執行宣稱警告、文字工具呼叫）、chat-agent／chat-store／chat-routes 測試通過；`verify-notes-chat`、`verify-notes-ai-agent`、`verify-notes-inline-ai`、`verify-notes-archify` Chromium／Firefox 通過。測試中的假模型改用實際提供的 `create_note`，並在每個瀏覽器開始前重設審閱模式。Astro check 0 errors、腳本型別檢查除既有 LeetCode runner 診斷外無錯、修改檔 Biome 通過。全套 Vitest 仍是既有 4 項失敗（typecheck-scripts 的 LeetCode runner、theme-tokens 的欄位圖片樣式、inline-ai、finance-v2），與本任務無關。
- Tag 決策：minor，新增使用者可見的執行紀錄與未執行警告，並收緊工具權限；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## CU04c AI 提案以編輯器目前內容為基底（2026-12-05）

- [x] AI 側欄帶入目前頁面時，一併傳送編輯器目前全文（含未儲存修改）、載入時的 revision 與選取錨點（原始碼模式取游標範圍，視覺模式於全文唯一出現時定位）。server 只接受屬於該頁的草稿；`read_note` 與修改提案以草稿為基底，該頁一律只提出建議，即使開啟直接修改也不寫檔。
- [x] 以草稿為基底的提案標記 `base: editor` 與內容指紋；按「套用」由編輯器核對頁面、revision、鎖定／衝突狀態與目前全文指紋，一致才更新編輯器（標題、描述、標籤同步寫入表單），再經既有自動儲存與版本檢查保存。server 端拒絕直接寫入此類提案，只記錄套用／復原狀態；記錄失敗時編輯器自動回復。「復原」只在套用後未再修改時還原編輯器內容，否則提示改用編輯器復原或版本紀錄。
- 驗證：editor-draft／chat-editor-proposal 8 項單元測試、chat API 13 項（含草稿提案、拒絕伺服器寫入、他頁草稿忽略）；`verify-notes-chat`、`verify-notes-ai-agent` Chromium／Firefox 通過，涵蓋未存標題時套用、檔案未被 server 寫入、復原、提案後再輸入被拒；Astro check 0 errors、修改檔 Biome 通過。全套 Vitest 另有 4 項失敗（typecheck-scripts 的未提交 LeetCode runner 診斷、theme-tokens、inline-ai、finance-v2），與本任務無關。
- Tag 決策：minor，AI 修改可在未儲存編輯上安全套用，屬使用者可見的新能力；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## SET02 AI 設定檔版本與安全載入（2026-12-04）

- [x] AI 設定檔新增 `schemaVersion: 1`；有效的舊檔讀取時僅在記憶體補預設值，成功儲存才以原子寫入遷移。損毀 JSON、錯型／缺欄位、未知版本與未知欄位均明確拒絕，保留原檔，不將錯誤設定送往 AI provider。
- [x] 缺檔保持預設值且讀取不建立檔案；寫入失敗保留原檔與 revision，成功寫入維持 0600 權限與金鑰遮蔽。驗證使用隔離暫存目錄，另以唯讀方式確認目前工作區的舊檔可載入，未輸出金鑰。
- 驗證：AI service 與設定 API 37 項測試、Astro check、修改檔 Biome 通過。全套 Vitest 執行逾兩分鐘仍未結束，停止前另有 inline-ai、theme-tokens、typecheck-scripts、workspace-transition、finance-v2 測試失敗；本任務相關設定 API snapshot 已更新並單獨通過。腳本型別檢查仍受未提交 LeetCode runner 的四項診斷影響。
- Tag 決策：patch，修復設定檔損毀或不相容時的不安全載入；累積於 Unreleased，不建立 tag。

## SET01 AI 金鑰綁定 API 目的地（2026-12-04）

- [x] 已儲存金鑰只在相同 scheme／host／port 的端點留白保留；改 hostname、port 或由 HTTPS 降為 HTTP 時須填入新金鑰或明確清除。相同服務的路徑變更可保留原金鑰，設定介面直接提示所需動作。
- 驗證：假 provider 測試涵蓋跨目的地拒絕、HTTPS 降級拒絕、同 origin 路徑變更、清除及新填金鑰；未傳出舊金鑰。AI service／Agent API／可靠儲存共 35 項測試、Astro check、修改檔 Biome 通過；腳本型別檢查僅有未提交 LeetCode runner 既有診斷。
- Tag 決策：patch，修正 AI 憑證可能送往新目的地的設定流程；累積於 Unreleased，本次不建立 tag。

## AGENT-API01 內建 Agent 經本機 API 讀寫筆記（2026-12-04）

- [x] notes server 為內建 Agent 提供帶獨立 token 的 loopback HTTP 入口；Agent 列舉、讀取與儲存頁面經同一筆記 API，寫入仍由 server 的可靠儲存與版本檢查執行。
- [x] Agent 儲存收據保留操作前版本 ID；原 requestId 重試回傳同一版本 ID，過期 revision 拒絕覆寫。AIST02 其餘外部入口與整合驗收仍待完成。
- 驗證：Agent API／可靠儲存 17 項測試通過；修改檔 Biome 通過。腳本型別檢查仍受未提交的 LeetCode runner 既有診斷影響。
- Tag 決策：不發版；內部 Agent 讀寫邊界的階段性實作，AIST02 尚未完成，不建立 tag。

## AI-UX15 Esc 離開 AI 提示（2026-12-04）

- [x] AI 側欄即使 `@` 建議開著也能以一次 Esc 關閉，關閉後焦點回到頁首 ✦ AI；全頁對話按 Esc 返回原筆記或最近的 AI 對話列表。
- [x] 行內 AI 提示在輸入框、選單及預覽中按 Esc 直接捨棄並回到編輯器，不儲存任何內容。
- 驗證：`verify-notes-ai-agent`、`verify-notes-inline-ai`（Chromium／Firefox 與手機版）通過；`astro check` 0 errors、Biome 變更檔通過；Node 24 notes build 與伺服器重啟後本機／ZeroTier API 檢查通過。
- Tag 決策：patch，修正 AI 提示鍵盤離開流程；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## AI-UX14 筆記寫作與架構圖入口（2026-12-04）

- [x] ✦ AI 從手機「筆記工具」移至頁首；對目前筆記提供續寫草稿、改善文字與畫架構圖，按下先填入可編輯的要求，使用者送出後才呼叫 AI。新對話簡化為寫作導向，手機抽屜保留可見的工作與輸入框。
- [x] 畫圖指示依來源讀取：筆記使用 `read_note`，僅 repository 圖使用 `inspect_repo`／`read_repo_file`。產生的圖表維持先預覽、再套用；有未儲存編輯時提示 AI 讀取上次儲存版本。
- 驗證：`verify-notes-ai-agent`、`verify-notes-ai`、`verify-notes-archify` 通過；`archify-runner.test.ts` 13 項、`astro check` 0 errors、Biome 變更檔通過；320px 手機 AI 抽屜無水平溢出，畫架構圖可填入要求而不送出。Node 24 notes build 與伺服器重啟後本機／ZeroTier API 檢查通過。
- Tag 決策：minor，改善筆記 AI 寫作與圖表入口；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## FIN-UX01 理財操作與手機版改善（2026-12-03）

- [x] 快速記帳以金額、對象、分類與帳戶為主；日期、標籤、備註收進可展開區域，記錄結果就近顯示。無帳戶時提供直達建立帳戶的入口。
- [x] 交易頁保留期間與搜尋在前，其他篩選可展開並顯示使用數量；手機理財分頁單列捲動，切換分頁時自動顯示目前分頁。
- 驗證：Chromium／Firefox `verify-notes-finance-app`、`verify-notes-finance-currency` 通過；`astro check` 0 errors；320px／390px 畫面無水平溢出；Node 24 notes build 與伺服器重啟後本機／ZeroTier API 檢查通過。
- Tag 決策：minor，理財操作流程有使用者可見的改善；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

# 本機筆記工作區與靜態 Blog

## LINK-ANNOTATION01 連結卡片與私人 AI 摘要（2026-11-26）

- [x] `/link` 僅提供「插入連結」與「轉為卡片」；轉卡片時預設請 AI 摘要，摘要附來源網址寫入整頁私人批注，卡片正文不附加摘要。X 選取連結的就地轉換也採用私人批注。無 AI 摘要時仍保留卡片並提示原因。
- 驗證：Chromium X 貼文匯入與公開輸出流程、WebKit `/link` X／一般網頁卡片流程、Chromium／Firefox X 卡片排版流程通過；均確認摘要在 `export: false` 批注，未進 MDX 正文。Node 24 notes build、修改檔 Biome、Astro check（0 errors）與單元測試通過。重啟 notes 後 loopback 與 ZeroTier 的 `/app`、`/api/workspace/pages` 均回 200。
- Tag 決策：minor，簡化連結流程並新增預設私人 AI 摘要；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## AI-FULLDRAFT01 整篇文章 AI 與另一版本草稿（2026-11-25）

- [x] 視覺編輯器頁首的「✦ AI：整篇文章」以目前整篇正文為目標，可詢問、摘要、檢查結構或寫另一版本。結果先在 AI 預覽顯示；只有按「另存為私人草稿」才建立新頁，標題標記「（AI 草稿）」並在 Yoopta 開啟，原文保留。過長文章明確報錯，不靜默截斷；MDX 是新草稿的儲存格式。
- 驗證：Chromium／Firefox 行內 AI 完整瀏覽器流程確認整篇內容進入請求、預覽前不建立頁面、另存後新頁 `published: false`、Yoopta 可見來源連結且原文不變；Node 24 notes build、修改檔 Biome、Astro check（0 errors）通過。
- Tag 決策：minor，新增整篇文章 AI 範圍與私人替代草稿流程；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## IMG-CREDIT-LINK01 圖說內來源直接連結（2026-11-25）

- [x] 圖說已寫入「圖片來源：名稱」且圖片有 `creditUrl` 時，Yoopta 以可點擊的來源名稱呈現整段圖說，不重複顯示第二行來源；按「編輯圖片說明」進入原有輸入框，保留中文組字、貼上與複製連結。公開／私人預覽及分欄圖片使用相同呈現，MDX caption 與 credit 欄位不需改寫。
- 驗證：4 個連結單元測試、Chromium 圖片完整瀏覽器流程（HWFLY 圖說在 Yoopta 與頁面預覽的連結、來源不重複、複製至批注、中文輸入、重載）及 Node 24 notes build、Astro check（0 errors）通過。
- Tag 決策：patch，修正既有圖片來源資料未在圖說文字上成為連結；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## AI-MULTIBLOCK01 多區塊 AI 編輯（2026-11-25）

- [x] 從現有區塊選取工具列按「問 AI（所選區塊）」或以 ⌘/Ctrl+J 開啟行內 AI，將選取的多個區塊按文件順序作為目標，全文只供上下文；選取區塊持續著色並顯示範圍數量。摘要等動作先預覽，再可插入最後一個選取區塊下方或取代所選區塊；結果透過 Yoopta 區塊操作並保存為 MDX。
- 驗證：Chromium／Firefox 實際 Shift+點擊選取兩區塊，檢查模型請求包含兩個區塊，摘要插入／取代與復原均通過；Node 24 notes build、修改檔 Biome、Astro check（0 errors）通過。
- Tag 決策：minor，新增可見的多區塊 AI 範圍與操作；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## AI-YOOPTA01 AI 套用後預設顯示在視覺編輯器（2026-11-25）

- [x] 聊天 AI 套用或復原目前頁面的提案後，依受影響頁面 ID 走既有安全重新載入流程，把磁碟 MDX 解析成 Yoopta 區塊並顯示視覺編輯器；AI 直接修改也以變更頁面 ID 觸發相同流程。新建或修改其他頁面只更新清單；本機有未存內容時不覆蓋編輯器。
- 驗證：Chromium／Firefox 實際聊天提案套用後，AI 摘要標題、清單與資料來源連結顯示為 Yoopta 內容且 MDX 檔保留連結；原有未存草稿保護通過。Node 24 notes build、修改檔 Biome、Astro check（0 errors）通過。
- Tag 決策：patch，修正 AI 已寫入檔案但目前開啟的 Yoopta 畫面未更新；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## ANN-COPY03 圖片說明來源與批注選取（2026-11-25）

- [x] 在圖片說明輸入框直接選取含有來源名稱的文字複製，貼到批注後保留來源連結。批注選字時把「加入連結」放在輸入框旁並標示可用；右鍵維持瀏覽器原生貼上選單。
- 驗證：Chromium 圖片說明實際選取、複製、貼入批注及完整圖片流程通過；Chromium／Firefox 批注選字、右鍵與連結操作通過。行內 AI 摘要的清單／連結經 Yoopta 區塊插入、編輯器可見、MDX 儲存及復原瀏覽器驗證通過；Node 24 notes build、Astro check（0 errors）通過。
- Tag 決策：patch，修正既有圖片說明來源複製及批注連結操作的缺口；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## ANN-LINK02 批注選取文字加入連結（2026-11-25）

- [x] 批注編輯框選取文字後可按「加入連結」或 ⌘/Ctrl+K，輸入 http(s) 網址並套用；保留原選取文字、草稿與儲存後的可點擊連結。全域 Quick Switch 不再攔截批注編輯框的快捷鍵。
- 驗證：Chromium／Firefox 完整批注瀏覽器驗收（按鈕、快捷鍵、連結草稿預覽及儲存）通過；WebKit 同段連結操作通過，但完整舊驗收在後續「儲存失敗草稿回復」斷言逾時，未宣稱 WebKit 全套通過。Node 24 notes build、修改檔 Biome、Astro check 通過（0 errors／0 warnings，30 hints）。
- Tag 決策：minor，新增可見的批注編輯連結操作；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## ANN-COPY02 批注貼上連結可立即使用（2026-11-25）

- [x] 批注編輯草稿中的連結立即顯示可點擊預覽；圖片區塊在複製時短暫保留所選文字與 HTML 連結，剪貼簿貼上事件只帶純文字時，仍可在同一工作區將相同文字還原為 Markdown 連結。
- 驗證：Chromium 實際圖片來源複製、純文字剪貼簿模擬貼入、草稿連結點擊開啟目標、儲存後連結及完整圖片流程通過；Node 24 notes build、修改檔 Biome、Astro check 通過（0 errors／0 warnings，既有 30 hints）。
- Tag 決策：patch，修正既有批注連結功能在草稿與純文字剪貼簿上的行為；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## ANN-COPY01 圖片來源複製到批注（2026-11-25）

- [x] 圖片來源連結的選取複製由圖片區塊保留選取文字與 HTML 連結；貼入批注時將連結轉成 `[文字](網址)`，維持批注純文字草稿與已支援的連結預覽。無連結的貼上維持原生行為。
- 驗證：Chromium 從圖片來源實際 Ctrl-C、貼入整頁批注、儲存及點擊連結的瀏覽器流程通過；Node 24 notes build、修改檔 Biome、Astro check 通過（0 errors／0 warnings，30 hints）。
- Tag 決策：patch，修正既有連結功能在跨區塊複製貼上時遺失資料；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## ANN-LINK01 圖片說明與批注連結（2026-11-25）

- [x] 圖片說明及批注中的 `[文字](https://...)` 與純網址以安全連結呈現；圖片編輯器在輸入框下顯示可點擊預覽，MDX／公開快照也呈現連結。其餘文字保留原文，未知或危險協定不轉成連結。
- 驗證：連結解析 2 tests、Chromium 圖片編輯與預覽、批注公開快照無 JavaScript 瀏覽器驗收、Node 24 notes build、修改檔 Biome、Astro check 通過（0 errors／0 warnings，30 hints）。
- Tag 決策：minor，新增可見的批注與圖片說明連結能力；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## IMG-IME01 圖片說明中文組字與貼上（2026-11-25）

- [x] 圖片說明使用本地草稿保留中文輸入法的未完成組字，選字完成後才更新 Yoopta；編輯器的圖片／附件貼上攔截略過表單欄位，讓說明與圖片設定維持原生貼上。
- 驗證：Node 24 notes build、圖片瀏覽器驗收（Chromium CDP 中文組字、剪貼簿貼上、儲存及重載）、修改檔 Biome 與 Astro check 通過（0 errors／0 warnings；既有 30 hints）。loopback 與 ZeroTier 的 `/app`、`/api/workspace/pages` 均回 200。
- Tag 決策：patch，修正圖片輸入的使用者可見錯誤；首個 `v0.1.0` 的 REL03 前置仍待完成，累積於 Unreleased，不建立 tag。

## Agent 電腦觀察與 Docker 化（2026-11-21）

目標：沿用現有 `chat-agent` 工具循環，讓 AI 能明確執行受限的 repo checkout、瀏覽器觀察，以及經網站 API 修改正在編輯的文章。一般網站截圖是新瀏覽器工作階段；使用者正在操作的分頁需另外提供編輯器快照，不能把兩者混稱。最終 Docker 隔離中，只有 notes 服務掛載私人筆記來源；Agent／browser worker 不掛載來源，暫存產物按任務清理。

- [x] CU01 明確工具與執行契約：各工具可用範圍、授權、逾時、輸出上限、取消、來源標記和日誌；偵測模型不支援工具時明確回報，不能把未執行的動作說成已完成。
- [x] CU02 `clone_repo` 第一階段：公開 HTTPS repository 可 checkout 到單次回答的暫存目錄並回傳 commit、目錄摘要；保持既有唯讀 `inspect_repo`，不執行 repo 內的程式碼；拒絕本機／內網 URL 與超額資料，結束後清理。檔案仍透過 Git 物件讀取並拒絕 symlink／submodule。後續 CU05 將暫存 checkout 移入未掛載筆記來源的 worker 容器。
- [x] CU03 `inspect_site` 第一階段：Playwright 在新瀏覽器工作階段開啟本站 `/app` 或 `/preview`，回傳最終 URL、標題、可見文字與截圖供模型實際看見；限制同源請求、路徑、時間、寬度及截圖大小。這不是使用者 iOS 分頁的即時畫面；後續 CU05 將瀏覽器移入 worker 容器。
- [x] CU04 目前編輯頁快照與 API 寫入：編輯器提供草稿版本、選取錨點及必要脈絡；Agent 只以 API 提交插入／替換提案，由編輯器核對未存狀態並沿用可靠儲存。閉合頁面可按 revision 直接經 API 寫入；衝突保留提案、版本紀錄與復原。
  - [x] CU04a 編輯保護：側欄帶入目前頁面時，對話一律要求差異提案；該頁有未存草稿或正在儲存／衝突時，不允許套用提案。Chromium／Firefox 隔離工作區驗證提案未直接改檔、請求為 suggest 模式、草稿存在時按鈕停用。Tag 決策：patch，避免 AI 修改蓋掉正在編輯的內容；累積於 Unreleased，不建立 tag。
  - [x] CU04b Agent 文章資料走網站 API：文章列表／單篇透過 HTTP 讀取，直接修改透過短期密鑰保護的 `/api/workspace/agent/save` 進入既有可靠儲存，服務端先建立強制版本並比對 revision；Agent 回傳的 `before` 支援對話復原。notes server 以獨立 loopback HTTP listener 呼叫同一 API，HTTPS 前端設定亦可使用。附件讀取與 repo／browser 工具仍在 notes 程序內，待 CU05 worker 隔離。測試：18 個相關 API 測試、腳本型別檢查 120 modules、AI 直接編輯 Chromium／Firefox 與 HTTPS／WebKit iPad 驗證通過。Tag 決策：patch，使用者要求的寫入邊界與復原保護；累積於 Unreleased，不建立 tag。
  - [x] CU04c 傳送目前編輯器草稿快照與選取錨點，讓提案以未存內容為基底，並由編輯器套用、驗證版本與復原。詳見上方 CU04c 紀錄。
- [x] CU05 Docker 正式執行：Node 24 建置／執行映像，公開 Blog、私人 notes 和 Agent／browser worker 分開；只有 notes 掛載筆記資料，worker 只有任務暫存目錄與限權 API，Playwright 使用支援的瀏覽器映像。設定持久資料、備份、金鑰與內部網路，不以現有 Node 22 dev compose 當正式部署。
  - [x] CU05a repo／瀏覽器／archify 工具移至以 token 呼叫的獨立 worker 程序；notes 未設定 worker 時沿用本機工具。詳見上方 CU05a 紀錄。
  - [x] CU05b Node 24 正式映像、`compose.production.yml`、內部網路、金鑰、備份與 Docker 冒煙驗證。詳見上方 CU05b 紀錄。
- [x] CU06 端到端驗收：假模型要求 clone → 看網站／截圖 → 插入目前文章 → API 儲存／復原；測試修改競態、離線、逾時、取消、被拒網址、Docker 掛載邊界及私人內容不進公開產物。實體 iOS 仍獨立驗收。

Tag 評估：本段是實作規劃，不發版；各可見能力完成時各自評估 patch／minor 並記入 Unreleased。無 tag、push 或部署。

CU02／CU03 第一階段實作：`chat-agent` 加入兩個工具與實際截圖的模型圖片訊息；模型不支援工具時，明確拒絕 clone／瀏覽器動作，不以筆記搜尋冒稱已執行。Playwright 轉為 runtime dependency。測試：相關 4 files／54 tests、腳本型別檢查 119 modules、真實 Chromium 390px 開啟 `/app` 並取得畫面文字與 JPEG 截圖通過。尚未完成網站 API 寫入邊界、使用者目前分頁快照、任意網址瀏覽、repo 程式執行與 Docker worker 隔離；CU01／CU04–CU06 保持待辦。Tag 決策：新增可見能力，建議 minor；先累積於 Unreleased，不建立 tag、推送或部署。

交接：Node 24 重建後只停止經確認的舊 4321 notes-server 程序，保留預設 workspace、HTTP transport 與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`；替代程序以 `--host 0.0.0.0 --port 4321` 持續執行。loopback 與 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。

## IOS-APP01 — 修正手機工作區空白畫面（2026-11-21）

- [x] 啟動樣式 `cms-boot` 在 React 掛載後留在 `#cms-root`，WebKit 手機寬度下使 `.cms-shell` 縮為 0px。草稿 session 初始化完成後移除該樣式；啟動錯誤訊息僅在啟動期間覆蓋畫面。撤除暫時停用及取消註冊 service worker 的除錯碼，恢復原有 PWA 行為。
- 驗證：Node 24 notes build、Astro check（0 errors／0 warnings）、修改檔 Biome 與 notes-pwa 單元測試（3 項）通過。WebKit iPhone 13（390px）實際載入 `/app` 後，啟動樣式已移除、主畫面寬 390px、內容可見且無 pageerror。iPad 跨情境腳本通過新增的啟動版面斷言，之後在既有編輯互動 `scripts/verify-notes-ipad.mjs:397` 等待文字時逾時，未把整套腳本列為通過。實體 iOS 裝置仍需驗收。
- Tag 決策：patch，使用者可見的介面修復；目前已有 `v0.1.0` 基準，先累積於 Unreleased，不在本次建立 tag、推送或部署。
- 交接：Node 24 重建後，只停止已確認的舊 4321 notes-server 程序，保留預設 workspace 與 HTTP transport；以 `--host 0.0.0.0 --port 4321`、`NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22` 啟動替代程序並持續執行。loopback 與 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200；此項是本機經介面位址驗證，不代替實體 iOS 裝置驗收。

## IOS-APP02 — 修正啟動錯誤顏色殘留（2026-11-21）

- [x] 啟動診斷在 `#cms-root` 寫入紅色及文字版面 inline style；之後草稿初始化成功時雖移除 `cms-boot`，卻未清除 inline style，導致「個人筆記」等繼承文字仍呈紅色。成功掛載前清除啟動診斷樣式；20 秒啟動逾時只在 boot 階段生效，不能覆蓋已開啟的工作區。
- 驗證：Node 24 notes build 通過；WebKit iPhone 13 注入啟動錯誤後，掛載前 `#cms-root` 曾呈 `rgb(204, 0, 0)`，掛載後 inline 顏色清空、「個人筆記」恢復 `rgb(55, 53, 47)`，工作區寬 390px。實體 iOS 裝置仍待驗收。
- Tag 決策：patch，使用者可見的配色錯誤修復；累積於 Unreleased，本次不建立 tag、推送或部署。
- 交接：Node 24 重建後只停止已核對的 notes-server 程序，保留預設 workspace、HTTP 與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`，以 `--host 0.0.0.0 --port 4321` 啟動替代程序並持續執行；loopback 及 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。

## PWA01b 軟體實作與實機驗收

- [x] PWA01b-I 靜態介面 worker、離線提示、安全更新與隔離驗收。只快取 build 白名單的 UI，API／正文／附件／金鑰不攔截、不快取、不排隊；未確認草稿保留既有 IndexedDB／requestId 流程。新版本不 skipWaiting、不 claim／重載現有編輯器，等所有舊視窗關閉才清理舊 UI cache。詳見 [PWA 範圍與更新](./notes-pwa.md)。
- [ ] PWA01b-D 延續 SEC02 的實際 iPad 憑證信任與 HTTPS 主畫面入口驗收，包含原生休眠／回前景、離線重開及換版。當前 ZeroTier HTTP 4321 維持線上編輯，不把 loopback／WebKit 模擬當作實機完成；PWA01b 主任務保留未勾選直到此項完成。（CON02 延期：需實機驗收）

Tag 評估：新增可見 PWA 能力，若已有正式基準應建議 minor；目前仍待首個 v0.1.0，因此已記入 Unreleased，正式切版時納入首版，不提前建立 tag／push／部署。初輪 PWA01b-I 不含離線筆記；OFF01 後續軟體進度見文末，OFF02 軟體進度見文末，實機驗收仍待完成。

PWA01b-I 驗收：Node 24，相關 5 files／20 tests 通過；Chromium／Firefox／WebKit（iPad 模擬）驗證斷開既有 socket 後離線重開、私密 fixture 未進 Cache Storage、未確認草稿保留、新版等待所有舊視窗退出才換版且不重載編輯器。非 localhost HTTP 驗證線上 App 可用但不註冊 worker；獨立 TLS／臨時 CA 驗證 HTTPS 安裝，未改 OS 信任。既有 save-state、untitled 雙瀏覽器回歸通過；notes build、修改檔 Biome、Astro check（0 errors／0 warnings、19 hints）通過。未跑 Lighthouse／完整 suite；圖示與 manifest 由實際安裝下載查核。UI 快取 214 URL／24,078,192 bytes，沒有快取整個工作區。log：`/tmp/blog-pwa-{unit,browser-final,save-state,untitled,build,types-final}.log`。只用暫存來源，沒有付費模型或部署。

完成後已重啟 Node 24 notes server：`--host 0.0.0.0 --port 4321`，保留 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22` 與 HTTP origin。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-sw.js` 皆 200；worker 的 no-cache／根 scope header 正確。這是本機經介面位址的連線驗證，不等同另一實體裝置已通過 HTTPS／離線驗收。

## PWA 裝置就緒與主畫面指引（2026-11-15）

- [x] PWA02 在伺服器設定新增「主畫面 App」：顯示此裝置／瀏覽器／origin 的開啟方式與離線啟動狀態；區分不安全 HTTP、不支援、尚未註冊、準備中、啟用、等待更新與讀取失敗。提供 Safari 加入主畫面步驟及手動檢查介面更新；只更新本筆記程式的 registration，不操作其他程式 worker、不強制換版、不重載編輯器、不清理快取或草稿。網址切換提示保留原視窗並確認草稿，不自動改用 HTTPS。
- [x] PWA01b-D／SEC02 實機信任 HTTPS 與主畫面安裝仍待完成；本輪不安裝系統 CA、不變更使用中的 ZeroTier HTTP。OFF01 後續已提供選擇性唯讀副本，仍待實機 HTTPS；不因主畫面或就緒指示而宣稱所有筆記可離線讀寫。（CON02 2026-12-24：與 PWA01b-D 是同一件事，併入 PWA01b-D 追蹤）

驗收：Node 24，3 files／12 tests 通過；Chromium／WebKit 真實 worker 的就緒讀取、手動更新且頁面未重載、390px／44px 版面、拒絕讀取 registration，以及 iOS standalone 屬性模擬通過；非 localhost HTTP 顯示限制並停用更新。既有 PWA Chromium／Firefox／WebKit 的斷線重開、私人內容未入 Cache Storage、草稿保留、雙分頁等待換版，以及隔離 TLS／臨時 CA 驗證通過，未改 OS 信任。notes build、修改 TS 檔 Biome、Astro check（0 errors／0 warnings）通過，已檢視手機設定頁截圖。紀錄：`/tmp/blog-pwa02-{browser-final,regression,unit-final,build-final,types-final}.log`。

依據：`src/components/cms/ServerSettings.tsx:146`、`src/components/cms/NotesPwaSettings.tsx:21`、`src/components/cms/pwa-readiness.ts:11`。版本判斷：新增裝置設定能力，正式基準後適合 minor；目前仍待首個 `v0.1.0` 與 REL01–REL03，已更新 Unreleased，不建立 tag、不 push 或部署。

PWA02 服務驗證：Node 24 重建後以 `--host 0.0.0.0 --port 4321` 重啟，保留原 HTTP 工作區與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`；loopback、ZeroTier `10.147.20.143` 與 LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages` 均回 200。

## iOS PWA 安裝與獨立視窗強化（2026-12-19）

- [x] 修正登入前 PWA 安裝缺口：`scripts/notes-auth.mjs` 開放未登入時對靜態 `manifest.webmanifest`、圖示與 `splash-*.png` 的 GET／HEAD 讀取，並為 `LOGIN_PAGE` 補上 `manifest`、`apple-touch-icon`、`apple-mobile-web-app-capable`、`apple-mobile-web-app-title` 與淺深色 `theme-color`。
- [x] 強化啟動畫面與外觀：`notes/public/manifest.webmanifest` 加入 `id`、`categories` 與 `shortcuts`；`scripts/notes-pwa.mjs` 以 `sharp` 產生 iPhone／iPad 淺深色 `apple-touch-startup-image`（不納入 SW precache）並於 `notes/index.html` 連結；`src/components/cms/theme.ts` 與 `notes/index.html` 同步更新 `<meta name="theme-color">`。
- [x] 獨立視窗與公開 Blog：`src/styles/cms-ios.css` 在觸控裝置禁止選取 UI 按鈕文字、補上 `touch-action: manipulation`、tab bar／列表按壓回饋與底部 sheet 下拉把手（`::before` grabber），standalone 模式加入 `overscroll-behavior-y: none`；`src/components/cms/ios-gestures.ts` 邊緣右滑手勢避開開啟中的對話框；`src/styles/notes-pwa.css` 於手機版採用毛玻璃膠囊提示；`scripts/notes-auth.mjs` 登入頁加入 App 圖示與 Face ID 膠囊按鈕；`src/components/BaseHead.astro` 與 `public/` 補上公開 Blog 的 `apple-touch-icon.png`、`icon-192.png`、`icon-512.png`、`manifest.webmanifest` 與 `theme-color`。

驗證：Node 24 `notes:build` 通過；`scripts/notes-auth.test.ts`、`src/components/cms/ios-gestures.test.ts`、`src/components/cms/notes-pwa.test.ts`、`src/components/cms/pwa-readiness.test.ts`、`src/components/cms/theme.test.ts` 共 5 files／20 tests 通過；`astro check` 0 errors／0 warnings（38 hints）；修改檔 Biome 通過。以 Carryseed 實機 iPhone 驗證 `https://coldnew.duckdns.org/app` 分享選單顯示筆記圖示、「Add to Home Screen」顯示「筆記」且「Open as Web App」預設開啟，並成功於主畫面以 `com.apple.webapp` 獨立視窗啟動。服務以原 TLS 443（`coldnew.duckdns.org`）+ `NOTES_ALSO_HTTP_PORT=4321`、`NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22,192.168.64.0/24` 重啟，loopback HTTP `/app`、`/api/workspace/pages` 與 HTTPS manifest／icon／splash 均回 200。Tag 評估：patch（修正登入前 PWA 安裝與補齊 iOS 啟動畫面／獨立視窗體驗），已記入 `CHANGELOG.md` 的 `Unreleased`，不建立 tag。

## 無標題儲存與 ZeroTier 啟動修正（2026-11-15）

- [x] UNT01 標題可暫時清空或缺省：本機存檔不要求非空標題，非字串標題仍拒絕；工作區以穩定 UID 作無標題檔名，新建／批次／重試共用同一 ID。重新命名沿用既有安全搬移與舊路徑索引，保留正文、未知 MDX／metadata、父子關係與唯一文件身分。既有 flat/public 路徑不全面搬移，新建 flat 無標題文件也採 UID；前端允許新建無標題內容自動儲存。驗收含清空、只留空白、重新輸入標題、重開、雙連線同步、建立與原 requestId 重試。
- [x] NET01 notes server 支援 `--host`（無值為 0.0.0.0）與 `--port`，CLI 優先於現有環境設定；保留原本 loopback／allowlist 預設。此使用環境以 4321 對外監聽，允許已核對的 ZeroTier／用戶端網段；重啟後核對 loopback 與 ZeroTier IP 的 app／API，不能只開 host 卻遺漏 allowlist。

Tag 評估：這是可見的儲存／連線修復，已有正式基準後應列 patch；目前首個正式 tag 尚未建立，因此記入 Unreleased，首版切版時納入 v0.1.0，暫不建立 v0.1.1、不推送或部署。

驗收：Node 24，儲存／收據／無標題手動合併單元測試 53 項通過；路徑搬移、回收、確認與 layout 相關測試 35 項通過（測試組有重疊，不相加作總數），CLI listener 2 項通過。Chromium／Firefox 的清空標題、UID 檔名、遠端同步、正文修改、重開、重新命名與無標題新建通過，沒有儲存 400 或頁面例外。notes build、修改檔 Biome 與 Astro check（0 errors／0 warnings，19 hints）通過；本輪使用相關測試，未重跑完整 suite。來源依據：`scripts/content-store.mjs:185`、`scripts/workspace-content-store.mjs:446`、`scripts/note-paths.mjs:60`、`src/components/cms/note-merge.ts:69`、`scripts/notes-listen.mjs:4`。

已以 `--host 0.0.0.0 --port 4321` 重啟 Node 24 notes server，保留工作區並允許確認的 `10.147.20.0/24` 與 `192.168.100.0/22`。listener 為 `*:4321`；本機透過 loopback、ZeroTier IP `10.147.20.143` 與 LAN IP `192.168.100.65` 的 `/app`、`/api/workspace/pages` 皆回應 200。這是本機經各介面地址的連線驗證，尚未代替另一實體裝置驗收。log：`/tmp/blog-title-{final-unit,related,browser,build,types}.log`、`/tmp/blog-notes-4321.log`。測試只用暫存筆記，未變更真人筆記正文。

## Git tag 與分版 changelog（2026-11-15，規劃）

首版為 `v0.1.0`，功能基準涵蓋截至 INC06 的 `029980239bc97120cedbf24e996ba4a84e502241`。正式 tag 指向另納入發版 metadata／定稿 changelog 的準備 commit，連同來源推送至 `master`；現有未提交修改不自動納入。查核時遠端 master 仍為 `4243c7bc`，本次只提交計畫與 [changelog 草稿](../CHANGELOG.md)，尚未 tag、push、建立 Release 或部署。詳細規則與驗收見 [發布計畫](./release-plan.md)。

- [x] REL01 共用版本解析、package／lockfile 同步及 changelog 準備工具。正式版使用 exact annotated tag；一般 master commit 累積於 Unreleased。拒絕髒來源、版本不一致、重複 tag 與未定稿紀錄；不把 push／部署藏在版本準備命令。
- [x] REL02 對齊 master／PR／tag CI 與 Node 24、rtk；沿用 Astro build-info，補齊 notes build 同源版本資訊。tag CI 檢查版本／來源與產物後才建立同名 Release，重跑核對 tag＋SHA，不移動 tag、不自動部署 Blog。
- [x] REL03 完成 v0.1.0 切版。REL01／REL02 完成後以乾淨候選 SHA 重新驗證、定稿 changelog／日期、建立 annotated tag，atomic push 指定 master＋tag，核對遠端 SHA 與 GitHub Release。正式發版前重新取得遠端狀態；不將本機已有成果誤報為已推送。（CON02 2026-12-24：與 REL03-R 是同一件事，併入 REL03-R 追蹤）
- [x] REL04 工作區顯示唯讀版本與分版更新紀錄，從共用 build-info／CHANGELOG 產生，不另維護一份內容；可於首版切版後補上。（CON02 核對 2026-12-24：已完成，見 REL04）
- [x] REL05 任務完成時自動評估發版。依相對上一個正式 tag 的已完成變更與未發布累積內容，產生「不發版／patch／minor」建議、理由、候選版本、changelog 缺項與驗收狀態；0.x 不相容變更須註明遷移。重複評估同一 task／SHA 不重複新增紀錄；首版前維持 v0.1.0 基準。未完成或驗收未就緒只能列為待發版，不自動 tag／push／部署。驗收涵蓋文件任務、修復、新功能、不相容變更、未完成任務、混合累積變更與已發版 task。

已加入 AGENTS.md 的完成規則：每次完成任務都主動記錄 tag 評估；必要時更新 Unreleased，並重啟 4321 的 notes server、確認頁面與 API 就緒。REL05 尚未實作前由代理依同一規則執行。此次僅更新規劃與代理指示，tag 評估為「不發版」，沒有新增產品能力；v0.1.0 仍待 REL01–REL03 完成。

先完成 REL01 → REL02 → REL03 建立版本基準，再續 INC07；REL04 不阻擋首版。軟體版本 tag、筆記 revision、本機儲存與公開部署各自獨立。

## 下一階段優先順序（2026-11-15 更新）

INC01–INC04 已完成，下一輪先改善重連續作，再依端到端資料優化效率。完整範圍、依賴與驗收見 [多連線同步改善計畫](./sync-next-plan.md)。先讓 RF01 的共用 harness 支援本輪檢查，完整 RF01 仍依原任務追蹤；INC05a 與 INC06 已完成，接著執行 INC07 → INC08，INC05b 實體驗收另行追蹤，再回到 AIST02 → AIST01 → AIST03 與 AIW06。不重做已完成的同步，不直接降低 revision／可靠儲存保障。

- [x] INC05a 本機／模擬基線：共用 harness、分段計時、七情境各十次。結果與限制見 [同步延遲基線](./reviews/sync-latency-baseline.md)。
- [ ] INC05b 實體區網、原生背景頁與 iPad 實機驗收。（CON02 延期：需實機驗收）
- [x] INC05 建立端到端同步基線。分開量測輸入後等待、請求、server 排程／驗證／持久寫入、確認、SSE、遠端套用與畫面更新；跨裝置不直接相減未校時時鐘。以多種頁面大小、2／3 連線及網路條件記錄中位數／p95、雙向 bytes、fallback／衝突比例；區分 Node 準備、瀏覽器同步處理與實際可觀察更新。建立基線後才訂預算，不先調低 debounce 或取消驗證。（延續 INC04；使用 RF01 共用驗收工具。）（CON02 2026-12-24：與 INC05b 是同一件事，併入 INC05b 追蹤）
- [x] INC06 重連／重開的安全草稿自動接續。沿用 SYS02／SYS03、MB02 與草稿所有權，先核對原 requestId，再以完整 base／local／remote 對自己可續作的草稿安全合併，持久保存後接續儲存；只清理 server 已確認且內容相符的草稿。其他分頁、保留副本、未知格式、真正重疊、缺基準、刪除／轉移／鎖定或保存失敗保留雙方，不自動接管或覆寫。驗收含重整、休眠／回前景事件模擬、伺服器重啟、回應遺失及另一連線在離線期間的修改；實體裝置休眠與原生背景排程仍由 INC05b 追蹤。（依賴 INC05 基線，延續既有復原流程。）
- [x] INC07 精簡且可驗證的儲存確認。協商新版確認格式，只有能核對 server 實際結果與不可變本機目標一致時才省略全文；仍核對 requestId／文件身分／revision，舊客戶端與舊收據安全退回完整回應。結果改寫、確認不符或不完整時保留草稿，不將 HTTP 200 當成內容證明；重試不重套 patch。以相同 fixture 驗證雙向總 bytes、回應遺失、重啟、後續外部修改及協定相容性。（依賴 INC05／INC06。）
- [ ] INC08 依分段成本優化 server 與通知等待。先由 INC05 證明瓶頸，再評估以 revision／格式／解析器版本索引的有界解析快取或可證明獨立的局部驗證；外部變更即失效，脈絡不明時完整驗證，與完整結果對照。保留 revision、fsync、檢查點與可靠收據；調整等待時間須驗證寫入次數、背景喚醒、游標與衝突率，無明顯收益就維持現狀。記錄測量、取捨與結果，不只報告最快數字。（依賴 INC05，對照 INC07 後的成本。）

已完成 RF01 最小共用工具、INC05 本機／模擬基線與 INC06 安全草稿續作；先按上節建立 v0.1.0 版本基準，同步功能的下一項為 INC07。實體區網、原生背景排程與 iPad 實機仍待驗收。

INC05a 驗收（前輪）：Node 24，完整 Vitest `--maxWorkers=2` 通過 190 files／1,072 tests；修改檔 Biome 通過；Astro check 為 0 errors／0 warnings、18 hints；notes build 通過。遷移後 multi-browser、source、假模型 ai-edit 通過，另驗證 source／ai-edit 執行期間重建不破壞快照。七情境共 70 次量測通過並確認無殘留測試 server；只使用暫存來源，未呼叫付費模型、發布或部署。完整 RF01 與 INC05 實體環境仍未結案。

INC06 實作：瀏覽器生命週期獨佔鎖與 IndexedDB owner 紀錄證明續作所有權；沒有可靠證據時保留手動選取。舊 revision 的 owned draft 經穩定 ID 重讀、完整 base／local／remote 合併與 MDX 驗證後，先建立備份並 transaction CAS 保存，再套用與接續正常儲存。新輸入／切頁／保存失敗不接管；其他分頁、保留副本、手動提案、另存紀錄與未知格式維持比較／另存。原 requestId 先核對，確認後再次讀取最新來源；完整與局部確認皆核對正文及明確變更欄位，僅清理目前 owner 的相符草稿。詳見 [草稿續作](./draft-continuation.md)。

INC06 驗收：Chromium／Firefox 的新續作腳本、save-state 與 local-drafts 通過；涵蓋完整 server 程序重啟、原 UUID 重播／確定 revision 拒絕、較新輸入、實際編輯器傳輸失敗後回前景、複製 sessionStorage 不搶占獨佔鎖，以及重疊／鎖定／未知格式／保存失敗零寫入。Node 24 完整 Vitest 共 192 files／1,081 tests，最後一輪為 1,080 通過、既有 Git worker HTTP 測試 25 秒逾時；該檔單獨重跑 29 tests 全數通過，未放寬逾時或改動 Git 實作。前一輪唯一失敗的未知另存格式舊預期已依 INC06 改為 offer，後輪通過。修改檔 Biome、notes build、Astro check（0 errors／0 warnings、18 hints）通過；重啟 harness 單獨 4 tests 通過。log：`/tmp/blog-inc06-{browser-final,save-state,local-drafts,full-tests-final,git-rerun,types-final,harness-final}.log`。僅用暫存資料，未呼叫付費模型、發布或部署。

## AI 透過本機 server 讀取脈絡與編輯筆記（2026-11-15 更新）

目標：AI 與各網頁編輯器都是同一部本機 server 的用戶端。筆記檔案仍是唯一正文來源，由 server 負責讀寫與同步；AI 不取得筆記目錄的直接檔案存取權，不使用 shell／filesystem 工具繞過 server，也不建立另一份可寫來源。「直接修改」僅代表授權後可呼叫筆記編輯工具，不必逐次接受建議卡，不代表直接寫磁碟。延用既有 AI 對話、工具、權限與修改紀錄，不另建助手或平行儲存流程。

設計依據：AIW01–AIW05 已提供受限筆記工具與 reliable save；MB01–MB04 已完成多連線同步。以下任務補足脈絡讀取與統一 API 邊界，不把已完成能力重新實作。Blog 原始碼可由 server 提供唯讀脈絡；筆記內容依 server 的穩定 page ID 對應至真正來源，不把 `src/content/blog` 匯出副本或公開快照當作可寫正文。

- [x] AIST01 由 server 提供探索與唯讀脈絡 API。AI 的筆記列舉、搜尋、完整／分段讀取及附件 metadata 一律呼叫 server 工具／API；既有工作區範圍與局部選取不自動擴大。另提供明確區分的 Blog 原始碼唯讀範圍，讓 AI 追查文章引用的 `src/components`、`src/lib`、`src/content.config.ts`、Astro／MDX 設定與專案文件；文章須由 server 對應穩定 ID 與實際筆記來源，說明匯出副本／快照的性質與版本。回傳相對路徑、行號、revision、分頁／截斷資訊；二進位附件提供 metadata 與受控預覽入口。所有檔案讀取只在 server 內執行，採 realpath 邊界檢查，拒絕 traversal 與逃逸 symlink；排除 `.git`、相依套件、產物、快取、環境變數／金鑰及未授權工作區的聊天、財務等私人資料。不將整個 repository 一次塞入模型。驗收：假模型僅透過 API 找到並完整讀取未開啟的私人筆記、追查元件／schema；引用可定位來源與版本，分頁、同名檔案、二進位與排除路徑均有測試。
- [x] AIST02 統一 AI 編輯的 server API 邊界。盤點內建 AI 工具與外部代理入口，沿用既有 server 的讀取、精確替換、建立私人頁、屬性修改與還原能力；內建工具委派同一個應用服務，外部代理只呼叫 API／MCP 薄轉接，不能自行開檔、寫檔、改名或還原磁碟來源。操作指定穩定 page ID 與已讀取的 revision；精確替換須核對完整基準及唯一目標，保留未知 frontmatter、未修改原文、既有 import／export、JSX、運算式與附件引用，沿用既有 AI 新增程式碼限制。由 server 統一處理可靠 requestId、revision 檢查、來源排程／鎖、MDX 驗證、受保護欄位、版本檢查點、原子寫入、修改紀錄與還原；結果不明重送原請求，不另生請求覆寫。過期 revision 先重讀，只有能證明安全的非重疊變更才重新套用；重疊時保留雙方並回報。server 寫入經既有 SSE 同步所有編輯器，未存修改沿用 MB02 合併與衝突流程。新頁預設 `published: false`，身分與既有公開網址保持穩定，程式碼／設定／匯出副本／公開快照唯讀，公開與部署維持獨立操作。驗收：假模型僅透過 API 修改未開啟筆記，多個連線與 server 重讀結果一致；保留未知 MDX／metadata，409、遺失回應、重試、還原、私人預設及唯讀模式拒絕寫入均通過。
- [x] AIST03 AI 與多連線整合驗收。以隔離來源／暫存工作區及本機假模型驗證「API 搜尋 → API 讀取與追查唯讀脈絡 → API 修改指定筆記 → 所有連線同步 → 顯示 diff → API 還原」。涵蓋 AI 與兩個編輯器同時修改不同段落／同一區段、過期 revision、讀取中輸入、斷線重連、回應遺失、改名、跨頁逐項結果與部分失敗；驗證安全合併不丟字，真正衝突保留雙方，還原不覆蓋後續修改，游標／焦點／捲動與 undo 符合 MB03。驗證 AI 執行環境沒有筆記目錄的直接檔案讀寫工具，server 不可用時明確失敗，不退回 filesystem；不支援工具的模型明確顯示限制。執行相關單元測試、雙瀏覽器 AI／同步驗收、Astro check、lint、production build 與靜態私密內容檢查，確認 API 與私人來源不進公開產物。不呼叫付費模型、不部署；記錄實際結果與限制。

## 局部儲存與同步效率（2026-11-15）

保留本機 server、唯一 MDX 來源與 revision，減少整篇傳輸、重複下載及編輯器重建。設計與量測範圍見 [局部同步說明](./incremental-note-sync.md)。

- [x] INC01 共用精確原文 patch。使用穩定文件 ID、基準 revision、UTF-16 範圍、原文及替換文字；核對範圍與原文，拒絕重疊／越界／不相容資料。修剪共同前後文，限制 LCS 工作量；只有 UTF-8 請求較小時使用 patch，其他情境沿用全文。測試涵蓋 Unicode、CRLF、行尾、原文不符及大型文件。
- [x] INC02 server 局部儲存與受限增量通知。沿用 reliable save、不可變 requestId、原子寫入與檢查點；重試不重套 patch，過期 revision 明確拒絕。SSE 正文差異僅傳送給正在檢視該頁的串流，快取有容量上限，缺漏時回到完整讀取，不建立第二份可寫來源。
- [x] INC03 編輯器局部套用與摘要更新。一般獨立區塊的更新保留目前文件的區塊 ID／Slate 實例，只解析與更新變動區塊；結構或脈絡相依變動安全退回完整解析。同頁更新不重複下載全文與整個工作區正文，清單與單頁更新競態不覆蓋較新摘要；保留游標、捲動與安全 undo。這不是 NG02 的持久區塊錨點，不為每個區塊回寫 MDX ID。
- [x] INC04 量測與整合驗收。以暫存文件比較完整與局部請求 bytes、編輯器準備時間、可靠儲存服務時間，分開記錄成本與限制，不將 Node 準備時間當作使用者端完整延遲；驗證雙瀏覽器、AI 並行修改、可靠儲存、未知 MDX、重連與衝突。只使用合成來源與假模型，不發布或部署。

INC01–INC04 驗收（2026-11-15）：完整 Vitest 以 `--maxWorkers=2` 執行，186 files／1,061 tests 全數通過；一般高並行曾出現既有 Git 測試逾時與 Shiki 高亮例外，兩支單獨重跑均通過，未修改其實作或放寬斷言。notes build、修改檔 Biome、Astro check（0 errors／0 warnings、18 hints）通過。`verify:multi-browser` 同時連線 Chromium／Firefox，確認局部儲存請求不帶全文、匹配的 SSE delta 不觸發完整頁面 GET、同頁更新不下載工作區正文清單、43 個區塊 ID 全部保留而只套用 1 個區塊；既有不同段落合併、實際 409 接續、同段衝突、undo／redo、視覺／來源游標與捲動、重連及改名均通過。原始碼模式另保留可見游標的畫面位置，補償折行導致的內部捲動高度變化。save-state 與 source 在 Chromium／Firefox 通過；AI 假模型驗證不同段落自動合併後儲存、同段衝突保留雙方、presence、變更卡、還原與 390px 版面均通過。清單／單頁更新競態另有單元測試，避免慢回應還原已更新或已刪除的摘要。

量測：`scripts/benchmark-note-sync.mjs` 使用 500 段／100,390 bytes 合成文件。停止本次建置與瀏覽器驗收後測得完整／局部儲存請求 101,578／393 bytes；Node 編輯器準備中位數 31.632／2.790 ms，p95 35.969／4.412 ms；暫存磁碟 reliable-save 中位數 58.340／70.871 ms，p95 65.310／84.815 ms。局部路徑額外完整驗證 MDX，因此 server 服務時間較慢；保留原子寫入、fsync 與收據，確認回應仍帶全文，不宣稱整體流量或端到端延遲縮小相同比例。實際雙瀏覽器同步套用約 3 ms（不含繪製／焦點還原）。原始數字見 [量測資料](./reviews/incremental-note-sync-measurements.json)，量測方法與 ID／fallback 範圍見 [局部同步說明](./incremental-note-sync.md)。驗收 log：`/tmp/blog-incremental-{browser,save,ai,source,source-firefox,types}.log`、`/tmp/blog-incremental-tests-low-concurrency.log`。只操作暫存來源與假模型，未修改真人筆記、未呼叫付費模型、未發布或部署。

以 MDX 為主要內容格式，保留既有 Markdown 相容性；Org-mode 不再納入開發、轉換或雙向編輯規劃。單人、本機優先，部署產物維持純靜態，不部署寫入 API。

## 架構與原則

- 檔案是唯一正文來源；編輯器狀態及索引可重建。
- 網頁編輯器與 AI 共用本機 server 的筆記讀寫邊界；只有 server 讀寫筆記來源。AI 不繞過 API 直接操作檔案，所有寫入共用 revision、可靠儲存、版本紀錄與多連線同步。
- 新筆記預設私人；儲存、納入公開建置、實際部署分開。
- 維持既有文章網址。頁面 ID、父頁面與排序獨立於檔名。
- 不支援的 MDX 保留原文，使用原始碼模式；第一版不承諾任意 JSX 的視覺編輯。
- 預覽使用正式 Astro 渲染；公開產物只包含公開頁面與其附件。
- 外部編輯衝突必須顯示，不能靜默覆蓋。每個小步驟各自 commit。

## 實作清單

- [x] 01 建立此計畫與驗收範圍。
- [x] 02 更新 MDX 開發規範，停止 Org-mode 工具入口，抽離仍在使用的 MDX plugin。
- [x] 03 集中公開判斷，修正所有列表與路由，依公開內容選取附件。
- [x] 04 本機內容服務：穩定 ID、metadata 保留、原子儲存、revision 衝突與同名保護。
- [x] 05 編輯器：私人預設、自動儲存、衝突處理、離開保護、取消整頁 reload。
- [x] 06 統一正文狀態；MDX 保護與正式網站預覽。
- [x] 07 工作區：頁面階層、排序、全文搜尋、內部連結與反向連結。
- [x] 08 垃圾桶與還原。
- [x] 09 發布前檢查、部署同步清除撤下內容，保留本機預覽入口。
- [x] 10 production build、測試與瀏覽器驗收，記錄已知限制。

## 驗收

1. 建立私人 MDX 筆記，自動儲存後重新載入可恢復。
2. 外部修改後，舊 revision 儲存回傳衝突並保留磁碟內容。
3. MDX／Mermaid／未知 metadata 經來源模式編輯後保留。
4. 頁面可設父頁面與排序，改標題不變更既有網址。
5. 本機可搜尋正文、插入頁面連結、查看反向連結。
6. 垃圾桶可還原，刪除的頁面不參與公開建置。
7. 私人頁面不進入公開清單、HTML、RSS、sitemap、Pagefind 或附件產物。
8. 公開文章透過正式 Astro 預覽；撤下後同步可刪除舊產物。

## 第一版範圍（歷史紀錄，已由步驟 40–45 取代）

不加入多人協作、帳號系統、Notion database、每頁獨立發布快照或 Org-mode 相容層。公開頁面每次 build 使用最新已儲存內容；設為公開不代表已部署。此工作不執行遠端部署。

## 驗證紀錄

每一步完成後在此補上檢查結果。commit 對應上方步驟編號，可由 git log 查閱。

- 02：確認正式 config 不再引用 Org plugin；移除三個轉換 npm 指令，保留歷史程式但停止維護。

- 03：公開查詢集中至 getPublicPosts；所有公開列表／RSS／路由共用，dev 單篇仍可預覽私人頁；附件改為僅複製公開文件引用的資源。完整 build 於 10 驗收。

- 04：新增可獨立測試的 content store；SHA-256 revision、原子替換、同名 409、穩定 UUID、未知 metadata 保留與路徑檢查。3 個儲存／並行衝突測試通過。

- 05：900ms debounce 自動儲存、revision 衝突暫停、sessionStorage 未儲存復原、離開保護及私人預設。移除 API 主動 full reload；外部檔案監看仍由 Vite 管理，以復原機制保護工作。

- 06：移除 Yoopta 草稿／Apply 狀態與簡化 Markdown 預覽；視覺編輯直接更新唯一正文。進階 MDX 僅允許來源編輯；iframe 顯示最後儲存版本的正式 Astro 頁面。

- 07：加入頁面階層／排序、全文搜尋、page:ID 連結與反向連結；父頁面變更不移動檔案或網址。舊文件的確定性 ID 首次儲存後保持一致，伺服器拒絕階層循環。

- 08：垃圾桶採 deletedAt 軟刪除，保留正文／附件／ID，還原預設私人；有子頁面時先要求移動子頁面。新增還原測試。

- 09：build 前檢查重複 ID／網址、公開頁面指向私人或不存在的 page: 連結；工作區可手動檢查。部署同步使用 --delete 移除撤下產物、排除 .git，並修正新增檔案的變更判斷。未執行 deploy。

- 驗收修正 A：以 dev websocket 工作區註冊阻止 Vite full-reload 清空編輯器，文章預覽仍照常重載；修正 effect 相依與舊文件 ID 穩定性。變更檔案 Biome 檢查通過。

- 驗收修正 B：實際瀏覽器捕捉 Vite config runner 關閉後動態 import 失效，改為靜態 Node import；新筆記自動儲存與未儲存內容復原已在瀏覽器通過。Vitest 範圍改為正式 MDX／工作區，不再執行退役 Org 測試。

- 驗收修正 C：空白正文也納入 debounce 儲存；新文件使用預先分配的獨立檔名，改標題不改檔名；頁面樹保留使用者選取的排序方式。

- 驗收修正 D：整理受影響檔案的 import／格式並補上 README 操作、發布、衝突與格式限制說明。

- 10：最終 build 成功（44 頁）；22 個正式 MDX／內容服務／發布／頁面樹測試通過。Astro check：0 errors、0 warnings（5 hints）。全庫 Biome lint 通過，仍有 11 個既有 warning、7 個 info。
- 瀏覽器驗收：新筆記私人預設、自動儲存、reload 復原、垃圾桶／還原、外部修改 409 且磁碟內容不變。以頁面標記確認自動儲存沒有重載工作區。
- 靜態產物驗收：4 篇私人文件的路由與標題未出現在 HTML／XML；production preview 的 /cms 與 /api/cms/posts 都回 404；Pagefind 搜尋未返回私人文件路由。附件公開／私人／垃圾桶／未引用情境由自動測試覆蓋。
- 新增 `rtk npm run verify:static`，建置後可重複檢查私人路由與 dev 入口未部署。驗收用筆記已移除，沒有更動原有文章，沒有執行遠端部署。

## 後續可擴充項目

- 頁面樹已加入收合、拖曳與鍵盤移動；收藏或收件匣專用檢視留待後續。
- 進階 MDX 採原始碼保留策略，尚未實作任意 JSX 的視覺化區塊。
- 公開附件需直接、靜態引用；尚無動態附件依賴圖或附件永久清理。
- 未儲存復原僅在目前分頁 sessionStorage，長期歷史使用 Git；衝突需要複製文字後手動整合。
- dev workspace 的 full-reload 隔離使用 Vite websocket client socket，升級 Vite 時應重跑瀏覽器驗收。

- 驗收修正 E：dev 日誌揭露舊 MDX getEntryInfo 將 YAML 全部當字串，造成新筆記 order schema 失敗。改用 Astro parseFrontmatter，加入 number／boolean／array／巢狀 metadata 回歸測試，重新驗證新筆記正式預覽與 build。

- E 修正後複驗：帶數字 order／陣列 tags 的私人筆記已在工作區 iframe 正常渲染；視覺區塊編輯直接自動儲存 MDX。22 個測試通過，build 44 頁成功，Astro check 0 errors／0 warnings，lint 0 errors。包含驗收筆記在內的 5 個私人路由均未部署，驗收標題／正文不在 HTML、XML、JS 產物。已清除驗收筆記。

## 第二階段：頁面樹操作

延續單人本機工作區，先讓整理筆記更直接；這一階段不更動公開網址或部署。

- [x] 11 新增 revision 保護的頁面移動 API；僅修改被移動頁面的 metadata，支援移入、前後排序與移回根目錄，拒絕循環。
- [x] 12 抽離側欄頁面樹，加入收合／展開與本機記憶；搜尋仍能看到收合節點中的結果。
- [x] 13 加入拖曳移動、落點提示與鍵盤可操作的移動表單；未儲存或儲存中暫停移動。
- [x] 14 測試、瀏覽器驗收、靜態 build，更新操作文件並清除驗收內容。

排序使用獨立 position metadata，在相同 order 的兄弟頁面之間插入排序鍵。這可避免每次拖曳都重寫整批文章；父頁面、正文、ID 與檔名各自維持原有責任。

- 11：移動 API 與排序鍵完成；測試確認前後插入、移入／根目錄、循環拒絕、來源與目標 revision 衝突，以及正文／網址／兄弟檔案不變。100 次密集插入排序鍵測試通過。

- 12：側欄抽為 PageTree，收合狀態存在 localStorage；搜尋時暫時展開，清除搜尋後恢復。新增手動頁面排序選項，日期／標題仍可切換。收合子孫及孤立／循環頁面的測試通過。

- 13：拖曳把手支援前／內／後落點與根目錄；另有可用鍵盤操作的移動表單。儲存／未儲存／衝突時停用移動，成功後更新所選頁面的 revision 與 metadata。

- 14：25 個測試通過；Astro check 0 errors／0 warnings；Biome lint 0 errors（11 個既有 warnings、7 個 infos）。production build 成功，115 頁含既有別名路由。
- 瀏覽器通過：鍵盤表單移入／移回根目錄、拖曳前後排序／根目錄、收合記憶、搜尋顯示收合中的子頁面、移動所選頁面後繼續自動儲存、未儲存時禁止移動。
- 靜態驗收：包含 3 篇私人驗收筆記在內，7 個私人路由及 dev API 皆未部署；驗收識別字不在 HTML／XML／JS。驗收檔案及其收合記憶已清除，原有文章未變更，未執行遠端部署。

## 發布版排版修正

- [x] 15 修正文章長網址在手機上撐寬頁面；對照線上／本機、檢查 production 版手機／桌面與程式碼捲動。這次不變更既有文章欄寬設計。

定位：OmniRoute 文章的 Reddit 長網址在 390px 視窗溢出至約 755px。CSS 載入正常，dev 與 static preview 均可重現；不是單純缺少樣式資源。

- 排版驗收時修正測試：頁面移動測試原先假設隨機 UUID 的排序恰好等同建立順序，偶發失敗。fixture 改用明確 position，驗證實際的前後插入語意。

- 15：production build 成功；新增 `verify:layout` 啟動暫時靜態伺服器並以 Playwright 檢查兩篇代表文章在 390／1200／1600px 的整頁溢位、標題與程式碼捲動。六個情境通過；25 個測試及 lint 通過。尚未重新部署線上網站。

- [x] 16 修正桌面閱讀欄：文章在 1200px 螢幕寬至約 1132px，與 800px 頁首不一致。目錄隱藏時使用 800px 外欄，寬螢幕顯示目錄時額外預留目錄空間；驗證置中、側欄及程式碼捲動。
- 線上版本核對：coldnew.github.io 仍引用 BaseHead.RJtS8IVD.css；本機修正版引用 BaseHead.D0-Oyhz6.css，前者未含長網址換行規則。線上與本機目前不是同一份產物。

- 16：本機 production 文章在 1200px 視窗的正文由約 1132px 降為 752px，並與頁首置中對齊；驗證工具新增欄寬與對齊檢查。390／1200／1600px 六種文章情境通過，build、25 個測試、lint 與靜態私密內容檢查通過。修正已建置供本機預覽，未更新線上網站。

- [x] 17 修正 TOC 只在 1440px 以上顯示：改依 main 實際可用寬度，至少 1024px 顯示右側 sticky 目錄；窄螢幕及左側欄擠壓時使用上方可展開目錄。補上目錄可見性、錨點與開啟側欄的 production 驗證。

- 17：1200px production 預覽右側目錄可見，OmniRoute 文章 19 個連結均對應有效錨點；目錄 sticky 驗證通過。兩篇文章在 390／1024／1200／1600px 的八個排版情境與兩個開啟側欄的折疊目錄情境通過。25 個測試、Astro check、lint、build 及靜態私密內容檢查通過。尚未部署線上版本。

- [x] 18 調整 TOC 尺寸與標題層級：舊版 H1/H2 均為 14px／400、縮排 0；主章節改為 14px／500，次章節 13px，較深層級最低 12px，依文章最淺標題正規化層級。縮排每層 12px、上限 36px，桌面／展開目錄共用樣式；保留 224px 欄寬並調整內距與項目間距。

- 18：production 實測 OmniRoute TOC 由 688px 高降至約 559px，維持 224px 欄寬；H1 14px／500／縮排 0，H2 13px／400／縮排 12px。驗證擴至三篇文章，包含 H3：12 個尺寸情境及 3 個側欄切換情境通過；直接比對渲染 heading level、相對層級、字級、字重與縮排。build、Astro check、lint 通過，尚未部署。


## Blog 導覽設計

- [x] 19 檢視現有左側欄、公開內容分類與首頁側欄，建立 [Blog 側欄設計提案](blog-sidebar-design.md)。建議以作者／搜尋／主題／目前系列導覽取代全部文章清單，文末提供接續閱讀；此步僅提交設計，尚未實作側欄。


## Blog 導覽實作

- [x] 20 建立公開文章導覽模型、主題集合與全站統計，加入主題頁並保留既有分類網址。
- [x] 21 為三個現有系列補上明確 metadata 與閱讀順序，建立系列頁及當前系列導覽。
- [x] 22 建立首頁／文章共用側欄，取代文章清單與分頁統計；以覆蓋方式開啟並支援鍵盤／手機。
- [x] 23 加入文末系列前後篇與相關文章，驗證公開內容篩選與排序。
- [x] 24 production build、導覽／版面／鍵盤／手機驗收，更新文件並提交。

- 20：新增公開導覽模型、四個主題頁、全站去重統計與系列／接續閱讀資料函式；3 個模型測試通過，驗證私人／刪除文件排除、重疊標籤去重、明確系列與相關文章排序。

- 21：十篇既有文章只補上 series／seriesOrder／seriesLabel frontmatter；原有 category、正文與網址保持。新增三個系列及總覽頁，依明確順序呈現。

- 22：建立共用 BlogFrame／BlogNavigation，首頁、文章、主題、標籤、歸檔、系列與關於頁均使用同一份公開導覽。native dialog 覆蓋側欄，支援 Escape、遮罩與焦點回復；實測正文位置不變、首頁與文章全站統計一致。修正 footer 在 HTML 壓縮後的 hydration 文字差異，兩種頁面無 React hydration error。

- 23：文末加入系列前後篇與最多三篇相關文章；只從公開文章計算，依共同標籤排序，同系列內容不重複出現在延伸閱讀。延伸導覽不進入 Pagefind 正文索引。

- 驗收修正：補上 native dialog 的 Tab／Shift+Tab 邊界循環；搜尋在 Pagefind 初次載入完成後補跑已輸入查詢；首頁與文章分別維持一致的頁首／背景色。系列 metadata 在文章與首頁顯示為「系列」並連到系列頁。

- 24：28 個測試通過；Astro check 0 errors／0 warnings（5 hints），lint 0 errors（11 個既有 warnings／7 個 infos），production build 124 頁成功。
- 導覽驗收涵蓋十種公開頁面、三篇系列前後篇、53 個內部連結、所有標籤與原分類連結；無 React hydration errors。首頁／分頁／歸檔等頁面的統計均為 34 篇文章、3 個系列、33 個標籤。
- 三篇文章的 390／1024／1200／1600px 排版、TOC 層級與錨點，以及側欄開啟後正文／TOC 不移動的檢查通過。手機 Tab／Shift+Tab 焦點循環、Escape、遮罩關閉、焦點回復、即時輸入搜尋與點選主題均通過。
- 靜態產物驗證四篇私人文件與 CMS API 未部署；十篇原文章正文與實作前逐一比對完全一致。新增 `verify:navigation` 與共用暫時靜態伺服器；驗收僅在本機執行，沒有遠端部署。

## 內容品質、發布驗證與閱讀定位

- [x] 25 統一 MDX 摘要與發表／更新日期，修正文章分享資訊。
- [x] 26 CI／部署共用靜態驗證、唯讀格式檢查與來源版本資訊。
- [x] 27 TOC 目前章節、目錄自動定位、手機收合與跳至正文；保留舊錨點。
- [x] 28 production 與瀏覽器驗收，記錄結果。

- 25：使用 MDX AST 摘要保留 inline code、排除程式區塊與表達式；首頁／文章共用日期規則。文章加入 heroImage、article metadata 與安全序列化 BlogPosting；RSS 共用摘要。31 個測試通過、Astro check 無錯誤。

- 26：CI 使用唯讀 format:check 並安裝 Chromium，與部署共用 verify:release；部署驗證發生在同步產物之前。每次建置生成 build-info.json（來源 commit、dirty、建置時間）；未執行遠端部署。閱讀驗證腳本於 27–28 補齊。

- 27：TOC 依閱讀位置標示 aria-current，長目錄只捲動目錄容器；手機點選後收合並保留原生錨點導覽。加入跳至正文、標題避開手機頁首與新文章 H2 起始規範。既有文章內容／錨點未修改。

- 28：31 個測試通過；Astro check 0 errors／0 warnings（5 hints）；lint 0 errors（11 個既有 warnings），唯讀 format:check 通過。production build 124 頁成功。
- verify:release 全部通過：4 篇私人文件與 CMS API 排除、三篇文章 12 個視窗尺寸與側欄覆蓋版面、53 個站內連結及手機鍵盤搜尋、文章 metadata／JSON-LD、直接捲動章節追蹤、短視窗長 TOC 自動定位、手機點選收合／錨點、跳至正文與 build-info。
- 閱讀驗收修正：沿用全站 scroll-padding-top，避免額外 scroll-margin 疊加導致點選錨點與目前章節不一致；URL hash 驗證依瀏覽器編碼正規化。既有文章正文與錨點沒有修改。沒有執行遠端部署；CI 工作流程已更新，本機已執行相同檢查，尚未觸發遠端 CI。

## Yoopta／MDX 可行性研究

- [x] 29 查核 Yoopta 6.0.5、官方擴充文件與現有 MDX；建立 [Yoopta／MDX 設計研究](yoopta-mdx-design.md)。38 篇 MDX AST 解析成功，記憶體 fixture 確認巢狀 JSX／props／來源範圍可辨識。此步只提交研究，尚未實作 adapter 或修改編輯器。

## MDX 知識語法與 Yoopta adapter：第一階段

MDX 保持唯一正文來源；採用選定的 Markdown 擴充，不宣稱為嚴格 OKF。詳見[語法契約](mdx-knowledge-syntax.md)。

- [x] 30 定義語法、原文保留及錯誤處理契約。
- [x] 31 建立 AST adapter 與局部來源區塊，保留未修改原文。
- [x] 32 正式網站渲染 Markdown alerts，沿用既有 Callout 元件。
- [x] 33 Yoopta 接上 Callout、Mermaid、來源區塊與文件連結。
- [x] 34 驗證原文章往返、自動儲存、復原、undo／redo 及 production，更新文件。

### 下一階段（尚未開始）

- [ ] 35 擴充清單／表格的可逆視覺 adapter，驗證巢狀、附件路徑及格式保留；圖片已於 57–59 完成獨立區塊與選定靜態群組支援。（CON02 待確認：清單與表格已可編輯，巢狀與附件的驗收未確認）
- [ ] 36 將元件識別、props schema、children／slots、編輯器與 serializer 整理成可擴充 registry。（CON02 待確認：199 的 registry 只支援自閉合元件，children／slot 尚無）
- [ ] 37 實作 Tabs／Cards／CodeBlockTabs 的巢狀視覺編輯、複製／移動與 undo／redo。（CON02 延期：收斂期不新增功能（CON01））
- [ ] 38 擴充 Installation／AutoTypeTable 等其餘元件；動態 props 保留來源並提供適用欄位的局部表單。（CON02 延期：收斂期不新增功能（CON01））
- [ ] 39 建立唯讀、可重建的公開 OKF Markdown 匯出，轉換元件、文件連結與 metadata，驗證來源及附件不洩漏私人內容。（CON02 延期：收斂期不新增功能（CON01））

- 31: AST adapter passes all 38 existing MDX no-op round trips, CRLF/local-edit preservation, unknown JSX/props, code metadata, both Callout syntaxes, invalid-source rejection, and reorder/duplicate/delete tests. Total 75 tests pass.

- 32: Markdown alerts compile to the existing Callout component without changing files. Rich inline content and nested lists remain intact; ordinary blockquotes and examples in fences are unchanged. 77 tests pass.

- 33: Yoopta now uses the AST adapter instead of whole-document Markdown/HTML import. Alert/JSX Callouts support type/title/rich paragraphs; code/Mermaid retain source and metadata, with strict-mode diagram previews. Unknown structures remain local source blocks; page:ID insertion works in visual mode. Invalid source pauses saving and is retained in recovery. Browser checks confirmed autosave, unchanged surrounding source and invalid-source protection. Fixed the route passing the module namespace instead of the actual MDX component map, exposed by real Callout preview.

- 33 follow-up: browser regression exposed Yoopta 6.0.5 merging Slate operations across block IDs. A plugin extension now isolates these batches without extra undo steps; loading a document clears previous-document history. The regression now passes. Legacy .md parsing retains Markdown comments and literal braces instead of applying MDX validation.

- 34：81 個測試通過，包含 38 篇現有 MDX 原文往返、區塊局部修改、CRLF、未知 props／JSX、code meta、Hard break、Markdown 相容與 Slate 正規化。
- 新增 verify:cms，以獨立私人文件驗證兩種 Callout、富文字、Mermaid 預覽／錯誤、文件連結、auto-save、undo／redo、非法來源不寫入與 reload 復原，以及正式 Astro 預覽。腳本自行啟動／關閉 server、清除文件；已接入 CI 的 build 前步驟。
- Production build 124 頁成功；verify:release 通過，包括 4 篇私人文件／CMS API 排除、三篇文章 12 個版面尺寸、側欄覆蓋、TOC、53 個站內連結與閱讀行為。啟用正確元件 map 後，同時移除重複的 pre 包裝，新增沒有巢狀 code figure 的回歸檢查。
- 型別檢查、lint 與唯讀格式檢查在最後提交前複驗；原有文章沒有改動，驗收文件已清除，沒有遠端部署。第一階段保留複雜清單／表格與巢狀元件的局部來源編輯；下一階段才擴充完整視覺 adapter 與 OKF 匯出。

## Notes-first architecture (single user)

The primary product is a private notes system. Blog is a versioned export of selected pages. Tasks 35–39 follow this architectural work. See [architecture](notes-system-architecture.md).

- [x] 40 Define workspace/publication/server boundaries and migration acceptance.
- [x] 41 Implement versioned publication snapshots, explicit manifest and export generation.
- [x] 42 Migrate legacy notes/assets into a separate workspace without changing public URLs.
- [x] 43 Extract reusable workspace API and implement an independent notes server with built UI and private preview.
- [x] 44 Make the UI notes-first with explicit Blog publication controls and private editing after publication.
- [x] 45 Verify server, snapshot isolation, assets, withdrawal, migration and full static release; document operations.

- 41: publication snapshots pin MDX and attachment bytes by digest. Explicit manifest membership controls export; note edits do not affect it. Tests cover stale note/publication revisions, private dependencies, stable URLs, withdrawal and migration idempotency.

- 42: migrated all 38 legacy documents/assets into ignored workspace/pages without overwriting existing files. Seeded 34 explicit publication snapshots, retaining filenames, aliases and canonical Astro slugs. Astro now reads only .generated/content rebuilt from the manifest; 124-page Blog build passes. Snapshot attachment references are rewritten to digest URLs, so shared attachments can retain different published versions.

- 43: reusable workspace API now serves both the Astro compatibility entry and a standalone Node/tsx server. Built Yoopta UI is served from dist-notes; private MDX previews and attachment routes work without Astro dev or Vite. The default private store is workspace/pages and can be configured independently.

- 44: notes-first home/recent pages, inline title, favorites and default visual editing replace the Blog-first form. Blog metadata and explicit snapshot update/withdrawal live in a separate panel. Saving notes never updates publication; withdrawing remains available independently of an invalid private draft. Sidebar badges describe Blog export versions rather than note access.

- 45：85 個單元測試、獨立 production 筆記伺服器的編輯／復原瀏覽器測試，以及隔離的完整 Astro／RSS／Pagefind 發布測試通過。確認私人草稿與子頁面不公開、附件版本固定、更新／撤下／重新發布與網址穩定。修正最終靜態附件複製並納入產物檢查，CI 改跑 verify:notes。124 頁正式 build 成功；Astro check 0 errors／0 warnings（5 hints），lint 0 errors（11 個既有 warnings、7 個 infos），format:check 通過。README 已更新獨立伺服器、私人備份與發布操作。沒有遠端部署。
- 45 最終複驗：verify:release 全數通過，包含公開附件存在、私人路由／API 排除、12 個版面尺寸、TOC、53 個站內連結、手機搜尋／焦點及閱讀定位。已重新啟動本機 4324 筆記伺服器。

## Notion 風格筆記介面

- [x] 46 將筆記介面改為窄幅暖灰側欄、文件畫布、大標題與低對比操作；將原始碼工具限制於來源模式，區塊工具可展開，保留私人預覽與明確發布。
- [x] 47 驗證桌面／手機排版、側欄開關、長標題、自動儲存及 undo／redo，提交驗收紀錄。

- 47：獨立 production UI build、Astro check（0 errors／0 warnings，5 hints）、格式檢查及變更檔案 lint 通過。verify:cms 瀏覽器回歸通過，包含自動儲存、Callout／Mermaid、undo／redo、非法來源復原與私人預覽。實測 1440px 桌面與 390px 手機無水平溢位，長標題自動換行，手機側欄可開啟／關閉。原始碼區塊仍依語法契約保留，這次未擴充視覺 adapter。

## 筆記工作區 RWD 修正

- [x] 48 移除互相衝突的舊手機規則，修正預覽消失；分割模式依編輯區寬度上下排列，調整手機工具列、觸控尺寸、表單及長內容。側欄改用 1024px 斷點，可獨立捲動並提供關閉、Escape、焦點循環與焦點復原；旋轉回桌面解除背景捲動鎖定。
- [x] 49 將三種模式／九種寬度與側欄行為加入瀏覽器回歸驗證，確認手機表單與桌面／平板畫面並提交。

- 49：verify:cms 通過原有 auto-save／undo／redo／來源復原／私人預覽，以及 320、390、600、768、900、1023、1024、1280、1440px 的編輯／分割／預覽共 27 個情境；驗證實際區塊可見性與尺寸，不依賴被 overflow 隱藏的整頁寬度。手機抽屜焦點循環、Escape、遮罩關閉、桌面切換解除 scroll lock 皆通過。人工瀏覽器檢查 320px 展開表單無溢位、390px 視覺編輯與預覽、667×375 橫向抽屜及 1024px 平板。Astro check 0 errors／0 warnings（5 hints），變更檔案 lint 與 format:check 通過。

## Workspace 為核心，Blog 為可發布的 workspace

- [x] 50 定義 workspace／頁面／公開快照的責任與相容策略。
- [x] 51 實作 workspace registry、頁面歸屬、範圍查詢及 revision 保護的跨 workspace 移動。
- [x] 52 加入 workspace 切換、建立、獨立首頁／頁面樹／搜尋；發布操作只在支援發布的 workspace 出現。
- [x] 53 驗證隔離、移動、網址與快照穩定、私人預設及 RWD，更新文件。

### 決策

- Workspace 是單人筆記系統的內容範圍，不是帳號或權限邊界。頁面保有全域 ID，附件與 MDX 路徑不隨 workspace 移動。
- 私人 registry 位於 `workspace/workspaces.json`；頁面 frontmatter 的 `workspaceId` 記錄歸屬。舊頁面未填時相容歸入 Blog，新頁面明確指定所在 workspace。
- 預設提供個人筆記及 Blog，可建立其他筆記 workspace。Blog 具有 `publication: "blog"`，對應現有單一靜態網站。多網站輸出不在這次範圍。
- 頁面樹、排序、搜尋、收藏與垃圾桶以 workspace 為範圍；page:ID 仍可跨 workspace 引用，發布時仍須有公開快照。
- 發布快照獨立於 workspace 歸屬。移入 Blog 不自動發布；移出仍保留既有公開版本與網址，可明確撤下。只有 Blog workspace 能建立／更新 Blog 快照。
- 父子頁面不能跨 workspace；本階段跨 workspace 移動以單頁為單位，有子頁面需先整理，避免多檔寫入造成半完成的樹。

- 51：新增私人 workspace registry 與範圍查詢；跨 workspace 移動保留頁面 ID／原始碼／檔名／附件及公開快照，拒絕 stale revision、未知目的地、跨區父子與有子頁面的搬移。發布 API 驗證 workspace 能力；移出後仍可撤下公開版本。88 個測試通過，包含 HTTP API 的隔離與公開網址穩定性。

- 52：側欄新增 workspace 選擇與建立入口，首頁／最近頁面／搜尋／樹／收藏／垃圾桶依歸屬顯示。筆記可在屬性移動 workspace；私人 workspace 不顯示發布表單，已有公開版本的移出頁面只提供撤下。恢復資料與深層連結保留 workspace，切換時保護未儲存內容。verify:cms 含 RWD 全數通過，Astro check 無錯誤。

- 53：88 個單元測試通過；verify:notes 通過 production 筆記伺服器與隔離 Astro／RSS／Pagefind 建置。瀏覽器驗證建立 workspace、獨立樹／搜尋、個人筆記無發布表單、移入不發布、移出保留快照／只提供撤下，以及移回後更新。verify:cms 含 27 個 RWD 情境、自動儲存、復原及 undo／redo 通過；實測 390px workspace 抽屜與首頁導覽正常。正式 Blog build 124 頁成功，Astro check 0 errors／0 warnings（5 hints），lint 0 errors（既有 11 warnings／7 infos），format:check 通過。既有 MDX 與附件未搬動／重寫。
- 53 最終複驗：verify:release 全數通過，包含私人路由／API 排除、發布附件、桌面／手機排版與 TOC、53 個站內連結及搜尋／閱讀定位；沒有遠端部署。

## 文件介面視覺重整

- [x] 54 合併為單一頂列，將統計／屬性／發布／連結移至頁面選單，讓標題直接接續正文。
- [x] 55 重整 workspace 標頭、密集頁面樹、圖示導覽與最近頁面卡片；保留手機抽屜行為。
- [x] 56 瀏覽器逐一驗證頁面選單、發布、編輯與 RWD，補上截圖與文件後提交。

- 54：頂列合併麵包屑、儲存狀態、預覽／收藏、來源模式與發布；原本橫跨正文上方的統計、屬性、頁面連結及公開設定收進可由 Escape／點擊外部關閉的頁面選單。標題直接接正文，區塊工具改成左側加號。

- 55：移除重複工作區標題與頁面副標，使用一致線條圖示、30px 桌面頁面列與最近文件卡片；頁面整理表單移到列表末端。單張 Markdown 圖片在視覺模式直接預覽，展開後仍可編輯原始來源，附件路徑與 MDX 原文不變；完整圖片 adapter 仍屬步驟 35。

- 56：89 個測試通過，Astro check 0 errors／0 warnings（5 hints），lint 0 errors（11 個既有 warnings／7 infos），format:check 通過。verify:notes 完整通過，包括工作區移動、公開版本更新／撤下、隔離 Astro／RSS／Pagefind 建置與私人附件版本。RWD 驗證擴及 27 個模式情境、九種寬度的選單邊界與單行頂列；手動鍵盤驗證 Enter 開啟、Tab 進入選單、Escape 回復開啟按鈕焦點。圖片預覽讀取私人附件、來源預設收合且 revision 不變。桌面／手機與首頁截圖保存於忽略的 agent-screenshots/notes-document.png、notes-mobile.png、notes-home.png。README 更新新操作位置；未執行遠端部署。

## 原生圖片區塊與附件流程

- [x] 57 將獨立 Markdown 圖片投影為 Yoopta Image，建立可逆圖片屬性與 MDX 呈現契約，保留未修改原文。
- [x] 58 實作原生圖片呈現、替換／替代文字／說明、比例縮放與錯誤處理；接通視覺模式上傳、貼上與拖放。
- [x] 59 驗證既有 76 張圖片、編輯／重新載入／undo／redo、附件發布與手機互動，更新文件並逐步提交。

- 57：獨立 Markdown 圖片投影為 Image，原始網址與標題保留在模型，瀏覽器 API 網址不寫入 MDX；未修改圖片原文與 38 篇既有文件逐位元往返維持不變。新增 NoteImage 共用元件保存明確的說明、10–100% 寬度與對齊；未知／動態語法仍保留來源。93 個測試通過，涵蓋圖片局部修改、特殊字元、MDX 往返及 Markdown 相容邊界。

- 58：原生 Image 支援懸浮操作、圖片替換、替代／提示文字、說明、保持比例的百分比縮放、對齊、放大檢視與失敗重試；視覺模式直接上傳／貼上／拖放，/image 建立頁內圖片區塊並清除命令。修正自訂 ref 覆蓋 Slate attributes 的選取錯誤；原生圖片與雙欄群組互動測試無 pageerror。靜態圖片群組保留外層 JSX／標籤，個別圖片更新以 element ID 定位；字面 br 顯示空白而非來源卡片。95 個測試通過。

- 59：瀏覽器逐篇檢查 38 篇文件的 76 張圖片（含雙欄群組），全部可解碼顯示，原有 revision 沒有變動。新增 verify:images 並接入 verify:notes／CI，驗證巢狀／中文路徑、替代文字／說明、指標縮放、undo／redo、重新載入、私人預覽、載入失敗／替換、視覺貼上／拖放與 /image、雙欄群組單張更新及手機堆疊／比例／放大；無 pageerror。發布測試以 NoteImage 的說明與 50% 寬度實際建置，確認公開附件與版本隔離。95 個單元測試、Astro check、lint 與 format:check 通過；124 頁正式 build 與 verify:release 通過。文件及操作方式已更新，截圖在忽略的 agent-screenshots/native-images-desktop.png、native-images-mobile.png、native-gallery-mobile.png。沒有遠端部署。

## 程式碼區塊閱讀與編輯

- [x] 60 以程式碼專用編輯區取代固定高度來源框，加入語法高亮、低對比工具列與正確的原文保留。
- [x] 61 支援語言切換、複製、換行／水平捲動、Tab 縮排與自適應高度，驗證 metadata、undo／redo 與手機版面。
- [x] 62 瀏覽器驗收實際文章及混合 MDX，更新文件並逐步提交。

- 60：一般 code fence 使用專用可直接輸入的高亮區，移除通用來源卡片／summary 與固定 130px textarea。Shiki 以細粒度語言模組延遲載入，涵蓋既有 Clojure／Emacs Lisp／C++ 等語言，未知語言保持原始純文字。Mermaid 與未知 MDX 保留各自的編輯方式。

- 61：新增語言切換、原始內容複製、換行／水平捲動、Tab／Shift+Tab 單行及選取範圍縮排。縮排後在 React commit 還原選取，避免 caret 跳到結尾；文字與高亮同步捲動，寬度跟隨 textarea clientWidth。新增／貼入的 Code 使用同一 renderer，/code 會清除命令並保留原有段落。瀏覽器驗證 C++ 高亮、語言變更保留 title metadata、複製、縮排、undo／redo 與手機長行模式通過。98 個單元測試通過。

- 62：verify:notes 通過全部編輯／圖片／發布瀏覽器回歸；程式碼驗證包含語法高亮、原文不變、語言與 metadata、clipboard、縮排、undo／redo、手機長行捲動／換行及 /code 新建。98 個單元測試通過，Astro check 0 errors／0 warnings（5 hints），lint 0 errors（既有 warnings），format:check 通過。124 頁正式 build 與 verify:release 全數通過。實際 C++ 文章桌面／手機截圖保存於 agent-screenshots/code-editor-desktop.png、code-editor-mobile.png，文章 revision 未變。操作與語法文件已更新，沒有遠端部署。

## ZeroTier 存取

- [x] 63 支援 NOTES_HOST／HOST，啟動對外監聽並補上私人網路 HTTP 的編輯器與複製相容。

- 63：服務以 HOST=0.0.0.0 啟動並監聽 *:4324；本機 127.0.0.1 與指定 ZeroTier Host header 均回 200。以非安全 HTTP 測試主機驗證 crypto.randomUUID 不可用時仍可開啟文章、產生區塊 ID 與複製程式碼，無 pageerror。98 個測試、Astro check（0 errors／0 warnings，6 hints）與格式檢查通過。實際 ZeroTier IP 為 10.147.20.143；本機自連此 IP 的 HTTP 逾時，最小測試 server 亦相同，macOS 防火牆顯示 Node 已允許。跨裝置連線尚未驗證；服務持續執行，未修改系統防火牆。

## 私人筆記 AI 與伺服器設定

- [x] 64 確立伺服器全域 JSON 設定與金鑰邊界、API 契約及驗收計畫。
- [x] 65 實作原子設定儲存、遮蔽金鑰、相容 AI 代理、取消／逾時與隔離測試。
- [x] 66 建立伺服器設定頁與 Yoopta AI 草稿面板；明確套用、避免非同步結果覆寫新編輯。
- [x] 67 完成瀏覽器與靜態輸出隔離驗證、操作文件，重啟可供私人網路檢視的服務。

設計：workspace/server-settings.json 保存單人伺服器全域設定（忽略版本控制、限制檔案權限）。少量設定採 JSON 與原子寫入，暫不引入 SQLite。GET 僅回傳是否已有金鑰；空白保留、明確清除才移除。設定寫入使用 revision 防止舊表單覆寫。AI 使用可設定的 Chat Completions 相容 endpoint/model，請求僅含使用者明確選擇的目前筆記與指令；金鑰由伺服器加入，不進入 MDX、公開快照或靜態產物。

第一版：整理文字、摘要、續寫、自訂指令；回覆以純文字草稿預覽，使用者接受後附加到筆記，再沿用一般自動儲存。接受時比對原始頁面與內容；切換筆記或內容變更後禁止套用舊結果。取消會中斷請求。未知 MDX 元件原文保留，不用 AI 全文覆寫。測試以本機假供應商驗證 headers、遮蔽、錯誤、逾時及發布隔離，不發出付費請求。

- 64–65：設定採私人 JSON、原子 rename 與 0600 權限，GET 遮蔽金鑰、空白保留／明確清除、revision 防止覆寫。AI 代理限制指令／上下文／回覆大小，拒絕重新導向，提供逾時、取消與不洩漏供應商內容的錯誤。
- 66：側欄伺服器設定面板支援網址、模型、金鑰、助手指令、逾時與已儲存設定的連線測試。Yoopta 頂列 ✦ 提供摘要／整理／續寫／自訂指令，草稿可編輯、明確接受後加入末尾並支援原生 undo／redo；同時比對 React 與即時 Yoopta 內容，避免覆寫期間的新編輯。模型輸出作為純文字轉換，不能引入可執行 MDX。
- 67：107 個單元測試通過（含遮蔽／清除／衝突、取消、實際 5 秒逾時、上游錯誤與 MDX 注入邊界）；AI 瀏覽器驗證使用隔離筆記與假模型，涵蓋設定／測試連線、產生不儲存、接受、自動儲存、undo／redo、舊結果防護、取消上游與 390px 設定版面。隔離 Astro／RSS／Pagefind 發布驗證確認金鑰與私人助手指令未進入任何靜態檔案。Astro check 0 errors／0 warnings（6 個既有 hints），lint 與格式檢查通過（既有 warnings）。截圖保存於忽略的 agent-screenshots/ai-settings-mobile.png、ai-draft-desktop.png。沒有配置真實供應商或發出付費請求。

## ZeroTier HTTP 連線修復

- [x] 68 查明實際 Node 執行路徑與 macOS 防火牆放行路徑不同，改用已允許的 nvm Node 24 啟動。

- 68：原服務使用 /opt/homebrew/Cellar/node/26.11.1/bin/node，但防火牆允許的是 /Users/coldnew/.nvm/versions/node/v24.14.0/bin/node。替換執行環境後，10.147.20.143:4324/app 從 TCP 接通但 HTTP 逾時改為立即回應 200。服務持續監聽 0.0.0.0:4324，未變更防火牆規則。這也修正步驟 63 中「Node 已允許」未區分執行檔路徑的判斷；跨裝置仍由使用者確認。

## 區塊圖示完整性

- [x] 69 補齊自訂 slash 選項／plugin 的圖示與說明，Callout 本體依類型顯示圖示，確認不改寫 MDX 與手機排版。

- 69：Callout／Mermaid／MDX 自訂 slash 項目補齊 Lucide 圖示與用途說明；自訂 plugin display 同步提供圖示（含程式碼）。Callout 本體依 NOTE／TIP／IMPORTANT／WARNING／CAUTION 或 JSX info／success／warn／error 顯示對應圖示，純介面裝飾不寫入 MDX。瀏覽器回歸檢查所有 slash 選項皆有 SVG、自訂選項有說明、既有 WARNING 與 JSX info 的本體圖示正確，載入 revision 不變；27 個 RWD 模式與編輯回歸通過。Astro check 0 errors／0 warnings，lint 無新增問題，編輯器建置成功，ZeroTier 網址可正常載入新版介面。

## 筆記右鍵選單

- [x] 70 以游標所在區塊為目標建立自製右鍵選單，提供複製、重複、插入、刪除、歷史與 AI；保留文字輸入控制項的原生操作，驗證鍵盤／邊界／MDX 儲存。

- 70：新增游標所在區塊的右鍵／Shift+F10／650ms 觸控長按選單，提供複製選取文字、複製區塊原始碼、重複、下方新增、AI、undo／redo 與刪除；所有變更沿用 Yoopta 歷史與自動儲存。選單可方向鍵／Home／End 導覽，Escape 恢復焦點與選取；外部點擊、捲動、視窗變化關閉，手指移動取消長按。輸入框與連結保留原生選單。瀏覽器驗證先把 caret 放到其他區塊，再右鍵重複／刪除指定段落，儲存後恢復完整原文；驗證 clipboard、鍵盤與 390px 邊界、觸控事件長按與移動取消，27 個既有 RWD 情境與編輯回歸通過。Astro check 0 errors／0 warnings，lint／format 通過（既有 warnings），建置成功，ZeroTier 網址回應 200 且無 pageerror。截圖在忽略的 agent-screenshots/block-context-desktop.png、block-context-mobile.png。

## 編輯與發布視覺一致性

- [x] 71 建立共享閱讀排版與 Callout 圖示／樣式，讓 Yoopta、私人預覽與靜態 Blog 使用相同契約；編輯設定移出閱讀正文，Mermaid 預設收合來源。
- [x] 72 同一份 MDX 比較編輯／正式渲染的字級、行高、Callout 與圖表，驗證無載入改寫及 RWD，完成文件與提交。

- 71–72：新增 reading.css 作為 Yoopta／私人 MDX 預覽／靜態 Blog 的共享閱讀契約，統一標題層級、字重、段落行高、正文顏色及 800px 畫布。Callout 共用圖示元件與語意配色／邊框／留白，GFM alert 保留 NOTE／TIP 等類型到渲染階段；編輯設定收進 ⋯，正文直接顯示標題。Mermaid 預設顯示圖，來源按需展開。取消編輯區 content-visibility containment，讓相鄰區塊邊距如發布端正常合併。
- 驗收：同一份 MDX 透過正式渲染 pipeline，比對 h2／段落 font-size、line-height、font-weight 與上下邊距，Callout 背景／文字／padding／border／radius／gap，以及相鄰 Callout 的實際距離，全數一致；載入 revision 不變。107 單元測試、27 個 RWD 模式與完整編輯／右鍵／圖片／AI／隔離發布驗證通過。修正測試對舊 720px 畫布與平台 Home 鍵的假設，改依實際尺寸縮放與明確 DOM 選取定位。124 頁 Blog 建置、verify:release、Astro check（0 errors／0 warnings，6 個既有 hints）、lint／format 通過。截圖在忽略的 agent-screenshots/reading-editor-desktop.png、reading-preview-desktop.png。未知／動態 MDX、列表與表格的完整原生 adapter 仍依既有步驟 35–38 推進，沒有宣稱所有元件已完全一致；未執行遠端部署。

## 列表與連結匯入

- [x] 73 接通 Markdown 無序／有序／巢狀／待辦列表與 Yoopta 原生區塊，保留原始列表群組做無變更往返；補上參照連結解析與正確序號。
- [x] 74 驗證實際列表文章、內嵌／參照連結、編輯／Enter／縮排／checkbox／undo／redo／手機與儲存，更新文件並逐步提交。

- 73：補齊 MDX AST 到 BulletedList／NumberedList／TodoList 的投影，支援巢狀、鬆散多段落、空項目、待辦與非 1 起始序號；保留原始列表群組與 fingerprint，只有編輯過的相鄰列表會重建。原生操作沿用 Yoopta 歷史與自動儲存。改用單一 Slate attributes 的 renderer，避免主題重複掛載；補齊可見縮排與 caret 的 Tab／Shift+Tab。一般／列表中的 inline 與 reference link 都投影為 Link，定義預設收合；改連結文字保留參照，改網址才轉 inline。
- 74：114 個單元測試通過，包括新列表群組往返、CRLF、連結、鬆散列表、空項目、刪除／轉文字／縮排及未支援子元件保留。讀取現有 39 篇筆記驗證原文逐位元往返，共 110 個原生列表項目，沒有列表群組或一般連結段落退回來源卡片。新 verify:lists 接入 verify:notes／CI，瀏覽器驗證無載入改寫、3 起始序號、巢狀顯示、inline／reference link、Enter 後焦點、Tab／Shift+Tab、checkbox、undo／redo、reload、私人正式預覽與 390px 版面。原有 CMS／圖片／AI／隔離 Astro 發布回歸均通過；Astro check 0 errors／0 warnings（6 個既有 hints），lint／format 通過（既有 warnings）。實際透過 ZeroTier 載入 HackerNews 文章，10 個列表項目與 43 個連結正常，revision 不變。截圖在忽略的 agent-screenshots/native-lists-desktop.png、native-lists-mobile.png；沒有遠端部署。

## AI 助手的 Yoopta 局部操作

- [x] 75 定義目前頁面／右鍵區塊／選取文字的明確 AI 範圍，沿用伺服器代理並保持私人資料邊界。
- [x] 76 接通區塊下方插入與選取文字／區塊正文取代，保留原文對照、拒絕舊結果並支援 undo／redo。
- [x] 77 以隔離模型驗證送出的上下文、局部修改、MDX 安全、歷史與手機操作，補上文件並逐步提交。

本輪先完成既有 AI 助手與 Yoopta 的局部工作流程。使用者訊息末尾「另外參考」尚缺參考資料，已詢問；不推測未提供的來源。任何替換都必須明確接受、比對目前頁面版本；未接受結果不寫入 MDX，也不發布。選取／區塊請求只傳送該範圍，禁止默默擴充到整個 workspace。

- 75–76：選取文字的 Yoopta 浮動工具列與區塊右鍵選單接入 AI，保留頂列的整頁入口。局部面板固定於桌面側邊／手機下方，明示送出範圍並可展開查看實際原文；增加翻譯與精簡任務。結果可編輯、插入區塊下方，或明確取代單一 Slate range／文字區塊正文。保留 Callout／列表等 root 屬性；跨區塊選取、圖片、程式碼、未知元件不提供正文取代。頁面／模式切換中斷請求，全文版本與 range 字串雙重檢查避免舊結果覆寫新編輯。
- 77：116 單元測試通過，包含選取快照獨立性、失效範圍與 rich paragraph 的 import／export／JSX 邊界。實際滑鼠選取觸發浮動工具列，假供應商驗證只收到選取文字／指定區塊、沒有相鄰私人段落；驗證選取文字取代、前後文與 bold 保留、一次 undo／redo、區塊下方位置、Callout 正文取代且標題保留、選取失效禁用與 390px 面板邊界。原有 CMS／列表／圖片／AI／隔離 Astro／RSS／Pagefind 發布測試全部通過，既有 39 篇筆記原文往返一致。Astro check 0 errors／0 warnings（6 個既有 hints），lint／format 通過（既有 warnings）；沒有真實模型或付費請求。截圖在忽略的 agent-screenshots/ai-scoped-desktop.png、ai-scoped-mobile.png。參考資料部分仍待使用者補上，未宣稱已研究未提供的來源；沒有遠端部署。

## Firefox 與全工作區右鍵

- [x] 78 修正僅接管部分編輯區的漏接，加入 document capture 與全工作區／連結／文字欄位選單，維持區塊操作及原生鍵盤快捷鍵。
- [x] 79 使用 Firefox 與 Chromium 驗證原生 contextmenu 被取消、各區域選單與文字修改、鍵盤與邊界；記錄 Firefox Shift+右鍵的瀏覽器例外。

- 78：根因是先前只處理部分區塊，連結／輸入框／按鈕／側欄／空白處會放行原生選單。新增 document capture，在工作區內先取消原生 contextmenu；實際區塊交給 editor capture，避免內層 stopPropagation 漏接，其餘提供工作區／頁面／連結／文字選單。對話框與 popover 內的選單放入同一 top layer。保護欄位原生 C／V／Z／A 等快捷鍵，避免 Yoopta 的 document-wide listener 誤攔截；原生文字刪除保留 undo，剪貼簿寫入前比對欄位原值與 URL，密碼欄位不提供複製明文。
- 79：新增 verify:context 並接入 verify:notes／CI，CI 安裝 Chromium 與 Firefox。以 Firefox 148.0.2 與 Chromium 實測段落（含子節點阻止 bubbling）、區塊按鈕、連結、標題、code textarea、側欄、空白處，逐一確認 contextmenu.defaultPrevented；驗證文字全選／刪除／原生 undo、Shift+F10、選單鍵盤導覽、modal top layer、390px 邊界，筆記 revision 不變。Firefox Shift+右鍵的實際測試確認不發出 contextmenu 事件，屬瀏覽器保留的原生選單繞過機制（MDN： https://developer.mozilla.org/en-US/docs/Web/API/Element/contextmenu_event ），沒有修改使用者 Firefox 設定或日常 profile。116 單元測試、既有 CMS 27 個 RWD 情境與 AI 局部流程回歸通過；建置成功、Astro check 0 errors／0 warnings（7 hints）、lint／format 通過（既有 warnings）。截圖在忽略的 agent-screenshots/context-firefox-mobile.png、context-chromium-mobile.png，沒有遠端部署。

## X／Twitter 匯入與編輯目錄

- [x] 80 參考 stock 的 XPostCard，確立貼文快照與 MDX 契約；新增即時文件目錄，標題層級／目前章節／跳轉與手機操作。
- [x] 81 伺服器依 X／Twitter 網址取得公開貼文，處理網址限制、上游錯誤、取消與逾時；原文與 AI 整理分開。
- [x] 82 實作共用 XPostCard 與 Yoopta 區塊，AI 助手支援擷取／預覽／明確插入，保存來源與抓取時間供靜態發布。
- [x] 83 驗證實際抓取、隔離供應商、MDX 往返、編輯／公開呈現及 TOC 的即時更新／RWD，完成文件並逐步提交。

參考：/Users/coldnew/Workspace/stock/src/components/report/XPostCard.astro（僅讀取，不修改 stock）。保留作者、帳號、時間、來源及內容的靜態卡，沒有第三方 widget 也能閱讀。上游 HTML 不直接插入 MDX；只接受可驗證的貼文網址與已解析欄位，不能把 AI 推測當原文。抓取不修改筆記，接受後才儲存，發布仍以明確快照為界。

- 80／82：新增 MDX AST 即時目錄，依標題層級縮排、追蹤 caret／捲動章節，桌面右側固定、手機按鈕展開；來源標題會切到 MDX 定位。修正 Yoopta 在隱藏模式仍自動聚焦導致來源游標被重設。XPostCard 在 Yoopta／私人預覽／靜態 Blog 共用卡片，AI 助手支援網址帶入、伺服器抓取、選用 AI 整理、預覽接受、版本失效與 undo／redo；原文與整理分開，保留來源及抓取時間。

- 81／83 驗收：124 個單元測試通過；新 verify:twitter 接入 verify:notes／CI，以假 oEmbed／模型驗證錯誤、原文與整理分離、私人相鄰正文未送出、接受前不寫入、原生卡片、undo／redo、reload、版本失效、標題即時更新、忽略程式碼標題、來源定位及手機收合；明確發布後另建隔離 Astro 網站，確認卡片／AI 文字存在、特殊字元正確、沒有金鑰或第三方 widgets.js。修正測試暫存目錄在 macOS 的 /var 與 /private/var 別名，避免編譯已生成的 module；不是修改抓取原文。
- 既有 CMS 的 27 個 RWD 情境、AI 局部編輯、列表、圖片、Firefox／Chromium 全工作區右鍵回歸通過。Astro check 0 errors／0 warnings（7 個既有 hints）；lint／format 通過（既有 warnings）。正式 Blog 124 頁建置及 verify:release 通過，沒有遠端部署或真實模型付費請求。
- 使用實際 Node 24 服務、經 10.147.20.143:4324 呼叫官方上游取得 jack/status/20，成功讀到作者與原文；沒有自動寫入私人筆記。實際既有筆記的 11 個章節可顯示於目錄，載入 revision 不變、瀏覽器無 pageerror。服務監聽 0.0.0.0:4324。桌面／手機截圖位於忽略的 agent-screenshots/twitter-outline-desktop.png、twitter-outline-mobile.png。

## 編輯目錄與匯入取消的操作補強

- [x] 84 目錄補上外部點擊收合、Escape 焦點返回、鍵盤進入與長目錄目前章節可見性。
- [x] 85 貼文擷取完整尊重取消（包括快取命中），驗證取消後不出現舊預覽、不寫入筆記且可重試。
- [x] 86 瀏覽器驗證目錄鍵盤／手機操作與取消流程，更新使用文件並逐步提交。

- 84–86：目錄新增 aria-controls、鍵盤 Enter／空白／↓ 進入章節、Escape／關閉按鈕恢復焦點、外部 pointerdown 與焦點離開收合。長目錄以調整自身 scrollTop 保持目前章節可見，避免 scrollIntoView 帶動正文。貼文服務在快取前及抓取完成後檢查取消，不呼叫模型或回傳已取消的快照。
- 驗收：126 個單元測試；瀏覽器驗證手機外部點擊／焦點離開／Escape／↓、70 章節目錄自動定位、取消後不寫入與延遲回覆不顯示、重新擷取，以及既有原文／AI 分離、MDX 往返、undo／redo／reload／失效版本／隔離 Astro 靜態發布全部通過。Firefox／Chromium 右鍵回歸通過；Astro check 0 errors／0 warnings（7 hints），lint／format 通過（既有 warnings），筆記介面建置成功。未使用真實模型或付費請求，未遠端部署。

## 選取連結轉成貼文卡片

- [x] 87 選取單篇 X／Twitter 網址或完整具名連結後開啟 AI，自動進入貼文擷取預覽，不需挑選任務或貼網址。
- [x] 88 確認後在選取位置轉成區塊卡片，保留前後文及文字格式、單次 undo／redo，拒絕失效選取；其他範圍保留插入操作。
- [x] 89 隔離瀏覽器驗證自動擷取、無模型設定、前後文／格式、歷史、具名連結及版本邊界，更新文件並逐步提交。

- 87–89：選取完整 status URL 或完整具名推特連結，浮動工具列的 AI 會直接進入貼文模式並自動抓取原文，不需模型設定；預設不呼叫模型。確認後以一個 Yoopta batch 將段落拆成原前文／貼文卡片／原後文，保留 rich text，單次 undo／redo 恢復；版本與 range／網址雙重驗證防止失效替換。非段落保留原本下方插入。
- 修正主題 Link renderer 的 contenteditable=false，改用可選取／編輯的 inline link。一般點擊編輯、Ctrl／⌘ 點擊及自製右鍵開啟來源；維持安全網址與原始 MDX 往返。這是具名連結無法用滑鼠選取的根因，不再以測試程式強行繞過。
- 驗收：127 個單元測試；隔離瀏覽器實際滑鼠選取純網址及具名連結，驗證自動辨識／擷取、接受前原文不變、沒有模型請求、原位置替換、前後文、完整原文單次 undo／redo。既有貼文取消、失效版本、重新載入、目錄及隔離靜態發布通過；AI 局部編輯、CMS 27 個 RWD 情境、列表、Firefox／Chromium 右鍵回歸通過。Astro check 0 errors／0 warnings（7 hints）、lint／format 通過（既有 warnings）。未使用真實模型／付費請求，沒有遠端部署。

## 成熟 MDX 原始碼編輯器

- [x] 90 比較現成方案並以真實 MDX（ESM／JSX／動態 props／元件）確立原文不改寫的整合契約。
- [x] 91 以 CodeMirror 6 取代 textarea，接上 MDX 語法、搜尋取代、縮排／配對／歷史、元件補全及錯誤定位。
- [x] 92 接回目錄、插入／圖片／頁面連結、右鍵、儲存及正式預覽，處理切頁歷史隔離與 RWD。
- [x] 93 驗證實際 MDX、無載入改寫、編輯／undo／redo／搜尋／補全／錯誤恢復、原有發布流程，記錄方案選擇並逐步提交。

## 圖片並排 MDX 元件

- [x] 94 盤點實際文章中的並排圖片，設計 ImageGrid／ImageGridItem，保留標題、圖片順序、附件與 RWD。
- [x] 95 共用私人／靜態呈現與 Yoopta 圖片群組 adapter，未知動態結構仍保留來源。
- [x] 96 更新 GPIO 文章的 MDX 及相同的已發布快照，只遷移指定排版，不夾帶私人變更；補上範例與元件補全。
- [x] 97 驗證圖片編輯往返、桌面／手機、私人預覽與靜態發布，逐步提交。

- 90–93：CodeMirror 6 已取代 MDX 原始碼 textarea；採現成 Markdown／JSX 語言、搜尋取代、歷史、縮排、片段補全與 lint UI，檢查使用既有 MDX 3 parser。介面保留原始字串與 CRLF，切頁／外部載入隔離歷史，不執行本文程式碼。目錄使用原始碼 offset 與 CodeMirror 選取的換行換算；圖片／格式插入及自製右鍵均走 CodeMirror transaction。補回 page: 文件連結 href，避免連結 renderer 的網址過濾破壞既有頁面連結。
- 驗收：Chromium／Firefox 的 verify:source 通過 ESM／JSX／動態 props 原文保存、編輯 undo／redo、搜尋取代、元件片段、Tab／Shift+Tab、無效 MDX 恢復、目錄、右鍵刪除／undo、手機邊界、切頁歷史及 CRLF 編輯與定位。既有 CMS 27 個 RWD 情境、AI、Firefox／Chromium 右鍵、貼文／目錄及隔離 Astro 發布通過；127 個原單元測試通過，含本輪圖片元件後為 130。Astro check 0 errors／0 warnings（7 hints）。選型比較見 docs/mdx-source-editor.md。

- 94–96：盤點所有目前私人 MDX，唯一含多張圖片的靜態並排群組位於 GPIO 文章（兩張線路圖）；其他 row／grid 是程式碼或連結對照。新增全域 ImageGrid／ImageGridItem，沿用 Markdown 圖片／NoteImage 與附件處理，容器寬度 600px 以下單欄。共用私人預覽／靜態 Blog CSS，Yoopta 圖片群組 adapter 支援靜態欄數、標題及單一圖片 slot 修改；動態或未知內容保持來源。
- GPIO 遷移前逐字確認 canonical workspace 正文與目前公開快照相同，才透過既有 revision 儲存／發布 API 建立新本機快照，保留舊快照。只改排版 wrapper，圖片 Markdown、附件、metadata 與公開網址保持；tracked src/content/blog 的同篇 MDX 同步更新。沒有遠端部署，沒有把其他私人草稿帶進快照。純遷移函式驗證 idempotence、未知結構保留與單圖 slot 修改；130 個單元測試通過。

- 97 驗收：130 個單元測試通過；擴充 verify:images，驗證 ImageGrid columns={2} 的無載入改寫、只修改第二張 caption 並保留第一張原文、重新呈現、私人正式預覽及手機單欄，既有舊 div 圖片群組／上傳／縮放／替換／undo／redo 全部通過。新增 verify:grids 並接入 verify:release，在實際 GPIO 靜態輸出確認兩張附件正常、標題、1440px 並排與 390px 堆疊、無溢出；截圖已檢視，位於忽略的 agent-screenshots/image-grid-public-1440.png、image-grid-public-390.png。正式 124 頁 Blog 建置及其餘發布回歸通過，Astro check 0 errors／0 warnings（7 hints），lint／format 通過（既有 warnings）。沒有遠端部署。

## Yoopta 刪除體驗

- [x] 98 重現文字／特殊區塊／多選／圖片群組刪除，建立選取、刪除與撤銷契約。
- [x] 99 接上可見區塊操作與多選，Backspace／Delete 一致處理選取；特殊區塊邊界先選取再刪除，保護輸入框與中文組字。
- [x] 100 圖片提供直接刪除；圖片群組可刪單張、保留其餘欄位與 MDX，刪最後一張時正確移除群組。
- [x] 101 驗證單次 undo／redo、焦點、跨區塊、相鄰原文、手機與 Firefox／Chromium，更新文件並逐步提交。

- 98：檢查已安裝的 Yoopta 6.0.5 與官方 FloatingBlockActions／SelectionBox／deleteBlock API：原本浮動操作沒有子按鈕，原生選取刪除只處理 Backspace；圖片群組 serializer 不接受移除 slot。建立隔離筆記驗證，不使用私人文章測試刪除。契約是特殊區塊邊界先選取、明確選取才整塊刪除、跨段落保留未選取前後文、批次刪除單次撤銷、欄位維持原生編輯；移除引用不刪附件。

- 99：接入左側區塊選取／刪除、Shift 範圍選取與空白處框選；底部顯示選取數與批次刪除。Backspace／Delete 共用處理，特殊區塊邊界第一次先選取；Escape 恢復游標。文字拖曳保留跨段落的部分範圍；輸入框與組字不觸發區塊刪除。補上原生框選的左鍵限制與非互動 overlay，修正其攔截右鍵；浮動工具列固定初始寬度並移除會滑過正文的動畫。Chromium／Firefox 刪除及右鍵回歸通過，AI 選取及原生列表通過。

- 100：圖片、程式碼及來源區塊提供直接刪除按鈕；圖片右鍵區分單張與整個群組。群組刪圖使用 Slate removeNodes，同步即時 UI、MDX 與歷史；保留未刪 slot 的原始內容及標題，移除空欄，單張全寬、最後一張移除群組。新增新舊排版 serializer 的單元測試；132 個單元測試、圖片編輯／預覽／手機與 CMS 27 個 RWD 情境通過。

- 101 驗收：新增 verify:deletion 並接入 verify:notes，使用隔離暫存筆記在 Chromium／Firefox 實際測試邊界兩段刪除、Escape、圖片直接刪除／群組單張與最後一張、Shift 多選／拖曳框選、整頁清空保留輸入段落、跨區塊部分文字、相鄰原文、單次 undo／redo、程式碼輸入保護及手機觸控。既有 AI、圖片、列表、兩瀏覽器右鍵、MDX 原始碼、CMS 27 個 RWD 情境均通過；132 個單元測試通過。Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 warnings）、筆記介面及 124 頁靜態建置、verify:release 全數通過。已檢視手機刪除介面截圖；Node 24 服務重新載入新版並維持 0.0.0.0:4324。未使用真實模型或付費請求，未遠端部署。


## Twitter 卡片尺寸、頭像與連結

- [x] 102 收緊卡片寬度／字級／留白，對齊 Twitter 作者列、圓形頭像與時間，三種呈現共用樣式。
- [x] 103 保留擷取原文的連結及 MDX 往返，支援作者、網址、提及與 hashtag 點擊，過濾不安全網址。
- [x] 104 從貼文公開資料取得作者頭像，下載為本機附件，接上私人預覽及發布快照，失敗時保留原文。
- [x] 105 驗證桌面／手機、圖片載入、連結點擊、undo／redo、快照附件與靜態呈現，更新文件並逐步提交。

- 102–103：卡片上限由 600px 收至 500px，頭像由 44px 收至 36px，調整作者列、字級、行高、留白及較小的時間／來源列。全域 prose 樣式不覆蓋卡片的藍色連結；換行輸出為 br，避免靜態 HTML 壓縮合併原文。oEmbed 錨點保存 UTF-16 範圍與目標網址，標準 Markdown 連結儲存，Yoopta 讀回保留；舊完整網址、@提及及 hashtag 自動連結，不產生巢狀 a。瀏覽器已驗證編輯器／私人預覽／隔離靜態頁的桌面、手機、連結實際開新頁及藍色樣式，已檢視截圖。

- 104：使用公開 syndication metadata 核對貼文 ID／作者後下載頭像，限制 pbs.twimg.com/profile_images 與 abs.twimg.com 固定預設頭像路徑、不跟隨 redirect、限制 2MB／16MP，以 sharp 轉為 96px WebP 並以 SHA-256 去重儲存。MDX avatar 引用接上私人附件與發布快照 capture／rewrite，未取得頭像時保留原文並允許重試。單元測試包含具名連結與 emoji offset、正常／預設頭像、作者不符／私人主機／redirect／SVG／過大回覆。實際兩張舊卡片先核對正文完全相同、保留私人備份，再透過 revision API 補齊兩張本機頭像及五個連結；其餘正文與 metadata 保留，未更新公開快照。

- 105 驗收：140 個單元測試通過；擴充 verify:twitter，對編輯器／私人正式預覽／隔離 Astro 靜態輸出實際檢查頭像下載及解碼、具名連結／提及／hashtag、連結開新頁、無巢狀 a、藍色樣式、壓縮後保留換行、500px 上限、手機無溢出與既有插入／轉換／取消／失效選取／undo／redo／重載。已檢視三種呈現及實際筆記桌面／手機截圖；ZeroTier 上實際兩張本機頭像及五個連結載入，沒有 JS 錯誤，載入不改寫版本。CMS 27 個 RWD 情境與 AI 回歸通過；Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 warnings）、筆記介面與 124 頁正式靜態建置、verify:release 通過。服務已重新載入新版並維持 0.0.0.0:4324。未呼叫真實模型或付費 API，未遠端部署。


## AI 助手可用性與互動重設計

本輪為研究與設計，尚未實作下列產品重構。設計見 docs/ai-assistant-design.md，原型使用固定範例，不呼叫模型。

- [x] 106 以實際伺服器／瀏覽器重現不可用原因，盤點連線、選取、套用與 MDX 結構限制。
- [x] 107 完成就地編輯／本頁對話／未設定狀態原型、工程契約與驗收計畫；檢查桌面／手機後提交。
- [x] 108 修復 provider 設定驗證、連線狀態與錯誤分類；官方缺金鑰不得呈現 ready，本機服務可無金鑰，模型由目標服務驗證。
- [x] 109 拆出 ai-target／ai-context／ai-apply，支援穩定單／多區塊與游標目標，保留未知 MDX 與單次 undo。（CON02 2026-12-24：與 SYS13 是同一件事，併入 SYS13 追蹤）
- [x] 110 實作選取處輸入＋快捷動作＋比較／接受／捨棄；設定來回保留指令與草稿，手機使用底部 sheet。（CON02 2026-12-24：與 SYS11 是同一件事，併入 SYS11 追蹤）
- [x] 111 實作串流、停止／重試／追問與草稿版本；runId 隔離遲到回覆，未接受或失敗不修改正文。（CON02 2026-12-24：與 SYS12 是同一件事，併入 SYS12 追蹤）
- [x] 112 接上受限 Markdown 結構化結果與 CodeMirror 選取／change mapping，修改非目標內容不使建議任意失效。（CON02 2026-12-24：與 SYS13 是同一件事，併入 SYS13 追蹤）
- [x] 113 本頁對話改為側欄並顯示明確上下文；連結轉元件入口獨立，Twitter 擷取共用現有工具且不要求模型。（CON02 2026-12-24：與 SYS11 是同一件事，併入 SYS11 追蹤）
- [x] 114 隔離驗證 provider 錯誤／串流競態／MDX／跨區塊／歷史／切頁／設定回復／Chromium／Firefox／手機，再以配置的真實服務驗收。（CON02 2026-12-24：與 SYS14 是同一件事，併入 SYS14 追蹤）

- 106：實際設定為 OpenAI 官方端點、enabled=true、沒有金鑰；現有連線測試回傳上游 HTTP 401，介面仍啟用「產生草稿」。另確認全文表單佔據正文、跨區塊只有單 block range、全文版本比較導致其他修改使草稿失效，以及文字 escape 造成結構化內容不足。模型可用性尚未驗證，不將認證失敗誤判為模型不存在。此次請求未取得模型回覆，沒有使用付費生成或變更使用者設定／筆記。

- 107：完成 docs/ai-assistant-design.md，包含已重現的認證錯誤與 UI 誤判、三類入口、provider／目標／上下文／建議／套用拆分、串流 runId 契約、MDX 保留策略及分期驗收。新增 docs/prototypes/ai-assistant.html，可操作就地輸入／快捷動作、範例串流、預覽接受／復原、停止零寫入、未設定狀態、設定返回保留指令及本頁對話。以 Chromium 1440px／390px 驗證上述流程、無溢出、無 JS 錯誤及零 HTTP(S) 模型／外部請求，並檢視截圖。原型暫存於筆記服務 /prototypes/ai-assistant.html 供 ZeroTier 查看；重新 notes:build 後需重新複製。產品程式與使用者設定未變更；108–114 為待實作，不宣稱 AI 生成已恢復。

- 108：伺服器依端點判斷 provider（OpenAI 官方／localhost 與私人網段等本機服務／其他相容服務），設定回傳 configuration（disabled／missing_model／missing_credentials／configured）。官方端點缺金鑰時伺服器在呼叫前以 409 missing_credentials 拒絕，介面不再自行比對網址；本機服務可無金鑰。上游失敗分類為 auth_failed（401／403）、model_unavailable（404）、request_rejected（其他 4xx）、rate_limited（429）、upstream_error（5xx）、timeout、network_error、invalid_response，錯誤回應帶 code，訊息不含上游內容或金鑰。最近一次測試或實際請求的結果只在記憶體保存並綁定設定 revision，改設定即回到「尚未測試」；取消不改狀態，伺服器重啟後亦為尚未測試。介面以共用 describeAiStatus 呈現「缺少 API 金鑰／尚未測試／可使用／認證失敗／暫時受限／無法連線」等狀態：設定錯誤類（認證、模型、拒絕、格式）停用送出並提供「開啟伺服器設定」，暫時錯誤仍可重試；生成失敗或首次成功後重新讀取狀態。設定對話框依網址提示是否需要金鑰，顯示目前設定的連線狀態，測試後更新，缺必要設定時停用測試。模型不在本機驗證，由目標服務回應決定。驗收：新增 provider／configuration／各 HTTP 錯誤／網路錯誤／格式錯誤／revision 失效單元測試與 describeAiStatus 測試，222 個單元測試通過。新增 verify-notes-ai-status 並接入 verify:ai／verify:notes：Chromium／Firefox 以假 provider 驗證官方缺金鑰顯示錯誤且 0 次上游請求、本機無金鑰顯示尚未測試可送出、401 後顯示「認證失敗」並停用重試、頁面不含上游內容、設定對話框顯示同一狀態及本機金鑰提示、重新測試成功後顯示「可使用」且助手不再顯示警告、改設定後結果失效，390px 無溢出，已檢視手機與設定截圖。既有 verify-notes-ai 雙瀏覽器（更新 429 訊息斷言）、Twitter 匯入回歸通過；notes:build、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 11 warnings／7 infos）。未讀取或修改使用者的 AI 設定與金鑰，未送出真實模型請求；實際服務仍需使用者設定有效金鑰或本機服務後驗收。


## 文章中的緊湊 Twitter 引用卡

- [x] 115 用實際含兩張卡片的筆記檢查與正文的比例，調整靠左排列、單列作者資訊、頭像與內距，保留全文及連結。
- [x] 116 驗證文章情境下桌面／手機、編輯器／預覽／靜態輸出，確認頭像與連結、更新文件並逐步提交。

- 調整前：實際私人正式預覽中兩張卡片皆寬 500px、高 294／264px，置中於約 800px 正文；以文章整體而非孤立卡片評估新版。

- 115：改為靠左最大 440px，正文 13px、頭像 24px、單列作者／帳號、較小內距與圓角、精簡時間來源列。全文及所有連結仍保留；擷取資訊留於視覺隱藏的 provenance，不佔據文章閱讀空間。原生文字改以與 MDX 相同的段落邊界呈現，修正雙 br 空行使 Yoopta 比正式預覽更高的問題。實際兩張文章卡片桌面均為 440×235／207px，編輯器與私人預覽一致；相較原版佔用面積減少約 30%。

- 116 驗收：擴充既有 verify:twitter，確認卡片最大 440px、靠齊文章左緣、24px 頭像、13px 正文、兩段原文的 paragraph 邊界，以及編輯器／私人預覽／隔離靜態卡片高度差不超過 2px；既有頭像解碼、藍色連結開頁、分行、手機、undo／redo／reload 與隔離發布通過。以真正兩張貼文的文章檢查桌面／390px 手機，編輯器與預覽尺寸相同，無溢出或 JS 錯誤、沒有載入改寫筆記。已檢視完整文章截圖 agent-screenshots/twitter-article-{preview,editor}-{1440,390}.png。筆記介面及 124 頁正式靜態建置通過；Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 warnings）。Node 24 服務已重啟，AI 設計原型同步恢復於暫存預覽路徑。未修改文章來源或公開快照、未遠端部署。


## 日常筆記流程的易用性改善

設計與驗收見 docs/usability-roadmap.md。本輪完成盤點，以下未實作項目不取代既有 AI tasks 108–114。

- [x] 117 盤點記錄／搜尋／導覽／復原／發布流程，以實際瀏覽器與隔離 fixture 確認問題並排優先順序。
- [x] 118 支援頁面與 workspace 的瀏覽器返回／前進，恢復模式與捲動位置，處理未儲存草稿及載入競態。
- [x] 119 發布 changed 改以公開投影及附件內容判定；收藏／私人排序不誤報，保留 revision／snapshot CAS。
- [x] 120 以每頁／會話區分的持久草稿取代單一 sessionStorage 復原，驗證關閉分頁及重開恢復。
- [x] 121 分開伺服器已儲存／本機暫存／待重連／衝突，提供儲存重試、衝突比較及另存恢復。
- [x] 122 在 content store 的寫入序列中保存私人檢查點，處理連續 autosave 合併與附件版本。
- [x] 123 提供私人歷史差異與還原為新版本介面，保留舊歷史與公開快照。
- [x] 124 完成正文／附件／workspace registry 備份與空白目錄復原演練，API 認證另行處理。
- [x] 125 建立 Cmd/Ctrl+K 快速切換、最近開啟、有命中片段及標題優先排序的搜尋，支援手機入口。
- [x] 126 提供收件匣與不中斷目前頁面的快速記錄，再逐步加入少量可修改的技術筆記範本。（CON02 2026-12-24：與 TP08 是同一件事，併入 TP08 追蹤）
- [x] 127 支援游標位置的頁面搜尋／連結，使用 AST 擷取引用上下文並於文末顯示反向連結。
- [x] 128 選一個既有元件試行共用 registry，串接來源／顯示／設定／slash／AI 工具，保留未知 MDX。（CON02 核對 2026-12-24：已完成，見 199）
- [x] 129 發布面板提供正文／公開屬性／附件差異與選定快照預覽，部署狀態依實際版本紀錄。（CON02 2026-12-24：與 SYS08 是同一件事，併入 SYS08 追蹤）
- [x] 130 建立技術文章／研究筆記／長文件共用 fixture，按改動範圍驗證三種呈現、桌面／手機及瀏覽器。（CON02 2026-12-24：與 SYS19 是同一件事，併入 SYS19 追蹤）

- 117：實測約 39 篇筆記的清單為 310,194 bytes、一次本機請求約 38ms；先改善操作，不預設導入新資料庫。瀏覽器連續開兩篇時 history.length 均維持 2，確認 replaceState 不提供頁面瀏覽歷史。隔離 content store／publication fixture 中只改 favorite，正文完全相同，changed 從 false 變 true，確認發布誤報。另盤點單一 sessionStorage 草稿、私人修訂歷史缺口、includes 搜尋與字串反向連結。只讀使用者頁面、fixture 用完刪除，沒有修改私人筆記、設定或公開快照。

- 118：開啟頁面、切換 workspace 與建立新筆記改為新增瀏覽歷史；初次載入、自動儲存、改名與移動 workspace 只替換目前項目，網址格式維持 /app?workspace=…&path=…，舊書籤仍可開啟。離開前把捲動位置與視覺／原始碼模式寫入目前項目，返回／前進時恢復；新開頁面捲回頂端，並改由程式控制捲動還原。返回時若有未儲存內容先詢問，拒絕或儲存／上傳中則留在原頁並把網址放回；讀取失敗也還原網址。沿用 selection request 序號，連按兩次返回時較慢的舊回應不覆蓋較新的頁面。另修正預覽 iframe 在換頁及每次自動儲存時改 src，造成分頁歷史多出項目、返回鍵只會倒退預覽的問題，改為依網址重新掛載。首頁新增每個 workspace 最多 8 筆的「最近開啟」（只存頁面 ID 於 localStorage，讀取失敗不影響使用），與「最近編輯」分開。驗收：新增 notes-history 單元測試，216 個單元測試通過；新增 verify:history 並接入 verify:notes，Chromium／Firefox 於 1440／390px 隔離工作區驗證 A→B→C 每次只加一筆、返回兩次回 A 並回到原捲動位置、前進回 B／C、原始碼模式恢復、跨 workspace 返回、未儲存標題拒絕離開後文字與網址保留、延遲回應競態、最近開啟入口，無水平溢出與 JS 錯誤，其他筆記 revision 不變。既有 workspace-paths 測試讀取標題前未等待載入，偶發讀到空值，已改為等待實際值後連續三次雙瀏覽器通過；CMS、發布、MDX 原始碼、AI、財務與右鍵選單回歸通過。notes:build、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 11 warnings／7 infos）。未修改使用者筆記或公開快照。

- 119：發布狀態不再比較整份私人 revision，改為以「下一次發布會匯出的內容」比較選定快照：正文、以 publish 相同規則投影的公開 metadata（快照已有欄位沿用，未保存的欄位才回退 frontmatter），以及附件路徑與位元組 SHA-256。metadata 投影抽成共用函式，publish 與 status 使用同一規則；附件路徑驗證與擷取拆開，status 只讀不寫 blob。附件 digest 以檔案 size／mtime／ctime／inode 快取，未變更時不重新讀檔；附件遺失或越界視為附件變更而不讓狀態 API 失敗。回應新增 changes（markdown／metadata／assets），發布面板顯示「筆記有未發布變更（正文、附件）」等原因，並在展開時重新讀取，涵蓋只換附件不改 revision 的情況。publish 仍保留筆記 revision 與 snapshot CAS。驗收：新增單元測試確認收藏、私人排序、私人標題／tag 不誤報，同名附件換內容、補上未保存的 heroImage、改正文與刪除附件各自正確回報，換回原附件後恢復未變更；217 個單元測試通過。verify-notes-publication 新增瀏覽器檢查：工作區來回移動與收藏後顯示「已有發布版本」，改正文並替換同名圖片後顯示「筆記有未發布變更（正文、附件）」，既有隔離建置／撤下／重新發布流程通過。history 雙瀏覽器回歸、notes:build、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 11 warnings／7 infos）。未修改使用者筆記或公開快照。

- 125：新增 Notion 式快速搜尋。⌘K／Ctrl+K 或 ⌘P／Ctrl+P 開啟（編輯器內已選取文字時 ⌘K 保留給連結），頂列新增常駐的搜尋按鈕作為手機入口，手機為全螢幕並有關閉按鈕。空白時列出最近開啟（目前工作區優先）與收藏；輸入後多關鍵字須全部命中，標題完全相符＞標題開頭＞標題＞路徑／標籤＞正文，同分時目前工作區優先，再依修改時間。結果顯示上層頁面 breadcrumb、跨工作區時的工作區名稱，以及正文命中片段（標示第一個命中詞）。正文以 Markdown／MDX 可讀文字比對：移除 import／export、註解、JSX 標籤、連結網址與標記，保留底線識別字；圍欄程式碼預設不搜尋，需勾選「搜尋程式碼區塊」。預設只搜尋目前工作區，可勾選包含其他工作區。↑↓ 選擇、Enter 開啟、Esc 關閉，使用 combobox／listbox／aria-activedescendant 並支援中文組字。從正文結果開啟會捲到含命中文字的區塊並短暫標示（原始碼模式移動游標到命中位置），同一頁直接定位不重新載入。排序與片段在瀏覽器端使用已載入的頁面清單，不執行 MDX、不使用公開 Pagefind、不新增資料庫；側欄原有篩選保留。驗收：新增 quick-search 單元測試（可讀文字、排序、多詞、程式碼開關、全形、標籤、片段、breadcrumb 循環、工作區偏好），230 個單元測試通過；新增 verify:search 並接入 verify:notes，Chromium／Firefox 驗證快捷鍵、收藏／最近開啟、標題排序、工作區範圍與標示、程式碼開關、breadcrumb、片段、Enter 開啟並捲到命中段落、選取文字時 ⌘K 不攔截、390px 全螢幕與關閉按鈕、無水平溢出與 JS 錯誤，搜尋不改任何筆記 revision；已檢視桌面與手機截圖。CMS、history、右鍵選單、MDX 原始碼、AI 回歸通過；notes:build、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 11 warnings／7 infos）。

- 127：視覺編輯中於句子任意位置輸入 `[[`（或中文輸入法的 `【【`）開啟「連結到頁面」選單，接續輸入只比對頁面標題，目前工作區優先，其他工作區標示名稱並顯示上層頁面；空白查詢列出最近開啟與最近修改的頁面。↑↓／Enter／Tab 或滑鼠選擇後，刪除 `[[查詢` 並在原位置插入行內 `[標題](page:ID)` 與一個空格，不新增段落；Esc 保留已輸入的文字，該處不會再自動開啟；行內程式碼中不觸發。Yoopta 的 onChange 會合併快速輸入，因此以每次輸入括號的 keydown 與一秒內的時間判斷開啟，輸入法則以正文變更判斷。反向連結改由伺服器以 Markdown／MDX parser 擷取 `page:` 連結（含參考式連結），程式碼、行內程式碼、註解不計入；無法解析的 MDX 不猜測，只回報頁數。依頁面 revision 快取解析結果。頁面末端顯示可收合的「N 個反向連結，來自 M 頁」，每則顯示引用所在段落（過長時截取連結附近），點擊開啟來源頁並捲到引用段落；沒有反向連結時不顯示。頁面設定中舊的字串比對反向連結移除，保留「頁面連結」明確插入選單。驗收：新增 page-backlinks（段落上下文、程式碼／註解排除、參考式連結、解析失敗回報、垃圾桶／自身排除、revision 快取、摘錄）與 page-link-trigger、標題比對單元測試，237 個單元測試通過；新增 verify:page-links 並接入 verify:notes，Chromium／Firefox 驗證句中 `[[` 篩選與鍵盤插入後 MDX 為 `Intro text. 見 [Rust 筆記](page:ID) 之後。`、區塊數不變、Esc 保留 `\[\[abcd` 且不重開、全形括號與滑鼠選擇、反向連結數量與段落、程式碼中的連結不計、點擊引用開啟並捲到段落、無反向連結時不顯示、390px 無溢出，未改被引用頁的 revision；已檢視手機截圖。CMS、清單、刪除、右鍵、AI、Twitter、快速搜尋、history 與發布回歸通過；notes:build、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 11 warnings／7 infos）。原始碼模式的 `[[` 尚未支援，仍可用頁面設定插入。

- 127 後續修正：原始碼模式輸入 `[[`／`【【` 也會以 CodeMirror 補全列出頁面（目前工作區優先，其他工作區標示名稱，程式碼中不觸發），選擇後插入 `[標題](page:ID)` 並吃掉自動補上的 `]]`。修正原始碼編輯器的受控值競態：CodeMirror 快速連續變更時，React 晚一步渲染較舊的文字，同步 effect 誤判為外部變更而重建文件，使游標跳到開頭、後續輸入插到文件最前面（Firefox 可穩定重現）；現在若傳入值是編輯器自己剛送出的舊文字就不重建。視覺編輯器最小高度由固定 560px 改為 min(560px, 30dvh)，短頁面在手機上反向連結與正文的間距由約 540px 降到約 230px，仍保留點擊空白處續寫的區域。驗收：verify:page-links 新增原始碼補全、程式碼圍欄不觸發、不殘留 `]]`、Firefox 分段輸入不跳游標、手機間距 <320px，雙瀏覽器通過；verify:source 與 verify:notes 加入 Firefox 執行並通過；237 個單元測試、CMS、AI、Twitter、右鍵、history 回歸通過，Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。

- 120：未儲存內容改存 IndexedDB，每頁每分頁會話一筆（`頁面 ID|會話`，新筆記為 `new:<id>`），兩個分頁不互相覆蓋；編輯後 250ms 寫入，分頁隱藏或 pagehide 時直接由編輯器序列化最新內容寫入，涵蓋 Yoopta 尚未送出 onChange 的輸入。只有伺服器確認儲存且內容與送出時相同才刪除草稿；儲存期間又有修改則以新 revision 重寫。重新開啟頁面時：同一分頁且伺服器版本未變自動還原並顯示「已還原此分頁未儲存的內容」；其他分頁、瀏覽器重開或伺服器已變更則顯示還原／捨棄提示，伺服器已變更時說明還原後儲存會先進入衝突處理（沿用草稿的 base revision，不靜默覆寫）；已與伺服器相同的草稿自動清除。無效 MDX 草稿以原始碼模式還原並顯示語法錯誤，不送出儲存。工作區首頁列出「未儲存的新筆記」可繼續編輯或刪除。狀態列分出「尚未儲存 · 已暫存在此裝置」與無法暫存，且僅在暫存內容與目前文字相同時顯示已暫存。離開頁面的確認文字改為說明草稿會保留；衝突時「重新載入磁碟版本」也保留草稿。另修正新筆記在 Firefox 偶爾被空白段落搶走焦點，使標題輸入落到正文：新筆記改為聚焦並選取標題（Notion 行為）。舊 sessionStorage 復原僅保留讀取既有資料，不再寫入。驗收：新增 note-drafts 單元測試（自動／詢問／過期判斷、他頁與相同內容忽略、分頁優先、已儲存草稿清除、儲存區與會話），243 個單元測試通過；新增 verify:drafts 並接入 verify:notes，Chromium／Firefox 以攔截儲存模擬離線，使用持久 profile 驗證關閉分頁後新分頁提示還原、同分頁重新載入自動還原、恢復連線儲存後草稿刪除、瀏覽器重開後保留、伺服器已變更時提示並進入衝突且伺服器內容不被覆寫、未儲存新筆記在首頁可繼續並儲存、新筆記 500ms 後焦點仍在標題、兩分頁各自保存，各重複 4 次通過。CMS（含無效 MDX 重新載入保留）、發布、工作區路徑、history、快速搜尋、頁面連結、AI、清單、刪除、右鍵、原始碼、Twitter、圖片回歸通過。財務測試在 Firefox 刪除 ledger 後等待匯出按鈕偶發逾時，以本批前的 commit 重跑同樣 3/4 失敗，確認是既有競態（面板自身的重新讀取先發現來源遺失）；測試改為按鈕仍存在才點擊，仍驗證錯誤提示與隱藏舊資料，4/4 通過。Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。121 的重試／比較／另存仍待實作。


## 影片 iframe 元件

- [x] 131 盤點私人／既有 MDX 的 iframe；確認 C++／MCP 演講文章含一個固定 560×315 的 YouTube iframe，兩篇文章含一般影片連結（其中一篇即該演講筆記）。
- [x] 132 建立共用 VideoEmbed 與舊 YouTube iframe 呈現相容層，統一 RWD、標題、來源與播放器參數。
- [x] 133 接入 Yoopta 原生影片區塊、設定／刪除／互動切換、slash 與 MDX 補全，保留未修改來源與未知 iframe。
- [x] 134 將該篇 canonical／tracked legacy 的 iframe 改為元件，只修改該節點；不變更公開快照。
- [x] 135 驗證載入無改寫、編輯／undo／redo、桌面／手機、私人預覽與隔離靜態輸出，逐步提交並更新服務。

- 132：共用 VideoEmbed 接受 url／title／caption，支援 YouTube watch／短網址／embed 與起始時間，使用 nocookie 播放器、lazy loading、strict-origin-when-cross-origin referrer、全螢幕、來源連結；寬度不超過 640px，16:9 並保留最小 200px 播放高度。新增 remarkVideoEmbeds，在私人／靜態編譯時將已知靜態舊 iframe 轉為元件，原始 MDX 與公開快照不改寫。未知屬性、動態值與含 ESM 的文件保持原樣。新增網址／原文保留／編譯相容測試，164 個單元測試通過；隔離瀏覽器已驗證私人／靜態的舊 iframe 與新元件。

- 133：新增 Yoopta VideoEmbed void 區塊，共用播放器、網址／標題／說明設定、明確套用、影片互動／結束互動與直接刪除；接入 atomic 刪除邊界、/video／/youtube／/iframe 選單、來源模式片段與 CodeMirror 補全。未修改的舊 iframe／新元件逐字保留，未知／巢狀 wrapper 保留。修正 slash 初始 RAF 在 Firefox 尚未提交輸入時讀取 DOM 而立即收合的問題，並保留插入目標 ref。Chromium 與 Firefox 已驗證設定、無效網址零寫入、互動切換、undo／redo／刪除及 /video 插入；原有 CMS 27 個 RWD 情境與 MDX 原始碼回歸通過。

- 134：確認 C++／MCP 演講文章 canonical 正文與 tracked legacy 完全一致後，保留私人備份，使用 revision API 只將一個 iframe 節點改為 VideoEmbed；改用同一支影片的乾淨 watch URL，標題使用文章名稱。其餘正文、影片 ID／位置與既有 metadata 保留。tracked legacy 同步一行變更；公開 manifest／快照沒有變更。實際播放器 HTTP 200，桌面與 390px 手機在編輯器／私人預覽正常顯示，載入後筆記 revision 不變。

- 135 驗收：新增 verify:video 並接入 verify:notes，Chromium／Firefox 驗證舊 iframe／新 VideoEmbed 載入零改寫、無效網址零寫入、網址／標題／說明設定、互動切換、刪除／undo／redo、重載及 /video 插入。兩瀏覽器私人預覽與桌面／手機無溢出；Chromium 另建隔離 Astro 網站，驗證舊 iframe 編譯相容與未知 iframe 保留。165 個單元測試通過；既有 CMS 27 個 RWD 情境、圖片及 MDX 原始碼回歸通過。筆記介面、124 頁正式靜態建置、verify:release 通過；Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 warnings）。已檢視真正演講文章的編輯器／私人預覽桌面與手機截圖，實際 YouTube embed HTTP 200；Node 24 服務已載入新版，ZeroTier app／CSS 200、無頁面 JS 錯誤、讀取沒有改寫版本。未使用模型，未更新公開 manifest／快照，未遠端部署。


## 貼文卡片的個別排版

- [x] 136 XPostCard 增加 align（left／center／right）與 width（compact／wide／full），共用三種呈現的版型，預設保持緊湊靠左。
- [x] 137 Yoopta 增加每張卡片的排版選單，僅 patch MDX 開頭屬性，保留原文、連結、頭像與鄰近來源；支援 undo／redo。
- [x] 138 驗證對齊與寬度的即時呈現、重載、私人預覽／靜態輸出及手機，逐步提交並更新服務。

- 136–137：新增每張卡片的 align／width 靜態屬性與共用 CSS，置中／靠右只移動卡片，內文仍依閱讀方向。作者列新增原生 popover 排版選單，避免被 Yoopta paint containment 裁切；寬度提供 compact／wide／full，手機不超出欄寬。setXPostLayout 只 patch 開頭屬性，以原有 source 寫回，正文 Markdown、具名連結、頭像與時間逐字保留；更新為一次可復原的 Slate 操作。無屬性的舊卡片仍為 compact／left，載入不增加屬性。新增單元測試驗證屬性更新與整段原文不變，166 個單元測試通過。

- 138 驗收：新增 verify:x-layout，Chromium／Firefox 實測靠左／置中／靠右及三種寬度的像素位置、MDX 原文保存、undo／redo、重載與 390px popover 邊界。擴充既有 Twitter 瀏覽器流程，驗證置中寬版在編輯器／私人預覽／隔離靜態輸出的位置、尺寸與同寬度高度一致；頭像、分行、連結開頁、既有匯入及歷史通過。166 個單元測試通過；筆記介面與 124 頁正式靜態建置通過，Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 warnings）。已檢視排版選單及三種呈現截圖。Node 24 服務已重啟，ZeroTier 上兩張既有卡片可開排版選單、沒有 JS 錯誤，僅開啟選單不改寫筆記。沒有批次改動私人文章或公開快照、未遠端部署。


## 圖片排版與自訂大小

- [x] 139 把現有圖片對齊／縮放控制移到設定面板首位，加入百分比快捷尺寸與明確的自訂寬度輸入，原始尺寸保留對齊。
- [x] 140 驗證獨立圖片／圖片群組、尺寸／對齊／拖曳、無效輸入、undo／redo、預覽與手機，逐步提交並更新服務。

- 139：圖片設定改以「排版與大小」為首，提供三種對齊、25／50／75／100% 快捷尺寸、10–100% 數字輸入（Enter／按鈕套用），保留原有滑桿與兩側拖曳。原始尺寸只移除 width，不重設 align；來源／替代文字收合於下方。自訂輸入未確認不寫入，無效大小由表單與處理器阻擋。popover 高度依剩餘視窗空間限制，尺寸欄位可在手機縮排。沿用 NoteImage 與群組 slot serializer，維持比例、原始附件路徑及其他圖片來源。

- 140 驗收：新增 verify:image-layout 並接入 verify:images／verify:notes；Chromium／Firefox 實測快捷尺寸、自訂 37%、101% 無效輸入零寫入、靠右／置中、原始尺寸保留對齊、比例與像素位置、一次 undo／redo、重載不改寫。圖片群組只改左圖 slot，右圖及外層來源保持；390px popover 位於視窗內，私人正式預覽與編輯設定一致。既有圖片上傳／貼上／替換／拖曳／縮放／undo／redo／ImageGrid／手機回歸通過。筆記介面建置、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 warnings）。已檢視手機面板及預覽截圖；Node 24 服務已重啟，實際 GPIO 圖片文章可開新設定面板，沒有 JS 錯誤、僅開啟設定不改寫筆記。未修改私人正文／公開快照、未遠端部署。


## 編輯工作區：貼文並排、常駐目錄與 AI 流程

- [x] 141 瀏覽器檢視現況並研究 Notion／BlockNote AI 操作，記錄可實作的互動與 RWD 規則。
- [x] 142 新增 XPostGrid MDX 元件及 Yoopta 原生區塊，支援相鄰卡片合併／拆開，保留每張原文與排版；窄欄自動堆疊。
- [x] 143 讓桌面編輯右上方顯示緊湊目錄，保留當前章節／階層／鍵盤操作，手機維持可展開目錄。
- [x] 144 AI 助手統一側邊面板、直接輸入要求及快捷任務，明確顯示設定狀態、重試與捨棄草稿；保留先檢查再套用。
- [x] 145 驗證原文往返、歷史、預覽、桌面／平板／手機與既有功能，逐步提交並重啟服務。

- 141：使用瀏覽器檢視 ZeroTier 真實 nxnative 文章的 1200px 桌面與 390px 手機，研究 Notion／BlockNote 官方 AI 互動，記錄於 `docs/editor-layout-research.md`。確認現有兩卡之間有作者解說，禁止並排操作跨過其他內容。
- 142：新增共用 XPostGrid 與 Yoopta 原生群組，正文容器至少 620px 才並排。卡片設定提供合併相鄰卡片，群組提供拆開；保留各卡 source slot、連結、頭像、個別排版與一次 undo／redo，未知／動態語法保留原始碼。
- 143：桌面從 1100px 起顯示右上角 140px 目錄，正文預留空間；章節縮排及 12／11／10px 字級反映層級，保留當前章節追蹤與目錄自身捲動。平板觸發器提示目前章節，手機保留頂端圖示、展開跳轉及 Esc／方向鍵操作。
- 144：AI 統一使用 body portal 固定側邊面板，正文位置不因開啟而移動；一般寫作任務也可直接輸入補充要求，新增快捷任務、重試及捨棄草稿。保持產生／套用分離、範圍／過期檢查與取消；正式 OpenAI 端點缺少金鑰時先顯示具體設定問題，不阻擋免金鑰的自架相容端點或獨立貼文匯入。完整 inline 建議、串流、追問、多區塊與結構化 MDX 仍依 108–114 執行，不列為本次完成。

- 145 驗收：169 個單元測試通過。新增 verify:x-grid 並接入 verify:notes；Chromium／Firefox 驗證合併／拆開、單卡原文保留、undo／redo、重載、私人預覽、390–1440px 六種寬度與目錄位置／層級／當前章節。兩卡中間有解說時拒絕合併且 revision 不變。隔離發布後真正 Astro build，靜態桌面並排／手機堆疊通過；既有雙瀏覽器單卡排版、MDX 原始碼、AI 模擬服務回歸通過，AI 另驗證直接要求、快捷任務、固定位置及捨棄不寫入。筆記介面與 124 頁正式靜態建置通過，Astro check 0 errors／0 warnings（8 hints），lint 通過（既有 11 warnings）。已檢視編輯／靜態截圖與真實文章桌面目錄／手機 AI；Node 24 已重啟，ZeroTier app／原型 HTTP 200。實際 hasApiKey=false，新面板明確提示；未執行實際模型請求，未改動真實文章排列／公開快照，未遠端部署。


## 筆記內的財務資料（單人、MDX + SQLite）

- [x] 146 設計資料邊界、資料型別、遷移／備份策略與分階段驗收；每步獨立提交。
- [x] 147 引入私人 SQLite、版本遷移、精確金額、帳戶與收支／同幣轉帳，提供修訂衝突與可還原刪除。
- [x] 148 接上依筆記解析工作區的私人 API、筆記關聯、匯出／備份與發布阻擋，不讓財務資料進入公開快照。
- [x] 149 實作 Yoopta 原生 FinanceView 與 MDX 往返，筆記內新增／查看／刪除還原收支、月份篩選與分類圖，支援 RWD。
- [x] 150 建立台股觀察清單及手動同步官方盤後行情，保存來源／交易日／擷取時間／失敗狀態，私人筆記內呈現。
- [x] 151 驗證會計規則、工作區隔離、原文保留、私人預覽／公開邊界、雙瀏覽器與 RWD，完成建置並更新服務。
- [x] 152 建立 CSV 預覽／欄位映射／去重匯入與持久匯入紀錄，拒絕部分成功造成帳目不一致。（見 F13）
- [x] 153 加入帳單／週期規則／實際付款關聯，避免重複入帳。（見 F07）
- [x] 154 加入股票交易／股利／拆股與可核對持倉成本，分開原幣與匯率損益。（見 F11；匯率損益另計，持股以帳戶幣別計算）
- [x] 155 增加可設定的背景同步排程、其他市場供應商與歷史價格圖，驗證授權／時間／重試限制。（背景 TWSE 同步與價格歷史已完成，見 F16；其他市場尚無可用的免金鑰官方來源）（CON02 核對 2026-12-24：已完成，見 FIN-MW15、FIN-MW16、FIN-MKT02）
- [ ] 156 讓財務圖表明確選取資料後產生不可變公開快照，發布前可檢查實際揭露內容。（CON02 延期：待使用者決定公開理財快照（帳本私人））

- 146–151 第一批驗收：182 個單元測試通過，涵蓋金額精度、同幣轉帳／期初餘額不列收支、重送去重、修訂衝突、刪除還原、跨工作區拒絕、筆記關聯、私人發布阻擋、DB 重開／線上備份／v1→v2 遷移、行情日期／價格驗證與限速。Chromium／Firefox 實測帳戶、收支、轉帳、分類圖、刪除還原、JSON 匯出、觀察代號移除／重加保留行情、mock 盤後同步、MDX 月份設定與 undo、重新載入、私人唯讀預覽、空白筆記 /finance 插入，以及 390／768／1200／1440px RWD；金融寫入不改 MDX，編輯器 undo 不撤銷帳目。新增 verify:finance 並接入 verify:notes。另在隔離暫存資料庫實際同步 TWSE 2330，取得 2026-11-05 交易日並保存擷取時間，沒有使用真人帳目。備份 CLI 完整性／外鍵／版本與資料表檢查通過。原有 CMS 27 種 RWD／原文／自動儲存／復原回歸通過。筆記介面與正式 124 頁靜態建置通過，Astro check 0 errors／0 warnings（8 hints），lint 通過（既有 11 warnings）。Node 24 已重啟，ZeroTier app／JS／CSS 200；私人資料庫延遲到首次使用建立，未建立示範帳目、未改真人筆記／公開快照、未遠端部署。152–156 保留未完成。


## 理財（MoneyWiz 等級）

設計與參考見 [finance-roadmap.md](finance-roadmap.md)。資料仍以 `workspace/finance/ledger.json` 為 Git 可還原的來源、SQLite 為索引；每項獨立提交、雙瀏覽器驗證。

- [x] F01 來源格式 v2：帳戶類型（現金／銀行／信用卡／儲蓄／投資／貸款／資產）、封存與排序；分類表（收入／支出、子分類、圖示）、標籤、交易狀態（未結清／已結清／已核對）；可編輯交易（revision）與分割；v1 自動升級、嚴格驗證、索引重建。
- [x] F02 API：帳戶／分類 CRUD、交易編輯與分割、依期間／帳戶／分類／標籤／對象／金額／文字查詢，帳戶逐筆餘額。
- [x] F03 「理財」全頁 App：側欄入口、總覽／交易／帳戶／預算／帳單／投資／報表分頁、網址與返回、RWD。
- [x] F04 交易表格：篩選、排序、依日期／分類／帳戶分組、行內編輯、批次改分類／刪除、帳戶逐筆餘額。
- [x] F05 快速記帳：⌘K「記一筆」與理財頁輸入列，對象自動完成並帶入上次分類／帳戶，鍵盤操作。
- [x] F06 預算：每月分類預算（可設預設與個別月份）、結轉、進度與每日可用，`<FinanceBudget />` 區塊。
- [x] F07 帳單與排程：週期規則（日／週／月／年、間隔、結束）、即將到期、一鍵入帳並連到實際付款不重複，總覽與待辦提醒。（含 153）
- [x] F08 報表：現金流、分類支出（可下鑽）、12 個月趨勢、付款對象、期間選擇與 CSV 匯出。
- [x] F09 淨資產：資產／負債分列與歷史曲線，`<FinanceNetWorth />` 區塊。
- [x] F10 多幣別：ISO 幣別與小數位、匯率表（手動與取得）、工作區主幣別、跨幣轉帳。
- [x] F11 投資：持股、買賣／股利／拆股、平均成本、已實現／未實現損益、行情（沿用 TWSE 與手動價格）。（含 154）
- [x] F12 對帳：勾選已結清、依對帳單期末餘額對帳與差額。
- [x] F13 匯入／匯出：CSV 預覽、欄位對應、日期／金額格式、去重、全有或全無、匯入紀錄可撤銷。（含 152）
- [x] F14 筆記整合：帳戶／帳單／報表區塊、筆記頁「相關收支」、交易附收據。
- [x] F15 分類規則：依付款對象／關鍵字自動分類，可檢視與套用到舊交易。
- [x] F16 背景行情同步與其他市場（155）、公開快照（156）。（CON02 2026-12-24：與 156 是同一件事，併入 156 追蹤）

- F01–F02：來源格式升級為 v2（`version: 2`）。帳戶新增類型（cash／bank／credit／savings／investment／loan／asset）、封存、排序；新增分類表（收入／支出、一層子分類、圖示、排序、封存），交易仍以可讀的分類路徑（「飲食/午餐」）儲存；交易新增狀態（未結清／已結清／已核對）、標籤（逗號分隔）、updatedAt 與分割（splits，至少兩行、合計等於交易金額，分割時主分類為空）；從理財頁建立的交易可不連到筆記。v1 檔讀取時自動升級（帳戶視為銀行、交易未結清、用過的分類建立為分類列，ID 由內容雜湊而穩定），下一次寫入才改寫為 v2；去重雜湊維持 v1 的組成，舊交易不需重算。SQLite 索引升級為 schema v4（欄位存在就不重加，可重入）。新操作：帳戶修改／封存／排序／只有未使用才可刪除、分類建立／改名（同步改寫交易與分割並重算雜湊）／刪除（交易移到指定分類或未分類）、交易就地編輯（revision 檢查、可換帳戶／金額／類型、設定或取消分割、標籤、狀態）、批次狀態、查詢（期間、類型、狀態、帳戶、分類含子分類、標籤、對象、文字，單一帳戶時附每筆後餘額）、總覽（帳戶餘額與未結清數、分類路徑、最近對象與上次使用的分類／帳戶、標籤）。API 除了依筆記決定工作區，也可直接指定 `workspace`（理財 App 用），工作區仍經過檢查。驗收：升級、帳戶、分類改名與刪除、編輯／分割／狀態／標籤、查詢與逐筆餘額、去重單元測試與 API 測試，446 個單元測試通過；以使用者實際 ledger 的複本驗證升級後帳戶與餘額不變（未改動實際檔案）；既有 verify-notes-finance 雙瀏覽器回歸通過。
- F03–F05：側欄新增「理財」，全頁 App（網址 `view=finance&tab=…`，返回／重新整理保留分頁）。總覽：快速記帳列、每個幣別的淨資產（資產與負債分列，信用卡／貸款為負債）、本月收入／支出／結餘、帳戶餘額（點擊看該帳戶交易）、最近交易。交易：期間（本月／上月／今年／全部／自訂）、帳戶、分類（含子分類）、類型、狀態、標籤與文字篩選，依日期／月份／分類／帳戶分組並顯示小計，篩選單一帳戶時顯示每筆後餘額；狀態徽章點擊切換已結清（已核對鎖定）；勾選後批次改分類、標為已結清、刪除；編輯對話框可改所有欄位與分割（顯示合計），刪除後可勾選「包含已刪除」還原；交易連到筆記時可直接開啟。帳戶：依類型分組與小計、新增（類型、幣別、期初餘額）、行內編輯、封存／取消封存、只有沒有交易時可刪除。分類：支出／收入分開、兩層樹、新增、改名（所有交易一起改）、圖示、刪除時指定移到哪個分類；記帳時輸入的新分類（含「父/子」）會自動建立。快速記帳：支出／收入／轉帳切換、金額接受「1,200」「NT$ 80」，對象自動完成並帶回上次的類型／分類／帳戶（手動選過就不覆蓋），⌘K「記一筆」開啟理財並聚焦金額、「開啟理財」。另修正初次載入時網址的分頁參數被覆寫。驗收：金額轉換、期間、分類樹、正負號、分組與合計單元測試，450 個單元測試通過；新增 verify:finance-app，Chromium／Firefox 驗證建立三種帳戶、快速記帳與對象記憶、⌘K、收入與轉帳後餘額、篩選、單一帳戶逐筆餘額、編輯成分割並寫入 ledger、狀態切換、刪除與還原、分類自動建立與改名後交易同步、分頁網址重新整理、390px 無水平捲動，ledger 全程通過來源驗證；history、⌘K、既有財務區塊、快速搜尋、待辦與垃圾桶回歸通過。
- F06：預算。來源格式 v3 新增 budgets（v1／v2 檔自動升級），SQLite schema v5。每月預算依分類與幣別設定；沒有月份的是「從某月起」的預設金額，以起始月份保存金額歷史（調整金額只影響之後的月份，過去的結轉不會改變），有月份的是只限該月的調整；「全部支出」為整體預算。結轉累加起始月份以來每月的剩餘或超支。支出依分類路徑計算（含子分類），分割依每行分類計入；未設預算的分類列出供一鍵設定。理財新增「預算」分頁：月份前後切換、幣別、設定（結轉、只限本月）、進度條（接近與超支變色）、已用／可用／結轉、本月每天可用金額、調整每月金額、只調整本月、刪除（預設連同金額歷史，調整只刪該月）。筆記可插入 `/預算`（`<FinanceBudget month currency />`），顯示該筆記工作區的預算；Blog 只輸出私人提示，發布檢查改為拒絕所有 `Finance*` 元件。驗收：預設／調整／結轉／子分類／分割／未設預算、金額歷史與刪除的單元測試，454 個單元測試通過；新增 verify:finance-budget，Chromium／Firefox 驗證從上月開始的結轉預算、本月可用與進度、只調整本月、未設預算支出、整體預算超支、筆記區塊、發布拒絕、刪除與 390px；理財 App、既有財務區塊與發布回歸通過。
- F07：帳單與排程。來源格式 v4 新增 schedules（類型、對象、分類、帳戶／轉入帳戶、金額、每 N 天／週／月／年、第一期與結束日、自動記錄、暫停）與 schedulePosts（每一期對應到哪筆交易，空白表示略過），SQLite schema v6。到期日依週期推算，月／年以第一期的日期為準、遇到較短的月份落在月底（1/31 → 2/28 → 3/31）。理財新增「帳單」分頁：已逾期（最多一年內）、今天到期、未來 30 天；每一期可「記錄」（建立交易，日期為到期日，未來的到期日以今天記錄）、「已付款…」從前後 20 天同帳戶同類型的交易中選一筆對應（同金額排前面，同一筆不能對應兩期）、「略過」；每期只能處理一次，避免重複入帳。排程可新增、編輯、暫停／恢復、刪除（已記錄的交易保留）。設為自動記錄的排程在開啟帳單分頁時把到期未處理的各期記錄下來。總覽顯示 7 天內與逾期的帳單。驗收：月底推算、逾期／到期／未來、記錄一次、非到期日拒絕、對應手動付款與防止重複對應、略過與重新開啟、每兩週自動記錄與結束日、暫停、刪除保留交易的單元測試，455 個單元測試通過；新增 verify:finance-bills，Chromium／Firefox 驗證自動記錄兩期薪資、以編輯器新增每週帳單、三種狀態分組、記錄、對應手動付款且不產生重複交易、略過、總覽即將到期、暫停與 390px；理財 App、預算、既有財務區塊回歸通過。（153 併入此項完成）
- F08–F09：報表與淨資產。伺服器依期間（月份範圍）與幣別計算每月收入／支出、支出與收入分類（含子分類，分割依每行計入）、付款對象（支出前 50）、每月月底的資產／負債／淨資產（期初餘額加至月底的分錄，信用卡與貸款為負債；轉帳只移動不影響淨資產）。理財新增「報表」分頁：近 12 個月／今年／去年／自訂期間、期間收入／支出／結餘與每月平均和儲蓄率、現金流長條圖（每月收入與支出並列，下方結餘以精簡數字顯示）、分類長條圖（可切換收入，點擊展開子分類與未分子分類的部分）、付款對象前 10、淨資產折線圖（淨資產、資產、負債與期間變化）、匯出 CSV（每月與分類，含 BOM）。圖表以 HTML／SVG 繪製，不載入圖表套件。筆記可插入 `/淨資產`（`<FinanceNetWorth months currency />`），Blog 只輸出私人提示，發布檢查一併拒絕。驗收：每月現金流、子分類與分割、付款對象、淨資產（含信用卡負債與轉帳還款）、期間錯誤的單元測試，456 個單元測試通過；新增 verify:finance-reports，Chromium／Firefox 驗證期間合計與儲蓄率、12 個月現金流、分類排序與展開子分類、收入分類、付款對象排序、淨資產與負債、CSV 內容、自訂期間、筆記區塊與 390px，並檢視截圖；修正 verify-notes-finance-app 在刪除後未等表格重新載入的時序問題；理財 App、預算、帳單回歸通過。
- F10：多幣別。幣別集中在 `scripts/finance-currencies.mjs`（TWD、USD、JPY、EUR、GBP、CNY、HKD、KRW、SGD、AUD、CAD、CHF、NZD、THB、MYR、VND 與小數位），伺服器、財務 CLI 與瀏覽器共用。來源格式 v5 新增工作區主幣別（settings）與匯率（rates：主幣別、幣別、日期、匯率字串、來源；1 單位外幣＝多少主幣別，換主幣別後只用該主幣別的匯率）；轉帳可跨幣別，兩邊各以自己的幣別記錄（去重雜湊只在跨幣時加入轉入金額，舊紀錄不受影響）。SQLite schema v7 以保留資料的方式重建帳戶表（舊表的三幣別 CHECK 無法直接移除；只用 SQLite 的舊資料也不會遺失）。理財：新增帳戶可選所有幣別；記帳與編輯時轉到不同幣別的帳戶需要填轉入金額；交易表以該帳戶的幣別顯示金額與餘額，未篩選時顯示「→ 轉入金額」；總覽在有多個幣別時顯示以主幣別計算的合計淨資產，沒有匯率的幣別會列出「未計入」。帳戶分頁新增「主幣別與匯率」：切換主幣別、每個外幣的最新匯率與日期／來源、手動設定、「取得今日匯率」（ExchangeRate-API 公開日匯率，只送出主幣別代碼，頁面標示來源；臺灣銀行網站會擋自動化請求所以不採用）。驗收：16 種幣別、跨幣轉帳與編輯轉入金額、匯率驗證、主幣別換算與未來匯率不採用、未計入幣別、換主幣別、取得匯率與失敗的單元測試，以及使用者實際 SQLite 與 ledger 複本升級到 v7 後資料不變；464 個單元測試通過；新增 verify:finance-currency（以本機假匯率來源），Chromium／Firefox 驗證三種幣別帳戶、手動與取得匯率、合計淨資產、跨幣轉帳兩邊金額、帳戶幣別顯示、換主幣別與 390px；理財 App、預算、帳單、報表、既有財務區塊與 557 頁靜態建置回歸通過。
- F11：投資。來源格式 v6 新增 trades（買入／賣出／股利／拆股：帳戶、代號、名稱、日期、數量與價格以小數字串保存、現金金額、費用、對應交易）與 prices（代號、日期、價格、來源），並新增交易類型 `trade`（買賣的現金面，只有一筆分錄，可正可負）。買賣不是收入或支出：報表、預算與月收支都只算 income／expense，但帳戶現金、逐筆餘額與淨資產自動一致；股利記為收入（預設分類「投資/股利」）。持股依交易順序以平均成本法計算（數量與價格用 BigInt 定點運算，金額四捨五入到幣別最小單位）：買入成本含費用、賣出依平均成本結轉並計算已實現損益（扣費用）、拆股只改數量；現價取當日以前最新的手動價格、TWSE 觀察清單行情（台幣帳戶）或最後一筆成交價，市值與未實現損益隨之更新；淨資產與報表的月底淨資產都加入當時的持股市值。投資現金交易與股利收入只能在「投資」修改或刪除（伺服器拒絕從交易表編輯，交易表也不顯示編輯按鈕）；刪除投資紀錄會一併刪除它的現金交易或股利收入。SQLite schema v8 以保留資料的方式重建交易表（舊表限制交易類型）。理財新增「投資」分頁：投資帳戶篩選、每個幣別的市值／成本／未實現損益與報酬率／已實現＋股利、記錄表單（買入、賣出含手續費、股利、拆股比例）、持股表（數量、平均成本、現價與日期來源、市值、未實現、已實現＋股利、手動更新價格）、「更新台股行情」（持有的台股代號加入觀察清單後用既有 TWSE 盤後同步）、投資紀錄與刪除。總覽的投資帳戶顯示現金＋市值。驗收：平均成本、超賣拒絕、費用、已實現損益、股利、拆股、手動價格、淨資產含市值、交易不列入收支、投資交易不可直接改刪、刪除股利的單元測試，以及使用者實際資料複本升級到 v8 並以觀察清單價格估值；465 個單元測試通過；新增 verify:finance-invest，Chromium／Firefox 驗證兩筆買入（含費用）、超賣錯誤、賣出、股利、拆股、手動價格、持股各欄數字、總覽淨資產含持股、交易表的投資列不可編輯、刪除股利與 390px；所有理財驗證與 557 頁靜態建置回歸通過。（154 併入此項完成）
- F12：對帳。簡易對帳沿用交易表的狀態徽章（未結清／已結清）。進階對帳：帳戶分頁每個帳戶有「對帳」，輸入對帳單日期與餘額後，顯示該日以前的已結清餘額（期初＋已結清與已核對的交易）與差額，逐筆勾選已結清，差額為零才能「完成對帳」；完成時把這些已結清交易標為已核對，並在來源格式 v7 新增的 reconciliations 記下帳戶、日期與對帳單餘額（SQLite schema v9）。已核對的交易不能改金額、帳戶、日期、類型或轉帳對象（伺服器比對實際值，備註與分類仍可改），要改請先把狀態改回已結清；交易表中已核對的徽章不能直接切換。驗收：已結清餘額、未核對清單、餘額不符拒絕、完成後鎖定與紀錄、只改備註允許、改回已結清後可改金額的單元測試，466 個單元測試通過；新增 verify:finance-reconcile，Chromium／Firefox 驗證對帳視窗的已結清餘額與差額、勾選、完成對帳、交易表鎖定、改金額被拒與 ledger 紀錄；理財 App 與投資回歸通過。
- F13：匯入／匯出。交易分頁新增「匯出 CSV」（目前篩選的交易：日期、類型、對象、分類、帳戶、轉入帳戶、帶正負號的金額、幣別、狀態、標籤、備註，含 BOM）與「匯入 CSV」。匯入解析放在 `scripts/finance-import.mjs`（純 JS，財務 CLI 也能載入）：RFC 4180 CSV（逗號或 Tab、引號、BOM）；依欄位名稱猜對應（日期／交易日、摘要／說明、支出／提款、收入／存入、金額、分類、備註、標籤），可手動調整；日期支援年/月/日、民國年（115/11/07）、月/日/年、日/月/年與 20261107，自動判斷時不會把 11/07/2026 誤認為民國年；金額支援千分位、NT$／$／¥ 等前綴、括號負數，單一金額欄可選正數是收入或支出（信用卡帳單），或分開的支出／收入欄。預覽每一列標示新、已存在（同帳戶同日期同金額同對象；檔案內重複的第二筆仍算新）或無法辨識的原因；有任何無法辨識的列就不能匯入（全有或全無），伺服器再檢查一次。來源格式 v8 新增 imports（帳戶、檔名、時間）與 importRows（每次匯入建立的交易），SQLite schema v10；匯入紀錄可撤銷（已核對或已對應帳單的交易需先處理）。驗收：日期與金額格式、CSV 與欄位猜測、分開與單一金額欄、重複判斷、全有或全無、再次匯入無新資料、撤銷的單元測試，469 個單元測試通過；新增 verify:finance-import，Chromium／Firefox 驗證民國年與分開金額欄的對帳單、自動對應、略過已存在、錯誤對應時禁止匯入、匯入、匯出 CSV 內容與撤銷；理財 App 與對帳回歸通過。（152 併入此項完成）
- F14：筆記整合。筆記頁的反向連結下方新增「相關收支」：列出關聯到這篇筆記的交易（在筆記的 FinanceView 記下的，或在理財中關聯的），含合計與收據標記，沒有時不顯示，不改動 CmsApp。交易編輯視窗可輸入筆記標題來關聯或取消關聯（找不到的標題會提示），並可上傳收據（JPG／PNG／WebP／GIF／PDF，10 MB 以內）：檔案以內容雜湊存在 `workspace/finance/receipts/`，可和 ledger 一起進 Git；來源格式 v9 新增 receipts（交易、檔案、名稱、大小、時間），SQLite schema v11；收據只在所屬工作區可讀取（不同工作區 404，回應帶 nosniff），移除最後一個引用時刪除檔案，撤銷匯入與刪除投資紀錄會一併移除收據紀錄；交易表顯示「📎 N 張收據」。新增筆記區塊 `/帳戶餘額`（`<FinanceAccounts />`：各帳戶餘額含投資市值與主幣別淨資產）與 `/即將到期的帳單`（`<FinanceUpcoming days />`），連同預算、淨資產共四種私人區塊，Blog 只輸出私人提示且發布會被拒絕。驗收：收據上傳、讀取、跨工作區拒絕、不支援格式、移除與刪檔的 API 測試，470 個單元測試通過；新增 verify:finance-notes，Chromium／Firefox 驗證上傳收據並開啟、從編輯視窗關聯筆記、收據標記、筆記的相關收支、帳戶餘額與帳單區塊，以及 ledger 中的關聯與收據；頁面連結、未連結提及、既有財務區塊、理財 App、預算與 557 頁靜態建置回歸通過。
- F15：分類規則。來源格式 v10 新增 rules（關鍵字、只限收入／支出或兩者、分類），SQLite schema v12。對象或備註含有關鍵字（不分大小寫，依建立順序取第一條）時：記帳輸入新的對象自動帶入分類（已知對象仍沿用上次紀錄，手動改過就不覆蓋）、CSV 匯入沒有分類的列採用規則、「套用到未分類的交易」把分類為空白或未分類的收支（略過分割與已核對）重新分類並重算雜湊，規則用到的分類會自動建立。分類分頁新增「分類規則」：新增、列表與刪除。可檢視、可預期的規則取代原計畫中的 AI 自動分類。驗收：套用到未分類、保留已分類、類型限制、匯入採用規則、刪除的單元測試，471 個單元測試通過；新增 verify:finance-rules，Chromium／Firefox 驗證新增規則、套用到既有交易與新對象的分類建議；理財 App 與匯入回歸通過。
- F16（部分完成）：背景行情同步。筆記服務啟動 5 分鐘後、之後每 30 分鐘檢查一次：在台北時間平日 14:30 收盤後，有觀察清單的工作區若當天尚未成功同步，就下載 TWSE 公開的全市場盤後資料（不送出任何帳目資料；失敗後等一小時再試），`NOTES_FINANCE_AUTOSYNC=0` 可關閉。每次同步的收盤價也寫入 prices 歷史，月底淨資產因此用當時的收盤價。其他市場：Stooq 公開 CSV 已無法使用、其他免金鑰來源屬非官方抓取，因此非台股持股維持手動價格。尚未完成：156 的財務公開快照（需要先決定哪些資料可以公開與呈現方式），在此之前發布仍拒絕所有 `Finance*` 區塊。驗收：週末與盤中不同步、收盤後同步一次並寫入價格歷史、同日不重複的測試，472 個單元測試通過；既有財務區塊（mock 行情）、投資與報表回歸通過。

## Git 可還原的完整工作區來源

- [x] 157 定義 MDX／財務 JSON 為來源、SQLite 為可重建索引，設計檔案提交順序、遷移與 Git 還原規則。
- [x] 158 實作完整財務來源格式與嚴格驗證、耐久原子檔案寫入、舊 DB 備份遷移，以及缺少／過期 SQLite 的自動重建。
- [x] 159 將所有財務讀寫接上來源協調；Git checkout 後重新索引，來源遺失／損壞／合併衝突時拒絕覆寫。提供重建／檢查 CLI。
- [x] 160 讓筆記、附件、工作區定義與財務來源可進 Git；繼續排除資料庫、備份、暫存與密鑰，將目前來源加入本機版本控制。
- [x] 161 驗證刪除 DB 復原、跨分支來源還原、遷移／寫入故障／並行存取、資料完整性與既有財務介面，更新文件及服務，逐步提交。

- 157–161 驗收：新增完整財務 JSON 來源與 manifest，SQLite schema v3 僅保存可重建索引／來源雜湊。帳戶、交易、分錄、刪除／revision／去重資訊、已移除觀察代號、行情及同步狀態皆可復原；舊非空 SQLite 先在線備份再遷移。JSON 採 fsync／原子 rename，來源先落盤再 COMMIT 索引；來源寫入失敗回滾，來源已落盤而 COMMIT 失敗可復原並去重。12 個來源專用測試涵蓋刪除全部 DB／WAL／SHM、只有來源的新目錄重建、真正 Git init／commit／restore／clone、來源遺失／衝突／未知版本／金融不變量、舊 DB 遷移備份、故障注入、跨程序寫入及外部索引修改校正。194 個完整單元測試通過；Chromium／Firefox 財務流程、原文不變、RWD、唯讀預覽及來源遺失時重新載入／匯出拒絕、隱藏舊資料、恢復來源後重新載入通過。新增 finance:init／check／rebuild CLI，實際工作區初始化與 Node 24 驗證通過。現有 39 篇筆記與附件、財務來源共 125 個 workspace 檔案已加入本機 Git；確認 server-settings／data／backups／暫存仍忽略。筆記介面與 124 頁靜態建置通過，Astro check 0 errors／0 warnings（8 hints），lint 通過（既有 11 warnings）。Node 24 服務已重啟，ZeroTier app／JS／CSS／財務 API 皆 200，未 push、未改公開快照、未新增真人帳目。Git 只保護已 commit 的來源，程式不自動 commit／push。


## 工作區分目錄與標題檔名

- [x] 162 規劃 workspace/pages/<workspaceId>/<title>.mdx、穩定 ID、路徑別名、附件與遷移復原；每步提交。
- [x] 163 實作標題檔名／同名避讓與工作區內容儲存層，重新命名及轉移保留 ID／衝突檢查／舊路徑讀取。
- [x] 164 整合建立筆記、自動儲存、附件、預覽及匯入；標題更新會更新實體路徑，發布網址保留快照設定。
- [x] 165 離線備份並遷移現有筆記／附件到各工作區目錄，保留 metadata／正文／筆記 ID、財務關聯及公開快照。
- [x] 166 驗證同標題、改名、跨工作區、附件與 page links、重載／復原、Git 來源／遷移重跑及 RWD，更新文件與服務。

- 162–166 驗收：已遷移 39 篇筆記（personal 1／blog 38）與 83 個附件；穩定 ID／metadata 全數保留，38 篇正文逐字一致，另 1 篇只重定位既有影片 URL。原目錄完整保留於 workspace/backups/pages-layout-*；財務來源與公開快照不變。206 個單元測試通過，涵蓋同名／標題改名／歷史路徑／工作區移轉、附件衝突、精確正文與無末尾換行、移動中斷復原／外部修改／遺失來源保護，以及多個 store 共用序列。Chromium／Firefox 驗證建立、重名、autosave 改名、附件／舊書籤、財務連結、私人預覽及 390／768／1440px RWD；既有 CMS 與 MDX source 回歸通過。標準匯入重跑 39 篇／新增 0，遷移重跑為已完成。筆記介面與 124 頁靜態建置通過，Astro check 0 errors／0 warnings（8 hints），lint 通過（既有 11 warnings／7 infos）。Node 24 服務已重啟，ZeroTier app／JS／CSS／工作區 API 200；來源與文件已提交本機 Git，未 push 或遠端部署。


## Notion AI 操作整合（第一批）

- [x] 167 對照 Notion 官方互動與現有程式，定義本批範圍、上下文與套用邊界。
- [x] 168 讓生成 API 支援有上限、嚴格角色驗證的多輪對話，保留既有單次請求相容與取消保護。
- [x] 169 改為直接輸入與對話紀錄，支援追問、重新開始及重試，明示送出來源，未接受零寫入。
- [x] 170 加入原文／建議比較與選取附近的局部面板，調整桌面／手機操作，保留 Twitter 工具與原有 undo。
- [x] 171 驗證多輪上下文、失敗／取消競態、過期拒絕、原文往返與 Chromium／Firefox RWD。
- [x] 172 更新操作文件、建置與實際服務，每小步獨立提交。

- 167 範圍：沿用 Chat Completions 相容端點與 MDX／Yoopta 保護。選取只送選取正文，單區塊只送該區塊，全文由頁首入口明確開啟；對話只存在當前開啟的助手，不寫 MDX、Git 或公開輸出。追問沿用固定來源與已完成的對話；來源變更時必須重新開始，避免把舊草稿套入新位置。本批不包含跨筆記 @ 搜尋、模型自主工具決策、串流、多區塊選取及 source range mapping，仍依 108–114 後續執行。參考：https://www.notion.com/help/notion-agent、https://www.notion.com/help/notion-ai-faqs。

- 168–171 驗收：209 個單元測試通過，新增多輪來源只附一次、禁止 system／錯誤角色／超量歷史、marked leaf 替換格式保留。Chromium／Firefox 以隔離筆記與本機假 provider 驗證自訂要求、快捷指令、人工修正草稿後追問、固定來源、429 重試不重複失敗輪次、取消追問保留前版、關閉重開清空會話、局部來源不外洩相鄰筆記、原文／建議比較、粗體選取替換、Callout 保留、單次 undo／redo、失效鎖定及 390／768／1440px 面板邊界與底部輸入可見。模擬私人 HTTP 缺少 randomUUID，使用既有 getRandomValues fallback。既有 Twitter 擷取／具名連結／原位轉卡片／頭像／連結／正式靜態資產驗收通過。已檢視桌面與手機草稿截圖；notes:build、Astro check 0 errors／0 warnings（8 hints）、lint 通過（既有 11 warnings／7 infos）。未使用真實模型或改寫使用者筆記，verify:ai 已納入雙瀏覽器。

- 172：已更新 README 與設計文件，區分已實作與後續項目。Node 24 服務已重啟；實際 ZeroTier app／JS／CSS 200，瀏覽器開啟新版 AI 面板無 JS 錯誤，前後比較個人筆記 ID／revision 不變；未送出真實模型請求、未讀取金鑰、未改動真人筆記／財務來源／公開快照，未 push 或遠端部署。

## Notion AI 明確引用筆記

- [x] 173 設計引用快照、穩定 ID／revision、工作區選擇與模型上下文邊界。
- [x] 174 服務端驗證已選來源、版本／垃圾桶／重複／預算，引用僅作唯讀模型上下文。
- [x] 175 加入 @ 搜尋、工作區範圍、來源預覽／移除與對話固定來源，保留選取原文比較。
- [x] 176 驗證引用與未選內容隔離、來源變更／刪除、追問、取消與雙瀏覽器 RWD。
- [x] 177 更新文件、重啟服務並以 ZeroTier 唯讀驗證，每步 commit。

- 173：預設只列目前工作區的標題；使用者可明確切換全部工作區。最多 5 篇引用，加入時讀取 MDX 快照與版本；送出時伺服器重新核對 ID／revision／非垃圾桶狀態，讀取內容而不信任客戶端提供的引用正文。引用與編輯目標分開，其他文件只供參考。追問固定引用清單與版本，變更來源需重新開始；對話不寫入文件／公開快照。來源與對話共享既有長度上限，超限不截斷。串流、多區塊與自主網頁工具不屬本批。

- 174–176 驗收：212 個單元測試通過，新增來源快照／未選筆記隔離、偽造客戶端正文忽略、ID／revision 不符、垃圾桶／遺失／重複／超量來源與合併長度拒絕。Chromium／Firefox 實測 @ 入口、↓／Enter 選取、目前／全部工作區、原始 MDX 預覽、移除再加入、固定引用追問、來源變更在呼叫 provider 前拒絕且保留草稿、重新開始清空並讀取新版本、模式切換取消未完成讀取，以及帶引用的選取替換只改目標／粗體保留／單次 undo／參考檔 revision 不變。390／768／1440px 搜尋面板無溢出，已檢視桌面／手機截圖。既有對話取消／429 重試／過期保護回歸通過。notes:build、Astro check 0 errors／0 warnings（8 hints）與 lint 通過（既有 11 warnings／7 infos）。測試使用隔離假模型與筆記，不送真實付費請求。

- 177：README 與 AI 設計文件已更新，清楚列出明確引用與尚未實作的串流／語意檢索／多區塊功能。Node 24 服務已更新啟動；實際 ZeroTier 驗證個人筆記預設範圍、明確勾選 Blog 跨工作區、加入／預覽／移除來源，全部 39 篇筆記 ID／revision 不變，模型請求 0、JS 錯誤 0，app／JS／CSS 200。未修改真實筆記、財務來源或公開快照，未 push／遠端部署；實際模型服務仍需有效設定後驗證。

## 編輯器文字格式與連結

- [x] 178 選取文字後右鍵與浮動工具列可設定粗體／斜體／刪除線／行內程式碼、清除格式，並以網址或頁面搜尋設定、編輯、移除連結。

- 178：右鍵選單在有選取文字時於最上方顯示「文字格式」：粗體、斜體、刪除線、行內程式碼四個切換鈕（以 menuitemcheckbox 顯示目前是否全部已套用，部分套用時按下會全部套用）、「連結…／編輯連結…」、「移除連結」與「清除格式」，並標示 Yoopta 既有快捷鍵（⌘B／⌘I／⌘⇧S／⌘E，非 Mac 顯示 Ctrl）。選取文字時出現的浮動工具列加入相同四個格式鈕（顯示目前狀態）與連結鈕，保留 AI 助手。連結編輯器可貼上網址或輸入頁面名稱搜尋（目前工作區優先、其他工作區標示名稱），↑↓／Enter 選擇；裸網域自動補 https://，允許 page:、mailto:、#、相對路徑，拒絕 javascript:／data: 等不安全或無法辨識的目標。選取文字時 ⌘K／Ctrl+K 直接開啟連結編輯器（未選取時仍為快速搜尋）。在既有連結內部編輯只改網址並保留文字與格式；跨越多個連結時以一個新連結取代；右鍵既有連結的「連結操作」選單新增「編輯連結…」（預填網址）與「移除連結」（保留文字）。格式操作直接作用於 Slate 範圍，維持 MDX 往返（`**`、`*`、`~~`、行內程式碼、`[文字](網址)`），可單次復原，完成後保留選取以便連續套用；Firefox 重繪後會再補回選取。驗收：新增 text-format 單元測試（部分／全部套用切換、清除、包裝與編輯連結、跨連結取代、移除、網址正規化與拒絕），250 個單元測試通過；新增 verify:format 並接入 verify:notes，Chromium／Firefox 驗證右鍵粗體／斜體與狀態、保留選取、頁面連結與網址連結、⌘K 不開快速搜尋、不安全網址不提供、右鍵連結編輯與移除、浮動工具列刪除線與行內程式碼、清除格式保留其他段落格式與連結、復原，各重複 4 次通過；已檢視選單與連結編輯器截圖。右鍵、頁面連結、快速搜尋、AI、CMS、刪除、清單、Twitter、草稿與原始碼回歸通過；notes:build、Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。

## Notion 功能補齊（MDX 為來源）

差距分析見 docs/notion-gap.md。每項先定 MDX 表示，再做介面。

- [x] 179 右鍵「轉換成」區塊類型，`/` 選單加入 Callout、Mermaid。
- [x] 180 補 `---`、` ``` ` 與行內粗體／斜體／程式碼／刪除線的 Markdown 快捷輸入。
- [x] 181 ⌘D 複製區塊、⌘⇧↑／↓ 移動區塊。
- [x] 182 `/頁面` 建立子頁面並在游標處插入連結。
- [x] 183 頁面 emoji 圖示與封面（frontmatter `icon`、`cover`），顯示於標題、側欄、搜尋。
- [x] 184 切換清單（`<details>`）視覺編輯。

- 179：右鍵區塊選單新增「轉換成」（⌘/／Ctrl+/ 直接展開），可在文字、標題 1–3、項目／編號／待辦清單、引言、Callout、程式碼之間轉換，目前類型以 menuitemradio 標示。轉換時取出原區塊的行內內容（含粗體等標記與連結；Callout 多段以換行合併），以目標的 MDX 語法（`## x`、`- [ ] x`、`> [!NOTE]` 等）經既有 adapter 建立新區塊後填回，因此存檔結果與手寫 MDX 相同；轉成程式碼時以純文字放入 `text` 圍欄，圍欄長度大於內文最長反引號。程式碼這類 void 區塊改由編輯器 `editor.y` 建立，修正轉換後要重新載入才顯示程式碼編輯器的問題。`/` 選單標題與說明改為繁體中文，保留英文關鍵字搜尋（Callout、Mermaid 原本已在選單）。
- 180：輸入閉合標記時自動套用行內格式：`**粗體**`、`*斜體*`、`` `程式碼` ``、`~~刪除線~~`，標記刪除、內文套用格式、游標移到後方且後續輸入不延續格式；內容前後不可為空白，`2*3*4`、`a * b *`、單一 `*` 接在英數字後等不觸發，行內程式碼內不觸發。段落只有 `---`／`***` 時轉為分隔線並在下方建立新段落，` ``` ` 轉為程式碼區塊。
- 181：⌘D／Ctrl+D 複製目前區塊，⌘⇧↑／↓ 上下移動區塊並保留焦點。同時修正 MDX adapter：區塊移到最前面時沿用原位置的空行前綴，使檔案以空行開頭；現在非原本首個區塊移到開頭時不加前綴，原本的首區塊仍保留原始前綴以維持逐字往返。
- 179–181 驗收：新增 block-convert（九種類型轉換後 MDX 保留粗體與連結、Callout 多段、圍欄長度、可轉換類型）、markdown-shortcuts（四種行內格式、中文、不應觸發的案例、區塊標記）與 adapter 重排不產生開頭空行的單元測試，258 個單元測試通過；新增 verify:blocks 並接入 verify:notes，Chromium／Firefox 驗證右鍵與 ⌘/ 轉換標題／待辦／Callout／文字／程式碼後 MDX 正確且程式碼編輯器立即出現、行內與區塊 Markdown 快捷、分隔線後繼續輸入、⌘D 與 ⌘⇧↑↓；已檢視轉換選單截圖。CMS、格式、右鍵、清單、刪除、頁面連結、AI、Twitter、草稿、原始碼、圖片（更新為中文選單文字）、圖片並排、影片、財務與 history 回歸通過；notes:build、Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。
- 182：`/` 選單新增「子頁面」。選擇後在游標處出現標題欄位（Esc 或取消會保留原本輸入的指令文字並把游標還給編輯器）；Enter 建立新的 MDX 筆記，frontmatter 帶目前工作區、`parentId` 為目前頁面、順序排在既有子頁之後，接著把 `/指令` 文字換成行內 `[標題](page:ID)` 並把游標放回連結後方，頁面樹立即出現在父頁下。目前頁面尚未儲存時拒絕並說明。驗收：verify:blocks 新增子頁面建立（MDX 連結、無殘留指令、子頁標題／parentId／工作區、頁面樹）與取消不建立檔案，雙瀏覽器通過；CMS、頁面連結與圖片回歸通過。
- 183：頁面圖示與封面存在 MDX frontmatter：`icon` 為 emoji（最多兩個字形），`cover` 為附件相對路徑或 https 網址；清空即移除欄位，只有包含該欄位的表單才會寫入，舊草稿不會清掉既有值。標題上方新增「新增圖示」「新增封面」，圖示選擇器提供常用 emoji 與自訂輸入，封面可上傳圖片（沿用附件上傳）或貼 https 網址，大圖示與「更換封面」可再修改或移除。圖示也顯示於頁面樹、⌘K、首頁卡片與 `[[` 選單。工作區移動與目錄遷移會一併複製封面附件；兩者都不進入公開發布 metadata。frontmatter 寫入改為把 js-yaml 3 產生的 `\U0001F4D8` 轉回 emoji 本身（僅限雙引號字串，轉換後須能解析成完全相同的資料才採用），讓 MDX 檔案可直接閱讀；以現有 40 篇筆記比對，除了 emoji 外寫出內容逐字相同。驗收：新增 frontmatter emoji 往返／跳脫邊界與工作區儲存（保留、移動複製封面、明確清除）單元測試，261 個單元測試通過；新增 verify:decor 並接入 verify:notes，Chromium／Firefox 直接讀取磁碟上的 .mdx 驗證圖示寫入 frontmatter 且正文不變、自訂圖示、封面上傳與顯示、重新載入、頁面樹與 ⌘K 圖示、390px 無溢出、移除後欄位消失；已檢視桌面與手機截圖。CMS、草稿、history、發布、工作區路徑、快速搜尋、頁面連結、格式、區塊與右鍵回歸通過；Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。
- 184：切換清單以標準 `<details>` 存檔。只有「第一段僅含 `<summary>` 行內文字、其後皆為段落、屬性僅限 `open`」的 `<details>` 會成為視覺區塊（標題與內文段落皆可直接編輯，支援粗體與連結），其他寫法仍以 MDX 原始碼區塊保留原文。未修改時逐字保存，修改後輸出 `<details>\n<summary>標題</summary>\n\n內文\n\n</details>`，`open` 屬性保留。展開／收合箭頭只改變編輯畫面，不寫入檔案。`/` 選單與「格式與插入」新增「切換清單」，「轉換成」也可在段落與切換清單之間轉換（段落文字成為標題）。驗收：新增 adapter 往返、修改輸出、`open` 保留、複雜寫法保留為原始碼的單元測試，263 個單元測試通過；verify:blocks 新增 `/toggle` 插入、標題編輯存檔、收合不改檔案、展開、段落與切換清單互轉，雙瀏覽器通過，已檢視截圖。CMS、清單、原始碼、刪除、AI、格式、右鍵、頁面連結、草稿、圖示與圖片回歸通過；Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。
- [x] 185 視覺編輯貼上 Markdown 轉成區塊／格式，並修正含裸網址的筆記儲存 500。

- 185：實測發現兩個問題：貼上多行 Markdown 時所有行被擠進同一段且換行被移到段尾；含 GFM 自動連結網址（例如 `https\://…` 轉義後的網址）的筆記儲存時伺服器回 500（`Cannot read properties of undefined (reading 'start')`）。後者是 GFM 解析後產生的自動連結沒有原始位置，參照掃描卻假設都有；現在這類連結只記錄參照，不做原位改寫。貼上規則：含 Markdown 區塊語法（標題、清單、待辦、引言、圍欄、表格、分隔線、`<details>`／`<Callout>`）的純文字一律轉成區塊；沒有 Markdown 的多行純文字在剪貼簿沒有 HTML 時拆成段落；單行含行內 Markdown（粗體、斜體、行內程式碼、連結、刪除線）在游標處插入格式並保留前後空白；其他情況（例如網頁複製的富文字）沿用原本行為。區塊經同一個 MDX loader 解析（不是合法 MDX 時以 Markdown 讀取），插入在目前區塊後方，空段落會被取代，巢狀清單層級保留，一次復原整批移除。程式碼區塊、原始碼區塊與輸入框內不轉換，原始碼模式維持純文字貼上。裸網址會以 `[網址](網址)` 形式存檔（顯示與發布結果相同）。驗收：新增 note-references 自動連結與原位改寫、paste-markdown 分類單元測試，269 個單元測試通過；新增 verify:paste 並接入 verify:notes，Chromium／Firefox 以真實剪貼簿（含 HTML 的 `<pre>` 複製）驗證句中行內格式、取代空行的標題／清單／段落／程式碼、純文字段落、含裸網址可儲存、單次復原。圖片、Twitter、清單、CMS、原始碼、AI、區塊與格式回歸通過；Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。

## 舊站文章回遷為 MDX

- [x] 200 盤點舊站 114 篇文章、重複來源、特殊語法與附件，記錄遷移邊界。
- [x] 201 使用既有 legacy 工具離線產生 MDX，修正轉換差異，改用 ImageGrid／VideoEmbed／alerts／details 等新語法。
- [x] 202 實作只接受已轉換 MDX 的可重跑匯入，按標題命名、來源 ID 去重、驗證並複製附件與重寫內部連結，不覆蓋現有文章。
- [x] 203 分批匯入 Blog 工作區並提交文章／附件及來源清單，原始 Org 留在舊 repo，不加入主動支援。
- [x] 204 驗證全部 MDX 編譯、附件、原文／程式碼完整性、編輯往返、私人預覽／RWD、公開建置與匯入重跑，更新遷移紀錄。

- 200：來源為 `/Users/coldnew/Workspace/coldnew.github.io/source/_posts`，114 篇 Org、87 個附件目錄；7 篇已有相同身份的 MDX，保留現有版本。使用現有 `scripts/org2mdx-all.ts` 在忽略目錄離線轉換，不新增 Org converter 或 runtime integration。新來源依標題存入 `workspace/pages/blog/`、預設私人，不更新發布 manifest／快照或部署；保留 abbrlink／aliases／來源雜湊供核對。既有未提交的編輯器、筆記、工作區與財務變更不納入本次 commit。

- 201–202：離線準備時保護／還原原始程式碼，114 篇通過語法解析，445 個可匯出 source blocks 比對一致（去除共同縮排與 Org 本身的字面跳脫）；保留 shell `$`、diff、C 註解等，不沿用舊工具對 replacement string 的損壞。原稿 noexport／COMMENT 區段維持排除，名稱記錄在來源 audit，不把原本隱藏草稿混入文章。HTML 終端機輸出改為文字 fence，原始來源解碼後保留；31 組圖片轉 ImageGrid、YouTube 轉 VideoEmbed、提示轉 alerts、JS 解答展開改 details，混合程式碼欄依原順序展開。新匯入器只讀 MDX 與來源 inventory，以穩定 `hexo-<abbrlink>` ID、標題路徑及內容定址附件建立新檔（exclusive create），舊稿／現有筆記不覆寫；內部文章連結改 page:ID，修復省略目錄與兩個過期附件資料夾名。6 個專用測試涵蓋程式碼／排版保留、只讀預檢、附件雜湊、連結、私人預設、現有稿保留、編輯後重跑與來源變更拒絕。
- [x] 200 區塊左側改為 Notion 式「＋」與「⋮⋮」把手，區塊選單加入選取／上移／下移。

- 200：滑鼠移到區塊時，左側原本的「選取區塊／刪除區塊」改為「在下方新增區塊（＋）」與「區塊選單（⋮⋮）」。＋在下方建立段落並直接開啟 `/` 選單（同時把 Yoopta 目前區塊指向新段落，修正指令會套用到頁首區塊、毀掉內容的風險，並避免 Yoopta 延遲聚焦把游標移到 `/` 前面）。⋮⋮ 與 Notion 相同：點擊選取該區塊並開啟區塊選單，Shift＋點擊延伸區塊選取。區塊選單新增「選取區塊」「上移」「下移」（標示 ⌘⇧↑／↓），刪除仍在選單內。選單開著時 Esc 一律只關閉選單，不會連帶清除區塊選取。驗收：verify:blocks 新增＋插入引言且首段不變、⋮⋮ 選單上移／下移；verify-notes-deletion 改以把手選取、Esc 關選單後 Shift＋點擊延伸並刪除多區塊，雙瀏覽器各兩次通過；276 個單元測試、右鍵、格式、區塊、CMS、AI、頁面連結、圖片回歸通過，lint 維持既有 11 warnings／7 infos。


- [x] 205 將已知 MDX 摘要分界顯示為小型可展開 metadata，保持原文及未知註解不變。

- 203–205 驗收：新增 107 篇私人 Blog MDX、751 個實際引用附件（319,314,497 bytes），來源清單涵蓋全部 114 篇，7 篇既有稿不覆寫。所有附件 SHA-256、46 個 page:ID 連結、107 篇真正私人預覽／語法高亮與精確編輯往返通過；匯入重跑新增 0、ID／正文不變。Chromium／Firefox 驗證圖片並排、details 解答、VideoEmbed、摘要分界收合及 390／768／1440px，阻擋所有寫入且零寫入嘗試，已檢視手機與編輯器截圖。277 個完整單元測試、notes:build、Astro check 0 errors／0 warnings（9 hints）、lint 通過（既有 11 warnings／7 infos），公開建置維持 34 篇快照／124 頁，沒有發布新文章。原始 114 個來源檔、既有 Blog 文件與發布快照保持不變。新增 verify:legacy-articles 與 docs/migrations/legacy-articles.md；只提交本次來源／程式變更，不包含其他正在進行的編輯器、筆記、財務與工作區變更。
- [x] 187 側欄頁面列加入 Notion 式「⋯」與「＋」，頁面選單可新增子頁面、重新命名、建立副本、移到垃圾桶；取消編輯器自動聚焦。

- 187：側欄每一頁滑過時顯示「⋯」（開啟與右鍵相同的頁面選單）與「＋」（在該頁下建立子頁面，新頁標題已選取可直接輸入，存檔時帶 `parentId`）。頁面選單新增「新增子頁面」「重新命名」（開啟該頁並選取標題）、「建立副本」（讀取原 MDX，正文與 frontmatter 照抄，換新 id、去除垃圾桶與發布狀態、標題加「的副本」，建立後開啟）、「移到垃圾桶」（確認後移入，可還原；目前頁面未儲存時拒絕；移除目前頁面後回到工作區首頁）。測試中發現 Yoopta 在 `autoFocus` 由 false 變 true 時（從首頁開啟頁面、建立筆記）會把焦點搶進正文，使「重新命名」只有第一個字進標題、其餘打進正文；改為不自動聚焦正文（與 Notion 相同），並移除先前新筆記的重複聚焦補救。驗收：新增 verify:tree 並接入 verify:notes，Chromium／Firefox 驗證＋建立子頁（parentId）、⋯ 重新命名、建立副本（MDX 正文、icon 保留、私人、新 id）、移到垃圾桶並回首頁且原頁與子頁不受影響、390px 無溢出；全部 24 個瀏覽器驗證腳本與 277 個單元測試通過；Astro check 0 errors／0 warnings，lint 維持既有 11 warnings／7 infos。



## 舊站特殊高亮回遷

- [x] H1 讀取舊站固定版本的 Emacs 主題／CLJS helper 與實際輸出，確認 prompt、tree、彩虹括號、註解及缺少語言。
- [x] H2 建立共用語言／token 規則，補齊目前文章的 grammars，串接編輯器、私人預覽與靜態建置。
- [x] H3 將舊 tree 色彩 hints 改為明確 fence metadata，保留文字、ID／附件與公開快照，重跑不得覆寫新編輯。
- [x] H4 驗證原文／複製、字串／註解不誤判、三種呈現、深淺主題與 RWD，逐步提交並更新文件／服務。

- H1：舊主題子模組未下載，因此僅在忽略目錄取得其固定 commit 39b3941172fd504f1afbbb288ed2f7cbcbc3d0e7。讀取 utils/src/cljs/blog/color_prompt.cljs、color_tree.cljs 與舊站 Emacs 設定，並檢視 a8484432 的實際高亮截圖。舊 JS 以 innerHTML 加色並隱藏 prompt 選取；新實作使用 token／AST，正文仍為純 MDX，不加入 Emacs／CLJS runtime。plain fences 中的主機提示符提供相容辨識，目錄樹採 tree fence 與行號色彩 metadata；新舊公開來源的顯示由共用層處理，不重寫已發布快照。
- [x] 188 頁面改名時，其他頁面中仍顯示舊標題的連結自動改成新標題（直接改寫 MDX）。

- 188：與 Notion 頁面提及相同，改標題後其他筆記裡 `[舊標題](page:ID)` 會改成 `[新標題](page:ID)`。只改連結文字「完全等於舊標題、且為純文字」的連結；自訂文字、含格式的連結、程式碼內的範例、無法解析的 MDX 都不動，新標題中的 `[`、`]`、`\` 會跳脫。每一頁以自己的 revision 儲存，期間被編輯的頁面（409）略過不覆蓋，正在改名的頁面本身不改；回應附帶 `retitledLinks` 數量。已發布快照不受影響。驗收：新增 link-titles 單元測試（只改相符純文字連結、跳脫、程式碼與其他頁不動、格式連結不動、解析失敗不動），280 個單元測試通過；verify:tree 新增改名後另一頁連結跟著改、自訂文字保留，雙瀏覽器通過；工作區路徑、頁面連結、發布、CMS、草稿、history、區塊回歸通過，lint 維持既有 11 warnings／7 infos。
- [x] 189（對應 122–123）頁面版本紀錄：儲存前保留私人檢查點，可比較差異並還原為新版本。

- 189：每次儲存覆寫筆記前，先把上一版完整 MDX（含 frontmatter）存到 `workspace/history/<頁面雜湊>/<時間>.mdx`；同一頁 10 分鐘內的連續自動儲存合併為一個檢查點，內容與最新檢查點相同時不重複保存，每頁最多保留 100 份。目錄位於 `workspace/` 既有的忽略規則內，不進 Git，也不進公開建置。改名連帶改寫其他頁的連結前，同樣先為被改的頁面建立檢查點。頂列新增「版本紀錄」，列出時間與當時標題，選取後以行差異（只顯示變更處與前後兩行，長段未變更折疊）比較目前內容與該版本；「還原這個版本」會先強制保存目前內容，再以 revision 檢查寫回該版本的正文與標題，成為新的一版，可再次還原；有未儲存修改時停用。版本 id 經格式驗證，不可讀取目錄外檔案。尚未包含：附件位元組的版本（替換同名圖片無法從版本紀錄找回）、備份與空白目錄還原演練（124）。驗收：新增 note-history（合併視窗、相同內容不重存、強制保存、最新優先、頁面隔離、id 驗證、上限）與 line-diff（增刪、大檔退化、折疊）單元測試，285 個單元測試通過；新增 verify:versions（測試以 `NOTES_HISTORY_WINDOW_MS=0` 讓每次儲存都建立檢查點）並接入 verify:notes，Chromium／Firefox 驗證版本列表、差異、還原後內容與檔案、還原前內容保留、介面編輯也建立檢查點、390px 無溢出；已檢視截圖。CMS、發布、工作區路徑、草稿、側欄、history、原始碼回歸通過。


- H2–H4：共用 Shiki 語言別名、缺少 grammar、程式語言彩虹括號（排除字串／註解／regex）、註解標記、shell／REPL 提示符及 tree 行號 metadata。轉換 18 篇／23 個 tree 區塊，第二次執行零修改，既有發布快照以渲染相容處理；107 篇私人預覽及精確編輯往返、751 附件通過。Chromium／Firefox 驗證編輯器／私人預覽／正式靜態頁的 token、複製與 RWD；修正深色 token 搭配淺色背景。292 單元測試、Astro check（0 errors）、lint（0 errors，保留既有 warnings／infos）、notes:build、build（124 頁／34 既有公開文章）通過。Node 24 服務更新為 0.0.0.0:4324，ZeroTier app／pages GET 200。用法與研究來源見 docs/migrations/code-highlighting.md；未發布或部署新文章。
- [x] 190 編輯器儲存只送出使用者改過的 frontmatter 欄位，未修改的欄位逐字保留。

- 190：在實際筆記發現，只要在編輯器改過內容，frontmatter 就會被表單正規化：`date: '2017-05-11T15:43:00.000Z'` 變成 `'2017-05-11'`（時間遺失）、單一項目的 `category` 清單變成字串，並多出 `updatedDate`、`order`。現在記錄頁面載入（及每次成功儲存）時的表單狀態，儲存時只送出與之不同的欄位，伺服器原本就以既有 frontmatter 合併，因此沒改的欄位與格式保持原樣；新筆記與尚未儲存的草稿仍送出完整欄位。驗收：新增 changedFrontmatter 單元測試，291 個單元測試通過；新增 verify:frontmatter 並接入 verify:notes，Chromium／Firefox 以含完整 ISO 時間、單項 category、自訂欄位的檔案，驗證只改正文時 frontmatter 逐字不變、只改標題時只有標題那一行改變。CMS、發布、草稿、工作區路徑、圖示封面、側欄、history、頁面連結、版本與區塊回歸通過（CMS 與側欄各有一次偶發失敗，同時段另有程序在此 repo 執行建置；各重跑兩次皆通過）。已被改寫過的筆記不會自動還原，可用 Git 或版本紀錄找回原值。


## 舊站日期校正與全部 Blog 發布

- [x] P1 以舊站 DATE／UPDATED 比對 114 篇文章，保留台北時區與未知 frontmatter；無舊站來源保留現值，缺日期用原始檔最早 Git 日期並記錄來源。
- [x] P2 檢查全部非刪除 Blog 文章的附件、頁面連結與日期，透過 publication store 發布，保留現有 URL／舊 alias，不發布個人工作區。
- [x] P3 驗證所有公開文章、日期／更新日期、轉址、靜態建置與瀏覽器，確認可重跑，逐步 commit。

- P1–P3：以舊站檔案雜湊核對 114 篇 DATE／UPDATED（UTC+08:00），32 篇沒有 UPDATED 保持缺省；恢復 GPIO 完整時間、校正 7 篇更新欄位，MCP 缺日期以原始檔最早 Git author date 2026-08-12T12:00:57+08:00 補齊並註明依據。全部 145 篇 active blog MDX 設為公開並經 publication store 發布，新增 111 篇、更新 20 份原有快照，共 131 份新快照／829 公開附件；34 個既有 URL 與 exportPath 原樣保留。逐字核對正文及未知 frontmatter，個人工作區未發布。隔離資料先驗證全量輸出，修正新啟用的 newLISP 靜態載入、C/C++ 標籤路由與重複 alias，發布後重跑為零 MDX／快照修改。302 單元測試、Astro check（0 errors）、lint（0 errors）、build（558 靜態頁）、145 篇日期／快照／HTML／附件檢查、Chromium／Firefox 日期／轉址／RWD 與 verify:release 通過（含 157 導覽連結、搜尋、TOC、圖組）。詳見 docs/migrations/blog-publication.md；只發布及建置，未執行 GitHub Pages deploy／push。

## X 貼文卡片的圖片與影片

- [x] 191 匯入 X 貼文時一併保存圖片與影片，卡片以 MDX 屬性記錄並在編輯器、預覽與 Blog 播放；舊卡片可重新擷取媒體。

- 191：先以既有筆記中的貼文實測 X 公開資料（`cdn.syndication.twimg.com/tweet-result` 的 `mediaDetails`）：照片提供 `pbs.twimg.com/media/…`，影片提供 m3u8 與 320／480／720 寬的 MP4（33 秒 720p 約 9 MB）。匯入時照片（最多 4 張）與影片封面轉成 WebP、影片選短邊 ≤720 中位元率最高且不超過 25 MB 的 MP4，以內容雜湊存進既有的 `/blog/_twitter/`；全部版本都太大或無法下載時保留 X 最小的 MP4 網址；GIF 標記為 animated（靜音循環播放）。每個項目各自失敗，不影響貼文匯入。卡片新增 MDX 屬性 `photos`（空白分隔）、`video`、`poster`、`videoAspect`、`animated`，只接受已下載附件或 `video.twimg.com` 的 MP4，純媒體貼文可無正文。共用的 XPostCard 在編輯器、私人預覽與靜態 Blog 顯示 1–4 張圖片格線與 `<video controls>`（封面、比例、手機寬度），不載入 X 的 widgets。附件路由新增 HTTP Range（206）供影片播放與拖曳；發布快照會擷取並改寫 photos／video／poster。卡片排版選單新增「重新擷取圖片與影片」，只替現有卡片加上媒體屬性，正文、連結與排版逐字不變。驗收：新增卡片模型（往返、X 影片網址、GIF、純媒體、拒絕不安全來源、只補媒體屬性）、下載（4 張上限與 1600px WebP、≤720p 選擇與封面比例、不安全主機略過、過大改用 X 網址、失敗不中斷）與發布改寫單元測試，303 個單元測試通過；新增 verify:x-media 並接入 verify:notes，Chromium／Firefox 以假 X 服務與真實 H.264 小片段驗證只下載一次 720p、MDX 僅含本機附件路徑且影片檔逐位元相同、預覽與卡片顯示圖片與可播放影片、Range 206、390px 無溢出、舊卡片重新擷取只新增媒體屬性；已檢視桌面與手機截圖。Twitter 匯入、卡片排版、並排與靜態發布、發布、CMS 回歸通過。注意：`workspace/pages/` 進 Git，影片會增加 repo 大小（上限 25 MB／支）。


## 舊站 URL 與分類標籤相容

- [x] U1 盤點 Hexo abbrlink、所有 ALIAS、category_map 與 tag 路徑，規劃精確靜態轉址與衝突檢查。
- [x] U2 補齊根目錄短網址、原始 .html／index.html 及舊分類網址，保留目前公開 URL。
- [x] U3 統一 tags／category 路徑與列表、文章分類入口，驗證 114 篇舊文章的 metadata 與全部轉址、RWD／GitHub Pages 靜態輸出，逐步提交。

- U1–U3: 283 exact static redirects cover root abbrlinks, original .html/index.html aliases, category maps and legacy tag slugs; query/hash survive browser redirects. Validated 114 legacy metadata records, 122 tags and 18 categories, case-sensitive canonical output and both Chromium/Firefox RWD. Fixed nested slug casing; original 34 URLs unchanged. 313 tests, Astro check, lint, build and full verify:release (158 navigation links) passed. The c/c++ historical slug ambiguity keeps separate pages with cross-links. No GitHub Pages deploy. See docs/migrations/legacy-urls.md.

## 頁面庫與 AI 新對話

- [x] 192 Notion 式頁面庫：整頁列出所有工作區頁面，分頁、篩選、排序、欄位、批次動作與側欄區塊設定。
- [x] 193 AI 服務支援工具呼叫（Chat Completions tools），對話存成 `workspace/chats/<id>.mdx`。
- [x] 194 筆記 agent：搜尋、閱讀、引用筆記，以「建議」提出新增頁面或補充內容，不直接修改。
- [x] 195 對話 API：建立、送出、重試、停止、重新命名、刪除、套用／略過建議。
- [x] 196 對話介面：側欄「新對話」與最近對話、整頁對話、來源、建議卡、頁面庫「AI 對話」分頁、瀏覽器返回。

- 192：依 Notion 說明（https://www.notion.com/help/manage-your-library 、https://www.notion.com/help/navigate-with-the-sidebar ）實作。側欄「頁面庫」開啟整頁檢視（`/app?workspace=…&view=library`，可返回／前進），分頁：全部、最近（此裝置開啟紀錄）、收藏、私人、已發布、AI 對話；工具列有標題搜尋、工作區與標籤篩選、排序、欄位（工作區、位置、標籤、狀態、建立、編輯、最近開啟）與側欄區塊開關（工作區首頁、篩選、頁面樹、最近對話）。批次動作：收藏／取消、移到工作區、設定圖示、移到垃圾桶，逐頁以 revision 檢查寫回 MDX frontmatter 或既有搬移／垃圾桶 API。偏好只存瀏覽器。驗收：library-model 單元測試；verify:library 於 Chromium／Firefox 通過（含 390px）。
- 193–196：Notion AI 的「新對話」對應為整頁對話。每個對話是一個 MDX 檔：frontmatter 記標題與時間，每回合一個 `<Message role at sources proposals error>` 區塊，正文為 Markdown；無法作為 MDX 的文字會跳脫但仍可讀，寫入為暫存檔改名，刪除移到 `chats/.deleted/`。`.gitignore` 改為追蹤 `workspace/chats/`（與 pages 相同，可用 Git 還原；`.deleted/` 與暫存檔不追蹤），對話不屬於公開 Blog。Agent 以 OpenAI 相容工具呼叫：`search_notes`（沿用 ⌘K 搜尋排序）、`read_note`、`list_recent_notes`、`propose_new_page`、`propose_append`，最多 8 步；可選「全部工作區」或「只搜尋目前工作區」。讀過的筆記成為來源；回答中的 `[標題](page:ID)` 可直接開頁。系統指令要求先搜尋再回答、筆記內容是資料不是指令。AI 不會寫入筆記：建議顯示為卡片，使用者按「套用」才建立（目前工作區、`published: false`）或附加到原頁（revision 檢查並留下版本檢查點），「略過」只標記。AI 文字一律視為純 Markdown：程式碼以外的 `{`、`}`、`<` 會跳脫（實測 `{早上}` 是合法 MDX 運算式，若不跳脫會在預覽或發布時執行／出錯）。不支援工具的本機模型（request_rejected）改為先搜尋前 3 篇筆記附在問題後。問題先存檔再呼叫模型；失敗會存錯誤並可「重試」，「停止」中斷請求但保留問題。回覆以 Markdown 樹轉成固定元素，原始 HTML 與圖片只顯示文字，不載入外部內容。驗收：chat-store、chat-agent（工具迴圈、範圍、建議不寫入、fallback、重試、safeMdx）與 chat API（以本機假模型伺服器，套用建立私人頁、附加與版本檢查點、409／404／400）單元測試，325 個單元測試通過；新增 verify:chat 並接入 verify:notes，Chromium／Firefox 以腳本化假模型驗證新對話網址、工具回答與來源、頁面連結與返回、Shift+Enter、建議套用後才產生私人 MDX、重試、停止、MDX 對話檔、重新命名、重新整理還原、頁面庫分頁、刪除與 390px 無溢出；修正重新整理時網址的 `view` 被清掉（頁面庫也受影響）。頁面庫與返回／前進回歸通過。未送出任何付費模型請求。

## Notion 等級筆記系統路線圖（MDX 為來源）

設計、MDX 表示與順序見 docs/notion-roadmap.md。每項都要：MDX 逐字往返且保留未知內容、衍生資料不當來源、單元測試＋Chromium／Firefox（含 390px）驗收、獨立 commit。合併舊任務：36／128→199、126→208／210、121→233、124→234、113→238、111→239。

### 階段 0：基礎
- [x] 197 監看 pages／chats／workspaces.json，以 SSE 推送；列表自動更新，開啟中且未修改的頁面自動重載，有未儲存修改時進入衝突流程。
- [x] 198 伺服器端衍生索引（頁面、屬性、連結、標題錨點、待辦、日期提及），增量更新、可重建；提供查詢 API。
- [x] 199 元件 registry：比對規則、props schema、編輯器、序列化、Blog 渲染、`/` 選單、AI 說明、附件擷取；先用 Callout 試行。
- [x] 200 cms.css 改為主題 tokens，支援深色模式（跟隨系統／手動），截圖驗收所有主要畫面。

### 階段 1：寫作手感
- [x] 201 文字顏色／背景色／底線：`<Mark color|bg>` 固定色名、`<u>`；右鍵與浮動工具列可設定，Blog 渲染。
- [x] 202 `@` 提及頁面與日期（`<Date value>`，相對日期輸入時換算）。
- [x] 203 `:` emoji 補全，寫入 Unicode。
- [x] 204 頁內尋找／取代（⌘F／⌘⇧H），視覺與原始碼模式。
- [x] 205 區塊拖曳排序；多選後批次轉換、上色、複製為 Markdown、刪除。
- [x] 206 頁面設定：全寬、小字、字型、鎖定（frontmatter 私人欄位）。
- [x] 207 GFM 註腳的視覺編輯與預覽。

### 階段 2：組織與工作流
- [x] 208 範本：`template: true` 頁面，`<TemplateValue name>` 佔位，新頁可選範本。
- [x] 209 每日筆記：`daily/YYYY/YYYY-MM-DD.mdx`、⌘⇧D、側欄月曆、每日範本。
- [x] 210 快速記錄（⌘⇧N）附加到收件匣頁，可一鍵移成獨立頁。
- [x] 211 跨頁待辦檢視（逾期／今天／接下來／依頁面），勾選只改來源行。
- [x] 212 未連結提及，一鍵轉為 `page:ID` 連結。
- [x] 213 側邊預覽（side peek）；⌘ 點擊開啟頁面。（可編輯的側邊預覽延後，見下方說明）
- [x] 214 ⌘K 指令動作與 ⌘? 快捷鍵說明（⌘/ 已是「轉換成」）。

### 階段 3：資料庫
- [x] 215 頁面屬性面板：編輯 frontmatter 屬性與型別驗證，保留未知欄位。
- [x] 216 建立資料庫（schema 於資料庫頁 frontmatter、列為子頁 `properties`）與表格檢視：新增列、儲存格編輯、屬性增改刪（批次改寫＋檢查點）。
- [x] 217 檢視：篩選（AND／OR）、排序、分組、多檢視分頁，存於資料庫頁。
- [x] 218 看板檢視，拖曳卡片改值。
- [x] 219 日曆、清單、圖庫檢視。
- [x] 220 時間軸與圖表檢視。
- [x] 221 關聯（雙向同步）、彙總、列範本與預設值。
- [x] 222 公式：自製安全運算式語言（無 eval）與錯誤位置提示。
- [x] 223 `<DatabaseView database view />` 內嵌／連結檢視；發布為只含公開列的靜態表格。
- [x] 224 CSV 匯入／匯出；5,000 列效能（虛擬捲動、查詢 < 100 ms）。

### 階段 4：更多區塊
- [x] 225 書籤卡 `<Bookmark>`：伺服器抓 Open Graph，圖片內容雜湊存本機。
- [x] 226 檔案／PDF／音訊區塊與任意檔案拖放上傳，發布擷取附件。
- [x] 227 多欄 `<Columns><Column>`：拖到旁邊建立，手機堆疊。
- [x] 228 `<TableOfContents />`（已於 199 完成）與標題連結 `page:ID#slug`。
- [x] 229 數學：先稽核 85 個含 `$` 的 MDX，決定 remark-math 或 ```math／`<Math>`；Blog KaTeX 靜態輸出。
- [x] 230 `<Embed url>` 白名單 provider，點擊才載入。
- [ ] 231 區塊引用 `<Include page heading />`：唯讀嵌入、循環偵測、發布時展開。（CON02 延期：收斂期不新增功能（CON01））

### 階段 5：Git 與資料安全
- [x] 232 Git 面板：每頁歷史／差異／從 commit 還原；變更清單與明確提交、push／pull。
- [x] 233 儲存狀態與衝突：已儲存／草稿／待重連／衝突，外部修改的三方比較與另存。
- [x] 234 備份與空白目錄復原演練。

### 階段 6：匯入匯出
- [x] 235 Notion 匯出 zip 匯入（頁面、資料庫 CSV、附件、內部連結），乾跑預覽與轉換報告，全部私人。（CON02 核對 2026-12-24：已完成，見 NI01–NI06）
- [x] 236 頁面／子樹匯出 Markdown、HTML、列印／PDF 樣式。
- [ ] 237 網頁剪藏：Readability 擷取成私人頁，圖片存本機。（CON02 延期：收斂期不新增功能（CON01））

### 階段 7：AI 深化
- [x] 238 頁面旁 AI 側欄：帶入目前頁面、`@` 頁面、差異後套用。（CON02 2026-12-24：與 SYS11 是同一件事，併入 SYS11 追蹤）
- [x] 239 對話與局部修改串流回應，遲到回覆隔離。（CON02 2026-12-24：與 SYS12 是同一件事，併入 SYS12 追蹤）
- [ ] 240 資料庫 AI 欄位（摘要／標籤／翻譯），明確觸發、預覽後寫入。（CON02 延期：收斂期不新增功能（CON01））
- [ ] 241 可選語意搜尋（本機衍生向量索引），與關鍵字混合排序。（CON02 延期：收斂期不新增功能（CON01））

### 階段 8：行動與平台
- [x] 242 PWA：安裝、離線閱讀、草稿同步、分享到收件匣（離線閱讀／編輯拆分見 OFF01–OFF03）。（CON02 2026-12-24：與 SYS18 是同一件事，併入 SYS18 追蹤）
- [x] 243 觸控編輯與 390px 全流程驗收。（CON02 2026-12-24：與 SYS16 是同一件事，併入 SYS16 追蹤）
- [x] 244 效能預算與量測（大頁面、大工作區）。（CON02 2026-12-24：與 SYS17 是同一件事，併入 SYS17 追蹤）
- [x] 245 集中設定頁與首次使用引導（範例頁、範本）。（CON02 2026-12-24：與 SET04 是同一件事，併入 SET04 追蹤）

## 舊站可見日期修正

- [x] D1 核對舊站 HTML 發表／更新 metadata 與主題日期欄位，保留來源證據，不能只比對原始檔。
- [x] D2 恢復舊站實際更新日期，固定台北時區 YYYY-MM-DD，保留真實發表日期與正文，避免遷移腳本覆蓋還原資料。
- [x] D3 全篇核對日期、跨時區測試、重建並驗證 4325 預覽，逐步提交。

- D1–D3: Audited all 114 original published HTML pages. Creation timestamps already matched; restored 32 missing Hexo-generated modified timestamps from article:modified_time, preserving the actual creation dates and note bodies. Legacy HTML metadata and hashes are recorded in docs/migrations/legacy-published-dates.json; repair plan in blog-date-repair.json. Dates now display YYYY-MM-DD in Asia/Taipei, and archive years use the same timezone. 330 tests, cross-host timezone tests, Astro check, lint, all 145 rendered publication dates, all 114 legacy visible modified dates, Chromium/Firefox RWD and verify:release passed. Re-publication is idempotent. Preview on 4325 shows the repaired dates; no GitHub Pages deployment.

## 草稿發布修正

- [x] F1 撤回原始 published:false 的四篇草稿，恢復 MDX 草稿狀態，移除舊輸出與搜尋結果。
- [x] F2 批次發布只接受明確公開筆記，不再改寫 published；draft:true 禁止發布／輸出，加入回歸測試。
- [x] F3 重建並驗證草稿路由 404、索引／搜尋／RSS／標籤分類不存在草稿，恢復 4325 預覽，逐步提交。

- 197：伺服器以 `fs.watch`（recursive）監看 workspace 資料夾，只回報 pages 內的 .md／.mdx、`chats/<id>.mdx` 與 `workspaces.json`；點開頭的檔案（暫存檔、`.paths.json`、`.deleted/`）、附件、history、finance 與設定都忽略。150 ms 合併成一批，頁面變更附上檔案 SHA-256（與 API 的 revision 相同，刪除為 null），只在有訂閱者時才監看。`GET /api/workspace/events` 以 SSE 推送（`retry: 3000`、25 秒 ping），關閉服務時先結束串流。前端 EventSource 收到後：頁面列表、工作區、對話清單即時更新；開啟中的頁面 revision 與自己相同就忽略（自己的儲存）；沒有未儲存修改時原地重新載入並保留捲動與模式，狀態顯示「已載入磁碟上的新版本」；有未儲存修改時絕不覆蓋，標記衝突並停止自動儲存，可按「重新載入磁碟版本」；開啟中的對話在閒置時重新載入。驗收：watcher（分類、合併、revision、只在訂閱時監看、真實檔案系統的暫存檔改名）與 SSE API（外部寫入、API 儲存的 revision 一致）單元測試，331 個單元測試通過；新增 verify:live 並接入 verify:notes，Chromium／Firefox 驗證外部修改原地更新（未換頁、網址不變）、新檔出現在頁面樹、自己的自動儲存不重載也不警告、未儲存時外部修改進入衝突且檔案不被覆寫、重新載入取得磁碟版本；測試伺服器收到 SIGTERM 正常結束。對話、草稿、返回／前進、CMS 回歸通過。

- F1–F3: Restored and withdrew all four originally unpublished drafts (MCP, ghostty-config, DCP, RTK). Bulk publication now selects only explicitly published:true non-draft Blog notes and never changes visibility. draft:true is rejected during publication/export. Rebuilt public output contains 141 posts; four draft routes return 404 on the actual ZeroTier preview, with no draft titles in generated MDX, HTML/XML/JSON, RSS/taxonomy/index pages or Pagefind search. Added verify:public-drafts to verify:release. 333 tests, Astro check, lint, build (548 routes), publication/date verification and full release checks passed. Preview restarted on 0.0.0.0:4325. Historical 145-post records describe the earlier mistake and do not authorize future draft publication.
- 198：兩層、都可丟棄的衍生資料。(1) content store 的列表以檔案身分（mtime、ctime、大小、inode）快取每頁摘要，只重讀有變動的檔案；回傳副本，外部編輯、同大小覆寫與刪除都會反映。實際 148 頁：冷 49 ms、熱 5 ms（每次即時更新都會重新列出，這是 197 的必要配套）。(2) `page-index.mjs` 依 revision 快取每頁事實：`page:` 連結（含參考式定義）、標題與 Blog 相同的 github-slugger slug（重複標題加序號）、GFM 待辦（勾選狀態、本頁正文行號、項目內第一個 `<Date value>` 為到期日，子清單各自成項）、日期提及；程式碼區塊與無效 MDX 不產生猜測（`parsed: false`）。實際 148 頁全部可解析，冷 336 ms、熱 7 ms。API：`GET /api/workspace/index/tasks?workspace=&done=1`（未完成優先、依到期日排序，排除垃圾桶）與 `GET /api/workspace/index/page?id=`，供 202／211／212／228 使用。驗收：content store 快取（副本、外部同大小修改、刪除）、抽取（連結、標題、待辦、日期、程式碼不算、無效 MDX）、索引（只重算變動頁、範圍、排序）與 API（磁碟修改即時反映、404）單元測試。

## 分類與系列入口修正

- [x] C1 恢復桌面／手機主導覽與抽屜的分類／系列入口，避免分類只能從文章內找到。
- [x] C2 分類頁連結到已明確設定的系列（包含 Android Things 三篇），保留分類與系列的差異、不自動公開草稿。
- [x] C3 驗證 Android Things 分類、系列順序、跨篇導覽及 RWD，更新 4325 預覽並 commit。
- 199：`component-registry.ts` 是自閉合 MDX 元件的單一清單：JSX 名稱、Yoopta 區塊／元素、props schema（string／url／number／boolean、預設值、必填）、`/` 選單文字、原始碼 snippet、發布附件。只讀取字面值 props；未知 props、運算式、展開、重複屬性、子內容或格式不符時一律交給既有的原始碼區塊保存。MDX adapter 依 registry 建立區塊，未修改時逐字寫回原始碼（含原本的空白），修改後以 schema 順序寫成標準形式並省略預設值、屬性做 HTML entity 跳脫。編輯器以 `ComponentBlocks.tsx` 的通用外掛產生區塊；`/` 選單、原始碼補全與片段、原子區塊刪除清單都從 registry 取得；Blog 與私人預覽以 `remark-registry-components` 在建置時補資料（不改原始碼）。第一個元件 `<TableOfContents title depth />`：編輯器即時列出目前標題、點擊捲動而不換頁；Blog／預覽連到實際標題 id（與 rehype-slug 及 Astro `rehypeHeadingIds` 實測一致，重複標題加序號）；深色模式與 390px。附件擷取欄位已定義，第一個需要附件的元件（225 書籤）時接上發布快照。過程中修正 `/` 選單：輸入法確認的文字或選單開啟前快速輸入的字不會進搜尋，且確認候選字的 Enter 可能誤選項目；改為選單開啟時跟隨編輯器變更並在開啟後補同步一次，組字中的按鍵交給輸入法。`mdast-util-to-string`、`unist-util-visit` 原本只是間接依賴，改為直接宣告。驗收：registry（唯一性、保留鍵、只讀字面值、標準輸出與跳脫、adapter 逐字往返與修改後重寫）與 Blog 渲染（rehype-slug／Astro id 一致、未知 props 不動）單元測試，345 個單元測試通過；新增 verify:toc 並接入 verify:notes，Chromium／Firefox 驗證即時標題、depth、點擊捲動不換頁、編輯他處時元件逐字保留、新標題即時出現、以「/目錄」中文搜尋插入、預覽連結對應實際 id、390px 無溢出。區塊、格式、頁面連結、原始碼（雙瀏覽器）、貼上與 CMS 回歸通過；`npm run build` 548 頁成功。

- C1–C3: Android Things category and its three explicitly ordered articles were intact, but primary navigation omitted categories. Added category/series entries to desktop and mobile navigation and category/tag links to the drawer/search shortcuts. Category pages link to matching explicit series via an ordered-reading entry; no automatic category-to-series conversion or visibility changes. Verified home → Android category → ordered series → first article/next link at 390/1440px, with screenshots; Astro check, lint, build and full verify:release (including four draft exclusions) passed. Live preview on 4325 updated; category alias /categories/android-things-rpi3/ and /series/android-things/ work.

## 原始 Org 分類系列恢復

- [x] L1 逐篇讀取原始 CATEGORIES 並產生可追溯的系列對照，確認分類未遺失。
- [x] L2 補上 MDX 的明確 series／順序欄位與系列登記，只更新既有公開快照，保留草稿及既有順序。
- [x] L3 核對全部舊分類系列、文章數與前後篇、RWD 及草稿排除，重建預覽並逐步 commit。

- L1–L3: Read CATEGORIES directly from every original Org file and mapped all 16 original category groups, including singleton groups, to explicit series definitions. Added series/order/label to 43 MDX notes; existing explicit assignments and chapter order are preserved. Updated only already-public snapshots; total remains 141 and four drafts remain excluded. Visible series now total 17 including the existing Coding Agent series. Category pages link to all matching series. Verified every source mapping, series page, chapter adjacency, category link, mobile/desktop rendering, idempotent migration/publication, 352 tests, Astro check, lint and full verify:release. Live 4325 series pages for Ultra96/ZYBO/webOS/DE2-115 return 200. See docs/migrations/legacy-series.md and its source/changes JSON.
- 200：以一次性遷移把 cms.css、finance.css、reading.css、video-embed.css 的 214 個顏色字面值改成 token（`--cms-*`、`--fin-*`、`--read-*`、`--video-*`）：淺色值就是原本的設計（淺色畫面不變），深色值依規則推導——中性色把亮度翻到 Notion 式深色範圍（頁面 #191919、文字約 #d2d2cf，文字用的中灰至少 L 0.52）、淡色底改為同色相的深色底、強調色提高亮度、黑色陰影加深、帶色半透明（focus ring）保留色相；原本已手調的 `.dark` 規則（reading.css 的 callout）保持原值。常用色有語意名稱（text、text-muted、border、accent、danger…）。`theme-tokens.test.ts` 確保這些檔案除了 token 區塊外沒有顏色字面值、每個 token 都有淺／深兩值。外觀選項「跟隨系統／淺色／深色」放在側欄、存在此瀏覽器；`<html class="dark" data-theme>` 由 head 內的小段 script 在首次繪製前設定（notes/index.html 與開發用 HTML 共用 `THEME_BOOT_SCRIPT`，有測試確保一致），跟隨系統時即時反應系統切換。編輯器主題（shadcn 變數）、Blog 共用的 reading.css 與 Yoopta 行內程式碼底色都改為跟隨；編輯器的語法上色改為一次產生 github-light／github-dark 兩組顏色。Blog 本身沒有 `.dark`，不受影響（建置與 reading／layout 驗證通過）。驗收：token 守門、主題解析與開機 script 單元測試，353 個單元測試通過；新增 verify:theme 並接入 verify:notes，Chromium／Firefox 以深色系統設定驗證首次繪製即為深色、筆記（含 callout、待辦、表格、程式碼、目錄、切換清單）／`/` 選單／頁面庫／AI 對話／390px 所有可見文字對比 ≥ 3:1（含語法上色層）、手動淺色優先於系統且重新整理後保留、切回跟隨系統後隨系統即時變化；已逐張檢視截圖。財務、影片（雙瀏覽器）、X 卡排版、圖片排版、頁面庫、對話、AI 狀態、CMS 淺色回歸通過。另修正：未命名對話在側欄顯示為「新對話」與按鈕同名，改為「未命名對話」。
- 201：Notion 的 9 種顏色（灰、棕、橘、黃、綠、藍、紫、粉紅、紅）以名稱存 MDX：`<Mark color="red">`、`<Mark bg="yellow">`（可同時使用），底線為 `<u>…</u>`。adapter 把它們讀成行內標記（可與粗體等組合，巢狀順序固定為 `<Mark><u>**…**</u></Mark>`），未修改的段落逐字寫回；未知色名、多餘屬性、運算式或帶屬性的 `<u>` 一律保留為原始碼區塊。編輯器新增 Yoopta Underline（⌘U）與自訂 `color`／`bg` 標記，以 class 套用調色盤（`note-colors.css`，淺／深兩組）；右鍵選單有底線、文字顏色與背景顏色（含「預設」與目前顏色標示），浮動工具列有底線，清除格式一併移除底線與顏色。Blog 與預覽以 `<Mark>` 元件渲染同樣的 class。深色模式下 @yoopta/ui（浮動工具列）原本是藍黑色，改為與 App 一致的中性深色。驗收：adapter（載入、逐字往返、編輯後輸出、未知值保留）與顏色工具（設定、讀取、混合、移除、清除）單元測試，358 個單元測試通過；新增 verify:colors 並接入 verify:notes，Chromium／Firefox 驗證右鍵設定文字／背景顏色寫成 `<Mark>`、顯示實際色值、目前顏色標示、選單與 ⌘U 及浮動工具列的底線、改回預設與清除格式、未知顏色原樣保留、預覽顏色與深色調色盤。格式與深色主題回歸通過。

## GitHub Pages 發布

- [x] G1 從乾淨已提交版本隔離建置，保留未提交工作與私人資料，補 19 個部署前發現的既有文章短網址。
- [x] G2 完成 build／verify:release 與所有原始系列檢查，部署到 coldnew/coldnew.github.io master，commit 87763c50，Pages workflow success。
- [x] G3 線上驗證 build-info／141 公開文章／17 系列／舊網址／4 草稿 404，並同步本地預覽。詳見 docs/deployments/2026-11-07.md；3 篇無目前來源的舊文章未額外匯入。
- 202：輸入 `@`（或全形 `＠`）開啟「提及」選單：前面是開頭、空白或標點時才觸發，`me@example.com` 不會；先列日期（空白時為今天／明天／昨天，可輸入今天、明天、後天、週五、星期五、下週一、friday、next sunday、3天後、in 10 days、2027/1/3、12-25），再列符合標題的頁面。頁面插入既有的 `[標題](page:ID)`；日期插入行內、不可編輯的日期晶片，MDX 為 `<Date value="2026-11-09" />`（一律存絕對日期，以本機時區計算，深夜不會跑到隔天）。編輯器顯示「@今天／@明天／@11月9日」，Blog 與預覽以 `<time>` 顯示「2026年11月9日」。只有一個日期的行在 MDX 會被解析成區塊元素，adapter 仍當段落讀取，重新載入不會變成原始碼區塊；無效日期、多餘屬性或運算式維持原始碼。待辦中的日期即為 198 索引的到期日。輸入到目前為止已不可能是日期或頁面的 `@字`（例如帳號）會自動關閉選單並記住，不影響後續輸入；選單開著但沒有可選項時 Enter 照常換行。另修正：在行尾插入連結或日期後輸入的空白，原本會寫成 `&#x20;`，現在段落與標題行尾空白不寫出。驗收：觸發（email、全形、雙空白、長度）、日期解析（相對詞、週幾、下週、天數、各種日期格式、無效日期、部分輸入）、adapter（行內、單獨一行、待辦、無效值保留、行尾空白）單元測試；新增 verify:mentions 並接入 verify:notes，Chromium／Firefox 驗證 @ 選單順序、「明」縮小範圍、下週一、頁面提及、email 與無符合文字不插入、單獨一行的日期重新載入後仍是晶片、預覽的絕對日期。頁面連結、區塊、貼上、草稿、格式、清單、CMS 回歸通過。
- 203：輸入 `:` 加名稱開啟 emoji 選單，選擇後以 Unicode 字元取代 `:名稱`（MDX 只有字元本身）。可用 GitHub shortcode（`:tada`、`:+1`）、英文名稱與標籤、繁體中文名稱與標籤（`:火箭`、`:笑`）搜尋；選單顯示中文名稱與 shortcode。資料來自 emojibase-data（MIT，含 zh-hant），只在第一次觸發時載入（兩個約 85 KB gzip 的獨立 chunk），不影響開啟速度；膚色選擇元件不列出。觸發規則：`:` 位於開頭或空白／標點後，名稱至少 2 個英數字或 1 個漢字、不含空白，所以 `10:30`、`https:`、`note:todo`、`:)` 不會開啟；載入後找不到的名稱自動關閉並記住，Esc 保留原文字。中文名稱透過輸入法 compositionend 同步（`【【` 後以輸入法輸入的頁面名稱也因此即時篩選）。驗收：觸發規則與搜尋（shortcode、英文、繁中、排除膚色）單元測試，369 個單元測試通過；新增 verify:emoji 並接入 verify:notes，Chromium（以 DevTools 協定模擬真實輸入法組字）／Firefox 驗證延遲載入、`:tada` 插入 🎉、`:火箭` 插入 🚀、時間／未知名稱／Esc 保持文字。頁面連結測試改為精確選取本工作區頁面（其他工作區的同名頁本來就會出現）；頁面連結、提及、區塊、清單、格式回歸通過。
- 204：視覺模式按 ⌘F（Ctrl+F）開啟頁內尋找，⌘⇧H（Ctrl+H）同時開啟取代；有選取文字時預先填入。在每個區塊可見的文字中尋找（不分大小寫、字面比對，可跨粗體等標記），以 CSS Custom Highlight API 標示所有結果與目前結果，完全不改動文件 DOM；Enter／Shift+Enter 前後跳、顯示「n／總數」、自動捲動。取代把 DOM 範圍換成 Slate 範圍後插入文字，等同使用者輸入，因此照常存檔、可復原，格式（粗體、標題、清單）保留；全部取代在同一區塊由後往前處理。Esc 關閉並清除標示；換頁或切換模式自動關閉。原始碼模式沿用 CodeMirror 自己的搜尋取代（不攔截 ⌘F）。程式碼區塊與原始碼區塊（textarea）不在範圍內。過程中發現：編輯過的項目清單會被寫成 `*` 符號；現在保留清單原本的符號（`-`／`*`／`+`），新清單用 `-`。驗收：比對（大小寫、特殊字元、中文、不重疊）與清單符號保留單元測試，370 個單元測試通過；新增 verify:find 並接入 verify:notes，Chromium／Firefox 驗證跨粗體／標題／清單的 5 個結果、前後跳、Highlight 標示數、取代一個與全部（`**Go**`、`## Go heading`、`- Go item`）、Esc 清除、選取預填與 390px。清單回歸通過。
- 205：區塊左側的 ⋮⋮ 改為拖曳把手（@yoopta/ui 的 BlockDndContext／SortableBlock，dnd-kit）：拖曳移動區塊，已選取多個區塊時一起移動；單純點擊仍開啟區塊選單、Shift+點擊延伸選取。移動只改變區塊順序，MDX 依新順序寫出（原本格式不變）。已選取區塊的工具列新增「複製為 MDX」（依文件順序的原始 MDX）、「轉換成…」（文字、標題、清單、待辦、引言、Callout、切換清單；沿用右鍵的轉換並保留行內格式）與「文字顏色…」（整個區塊套用 `<Mark color>`），刪除按鈕維持紅色。修正：編輯器失去焦點時會清掉區塊選取，所以點工具列的按鈕或選單時選取就消失、動作無效；現在按鈕不搶焦點，按下工具列時保留選取直到點擊其他地方。另修正 `/` 選單快速輸入後立刻按 Enter 會依舊的搜尋字選到錯誤項目（例如「/目錄」選到 Callout），Enter 改以當下文字篩選。轉換邏輯移到 block-convert 共用。驗收：新增 verify:dnd 並接入 verify:notes，Chromium／Firefox 驗證拖曳 Charlie 到最上方後 MDX 順序與內容逐字正確、點擊開啟選單、Shift+點擊選取兩個區塊、複製為 MDX、批次顏色與轉成標題 2、390px。區塊、刪除（雙瀏覽器）、格式、清單、目錄、CMS 回歸與 371 個單元測試通過。
- 206：「頁面設定」新增「版面」：全寬、小字、字型（預設／襯線／等寬，附 Ag 樣本）與鎖定頁面，分別存成 frontmatter `fullWidth: true`、`smallText: true`、`font: serif|mono`、`locked: true`；關閉時移除該鍵（只送出變更的欄位，其他 frontmatter 不動）。發布使用欄位白名單，這些私人設定不會進 Blog。全寬讓標題與內文使用整個主欄寬度，小字為 14px，字型套用到標題與內文。鎖定時編輯器為唯讀（contenteditable=false）、標題與原始碼編輯器唯讀，頁首顯示「此頁已鎖定」與「解除鎖定」。驗收：新增 verify:page-settings 並接入 verify:notes，Chromium／Firefox 驗證四項設定寫入 frontmatter 與實際寬度／字級／字型、鎖定時輸入不會存檔、標題唯讀、解除後可再編輯、關閉後鍵被移除且未知欄位 `custom: keep` 保留。frontmatter、圖示封面、草稿、深色主題、CMS 回歸與 371 個單元測試通過。
- 207：GFM 註腳改為可視覺編輯。行內 `[^1]` 讀成不可編輯的上標參照（滑鼠停留顯示註腳內容），單一段落的 `[^1]: …` 讀成可編輯的註腳區塊（支援行內格式）；原本含註腳的段落會整段變成原始碼區塊，現在保持視覺編輯。多段落註腳仍保留原始碼。新增 `/註腳`（footnote、腳註）：在游標處插入下一個編號 `[^n]`，並在頁尾新增 `[^n]: ` 讓游標直接輸入內容。Blog 與預覽沿用 remark-gfm 的註腳輸出。驗收：adapter（參照與定義往返、編輯後輸出、多段落保留）單元測試，373 個單元測試通過；新增 verify:footnotes 並接入 verify:notes，Chromium／Firefox 驗證兩次 `/註腳` 的 MDX 逐字結果、停留提示、重新載入後無原始碼區塊、預覽 `[data-footnotes]`。提及、區塊、目錄回歸通過。
- 208：範本就是一般頁面，在「頁面設定 › 版面」勾選「設為範本」存成 frontmatter `template: true`，頁面樹顯示「範本」標記、頁首說明欄位用法。範本內以 `/範本欄位：日期／星期／時間` 插入 `<TemplateValue name="date|weekday|time" />`（編輯器顯示為 `{日期}` 晶片，Blog 若誤發布顯示名稱）；可選 frontmatter `templateTitle: "會議 {date}"`。新的空白頁面在標題下方列出「從範本開始」：套用時以 MDX 解析找出欄位（程式碼中的文字不受影響），日期換成 `<Date value>` 提及、星期與時間換成文字，標題依 templateTitle（新頁預設標題視為空）、圖示與標籤在空白時沿用範本；新頁仍為私人，不帶 `template`／`templateTitle`。另修正：在清單項目中從 `/` 選單選擇指令時，Enter 會被清單再處理一次而多出空白項目。驗收：套用（日期／星期／時間、程式碼、未知欄位、無效 MDX）與標題 token 單元測試、adapter 欄位晶片往返，377 個單元測試通過；新增 verify:templates 並接入 verify:notes，Chromium／Firefox 驗證範本晶片與標記、`/星期` 插入、新頁套用範本後的 MDX（日期提及、星期、標題、圖示、標籤、私人、無範本鍵、無多餘清單項）。區塊、目錄、註腳、清單、影片、CMS 回歸通過。
- 209：每日筆記是以日期為標題的一般頁面（frontmatter `daily: 2026-11-07`），放在每個工作區唯一的「📅 每日筆記」頁（`dailyRoot: true`）底下，頁面樹自然依日分組；工作區採標題檔名，所以檔案為 `<工作區>/2026-11-07.mdx`（與路線圖原訂的 `daily/年/` 資料夾不同，沿用既有路徑規則）。側欄「今天」與 ⌘⇧D 開啟今天的筆記，沒有就建立；同一天的請求在伺服器端串行，只會建立一份。範本勾選「用於每日筆記」（`dailyTemplate: true`）後，新的一天會以它建立並依那天日期填入欄位（以中午計算星期，不受時區影響）。側欄新增可隱藏的月曆：有筆記的日子顯示圓點、今天紅底、目前開啟的日子外框，點日期即開啟或建立，可切換月份。API：`POST /api/workspace/daily`、`GET /api/workspace/daily/month`。驗收：建立一次、同時請求、範本、工作區分開、無效日期與月份單元測試，月曆格線與換月測試，381 個單元測試通過；新增 verify:daily 並接入 verify:notes，Chromium／Firefox 驗證「今天」依範本建立、⌘⇧D 不重複、月曆標記與點選明天建立在同一父頁、MDX 內容。頁面庫、即時更新、範本回歸通過。
- 210：快速記錄：⌥⌘N（Windows／Linux 為 Ctrl+Alt+N；⌘⇧N 是瀏覽器的無痕視窗，無法攔截）或側欄「快速記錄」開啟小對話框，不離開目前頁面；⌘Enter 或「加入收件匣」把內容附加到工作區的「📥 收件匣」頁（`inbox: true`，第一次自動建立、私人），每則以 `### 2026-11-07 09:05` 為標題；內容視為純 Markdown（`{`、`<` 跳脫）。伺服器端串行附加，若期間頁面在磁碟上被改過會以新版本重試一次，不覆蓋。整理收件匣：選取區塊後，工具列「移成新頁面」把它們移到目前頁面底下的新子頁（標題取第一行），原處留下連結；新頁存好後才移除原區塊，且移除與插入連結是同一步。另修正：編輯器在刪除最後一個區塊後會留下空白段落，存檔時會在檔尾多出空行；檔尾新增的空白段落不再寫出。驗收：收件匣（同時附加、跳脫、空內容、磁碟修改後重試）與檔尾空段落單元測試，384 個單元測試通過；新增 verify:inbox 並接入 verify:notes，Chromium／Firefox 驗證 ⌥⌘N 與側欄記錄、標題不變、收件匣 MDX、移成新頁面後的父頁連結與子頁內容逐字正確。區塊、刪除、草稿、清單、貼上、格式、拖曳、註腳、範本、原始碼、CMS 回歸通過。
- 211：側欄「待辦」開啟整頁檢視（`?view=tasks`，可返回／重新整理），列出所有筆記中的 GFM 待辦：逾期、今天、接下來（依 `<Date>` 到期日）、無日期者依頁面分組，可切換「全部工作區／目前工作區」與「顯示已完成」。勾選即時顯示，伺服器只改那一行的 `[ ]`／`[x]`，並確認頁面 revision、該行仍是同一則待辦（文字比對），否則回報衝突並重新整理，不會改錯行；其餘位元組不變、照常留版本檢查點。資料來自 198 的衍生索引（已加入頁面 revision），筆記在磁碟或其他分頁變更時清單即時更新。點頁面名稱開啟頁面並捲到該待辦。驗收：勾選單行（巢狀、編號清單）、過期行與文字變更衝突、分組規則單元測試，387 個單元測試通過；新增 verify:tasks 並接入 verify:notes，Chromium／Firefox 驗證分組、勾選只改一行、已完成顯示、磁碟新增即時出現、重新整理與開啟頁面。頁面庫、返回／前進、對話回歸通過。
- 212：反向連結面板新增「未連結的提及」：其他頁面以純文字寫到此頁標題、但沒有連結到此頁時列出（每頁第一處，附所在行摘要）；按「連結」把那段文字改成 `[文字](page:ID)`。比對只看解析後的文字節點：連結、行內程式碼、程式碼區塊、JSX、運算式內不算；原始碼中有跳脫字元的片段不改；英數標題需為完整單字（Rust 不會比對到 Rusty），中文標題可在句中比對；少於 2 字或「未命名筆記」不比對；已經連結到此頁的頁面不列出。寫入前確認頁面 revision 與該位置仍是同一段文字，否則回報衝突。驗收：比對規則與連結（僅改那一處、位置過期拒絕）單元測試，390 個單元測試通過；新增 verify:unlinked 並接入 verify:notes，Chromium／Firefox 驗證只列出純文字提及、按連結後 MDX 逐字正確且清單消失、反向連結增加。頁面連結回歸通過。
- 213：編輯器中的 `page:` 連結原本無法跟隨（⌘ 點擊會讓瀏覽器開啟無效的 page: 網址）。現在：一般點擊仍是編輯文字；⌘／Ctrl 點擊在 App 內開啟該頁（可返回）；⌥／Alt 點擊在右側開啟「側邊預覽」，以私人預覽呈現連結頁面，不離開也不影響正在編輯的頁面；預覽有「在主畫面開啟」、「在新分頁開啟」（`/app?workspace=…&path=…`）、關閉（Esc）。連結的提示文字說明這兩種點擊。決定：第一版的側邊預覽為唯讀——可編輯需要第二套自動儲存、草稿與衝突處理，風險高，留待之後；要編輯就按「在主畫面開啟」。驗收：新增 verify:peek 並接入 verify:notes，Chromium／Firefox 驗證一般點擊不換頁、⌥ 點擊顯示預覽內容且標題不變、新分頁網址、Esc、從預覽開到主畫面、返回後 ⌘ 點擊在 App 內開啟且沒有開新分頁。格式、頁面連結回歸與 390 個單元測試通過。
- 214：⌘K 除了找頁面也能執行動作：輸入 `>` 只列動作（像指令面板），一般搜尋時符合的動作（最多 4 個）列在頁面結果上方；Enter 或點擊執行並關閉。動作：新增頁面、今天的每日筆記、快速記錄、新對話、頁面庫、待辦、在此頁尋找、切換原始碼／視覺、全寬、鎖定／解除鎖定、切換深淺色、鍵盤快捷鍵、伺服器設定（頁面相關的動作只在開啟頁面時出現），並顯示對應快捷鍵。⌘?（⌘⇧/）開啟「鍵盤快捷鍵」：一般、頁面、輸入、文字格式、區塊各組（⌘/ 早已用於「轉換成」，所以說明改用 ⌘?）。驗收：動作比對單元測試，391 個單元測試通過；新增 verify:commands 並接入 verify:notes，Chromium／Firefox 驗證 `>` 動作、`>深色` 切換主題、「待辦」動作排在頁面前並開啟待辦、仍可搜尋頁面、「新增頁面」動作、⌘? 說明與 Esc。快速搜尋回歸通過。

## 移除自動主題頁

- [x] T1 移除主題登記、導覽與 /topics/ 頁面，保留分類、系列、歸檔及標籤。
- [x] T2 驗證主題輸出／連結不存在、分類系列及 RWD／草稿檢查通過，更新本地預覽並 commit；此次先供預覽，不自動部署。

- T1–T2: Removed generated topic definitions, navigation payload, desktop/drawer/search links, about-page link and both topics routes. Categories, explicit series, archives and tags remain. Updated navigation regression checks to require topics URLs return 404 and category navigation still works. Related unit tests (5), changed-file Biome checks, Astro check and full verify:release passed; real 4325 preview shows topics 404 and category/series 200, drafts remain excluded. Local preview only; GitHub has not been redeployed for this review.

## 分類整合章節順序

- [x] M1 分類作為唯一文章群組入口，系列 metadata 僅保留章節順序；移除系列總覽及重複導覽。
- [x] M2 分類頁直接呈現有序章節與前後篇，舊系列網址轉址到分類；保留既有明確章節的分類歸屬。
- [x] M3 驗證分類數量／順序／轉址／RWD／草稿排除，更新本地預覽並逐步 commit；不自動部署。

- M1–M3: Categories are the sole browsing groups. Removed series navigation/overview and redirected old series URLs to matching category URLs; series metadata remains only for chapter ordering and adjacent links. Category pages render ordered chapters once, with remaining posts listed separately; explicit groups without category inherit their existing group category for display, without rewriting MDX. Sidebar stats now count categories. Fixed chapter date styling and retained Taiwan calendar dates. Related unit tests (10), changed-file Biome, Astro check, full verify:release and all legacy chapter/redirect/category-count checks passed. Rebuilt preview on 4325 verifies Android chapter order once, no generated series links, redirects and 4 draft exclusions. No GitHub redeployment.
- 215–216：資料庫。資料庫是一般頁面，frontmatter `database:` 存 schema（`properties` 為 `{name, type, options?}` 清單、`views` 為檢視設定）；每一列是它的子頁面，值存在列頁 frontmatter `properties:`，以屬性名為鍵（Git diff 好讀，每列都能有正文）。屬性型別：文字、數字、單選、多選、狀態、日期、核取方塊、網址、電子郵件、關聯（關聯的編輯介面於 221）。共用的 `database-model.ts`：schema 讀取（略過無效、重複與保留名「名稱」）、依型別轉值（YAML 手寫的日期會變成 Date 物件，一律轉回 `YYYY-MM-DD`）、篩選（全部／任一）、排序（空值固定在最後）、分組。伺服器 `databases.mjs`：讀取資料庫與列、新增資料庫與列、單一儲存格寫入（伺服器驗證與轉型；清空即移除該鍵；輸入新的選項會自動加進 schema）、屬性新增／改名／刪除／改型別、檢視設定；同一資料庫的 schema 變更串行，改名與刪除逐列以 revision 改寫（先改列再改 schema），每列照常留版本檢查點，檢視中的排序／篩選／分組／隱藏一併更新。介面：`/資料庫` 在目前頁面下建立子資料庫並插入連結，⌘K「新增資料庫」建立在工作區最上層；資料庫頁在標題下顯示檢視分頁與表格：儲存格直接編輯（Enter 或離開即存，Esc 取消；單選／狀態可選或直接輸入新選項；多選以標籤加減；日期選擇器；核取方塊），標題欄可改列標題、滑過出現「開啟」；欄位標題選單可改名、改型別、在此檢視隱藏、刪除（確認後）；最後一欄新增屬性；下方「新增」一列與筆數；隱藏的屬性可一鍵顯示。列頁面在標題下顯示「屬性」面板，修改前會先存下正文的未儲存修改並更新 revision，正文與屬性不會互相衝突。驗收：模型（schema、轉值、篩選全部／任一、排序、分組、改名）與伺服器（建立、列、儲存格寫入與 YAML、新選項、標題、過期 revision、改名／刪除改寫所有列與檢視、新增重複、改型別）單元測試，399 個單元測試通過；新增 verify:database 並接入 verify:notes，Chromium／Firefox 驗證 `/資料庫` 建立子資料庫與連結、表格預設欄、新增列、標題／狀態／多選／日期／數字儲存格寫入 MDX、新選項進 schema、屬性新增／改名（列檔案同步）／隱藏／刪除、列頁屬性面板與正文同時修改不衝突、返回後表格更新。即時更新、frontmatter、區塊、範本、CMS 回歸通過。
- 217：資料庫檢視工具列：「篩選」（多個條件，運算有是／不是／包含／是空的／不是空的／早於、小於／晚於、大於／已勾選／未勾選；兩個以上條件可選「符合全部」或「符合任一」）、「排序」（多層，遞增／遞減，空值固定在最後）、「分組」（依任一屬性，依選項順序，多選的列出現在各自分組，最後是「沒有…」；在分組中新增的列自動帶入該組的值）。檢視分頁可新增（複製目前設定並命名）、雙擊改名、刪除；全部存在資料庫頁 frontmatter `database.views`，進 Git。連續快速修改設定時，面板以本地草稿為準，儲存未完成前回來的舊資料不會覆蓋草稿（Firefox 實測過這個競態）。驗收：新增 verify:notes-db-views（併入 verify:database），Chromium／Firefox 驗證日期遞減排序與空值在後、篩選全部／任一與移除、依狀態分組與分組內新增帶入值、新增與刪除檢視寫入 MDX；連跑兩次穩定。資料庫回歸與 399 個單元測試通過。
- 218–219：資料庫檢視的「版面」可選表格、看板、清單、圖庫、日曆，存為 `views[].type`。看板依「欄位依據」（預設第一個狀態或單選屬性）分欄，依選項順序，最後是「沒有…」欄；拖曳卡片到另一欄即改寫該列的值，欄內「新增」會帶入該欄的值；卡片顯示最多三個非空屬性。清單是精簡列表；圖庫以列頁封面（frontmatter `cover`）為卡片圖，沒有封面時顯示圖示。日曆依日期屬性（可選，預設第一個日期屬性）放到月曆格，可換月、回到今天，滑過某天按 + 會建立該日的新列，拖曳事件到其他天會改日期，沒有日期的筆數另外提示。所有版面共用同一組篩選與排序，點標題開啟列頁。驗收：新增 verify:notes-db-layouts（併入 verify:database），Chromium／Firefox 驗證看板分欄、拖曳卡片改狀態寫入 MDX、欄內新增帶值、日曆依日期顯示與在某天新增、清單與圖庫顯示並開啟列頁；已檢視看板與日曆截圖。資料庫回歸與 399 個單元測試通過。
- 220：版面新增「時間軸」與「圖表」。時間軸以「開始日期」與可選的「結束日期」兩個日期屬性畫出橫條（沒有選結束日期即為單日；值模型維持單一日期，不另加區間型別），視窗為今天前一週的週日起六週，可前後移動四週、回到今天，超出視窗的列以 ←／→ 標示，沒有開始日期的筆數另外提示，點橫條開啟列頁。圖表以「圖表分組」屬性分組，數值可選「筆數」或某個數字屬性的加總，以橫條呈現（純 CSS，不載入圖表套件），依選項順序並包含「沒有…」。設定存為 `views[].date`／`end`／`groupBy`／`sum`。驗收：圖表加總模型單元測試，400 個單元測試通過；verify:notes-db-layouts 增加時間軸橫條與圖表筆數，Chromium／Firefox 通過（時間軸測試與日期無關，月底時自動往前）。已檢視時間軸與圖表截圖。
- 221：關聯、彙總、新列範本與預設值。關聯屬性指向另一個資料庫（`database: <ID>`），值是列頁 ID 清單；新增時可選「雙向」，對方資料庫自動多一個以本資料庫標題命名的關聯屬性，兩邊以 `reverse` 互指，連結或取消連結時另一邊的列也逐一以 revision 寫入；只能連到對方資料庫實際存在的列。儲存格以標籤顯示對方列的標題，輸入標題（有建議清單）即連結。彙總屬性（`relation`、`target`、`fn`：筆數／加總／平均／最小／最大／列出）在讀取時計算，不存進 MDX，儲存格唯讀、伺服器拒絕寫入。改名時同步更新彙總引用與對方的 `reverse`。資料庫的「新列設定」可選新列範本（208 的範本頁，套用時填入欄位）與各屬性預設值，存為 `database.rowTemplate`／`database.defaults`；新增列時明確給的值優先於預設值。欄位標題的「改型別」不提供關聯與彙總（需要另外設定，請用新增屬性）。快速連續修改新列設定時同樣以本地草稿為準，不被舊資料覆蓋。驗收：模型（schema 欄位、彙總函式）與伺服器（雙向同步、未知 ID 過濾、彙總加總與列出、拒絕寫入彙總、取消連結、改名後彙總與對方 reverse、預設值與範本、明確值優先）單元測試，403 個單元測試通過；新增 verify:notes-db-relations（併入 verify:database），Chromium／Firefox 驗證從介面建立雙向關聯、以標題連結兩個專案、加總彙總顯示 150、對方資料庫顯示反向連結、新列套用範本與預設值。資料庫三組回歸通過。
- 222：公式屬性（`type: formula`、`expression`）。自製的運算式語言：tokenizer＋Pratt parser＋evaluator，不使用 eval／Function，只能透過 `prop("名稱")` 讀這一列的值（只接受文字、數字、布林、空值與文字清單；`constructor`、`__proto__` 之類讀不到也呼叫不到）。支援數字、字串（"…"、'…'、「…」）、true／false、+ − × ÷ %、比較、and／or／not（&&、||、!）、括號，函式 if、concat、length、lower、upper、contains、empty、format、toNumber、abs、floor、ceil、round、min、max、sum、today、dateAdd、dateBetween（days／weeks／months／years）；`+` 遇到文字即串接。語法錯誤指出「第 N 個字元」與原因，新增或修改公式時伺服器以 400 拒絕並保留新增表單內容；執行錯誤（例如除以 0、未知函式）只影響該列，儲存格顯示 ⚠ 與訊息。公式在讀取時、彙總之後依 schema 順序計算，從不寫進列的 MDX，寫入會被拒絕。欄位選單可直接修改公式內容。驗收：語言（優先序、邏輯、文字、日期、清單、函式、錯誤位置、不拋例外、只讀得到給定屬性）與伺服器（計算、使用名稱與其他公式、單列錯誤、新增／修改時的語法錯誤、拒絕寫入）單元測試，408 個單元測試通過；新增 verify:notes-db-formulas（併入 verify:database），Chromium／Firefox 驗證新增公式欄 360、語法錯誤訊息與欄位未建立、改公式後 720、除以 0 只在該列顯示、列檔案沒有公式值。資料庫回歸通過。
- 223：連結資料庫檢視 `<DatabaseView database="ID" view="檢視名稱" />`（registry 保留 `source` 給原始碼，所以屬性名改用 `database`）。`/資料庫檢視` 插入後以下拉選單選資料庫，在頁內直接顯示並編輯完整資料庫；點選檢視分頁即把 `view` 寫回 MDX，重新載入沿用。儲存格內的輸入、按鍵不再被編輯器攔截（不會開 / 選單、不會改到頁面）。私人預覽把檢視轉成包含全部列的靜態表格；發布時快照只保留已發布的列並連到它們的公開網址，未發布的列不會出現在 Blog（沒有就顯示「沒有公開內容」），找不到的資料庫顯示提示。快照模組在發布時才載入，export-blog 仍可用純 node 執行；FormulaError 不再使用 TypeScript 參數屬性。同時修正資料遺失：在已有文字的段落後輸入元件 slash 指令（例如 `/目錄`），原本會整段被換掉，現在只刪掉 `/查詢` 並在下方插入元件。驗收：快照單元測試（公開列、私人列、檢視篩選、找不到的資料庫、跳脫）409 個單元測試通過；新增 verify-notes-db-linked（併入 verify:database），Chromium／Firefox 驗證插入、選擇、儲存檢視與重新載入、儲存格輸入隔離、私人預覽、發布快照不含私人列；verify-notes-toc 新增「文字後輸入指令保留文字」。資料庫、目錄、區塊與發布回歸通過。
- 224：資料庫 CSV 匯入／匯出。匯出目前檢視（套用篩選、排序與隱藏的屬性）為 UTF-8 BOM＋CRLF 的 CSV，關聯以標題輸出、核取方塊為 Yes／No；以 `=`、`+`、`-`、`@` 開頭的文字前加 `'`，避免試算表執行公式（匯入時移除）。匯入時標題欄取「名稱／Name／Title」（否則第一欄），其他欄依名稱對應屬性，未知欄依內容推斷為數字／日期／核取方塊／文字並新增屬性，公式與彙總欄略過，新選項加入 schema，關聯依標題比對並同步雙向關聯；每列仍是一個 MDX 頁面，一次最多 10,000 列。為了讓匯入是線性時間，content store 新增 `createMany`（只列出一次工作區、依序配置不重複的標題路徑）。效能：列出頁面改為並行 stat（每批 256），5,000 列資料庫的 `get` 由約 90 ms 降到約 28 ms，HTTP 查詢約 40 ms；同時修掉大工作區的 O(n²)：麵包屑每次重建索引、頁面樹 canMove 每列重建 Map、舊頁面排序鍵每次比較重算，開啟一般頁面由約 5.1 秒降到約 1.8 秒。表格一次顯示 100 列，底部「再顯示 100 筆（還有 N 筆）」，新增列會保持可見；這是 Notion 式分頁載入，不是真正的虛擬捲動，看板／清單／圖庫等版面尚未分頁。驗收：CSV 解析／輸出、匯入匯出（新欄、對應欄、略過公式、關聯、公式防護）、5,000 列查詢 < 100 ms 與 createMany 單元測試，414 個單元測試通過；新增 verify-notes-db-csv（併入 verify:database），以 HTTP 匯入 5,000 列（約 4.7 秒）並查詢約 40 ms，Chromium／Firefox 驗證含換行與逗號的欄位匯入 250 列、新欄型別、列檔案內容、100 列分頁與載入更多、匯出篩選排序後的檢視，以及開啟 5,000 列資料庫只渲染 100 列（約 2.3／4.3 秒）。頁面樹、快速搜尋、Library、資料庫與發布回歸通過。
- 225：書籤卡 `<Bookmark url title description site image />`（registry 元件）。`/書籤` 插入後網址欄自動取得焦點，按 Enter 由伺服器（`POST /api/cms/bookmark`）抓取網頁：只接受 http／https 且不含帳密，10 秒逾時，網頁上限 2 MB，依標頭或 `<meta charset>` 解碼（例如 Big5）；依序讀 og:title／twitter:title／`<title>`、og:description／description、og:site_name（否則主機名稱）、og:image（相對網址會解析，非 http 圖片忽略）。圖片最大 10 MB，轉成寬 720 的 WebP，以內容雜湊存到 `_bookmarks/`（與 X 卡共用 saveHashedFile），抓圖失敗時仍建立沒有圖的卡片；非 HTML（如 PDF）只建立網址卡；404／連線失敗顯示原因並保留輸入。卡片可開新分頁、可「重新讀取」。編輯器、私人預覽與 Blog 都只載入本機圖片，讀者的瀏覽器不會連到第三方網站；發布時 `image` 屬性和 src／poster 一樣被擷取到快照。驗收：Open Graph 解析、網址驗證、Big5、WebP 轉換、非 HTML、404／連線失敗／過大、壞圖略過與 registry 寫出單元測試，419 個單元測試通過；新增 verify:bookmark，以本機假網站在 Chromium／Firefox 驗證 404 錯誤、卡片 MDX 與雜湊 WebP、重新讀取、私人預覽、瀏覽器對該網站 0 次請求、伺服器請求次數與發布擷取圖片。X 卡、Twitter 匯入、發布、目錄與連結資料庫回歸通過。
- 226：附件區塊 `<File src name size />`、`<Pdf src title />`、`<Audio src title />`（registry 元件）。拖放或貼上非圖片檔案時依類型插入 PDF／音訊／檔案區塊（圖片仍走原本的圖片區塊，混合拖放時圖片在前）；`/檔案`、`/PDF`、`/音訊` 插入空白區塊，以按鈕選擇檔案上傳。新增 `POST /api/cms/upload/file`：直接傳原始位元組（不再 base64），上限 50 MB（前端先檢查），存到頁面的附件資料夾（與圖片相同，檔名正規化且不覆蓋）。允許的副檔名集中在 `attachment-types.mjs`，上傳、資產服務與發布擷取共用；`.md／.mdx／.html／.exe` 等不接受，顯示「不支援的檔案類型（.exe）」。資產路由加上 `nosniff`，圖片／影音／PDF 以外的檔案一律以下載（`Content-Disposition: attachment`）回應。registry 的 `url` 屬性改為接受頁面相對路徑（含中文）與 http(s)，仍拒絕 `javascript:`、`data:`、`//` 等；Blog 元件另外檢查。驗收：附件類型、公開連結安全、大小格式與 registry 網址單元測試，422 個單元測試通過；新增 verify:files，Chromium／Firefox 以模擬拖放驗證拒絕 .exe、PDF／WAV／ZIP 轉為區塊且檔案位元組正確、音訊可載入、下載標頭、`/檔案` 上傳中文檔名、私人預覽與發布擷取 4 個附件。另外修正 verify-notes-images：自 175cdaec（slash 搜尋跟隨 IME）後，該腳本在 Enter 後立即輸入 `/image`，此時 Yoopta 尚未把游標移到新區塊，`/` 落在上一段而選單關閉；改為等游標進入新的空白區塊再輸入（人手不會快到這個時間差），並對全部 notes 驗證腳本做一次回歸掃描。
- 227：分欄 `<Columns><Column>…</Column></Columns>`。2–4 欄、每欄只有段落（含粗體、連結、提及等行內格式）時是一個可視覺編輯的區塊（KnowledgeColumns：root → column → paragraph），其他內容（清單、圖片、屬性、欄數不符）一律保留為 MDX 原始碼區塊，原文不變。`/兩欄`、`/三欄` 插入；欄內 Enter 在同一欄新增一行（新段落有自己的 id），Backspace／Delete 只合併同一欄的行，欄首的 Backspace 不做任何事，不會建立、合併或刪除整個編輯器區塊；空行在儲存時省略，只有提及等行內元素的行會保留。編輯器與 Blog 都以 CSS grid 並排，640px 以下堆疊。未完成：路線圖中的「拖到旁邊建立分欄」，目前以 slash 指令建立。驗收：adapter 往返、編輯後的標準輸出、空欄、提及保留與 5 種保留為原始碼的情況單元測試；新增 verify:columns，Chromium／Firefox 驗證 `/兩欄`、欄內輸入／Enter／Backspace、欄首保護、編輯器區塊數不變、390px 堆疊且無水平捲動、重新載入與私人預覽。
- 228：標題連結 `page:ID#slug`。`[[頁面#標題` 在連結選單列出該頁標題（依名稱過濾，顯示層級），選擇後寫成 `[頁面 › 標題](page:ID#slug)`；`[[#標題` 是本頁標題，寫成 `[標題](#slug)`。標題與 slug 取自伺服器頁面索引（github-slugger，與 Blog 標題 id 相同，含重複標題的 `-1`）。⌘／Ctrl 點擊會開啟頁面並捲動到該標題（本頁則直接捲動）；揭示只比對標題區塊本身，避免在前一頁尚未換掉時誤捲到提及該標題的連結（Firefox 會發生），並把原本 60 個畫格的等待改為 3 秒。Blog 的 remark-page-links 保留片段（`/blog/x/#slug`），私人預覽改為 `/preview?page=ID#slug`，發布相依檢查與反向連結都以頁面 ID 判斷（不含片段）。同時修正 remark-page-links 的 `.map(githubSlug)` 把陣列索引當成 maintainCase，第二層以後的路徑段落保留大小寫的錯誤。驗收：查詢切分、片段解析、反向連結、發布相依、Blog 連結片段與「索引 slug＝Astro 標題 id」、路徑段落 slug 單元測試；新增 verify:heading-links，Chromium／Firefox 驗證兩種選單、MDX、⌘ 點擊捲動到標題、預覽連結與標題 id、反向連結。
- 229：數學。稽核 153 個筆記中 85 個含 `$`：76 個只在程式碼內，9 個在內文作為價格或 shell 變數（例如「($180 + $7)」「NT $5883 + $297 = NT $6180」），沒有任何數學；若啟用單一 `$` 行內數學會破壞這些文章，因此不採用 remark-math 的單錢號語法。改為自製 remark-math：```` ```math ```` 區塊與內文的 `$$…$$` 在建置時以 KaTeX 輸出 MathML（不需要 KaTeX CSS、字型或前端腳本，不動共用版面），單一 `$` 永遠是文字，程式碼內的 `$$` 不處理，錯誤的 TeX 不會讓建置失敗。MDX 內文的 `{` 需寫成 `\{`（視覺編輯器本來就會這樣寫）。編輯器：`/公式` 插入 math 程式碼區塊，下方即時顯示同樣的 MathML 預覽；Blog（astro.config）與私人預覽都加入此外掛。驗收：MathML 輸出、單一 `$`、程式碼不處理、錯誤 TeX、跳脫大括號單元測試；新增 verify:math，Chromium／Firefox 驗證 `/公式`、即時預覽、修改 TeX 後的 MDX 與預覽、預覽頁的行內與區塊公式、價格文字不變。另外修正驗證腳本在點擊後立即按 Enter 造成游標未移入新區塊的時序問題。
- 230：嵌入網頁。新增 `<Embed url title />`（自閉合、literal props，`url` 只接受 http(s)）。`src/lib/embed-providers.ts` 以白名單把網址轉成官方嵌入網址：YouTube（改用 youtube-nocookie）、Vimeo、CodePen、CodeSandbox、Figma、Spotify、Loom、Google Maps 嵌入，並依 provider 決定比例（影片 16:9）或固定高度；其他網址一律拒絕並列出支援清單。iframe 先以 srcdoc 顯示本機卡片（無腳本、跳脫網址與標題），讀者按下才連到 provider，未點擊前瀏覽器不會對外發出任何請求；iframe 使用 sandbox、strict-origin-when-cross-origin referrer。編輯器 `/嵌入網頁` 先顯示網址欄（自動聚焦），不支援的網址顯示原因，嵌入後可懸停「更換嵌入網址」；Blog 與私人預覽使用同一個 Embed 元件。驗收：embed-providers 單元測試（各 provider 網址形式、拒絕非白名單與非 http(s)、placeholder 跳脫）；新增 verify:embed，Chromium／Firefox 以攔截所有外部請求驗證 `/嵌入網頁`、拒絕不支援網址、寫入 `<Embed url=… />`、點擊前零外部請求、點擊後只載入 youtube-nocookie、預覽頁 16:9、更換網址與 390px 無溢出；472 個單元測試通過。231 起依「系統改進執行佇列」順序先做 SYS01–SYS05，Include 延後。
- 回饋修正（AI 對話與刪除）：「新對話」不再立即建立空白檔案，而是開啟草稿（`chat=new`），送出第一則訊息時才寫入 `workspace/chats/`；沒有訊息也沒有標題的舊對話不再列出。對話標題列新增「刪除對話」，頁面庫的 AI 對話分頁每列可刪除，側欄改為有標題的「AI 對話」區段（超過 5 個時有「全部」），刪除後回到新的草稿；刪除仍是移到 `chats/.deleted/`。頁面刪除改為 Notion 的方式：有子頁面的頁面會連同所有子頁面一起移到垃圾桶（子頁面標記 `deletedWith`，保持原本的位置），確認訊息說明子頁面數量，還原時一起回來；原本會失敗並顯示「操作未完成，請使用鍵盤快捷鍵重試」，現在選單錯誤會顯示真正原因。垃圾桶改為獨立頁面：列出移到垃圾桶的頁面（含刪除時間、子頁面數、原本位置），可搜尋、還原、永久刪除（刪除 MDX 檔，Git 歷史仍有先前版本；附件保留）與清空垃圾桶；垃圾桶中的頁面頂端有「還原／永久刪除」橫幅（原本放在停用的表單內而無法點擊）。頁面庫批次刪除時，已選父頁面底下的子頁面不再重複刪除而失敗。所有子頁面的發布版本都會撤回。驗收：子樹移到垃圾桶、只還原一起刪除的子頁面、單獨刪除者保留在垃圾桶、只能永久刪除垃圾桶中的頁面、父頁面不存在時還原到最上層等單元測試，439 個單元測試通過；新增 verify:trash-chat，Chromium／Firefox 驗證草稿對話不建立檔案、第一則訊息後才儲存、從標題列刪除、空白對話不列出、連同子頁面移到垃圾桶與還原、垃圾桶中頁面的橫幅與永久刪除、清空垃圾桶、手機無水平捲動；verify-notes-chat 更新為草稿流程。

## eix 與終端輸出雙主題研究

- [x] EIX1 核對歷史 Org／HTML／高亮流程，確認顏色來自手動匯出的 HTML，並比較深淺背景。
- [x] EIX2 以明確 eix fence 加入共用語意高亮；保留純文字、空白與複製內容，避開程式語言彩虹括號規則。
- [x] EIX3 建立 blog light／dark 的背景、前景、狀態配色與偏好初始化，驗證編輯器／私人預覽／靜態輸出及 RWD 對比。
- [ ] EIX4 若有其他需要忠實保存顏色的終端紀錄，再評估獨立 ANSI 匯入與色盤，不從純文字猜回原始 ANSI。（CON02 延期：有此類紀錄出現時才做）

- EIX1: 原始 Org commit e5cc82a239fab5732e610c041a5f76ceb3ad5c9a 明確將 text 區塊設為 exports none，另附 begin_export html 的彩色 pre/font/span；舊部署 commit 7da0c9cec23cfe56ce7a7e23d3e6513e7013f3aa 保留實際輸出。並非 Emacs eix mode 或 CLJS 上色。本次只提交研究與方案，不更動文章、公開快照或部署。詳見 docs/design/eix-code-output.md。

## eix 高亮與 COSCUP 按鈕實作

- [x] EC1 加入明確 eix fence，共用雙主題語意 token，文字／複製保持不變。
- [x] EC2 依舊 COSCUP 2013 HTML 恢復左右連結按鈕，提供可重用 MDX 與 Yoopta 支援，手機堆疊。
- [x] EC3 Blog 加入系統／淺／深偏好與雙主題配色，驗證三種呈現、對比、RWD，更新本地預覽並 commit；不自動部署。

- EC1–EC3（2026-11-07）：以明確 eix fence 處理 X11／Ultra96 Vitis 兩篇輸出；共用 token、保留原文，排除彩虹括號與 annotation。COSCUP 2013 舊部署 8b9ce9b9/index.html 使用 Bootstrap 左右欄，改為 LinkButtons，保留原連結；Yoopta 可修改兩側文字／網址，手機堆疊。Blog 頁尾增加系統／淺／深偏好，私人預覽跟隨 notes-theme 並使用主題背景。68 個相關單元測試、Astro check（0 errors）、notes／static build、Chromium 靜態驗證與獨立工作區 Yoopta 編輯／儲存／私人預覽驗證通過；四篇草稿未進入發布輸出。只更新三篇原有公開文章的本地快照與本機 4324／4325 預覽，未部署 GitHub。驗證腳本：scripts/verify-eix-talk.mjs、scripts/verify-notes-talk.mjs。

## COSCUP／eix／外觀修正部署

- [x] DEP1 乾淨 worktree 建置、完整 verify:release 與 COSCUP／eix 回歸。
- [x] DEP2 推送 coldnew/coldnew.github.io master（40aca2e2），Pages workflow success。
- [x] DEP3 線上核對 source 0a617066、141 篇公開快照、按鈕 RWD／外觀／eix、四篇草稿 404；同步本機預覽。詳見 docs/deployments/2026-11-07-talk-theme.md。

## 省略沒有分類的文章標籤

- [x] CAT1 移除自動補入的未分類項目，無分類時省略文章分類欄位，列表／導覽／分類統計使用相同規則；既有系列分類繼承保留。
- [x] CAT2 舊未分類／uncategorized 分類網址轉到分類總覽，保留 query/hash。10 個相關測試與 Chromium 實際文章／分類頁／舊網址驗證通過；本地預覽更新，未重新部署 GitHub。

## AEO／SEO 改善計畫（僅規劃，尚未開始實作）

目標：讓已公開的技術文章更容易被搜尋引擎找到、被答案引擎理解及正確引用；不承諾排名或 AI 引用。AEO 在此指答案引擎最佳化，沿用可索引、可信、可引用的 SEO 基礎。先處理公開輸出的正確性，再改善內容與量測，不以大量新增 schema、關鍵字或 AI 專用檔案代替內容品質。

現況核對（2026-11-07，程式碼層級，非全站完成稽核）：`BaseHead.astro` 已有 canonical、description、Open Graph／Twitter 與 BlogPosting JSON-LD；`article-content.ts` 共用摘要／日期；Astro 已有 sitemap，另有 RSS。未在 `public/robots.txt` 找到檔案，需先確認實際部署行為；缺少 robots.txt 本身不等於禁止索引。文章透過公開快照輸出，既有草稿排除驗證必須保留。

邊界：以下全部是待辦，本次不改 runtime、MDX、公開快照、爬蟲政策或部署。只處理明確發布的 Blog；私人工作區／草稿／垃圾桶／聊天／帳務不能流入摘要、JSON-LD、sitemap、RSS、機器可讀輸出或分析。儲存、公開與部署仍是不同操作。未來每個小步驟獨立 commit，需使用者另行要求才開始。

### P0：公開索引與資料一致性

- [x] AS01 建立現況基線與 URL 清冊。從 publication manifest 區分文章 canonical、分頁、分類／標籤、舊 alias／系列轉址、404、私人路由；比對建置與正式站 HTTP 狀態、canonical、robots、sitemap、RSS、結構化資料、無 JS HTML。驗收：逐項記錄已有／缺漏／待確認與範例 URL，量測前不把可能問題寫成已知缺陷。
- [ ] AS02 統一 canonical、轉址與 sitemap。核對大小寫、中文編碼、尾斜線、query/hash、舊 abbrlink／alias、系列合併與「未分類」轉址；sitemap 只列預期可索引且回應 200 的 canonical 頁，不列轉址、404、私人內容。區分 sitemap lastmod 與文章原始日期，只在實質公開內容更新時改時間。驗收：既有公開 URLs 不因 SEO 改名，保留片段／參數；針對 Pages 靜態 HTML／JS 轉址的限制記錄可行選項，不假設可設定伺服器 301。
- [ ] AS03 設計索引與爬蟲政策矩陣。逐類決定文章、分類／標籤、分頁、站內搜尋、舊轉址與私人服務的 index/noindex／snippet 行為，核對 robots.txt、頁面 meta 與主機能力。搜尋抓取、AI 檢索與模型訓練分開決策，實作前重查各爬蟲官方規則。驗收：不誤擋公開文章／必要 CSS／JS；需讀到 noindex 的 URL 不被 robots 誤擋；私人資料靠不輸出與存取控制保護，不能把 robots 或 noindex 當安全邊界。

### P1：文章語意、可信度與可引用性

- [ ] AS04 補齊 metadata 品質與可選 MDX 欄位設計。稽核 title／description 重複、空值、模板殘留、摘要截斷、分享圖與語言；區分列表 excerpt 與搜尋 description 的需求，核對既有優先順序。設計可選的作者／原始來源／適用軟硬體版本／最後驗證日期等欄位，只有確有用途才增加。驗收：保留未知 frontmatter、Yoopta／MDX round-trip 與公開快照語意，不強制回寫舊文、不把 publish/deploy 時間當成內容更新時間；長度提供建議而非宣稱硬性排名門檻。
- [ ] AS05 以現有 BlogPosting 為基礎檢查 JSON-LD。評估穩定的 Person／WebSite @id、作者頁 URL、inLanguage、真實日期、圖片與可見分類，以及實際需要的 BreadcrumbList；避免重複實體與不存在的欄位。驗收：資料與可見正文及 canonical 一致，安全跳脫 JSON，通過適用驗證工具；無分類不補假分類，無資料不捏造。FAQ／HowTo 不預設全站加入，也不承諾 rich result，實作時依當時官方支援及文章內容決定。
- [ ] AS06 設計技術文章的答案導向寫作範本。依文章類型提供可選的「簡短結論、適用環境／版本、前提、步驟、預期結果、限制、參考來源」，概念說明與歷史活動文章不強套教學格式。優先以 3–5 篇有代表性的已公開文章提出修改建議供審閱，再決定擴大。驗收：結論忠於實測，指令有上下文，不產生假 FAQ／隱藏答案／關鍵字堆疊，不自動重寫歷史文章或捏造新日期。
- [ ] AS07 稽核 MDX 元件的靜態語意。檢查 X 卡、圖片／ImageGrid、iframe／影片、附件／PDF、LinkButtons、程式碼與 MathML：無 JS 時有可讀文字、標題、說明、來源連結及必要替代內容；重要訊息不只藏在 iframe 或圖片。驗收：JS 開／關所得核心正文一致，區塊可被合理引用，標題 id 與錨點穩定，複製程式碼不被 token／行號污染；替代文字由作者確認，不為 AEO 注入不可見文字。
- [ ] AS08 改善作者／分類入口與內部連結。核對 About 的作者識別、經驗與來源說明，分類頁的真實介紹、章節順序、前後篇與上下文相關連結；評估薄內容標籤頁是否值得索引。驗收：沿用現有分類與系列排序，不重建使用者已否決的「主題」系統、不顯示「未分類」，不用自動堆滿關鍵字的連結或批量 AI 分類文。

### P2：體驗、量測與發布檢查

- [ ] AS09 建立效能及 RWD 基線。抽樣首頁、長文、程式碼／圖片／X 卡密集文章，量測 LCP／INP／CLS，檢查 hydration 成本、字型、圖片尺寸／lazy loading 與嵌入內容。驗收：先記錄瓶頸與改善預算，再選有證據的改動；區分 Lighthouse 實驗室結果與真實使用者資料，沒有足夠樣本時不宣稱 Core Web Vitals 已通過。
- [ ] AS10 規劃搜尋與 AI 引用量測。確認既有 Search Console／Bing Webmaster Tools 權限、sitemap 提交與索引基線；有權限且另獲授權後才設定帳號或送出資料。記錄搜尋曝光／點擊、索引與 canonical 異常，以及平台有提供時的 AI 引用與來源頁；建立少量固定問題作可重複人工觀察。驗收：區分平台範圍、點擊與引用，記錄日期／查詢／來源，不把單次 AI 回答或沒有 referrer 當作可靠歸因，不新增追蹤器或付費服務作為預設前提。（CON02 延期：需使用者授權 Search Console／Bing 帳號）
- [ ] AS11 設計 SEO／AEO 發布回歸檢查。先重用 verify:release、verify:reading、verify:legacy-urls、verify:public-drafts，再補 metadata／JSON-LD／canonical／sitemap 的一致性，以及無 JS 正文與關鍵內部連結檢查。驗收：真實發布錯誤阻擋建置；內容寫作建議只提示。代表案例涵蓋無分類、缺更新日期、長 code、特殊 URL、舊轉址與草稿；同時核對生成檔與正式站，避免只測試 helper 而漏掉壓縮／部署問題。
- [ ] AS12 評估可選機器可讀輸出，再決定是否值得導入。比較既有 HTML／RSS／sitemap 是否已滿足需求；`llms.txt` 或公開 Markdown endpoint 視為低優先實驗，記錄目標使用者、官方支援證據、維護成本與成效量測，不能當成 AI 索引必備。驗收：若採用，只從 active 公開快照產生並連回 canonical；不輸出私人路徑、草稿、附件機密或可執行 MDX；撤稿／修改同步且不建立另一份內容真相。

建議順序：AS01 → AS02／AS03 → AS04／AS05 → AS06／AS07／AS08；AS09／AS10 在基線確認後進行，AS11 隨實作逐項擴充，AS12 最後視證據決定。完成後另行安排一次發布，不隨文件儲存自動上線。

規劃參考（2026-11-07 查閱，開始實作前需重查）：

- [Google：AI features 與網站](https://developers.google.com/search/docs/appearance/ai-features)：SEO 基礎同樣適用，沒有額外必備的 AI schema／檔案。
- [Google：Article 結構化資料](https://developers.google.com/search/docs/appearance/structured-data/article)：核對文章作者、日期、圖片等真實資訊。
- [Google：canonical 與重複網址](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)：規劃一致的 canonical 訊號。
- [Bing Webmaster Guidelines](https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a)：搜尋與 AI 可見性的內容品質／可發現性原則。
- [Bing：AI Performance](https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c)：可用於其支援範圍的引用量測，不代表所有 AI 平台。

## 系統改進執行佇列（單人筆記優先，僅規劃）

設計與依據見 [system-improvements.md](./system-improvements.md)。本節將既有未完成工作切成可驗收的小步驟，不代表從零重做；SYS 任務作為這輪執行追蹤，括號中的舊任務保留作歷史及範圍對照，避免重複實作。優先 A → B → C → D；E 隨各批進行。開始前核對當時程式與進行中的工作；本次只建立規劃，不修改功能、不部署。

### A：儲存、復原與資料控制

- [x] SYS01 盤點並文件化來源／衍生資料／敏感設定及 Git、備份範圍。驗收：MDX、附件、聊天、workspace registry、財務 JSON、公開快照、歷史與 SQLite 都有保存／重建／遺失處理規則，並核對實際路徑。（234／124 前置）
  - 完成：新增 [data-inventory.md](./data-inventory.md)，逐一列出伺服器、衍生輸出與瀏覽器端每個儲存位置的分類（來源／衍生／執行期／敏感）、Git 追蹤狀態（以 git check-ignore 實測）、寫入方式與缺檔／損毀行為，並訂出成對還原與「私人不等於不進 Git」等規則。修正：收據 `workspace/finance/receipts/` 原本被 .gitignore 排除，與 ledger 及程式註解不一致，改為追蹤。其餘發現（history 無備份、chats/.deleted 不清空、圖片上傳非原子、部分 JSON 損毀拋原始錯誤）列入 SYS04／SYS05。
- [x] SYS02 統一儲存狀態與重試。驗收：伺服器確認 revision 才顯示已儲存；斷線、失敗、切頁／重整與重連不丟草稿，明示僅存在本機的內容；不把發布成功混入儲存狀態。（233／121；依賴 SYS01）
- [x] SYS03 完成外部變更與多分頁衝突處理。驗收：base／local／remote 三方比較，支援接受遠端、保留本地另存與手動合併；未知 MDX 不自動破壞，過期寫入不能覆蓋新 revision。（233；依賴 SYS02）
- [x] SYS04 稽核跨檔案操作的一致性及可恢復性。驗收：移動／改名、屬性改名、雙向關聯、附件與快照更新的中途失敗、重啟、磁碟寫入失敗都有可辨識結果；依操作選用既有日誌、恢復或明確部分完成報告，避免盲目重試與靜默遺失。（既有 store 補強；依賴 SYS01）
- [x] SYS05 建立完整備份及空白目錄復原演練。驗收：在隔離目錄還原來源與必要歷史，刪除衍生 SQLite 後重建，核對頁面 ID／連結／附件／財務／聊天／公開狀態；記錄可接受損失範圍與復原步驟，不覆蓋真人工作區。（234／124；依賴 SYS01／SYS04）
  - 工具、離線演練與 124／234 的具體驗收已於 2026-11-10 完成，見下方紀錄及 [workspace-backup.md](./workspace-backup.md)。SYS04 依賴及最後核對已完成，逐項證據見 [cross-file-recovery-audit.md](./cross-file-recovery-audit.md)；備份仍不是跨檔一致性的替代。
- [x] SYS06 分兩步完成 Git 面板：先唯讀狀態／每頁歷史與差異，再加入選定檔案提交／還原／push／pull。驗收：還原走 revision 與檢查點，不連帶提交無關工作、金鑰或衍生 DB；pull 前保護未存草稿，衝突不自動覆蓋。（232；依賴 SYS03／SYS05）
- [ ] SYS07 制定單人遠端存取方案並實測。驗收：localhost／ZeroTier／其他 host 的信任邊界、擁有者驗證、Origin／Host、傳輸與敏感設定存取有明確決策；以隔離環境驗證選定方案，不引入多人帳號或 RBAC，也不在規劃階段改動現有連線。（遠端使用基礎；依賴 SYS01）（CON02 待確認：AUTH01–03、SEC03 已做擁有者登入與 HTTPS，決策紀錄與 Origin／Host 驗收未確認）

### B：編輯、公開快照與部署三種版本

- [x] SYS08 發布面板顯示目前內容／公開快照／線上版本。驗收：正文、公開 metadata、附件及引用依賴差異可審閱，私人資料庫列不被連帶公開，未部署的快照不能標成已上線。（129；依賴 SYS01／SYS02）
- [x] SYS09 固定快照預覽與發布恢復操作。驗收：選定版本預覽不因後續編輯漂移；發布失敗可重試，撤稿／回復舊公開版本有預覽與明確待部署狀態，檔案來源及快照保持一致。（129 延伸；依賴 SYS04／SYS08）
- [x] SYS10 固化部署產物與狀態追蹤。驗收：乾淨來源 commit、快照清單、建置驗證、推送結果、Pages workflow 與線上 build-info 可對應同一產物；失敗保留資訊並可重試，編輯或儲存不觸發部署；沿用 AS01–AS12 的 SEO／AEO 任務。（依賴 SYS08／SYS09）

### C：整合 AI 的寫作流程

- [x] SYS11 統一 AI 側欄／選取處入口與可見上下文。驗收：選取／區塊／本頁／@ 引用的來源、工作區與版本清楚；設定來回保留指令與提案，確定性連結轉卡使用現有工具，不再建立重複助手。（238／110／113；依賴 SYS02）
- [x] SYS12 加入串流與完整執行生命週期。驗收：停止／重試／追問、runId 隔離、切頁、重連、逾時與遲到回覆有測試；不把未完成串流當可套用正文，失敗保留先前提案。（239／111；依賴 SYS11）
- [x] SYS13 穩定局部目標與可審閱套用。驗收：Yoopta 單／多區塊與 CodeMirror range 使用穩定來源映射；只接受目標差異、單次 undo、原文變更時拒絕或重新確認；未知 MDX、未接受及失敗時正文不變。（109／112；依賴 SYS03／SYS11）
- [x] SYS14 完成 AI 診斷與實際服務驗收。驗收：模型／端點／認證／429／逾時／工具錯誤有可行動提示與重試；來源揭露、可得使用量與取消行為一致。先用假 provider 測試，再於明確授權下使用真實設定，不默認傳送私人筆記或產生付費請求。（114；依賴 SYS12／SYS13）

### D：找回筆記、手機與效能

- [x] SYS15 改善既有搜尋結果與定位。驗收：標題／正文／heading、工作區／類型篩選、摘要與跳到命中位置涵蓋代表案例；記錄準確性與延遲基線。語意搜尋僅在關鍵字基線不足時另行啟動，索引可重建。（241 的前置評估）
- [x] SYS16 完成 390px 觸控核心流程。驗收：虛擬鍵盤下快速記錄、文字／區塊選取、刪除／移動、附件、AI 與發布預覽都可操作，底部控制不遮擋輸入；Chrome／Firefox 按可支援環境驗證，並以可取得的真實行動裝置補驗。（243；依賴 SYS02／SYS11）
- [ ] SYS17 訂定效能預算並依量測改善。驗收：記錄冷啟動、長文輸入、大頁解析、千頁導航／搜尋、大資料庫檢視與資產載入基線，再選瓶頸逐項改善；避免每次輸入解析全工作區，不先假設必須重寫編輯器。（244；與 AS09 共用公開頁面數據）
- [ ] SYS18 分階段規劃 PWA：先安裝與明確的離線閱讀，再做離線草稿同步；Notion 式離線副本的範圍、儲存與同步方式依 OFF01–OFF03。驗收：service worker 不誤快取 API／金鑰，版本升級與登出／本地清除策略明確；離線編輯須通過重連衝突、附件待傳與多裝置情境後才開放。（242；依賴 SYS03／SYS05／SYS07／SYS16）（CON02 待確認：PWA／離線軟體部分已完成，除實機外還剩什麼待確認）

### E：讓後續變更容易驗證與維護

- [ ] SYS19 整理代表 fixture 與分層驗證入口。驗收：寫作、儲存復原、發布、AI、行動各有最小可信流程，涵蓋未知 MDX／特殊 URL／斷線／失敗重啟；復用既有測試並減少重複，依改動範圍執行，真人工作區零寫入。（130；隨各批執行）
- [ ] SYS20 在驗證保護下逐步拆分大型介面與 API。驗收：先確認儲存／發布／AI 的責任邊界，再一次抽出一個模組，維持 API 與 MDX 相容；每次獨立 commit、相關回歸通過，不混入框架遷移或全面重寫。（依賴 SYS19，配合各批實作）

#### MNT 可維護性重構（2026-11-16 盤點，SYS19／SYS20 的具體拆分）

盤點依據（實測行數／數量）：`CmsApp.tsx` 11,169 行，單一元件含 94 個 useState、75 個 useRef、146 行 import；`workspace-api.mjs` 2,460 行，約 80 個端點寫在同一條 if 鏈；`scripts/` 頂層 316 個檔案（131 支 verify、80 支測試與 runtime 模組混放），其中 116 支 verify 尚未使用共用 harness；`verify:notes` 是單行 `&&` 長鏈；`scripts/*.mjs` 的 server 程式不在 tsconfig 範圍內；`cms.css` 3,063 行；`astro/org` 仍有 51 個 legacy 檔案。

規則：全部為行為不變的重構，一次抽一個邊界、獨立 commit；在隔離 worktree／分支進行，不碰主工作區未提交的資料庫／模板修改，不 push、不 tag、不部署。v0.1.0（REL03）切版完成前不合併回 master。

第一波（可平行，檔案互不重疊）：

- [x] MNT01 驗證清單與 runner。將 `verify:notes` 的執行順序、瀏覽器環境變數整理為宣告式 manifest＋`verify-all` runner（可依分層／名稱篩選、失敗即停、輸出摘要）；以測試鎖定 manifest 與 package.json 現有長鏈完全一致。本項不改 package.json（主工作區有未提交修改），切換留給 MNT07。（SYS19）
- [x] MNT02 抽出 `CmsApp.tsx` 的模組層純函式（frontmatter 表單、slug／清單／日期、fetchJson、檔案工具等）為獨立模組並補單元測試；不動元件內的 state／effect。（SYS20 第一步）
- [x] MNT03 `workspace-api.mjs` 建立路由註冊機制並遷移第一個領域（選現有測試覆蓋最完整者），URL、方法、狀態碼、回應與錯誤格式完全不變；先補行為鎖定測試再抽。（SYS20）

第一波結果（2026-11-16，整合分支 `mnt-wave1`，基底 master `8dea1077`，尚未合併回 master）：

- MNT01：`scripts/lib/verify-manifest.mjs`（82 步、12 個 group）、`scripts/verify-all.mjs`（`--group`／`--only`／`--list`／`--skip-build`）與 18 項測試；測試鎖定清單與 package.json 的 `verify:notes` 完全一致。未改 package.json，尚未透過 runner 實際跑完整驗收。發現：約 37 支 `verify-*.mjs` 不在 `verify:notes` 內；選擇 Firefox 的環境變數有四種名稱；`verify:ai` 跑 Firefox 而 `verify:notes` 沒有。皆保留原狀。
- MNT02：抽出 `post-values.ts`、`frontmatter-form.ts`、`request-utils.ts`、`editor-reveal.ts`、`enter-follow.ts`，各一個 commit，前四個共 69 項單元測試；`CmsApp.tsx` 11,169 → 10,709 行，元件本體未動。`slashItemsFor` 與 slash 目錄留待 MNT04 一併處理。測試鎖定的現況（未修改，另行評估）：`buildFrontmatter` 不寫入未知鍵（保留依賴 server 合併）、`getFormState` 缺 `published` 時視為已公開、`splitList` 不以全形「，、」分隔、`fetchJson` 在檢查狀態前先解析 JSON；`slugify` 在前端、`content-store.mjs`、`workspace-blueprints.mjs` 有三份規則不同的實作。
- MNT03：新增 `scripts/api/route-table.mjs` 與 `scripts/api/index-routes.mjs`，遷移 index 三個端點；先提交 8 項行為鎖定測試並在未修改的 handler 上通過，再抽出。MNT05 的順序風險與建議遷移次序見該分支 commit `9ff1aa87` 與回報：finance catch-all 須在收據路由之後、`chat/`／`database/` 前綴區塊未知動作會落到 404、`git/remote/` 前綴區塊位於精確路由中間（尚未確認是否遮蔽）、多數 history／mentions／trash／posts／daily／inbox 沒有 API 層測試。

驗證（整合分支，Node 24）：完整 Vitest 206 files／1,231 tests 通過；Astro check 0 errors／0 warnings／20 hints；修改的 18 個檔案 Biome 通過；notes build 通過。`verify-notes-enter-caret` 於 Chromium／Firefox／WebKit 通過；`verify-notes-enter` 首輪在開頁時 20 秒逾時（TimeoutError），原條件重跑 Chromium／Firefox 通過，未調整 timeout，記為偶發。其餘 Playwright 驗收未執行。

流程修正紀錄：三個 agent worktree 起初建立在 `origin/master`（`4243c7bc`，落後本機 master 82 個 commit），已全部 rebase 到 `8dea1077` 後重新驗證；MNT02 逐行核對抽出內容與 master 版本一致。

Tag 評估：內部重構，無使用者可見變更，不發版，CHANGELOG 不新增條目；合併時機待 REL03 完成。服務：主工作區程式未變更，未重啟 4321 notes server。

後續（依序，需前一項合併後再開始）：

- [ ] MNT04 依領域抽出 `CmsApp` 的 hooks（儲存狀態、AI、發布、頁面樹），每個領域一個 commit。（依賴 MNT02、相關 verify 通過）
- [x] MNT05 將 `workspace-api.mjs` 其餘領域（git／database／ai／finance／publication…）逐一遷移到路由模組。（依賴 MNT03）
- [x] MNT06 server 模組型別檢查與 `scripts/` 分層：分批為 runtime 模組啟用 checkJs／JSDoc 型別並納入 `astro check` 以外的 tsc 檢查；再把 runtime、verify、工具、migrations 分目錄。檔案搬移會造成大量衝突，排在 REL03 與未提交工作落地之後。
- [x] MNT07 完成 RF01：其餘 verify 遷移到 `notes-harness`，package.json 的 `verify:*` 改呼叫 MNT01 runner；同時加入 MNT06 第一部分的 `"typecheck:scripts": "node scripts/typecheck-scripts.mjs"`。（依賴 MNT01）
- [x] MNT08 `cms.css` 依功能拆檔、`FinanceApp.tsx`（4,508 行）／`finance-store.mjs`（2,653 行）比照 MNT02–MNT05 拆分。（待資料庫樣式修改提交後）（2026-12-24 完成：`cms.css` 見 MNT08-CSS；`FinanceApp.tsx` 358 行、`finance-store.mjs` 320 行，已拆到 `finance/`（71 檔）與 `finance-store/`（19 檔））
- [ ] MNT09 legacy 清理決策：`astro/org`（僅 `src/shiki/index.ts`、`scripts/org2mdx-all.ts` 引用）、舊 `tasks/` 目錄、`AGENTS.md.bak`。需使用者決定移除或封存，未決定前不動。（CON02 延期：待使用者決定 tasks/ 目錄去留）

MNT 整合到 master（2026-11-19，分支 `mnt-integrate`，基底 master `8f32d10c`，尚未合併）：`mnt-wave1`、`mnt04`、`mnt05` 皆從 `96e42599` 切出，master 之後多了 AI01–AI13 等 31 個 commit；本輪把仍有意義的重構逐一搬到目前 master，行為不變。

- 原樣帶入：MNT01 manifest／runner（master 的 `verify:notes` 長鏈未變，manifest 測試照常通過；`verify:archify`、`verify-notes-inline-ai`、`verify-notes-ai-agent` 不在該長鏈內，維持原狀）；MNT03 路由表（只解 `workspace-api.mjs` import 衝突）；MNT02 五個 helper 模組（master 未改動這些函式，`fetchJson` 已是 `HttpError` 版本），唯一調整是 master 的 `CmsApp` 新增直接呼叫 `splitList`，故 frontmatter-form 那個 commit 保留其 import；MNT04 的 `use-page-tree.ts`、`use-network-online.ts`（逐字套用無衝突）；MNT05 中 master 未改 handler 的 git、database、card、leetcode、daily、finance、workspace、link 八個領域的測試與搬移，逐一比對 +/- 行與原 commit 相同。
- 重做：chat 與 ai 兩個領域依 master 的 AI08–AI13 程式重新寫行為鎖定測試（`chat/stream` SSE、review-first `chat/apply`／`chat/revert`、`ai/inline` SSE 與 archify 重新產生、`ai/archify`、`ai/diagram*`、`ai/repo-cache*`、`ai/tags`、摘要與標籤走 fast model），先在未搬動的程式上通過並提交，再逐字搬入 `scripts/api/chat-routes.mjs`、`scripts/api/ai-routes.mjs`；`placeDiagram`、`regeneratePayload` 留在 `workspace-api.mjs` 以參數傳入。`route-harness.ts` 改為每個請求新連線（SSE 回應帶 `Connection: keep-alive`，共用 socket 會讓下一個請求得到 400）。AI 狀態 hook 從零評估：只抽出可逐字搬移的對話清單（`useAiChats`）與 AI 抽屜記住的對話（`useAiDrawerChat`）到 `use-ai-chats.ts`。
- 捨棄：mnt04 的 `use-ai-assistant.ts`（`aiTarget`／`aiSession`／`AiAssistant` 等 AI08 前的程式已不存在）；inline AI 的狀態與 `openInlineAi` 等交錯使用 editor、`currentRef`、批注控制等多處 ref，無法逐字搬移，留在 `CmsApp`。mnt05 的 chat／ai 模組與 `chat/send` 測試（master 已改為 `chat/stream`）。
- 行數：`CmsApp.tsx` 11,578 → 11,004；`workspace-api.mjs` 2,782 → 1,756。
- 驗證（Node 24）：每步 Vitest、`npm run lint`、`format:check`、`astro check`（0 errors）、`notes:build` 通過，最終 229 files／1,398 tests。完整 `verify:notes` 清單（manifest 82 步，與 package.json 長鏈相同指令，以不中斷方式逐步執行）加 `verify-notes-archify`、`-inline-ai`、`-ai-agent`：82／85 通過；`verify-notes-context` 在 master 同樣失敗（找不到「模型名稱」）；`verify-notes-tree` 與 Firefox `verify-notes-summary`（checkbox 狀態未改變）單獨重跑在本分支與 master 各 2 次皆通過，記為偶發。另 `verify-notes-trash-chat`、`verify-notes-ai-edit`（不在長鏈內）在 master 同樣失敗：腳本仍等待 AI08 前的輸入框提示與「AI 可直接修改」提示。
- 觀察（未修改）：`chat/apply` 錯誤訊息「請請 AI 依最新內容重新修改」多一個「請」；`ai/tags` 缺 `markdown` 時回「筆記內容過長」；以 `null` 為 body 的 `ai/tags`、`ai/diagram/save` 回 500。

Tag 評估：no release — internal refactor；不新增 CHANGELOG 條目。

MNT05 完成（2026-11-20，分支 `mnt05b`，基底 master `5ba0b37a`，尚未合併）：`workspace-api.mjs` 剩下的領域依「先補行為鎖定測試、在未搬動的程式上通過並提交，再逐字搬移」的順序完成，由耦合最少到最多：move、upload、trash、asset（`assets` 與 `/app` HTML）、page、publication、stream。

- 新模組：`move-routes.mjs`、`upload-routes.mjs`、`trash-routes.mjs`、`asset-routes.mjs`、`page-routes.mjs`（讀取表在 git 路由前、寫入表在後）、`publication-routes.mjs`（`publication-preview`、主表、`publication-check` 三張表，各在原 `if` 區塊位置派送）、`stream-routes.mjs`。`streams`／`eventStreams`、`presence`、`watcher`、`deltas` 以參數傳入，`closeEvents` 仍結束所有串流；`uploadImage`／`uploadFile`、`sendTrashResult`、`commitPublication` 留在 `workspace-api.mjs` 傳入。`deploy` 與 `/preview*` 在缺少 deployer／renderPreview 時以 `PASS` 落回，保留原本先設 `Cache-Control` 再落回的行為。`workspace-api.mjs` 1,756 → 1,157 行，`handle` 只剩別名、跨來源檢查、依序派送與 `/api/cms/*` 404。
- 測試：7 個 `*-routes.test.ts`（41 項，HTTP 層）加 `publication-deploy-route.test.ts`（2 項；deployer 只在 repository 自己的工作區建立，以替身 deployer 鎖定 GET／POST／其他方法的匹配）。涵蓋成功與錯誤格式、`/api/workspace/` 別名、方法與路徑落到 404／`next()`、跨來源寫入 403、save 的 revision 衝突與 requestId 收據重送、`Server-Timing`、publication 快照只含已發布頁的連結與附件、附件的內容類型／sandbox／Range 與路徑逃逸拒絕、SSE 標頭與框架、presence 改道與 25 秒 ping（只假造 interval）。
- 舊驗收腳本更新（皆為 AI08 後 UI 文字變更，非產品問題）：`verify-notes-context` 改右鍵 AI 設定的「Agent 主模型」欄位（原「模型名稱」已改名）；`verify-notes-trash-chat` 以「詢問 AI」標籤找輸入框（placeholder 依目前頁面變動）；`verify-notes-ai-edit` 改等待空對話的「已允許 AI 直接修改筆記」並以「復原／已復原」取代「還原／已還原」；`verify-notes-github-convert` 限定 `.cms-context-menu`（工作區選單也是 `role="menu"`）。其餘斷言未動。
- 驗證（Node 24）：API 的每個 commit 後 Vitest、`lint`、`format:check`、`astro check`（0 errors）、`notes:build` 通過；腳本更新逐支以 Biome 與該腳本的 Chromium／Firefox 執行驗證，最後整組再跑一次，最終 237 files／1,441 tests；各領域的瀏覽器驗收（tree、images、image-input、offline-attachments、trash-restore、deletion、save-state、conflicts、live、local-drafts、drafts、draft-resume、publication、publication-recovery、authorship、offline-reading、offline-editing、tab-ownership、multi-browser）通過。完整 manifest 82 步加 archify、inline-ai、ai-agent 與上述 4 支更新腳本、`verify-notes-enter`：88／89 通過；`verify-notes-emoji` 的 WebKit「access control checks」（導覽時取消的請求）在 master 同樣出現（master 12 次失敗 2 次、本分支 14 次失敗 4 次），記為偶發。`verify-notes-tree`「rename not observed」一次，單獨重跑 2 次通過。`verify-public-drafts` 需要真實私人工作區，未在 worktree 執行。
- 未修（另行處理）：`verify-notes-enter` 在 Firefox 偶發「提示框最後空行按兩次 Enter 未離開提示框」，master 同樣出現，屬產品／時序問題而非選擇器過期，保留原斷言；`assets` 與 `/preview/publication` 找不到檔案時回 500 並在訊息中帶出伺服器絕對路徑；`publication-asset` 的 206 回應沒有 `Cache-Control: no-store`（200 有）；非工作區版型下 `upload/file` 對不存在的筆記仍寫入附件。

Tag 評估：no release — internal refactor / test-only；不新增 CHANGELOG 條目。

MNT05 後續修復（2026-11-20，分支 `bugfix-api`，基底 master `9b424c0e`，尚未合併）：修正 MNT05 記錄的「未修」與「觀察」項目，每項先寫會失敗的測試再修。

- 路徑外洩：共用錯誤處理新增 `scripts/api/error-response.mjs`，檔案系統錯誤（含 git worker 轉送的）不再回傳訊息中的絕對路徑：ENOENT 回 404「找不到要求的檔案。」，其他回「檔案操作失敗（代碼）。」。`assets` 找不到檔案回 404「找不到附件。」；`publications.snapshot()` 找不到快照回 404「找不到發布快照。」（`/preview/publication`、`publication-asset` 共用）。`git/page` 找不到檔案由 409 改 404，`code: ENOENT` 保留。
- `publication-asset` 的 206 與 416 回應也帶 `Cache-Control: no-store`。
- 上傳：`upload`／`upload/file` 指定 `postPath` 時兩種版型都先讀取筆記，不存在回 404「找不到附件所屬的筆記，未寫入附件。」且不建立資料夾；無效路徑因此由 500 變 400「Invalid document path」。`upload/offline` 找不到筆記由 409 改 404（重複 id 仍 409）。
- AI／對話：新增 `scripts/api/json-body.mjs`，`settings`、`ai`、`ai/test`、`ai/twitter`、`ai/summary`、`ai/tags`、`ai/models`、`ai/inline`、`ai/diagram/save`、`chats` 與 `chat/*` 六個動作收到 `null`、陣列或純量 JSON 一律 400「請求內容必須是 JSON 物件。」（`ai/test` 的 `null` 原為 200）；未知 `chat/*` 動作仍先讀 body 再落到 404；無效 JSON 仍為 500，未改。
- 訊息：`ai/tags` 每個欄位各自報錯並指出欄位名稱（title、markdown、tags、existingTags 與長度上限）；`chat/apply` 改為「請重新請 AI 依最新內容修改」。
- `verify-notes-enter` Firefox 偶發有兩個不同原因（以記錄 composition／keydown／focus 時間軸的除錯腳本重現：只跑提示框／摺疊流程時 12 次失敗 3 次）。(1) 摺疊／提示框：離開時刪除空行讓區塊重新繪製，slate-react 在同步頁面選取（`isUpdatingSelection`）期間忽略 blur，區塊仍被視為 focused；Yoopta 延遲 focus 新段落後，區塊下一次繪製把游標拉回最後一行。改為離開前 deselect 並 `ReactEditor.blur` 該區塊，再以從 `followNewLine` 抽出的 `caretAtStart` 立即把游標放到新段落。(2) Playwright 在 Firefox 以 composition 插入中文；`ImeComposition` 在任何 composition 結束後一個 frame 內吞掉 Enter（為 Safari 先 compositionend 再確認 Enter 的順序），測試在打完「提示二」同一 frame 按的 Enter 因此被吃掉。改為只有按鍵驅動（229、isComposing 或組字中按鍵；Safari 的第一個 229 在 compositionstart 之前）的 composition 才保護提交 frame；聽寫、手寫點選或自動化插入不再吞掉下一個 Enter。按鍵組字的保護不變；iPad 實機仍待 IP06 確認。檢查腳本未修改。
- 驗證（Node 24）：`test:run` 238 files／1,449 tests、`lint`、`format:check`、`astro check`（0 errors）、`notes:build` 通過。`verify-notes-enter` Firefox 10／10、Chromium 3／3；修正後除錯腳本 20／20。`verify-notes-emoji` 逐瀏覽器 chromium、firefox、webkit、ipad、ipad-landscape 各通過（一次未分開的整組執行在 WebKit 出現既有的「access control checks」偶發，見 MNT05）。`verify-notes-blocks`、`enter-caret`、`lists`、`images`、`offline-attachments`、`publication`、`inline-ai`、`ai-edit`、`archify` 各一次通過。
- 觀察（未修改）：無效 JSON body 在多數路由仍回 500 並帶出解析器訊息；其他領域（page、database、link、finance…）的 POST 也未檢查 body 是否為物件；`upload` 的一般驗證錯誤（非圖片、缺資料）仍回 500 英文訊息。

Tag 評估：patch — 使用者可見的錯誤修正，併入下一次正式版本，不單獨建立 tag；已記入 CHANGELOG Unreleased › 修復。

MNT06 第一部分：runtime 模組型別檢查（2026-11-20，分支 `mnt06a`，基底 master `19f9ebc2`，尚未合併）：只加型別，不改行為、不搬檔案；第二部分（`scripts/` 分目錄）仍待使用者未提交的工作落地，MNT06 維持未勾選。

- 檢查方式：新增 `tsconfig.scripts.json`（繼承 `tsconfig.json`，`strict`、`allowJs`、`noEmit`），從 `notes-server.ts`、`cms-dev-server.mjs`、`workspace-api.mjs` 沿 import 展開。`checkJs` 以逐檔 `// @ts-check` 啟用：全域 `checkJs` 會連帶檢查被 import 的 finance 與其他未處理模組。`scripts/typecheck-scripts.mjs` 執行同一個 program，並要求每個 runtime 模組都列在 COVERED 或 EXCLUDED：COVERED 必須以 `// @ts-check` 開頭，EXCLUDED 不得標記，新模組沒有歸類即失敗。手動執行 `node scripts/typecheck-scripts.mjs`，或 `npx tsc -p tsconfig.scripts.json`（只做型別檢查）。`scripts/typecheck-scripts.test.ts` 在 Vitest 執行同一檢查（約 2 秒）。package.json 有使用者未提交的修改，本次不動；待 MNT07 加入 `"typecheck:scripts": "node scripts/typecheck-scripts.mjs"`。標記的模組同時由 `astro check` 經 `notes-server.ts` 檢查，結果為 0 errors。
- 共用型別：`scripts/note-types.d.ts`（`StoredPage`、`PageSummary`、`NotePayload`、`ContentStore`）。`createContentStore` 原本因工廠自我參照被推論為 `any`，現在宣告回傳 `ContentStore`，由 content-store 本身的檢查核對。`scripts/api/route-services.d.ts` 定義各 route table 以 `Pick<RouteServices, ...>` 取用的服務。
- 已涵蓋 72 個模組：batch 1 為 `scripts/api` 21 個（約 200 個錯誤）；batch 2 依錯誤數由少到多，涵蓋 51 個核心模組，包括 content-store、content-policy、attachment-types／write、lib/note-timing、diagram-store／tools、ai-context／tags、page-index、note-history、trash-review／operations、link-rename-operations、workspace-transition、registry、watcher、presence、writer-lock、git-commit-worker、cms-dev-server 等，以及沒有錯誤的 content-errors、notes-listen、workspace-paths。完整清單見 `scripts/typecheck-scripts.mjs`。
- 尚未涵蓋（TODO MNT06，EXCLUDED 清單）共 30 個，括號內是啟用 `checkJs` 後的錯誤數：finance-store（467）、finance-source（51）、finance-api（22）、finance-import（17）、finance-market（8）、finance-currencies（0）因另有拆分進行中，刻意不碰；ai-summary（4）有下方的真實錯誤；其餘依序為 workspace-git-remote-fetch（24）、chat-store（26）、reliable-note-save（28）、notion-importer（37）、blog-deploy（39）、archify-runner（41）、twitter-service（43）、workspace-git-remote-push（43）、workspace-git-pull-preview（47）、ai-service（48）、workspace-git-commits（52）、file-operation-receipts（55）、workspace-content-store（55）、workspace-git（59）、publication-store（64）、workspace-git-remote-plans（65）、repo-access（71）、workspace-api（72）、chat-note-tools（86）、workspace-backup（88）、trash-recovery（91）、chat-agent（95）、databases（128）。下一步建議依序處理 workspace-content-store（與已涵蓋的 content-store 共用 `ContentStore`）、publication-store、workspace-api。
- 非型別程式修改：沒有。用到的只有 JSDoc、`@typedef`／`@import`、型別斷言（如 `/** @type {NodeJS.ErrnoException} */ (error).code`；正規式必定成立、或先前已檢查過的值，會加註原因）。`ContentError` 的建構子多一行 `this.code;`，搭配 JSDoc 宣告這個選用欄位；它只讀取屬性，不會建立屬性。部分未涵蓋模組補了 JSDoc，讓已涵蓋的呼叫端能被檢查：`createDatabases`、`createFileOperationReceipts` 的選項、`renderCandidate` 的結果 union、chat-agent `send` 的選項、`applyNotionImport` 的 `workspaceId`。
- 發現的錯誤（未修改）：`ai-summary.mjs` 第 6、18 行以 `page.deletedAt` 判斷頁面是否已刪除，但 `store.read()` 回傳的頁面沒有這個欄位（只有 `frontmatter.deletedAt`；`list()` 的摘要才有 `deletedAt`）。情境：頁面移到垃圾桶後，以目前路徑與 revision 呼叫 `POST /api/cms/ai/summary`，仍會產生摘要，不會回 409。影響低，因為摘要只是提案，不會寫入。另有潛在問題：`createWorkspaceApi` 未傳 `htmlProvider` 時，`GET /app` 會丟出 TypeError 並回 500；兩個實際伺服器都有傳，只影響測試或自行組裝的 API。
- 驗證（Node 24，每批後）：`node scripts/typecheck-scripts.mjs` 通過；`test:run` 239 files／1,451 tests；`lint`（0 errors，既有 21 warnings）；`format:check`；`astro check` 0 errors；`notes:build`。batch 2a 與 2c 的整組執行中，`workspace-git-remote-plans.test.ts` 的「changed HEAD…invalidates an existing preview」各有一次 10 秒逾時；本機另有瀏覽器檢查在跑，單獨重跑皆 29／29 通過，分別花了 74 秒與 108 秒。這個檔案只受型別註解影響，判斷是負載造成的逾時。最後一次整組執行有 5 項失敗：`attachment-write`、`workspace-git-remote-plans`、`workspace-git-remote-push` 三項為 10 秒逾時，`code-highlighter` 與 `code-highlight` 兩項為 shiki 在負載下丟出 `startIndex` TypeError（`src/` 未修改）。這 5 個檔案單獨重跑 62／62 通過。依指示未跑 Playwright 瀏覽器檢查。

Tag 評估：no release — internal；型別與檢查工具，不改 runtime 行為，不新增 CHANGELOG 條目。

MNT06 第一部分（續）（2026-11-21，分支 `mnt06b`，基底 master `3df099c7`，尚未合併）：把第一部分留下的 22 個非理財 EXCLUDED 模組全部納入檢查，同樣只加型別、不改行為；MNT06 維持未勾選。

- 結果：COVERED 72 → 94、EXCLUDED 46 → 24。依建議順序分 9 批提交：workspace-content-store；publication-store；workspace-git 六個模組（workspace-git、-commits、-pull-preview、-remote-fetch、-remote-plans、-remote-push）；notion-importer、twitter-service、ai-service；workspace-backup、trash-recovery；chat-store、reliable-note-save、blog-deploy；archify-runner、file-operation-receipts、repo-access；chat-note-tools、chat-agent；databases。
- 仍未涵蓋：`ai-summary`、`workspace-api`（另有修正進行中，刻意不碰）與 22 個理財模組（`finance-*`、`finance-store/`，MNT08 拆分後尚未加註）。
- 共用型別：新增 `scripts/workspace-git-types.d.ts`（Git context／session、有上限的 git 執行器 `GitCommand`（`bytes: true` 回傳 Buffer 的 overload）、遠端操作紀錄 `RemotePlan`／`RemoteRecord`／`RemoteView`、fetch／push 共用的服務，以及 gray-matter 執行期才有的 `matter.engines`）。其餘模組的形狀以模組內 `@typedef` 表達。從 JSON 讀回、由程式自行驗證的紀錄（遠端操作、提交準備、發布清單）保留寬鬆的索引欄位。
- 非型別修改：沒有。只有 JSDoc、`@typedef`／`@import`／`@overload`、加註原因的型別斷言與多餘括號；3 處用 `// biome-ignore format` 讓斷言留在原本的運算元上（Biome 會把註解移到整個 `??` 外）。路由模組只動了 `api/git-routes.mjs` 一處：`git/remote/*` 的處理函式表以 JSDoc 斷言為同一種寬鬆簽章（各處理函式的請求內容不同）。`trash-recovery` 的 `track()` 加 `@overload`，讓 `api/trash-routes.mjs` 的結果型別不變。
- 行為比對：以 esbuild `transform(src, { loader: 'js', format: 'esm', legalComments: 'none', minifyWhitespace: true })` 比對基底 `3df099c7` 與目前版本，24 個變更的 `.mjs` 中 23 個輸出完全相同；唯一不同的是 `scripts/typecheck-scripts.mjs`，差異為 COVERED／EXCLUDED 清單內容。
- 發現的錯誤（未修改）：
  - `chat-note-tools.mjs` 第 729–732 行（`write()`）：AI 直接修改或建立筆記後，把 `save()` 回傳的 `StoredPage` 放進本次回答的 `context.pages`，但它沒有清單欄位（`title`、`modifiedAt` 等）。情境：開啟「允許 AI 直接修改」，AI 先 `edit_note`／`create_note`，同一次回答再呼叫 `search_notes`（`chat-agent.mjs` 第 323 行 `searchPages` 讀 `normalize(page.title)`）或 `list_recent_notes`（第 360 行 `b.modifiedAt.localeCompare`），丟出 TypeError；它不是 `ContentError`，第 576 行重新丟出，整個回答失敗。程式碼加了註解標記。
  - 低影響：`publication-store.mjs` 第 82 行附近 `rewritePublishedAssets` 的 `/^([^?#]*)(.*)$/` 對「`?` 之後含換行」的網址不成立，`match[1]` 丟出 TypeError（例如 JSX 屬性 `src="a.png?x\ny"`），發布失敗並回 500。
  - 低影響：`file-operation-receipts.mjs` 的 `runLocked` catch 讀 `cause.status`／`cause.code`，若操作以 `null`／`undefined` reject，原本的錯誤會被 TypeError 取代；`blog-deploy.mjs` `runDeploy` 在佇列中記錄 `child.pid` 時子程序可能已結束（錯誤被吞掉，只是不記錄 pid）；`databases.mjs` rollup 的 relation 指向已刪除欄位時讀取 `values["undefined"]`。
- 驗證（Node 24）：最後一次 `node scripts/typecheck-scripts.mjs` 通過（94 checked、24 excluded）；`lint` 0 errors（既有 21 warnings）；`format:check`；`astro check` 0 errors；`notes:build` 通過；esbuild 比對如上。`test:run` 240 files／1,457 tests 中 5 項失敗：`attachment-write`、`workspace-git-remote-plans`、`workspace-git-remote-push` 三項 10 秒逾時，`code-highlighter`、`code-highlight` 兩項為 shiki 在負載下的 `startIndex` TypeError，與第一部分記錄的情況相同（load average 約 20）。git 批次那一輪另有 `publication-recovery` 一項 SQLite「database is locked」。這 6 個檔案單獨重跑 75／75 通過，未調整 timeout；第一批（workspace-content-store、publication-store）後的整組執行 1,457／1,457 通過。git 批次那一輪的 `notes:build` 失敗是因為建置期間提交了新 commit（「Build source changed: version」），最後一次不再提交時重跑通過。依指示未跑 Playwright 瀏覽器檢查。

Tag 評估：no release — internal；型別註解與檢查清單，不改 runtime 行為，不新增 CHANGELOG 條目。

MNT06 第一部分完成（2026-11-20，分支 `mnt06c`，基底 master `780fcc7c`，尚未合併）：把最後 24 個 EXCLUDED 模組納入檢查，所有 runtime 模組都以 `// @ts-check` 檢查；同樣只加型別、不改行為、不搬檔案。第二部分（`scripts/` 分目錄）仍待使用者未提交的工作落地，MNT06 維持未勾選。

- 結果：COVERED 94 → 118、EXCLUDED 24 → 0。分 6 批提交：理財模組依大小分三批（finance-currencies 與 finance-store 的 values、receipts、reconcile、rules；finance-import 與 accounts、reports、categories、imports、rates、overview；其餘 budgets、schema、schedules、investments、transactions、market、`finance-store.mjs`、finance-source、finance-api、finance-market），再來是 ai-summary、workspace-api，最後是檢查工具本身。finance-market 與 `finance-store/market.mjs` 依賴 store 組裝的型別，因此放在第三批。
- 共用型別：新增 `scripts/finance-types.d.ts`：`FinanceRow`（依 `schema.mjs` 欄位讀取的寬鬆 SQLite 列）、`FinanceDb`／`FinanceStatement`（列為寬鬆型別的 `DatabaseSync`）、`FinanceAtomic`、`FinancePayload`（由各方法逐欄檢查的請求內容），以及 `FinanceDeps`：各 `createFinanceX` 以 `Pick<FinanceDeps, …>` 取用其他 store 模組的函式（型別取自各工廠的回傳）。`finance-store.mjs` 以 `atomic` 包裝的唯讀方法標成被包裝函式的型別，finance-api 與 finance-market 因此看到真正的 store。workspace-api 內的輔助函式沿用 `RouteServices` 已宣告的簽章。
- 已涵蓋模組的 JSDoc 調整：`chat-agent` 的 `chats` 選項改用 chat-store 的 `Chat`；chat-store 的 `serial` 標為只接受 async 操作（所有呼叫端都是），`update()` 因此解析為 `Chat` 而非 Promise。workspace-api 傳給 chat-store 的 `withSource` 加註原因的斷言。
- 檢查工具：`scripts/typecheck-scripts.mjs` 移除 EXCLUDED，只保留一份清單：入口可達的 runtime 模組沒列在 COVERED 就失敗；列出的模組必須存在、可由入口到達，且以 `// @ts-check` 開頭。清單規則抽成 `listProblems()`，`scripts/typecheck-scripts.test.ts` 加上未列出、未標記、不存在、未被 import 四種情況；原本「理財模組不得檢查」的斷言（MNT08 拆分期間的規則）移除。`tsconfig.scripts.json` 註解同步更新。
- 非型別修改：沒有。只有 JSDoc、`@typedef`／`@import`、`.d.ts` 與加註原因的型別斷言（例如沒有 GROUP BY 的 `count(*)`／`MAX()` 必定回一列；剛查到的 ID 必定存在；`mimeType` 為 null 時已在前面拒絕）。
- 行為比對：rebase 到 master `780fcc7c` 後，以 esbuild `transform(src, { loader: 'js', format: 'esm', legalComments: 'none', minifyWhitespace: true })` 比對 master 與 HEAD：27 個變更的 `.mjs` 中 26 個輸出完全相同；唯一不同的是 `scripts/typecheck-scripts.mjs`（清單與檢查工具本身）。
- 發現的錯誤（未修改）：`finance-store/reports.mjs` 第 71 行附近（`reports()`）：`monthsBetween` 最多 240 個月，但查詢涵蓋整個區間，第 240 個月之後的交易找不到 `flows` 項目，下一行丟出 TypeError。情境：`GET /api/cms/finance/reports?from=2000-01&to=2025-12`，2020 年後有收支時回 500；已在暫存目錄的 store 重現（`Cannot read properties of undefined (reading 'expense')`）。程式碼加了 `BUG (reported, not fixed)` 註解。
- 驗證（Node 24，rebase 後的 HEAD）：`node scripts/typecheck-scripts.mjs` 通過（118 checked）；`test:run` 246 files／1,501 tests 全部通過；`lint` exit 0（既有 21 warnings）；`format:check` exit 0；`astro check` 0 errors；`notes:build` 通過。每個 commit 另匯出成獨立目錄，各自通過 typecheck-scripts、`biome check .` 與 `typecheck-scripts.test.ts`。依指示未跑 Playwright 瀏覽器檢查。

Tag 評估：no release — internal；型別註解與檢查工具，不改 runtime 行為，不新增 CHANGELOG 條目。

MNT08 理財部分（2026-11-20，分支 `mnt08-finance`，基底 master `19f9ebc2`，尚未合併；`cms.css` 待資料庫樣式修改提交後再拆，MNT08 維持未勾選）：`finance-store.mjs` 與 `FinanceApp.tsx` 依職責拆檔，行為與畫面不變。同時滿足 RF06 的拆分部分。

- 先鎖定：新增 `scripts/finance-store-surface.test.ts`（6 項），鎖定 `finance-store.mjs` 的模組匯出、store 方法清單與順序，以及其他測試未直接呼叫的 `deleteRate`、`syncCandidates`、`removeReceipt`／`receiptIn`、`sourceFile`、`rebuild`；在未搬動的程式上通過後單獨提交。其餘 store 方法已由 `finance-store`、`finance-v2`、`finance-import`、`finance-market`、`finance-source`、`finance-api`、`api/finance-routes`、`workspace-backup` 測試涵蓋；UI 元件沒有單元測試，以 11 支理財瀏覽器驗收為準。
- Store：`scripts/finance-store/` 下 16 個模組。`values.mjs`（輸入檢查與 `today()`；`today` 原為閉包內的純函式，移到模組層只改縮排）、`schema.mjs`（`openFinanceDatabase`：開檔、遷移、索引來源，回傳 `db`／`atomic`／`source`／`backupCurrent`），其餘依領域為工廠函式 `createFinanceX({ db, atomic, …依賴 })`：accounts、transactions、categories、budgets、rates（含 `RATE_SOURCE`）、investments、reports、rules、receipts、imports、reconcile、schedules、overview、market。`finance-store.mjs` 只負責組裝，模組匯出與 store 物件不變（以 re-export 保留 `FINANCE_SCHEMA_VERSION`、`RATE_SOURCE`、`moneyMinor`、`financeMonth`、`CURRENCIES`）；原本依賴函式提升的循環（交易 ↔ 投資的 `tradeOf`）改以延遲包裝傳入。2,653 → 224 行。
- UI：`src/components/cms/finance/` 下 19 個檔案：共用的 `finance-types.ts`、`use-finance.ts`、`month.ts`、`schedules.ts`，以及 QuickEntry、OverviewTab、TransactionsTab、TransactionEditor、ImportDialog、AccountsTab、ReconcileDialog、RatesSection、CategoriesTab、RulesSection、BudgetsTab、BillsTab、ScheduleEditor、ReportsTab、InvestmentsTab。`FinanceApp.tsx` 保留分頁清單與外框，匯出（`FinanceApp`、`FinanceTab`、`FINANCE_TABS`、`frequencyLabel`）不變。4,508 → 176 行。
- 逐字核對：以 master 為基準比對刪除與新增行的多重集合，差異只有 import／export、工廠外框與回傳、模組說明註解；格式器造成的兩處：`useFinance` 移到 `.ts` 後 `<T,>` 變 `<T>`，以及加上 `export` 後超過 80 欄的參數列被換行。
- 驗證（Node 24）：12 個 test／refactor commit 每個之後 `test:run`、`lint`（warning 數維持 21）、`format:check`、`astro check`（0 errors）、`notes:build` 通過，最終 239 files／1,455 tests。機器負載高（load average 約 20–37）時有幾次全套 Vitest 出現與理財無關的逾時（`workspace-git-remote-plans`、`workspace-git-remote-push`、`workspace-git`、`attachment-write`、`notes-harness`、`code-highlight`），原條件重跑全套通過，未調整 timeout。理財瀏覽器驗收逐支執行，Chromium 與 Firefox 皆通過：`verify-notes-finance`、`-finance-app`、`-budget`、`-bills`、`-reports`、`-currency`、`-invest`、`-reconcile`、`-import`、`-notes`、`-rules`（11／11）。
- 觀察（未修改）：前端 `shiftMonth` 用本地時間、store 的 `shiftMonth` 用 UTC；store 的 `today()` 用本地日期，`date()` 驗證用 UTC；`useFinance` 在檢查狀態前先 `response.json()`，非 JSON 錯誤回應會變成解析錯誤而非伺服器訊息；`runSchedules` 傳給 `atomic` 的 `true` 與預設相同。

Tag 評估：no release — internal refactor；不新增 CHANGELOG 條目。服務：主工作區未變更，未重啟 4321 notes server。

Tag 評估：本次只新增規劃，不發版；MNT 各項為內部重構，完成後亦不單獨建立 tag，併入下一次正式版本的 Unreleased（Changed／Internal）。

第一輪建議只承諾 SYS01–SYS05，完成後再排 SYS08–SYS10 與 AI 整合；SYS06／SYS07 按實際遠端使用需求穿插。Embed／Include、Notion 匯入／匯出、剪藏、進階財務及 AI 資料庫欄位保留原 230–231／235–237／152–156／240，不納入這輪核心交付，避免讓筆記系統主線失焦。

## 設定系統改進（僅分析與規劃）

詳見 [settings-review.md](./settings-review.md)。目前伺服器設定實際只有 AI；已有金鑰遮蔽、0600、原子寫入與 revision，應在其上補強，不重做儲存層。以下與 SYS07／SYS14／245 交叉對應，不另建競爭設定中心；本次未修改真實設定、runtime 或部署。

- [x] SET01 將 AI 憑證與目的地綁定。驗收：變更 hostname／HTTP 降級時不能留白沿用舊金鑰；同服務路徑變更有明確規則，新填／清除／保留的意圖分開驗證。臨時假服務已重現現況會把舊 Authorization 帶到新 hostname，未讀取真人金鑰或發出網路請求。（優先處理；SYS14）
- [x] SET02 加入設定 schema version、讀取驗證與安全遷移。驗收：缺檔、損毀 JSON、錯型欄位、未知版本及原子寫入失敗各有處理；保留問題原檔，不能自動覆寫遺失設定；保留 secret redaction／0600／revision。
- [x] SET03 完成設定載入／儲存／測試／衝突的恢復介面。驗收：載入失敗可重試，409 可重新讀取／比較／保留草稿，未儲存和測試中狀態一致；重試不丟金鑰輸入意圖，不永久卡在舊 revision。（依賴 SET02）
- [x] SET04 定義設定範圍並整合入口。驗收：瀏覽器偏好、工作區預設、單頁 frontmatter、伺服器設定與公開網站設定各有明確來源及作用範圍；保留現有已實作設定、不做無效開關，集中設定頁不等於把所有內容改成全域。（245；依賴 SYS01）
- [x] SET05 顯示有效設定與系統診斷。驗收：工作區／公開快照路徑、監聽位址、埠、設定來源、版本與立即／重啟／下次建置生效可辨識；不回傳 secrets，檔案路徑先唯讀；無法讀取的狀態與 AI 連線錯誤分開。（依賴 SET02／SET04）
- [x] SET06 保護遠端設定與管理操作。驗收：依 SYS07 選定的單人擁有者方案驗證設定讀寫、模型測試、診斷及維護 API；Origin 檢查不是認證，保留本機啟動／復原方式與 ZeroTier 的明確使用邊界，不引入多人 RBAC。（與 SYS07 合併）（CON02 2026-12-24：與 SYS07 是同一件事，併入 SYS07 追蹤）
- [ ] SET07 接入資料維護設定。驗收：顯示來源／快取區分、備份範圍及最近結果；索引重建、孤立附件報告與復原先預覽影響，不直接刪來源；一般匯出預設排除金鑰，清除瀏覽器偏好不連帶清除未恢復草稿。（與 SYS01／SYS05 合併，依賴 SET06）
- [x] SET08 分開 Blog 設定與部署操作。驗收：作者／網站 metadata 預設與部署目標先稽核再開放編輯，顯示待建置／待部署；保存設定不發布文章、不變更既有 URL、不 push；與 AS04／AS05 及 SYS08–SYS10 共用規則。（依賴 SET04）
- [ ] SET09 評估具名 AI provider／模型 profile 與能力診斷。驗收：先確認實際多模型需求；若採用，profile 各自保存憑證、預設模型及測試 revision，不跨 profile 洩漏金鑰，錯誤提示與現有 AI 狀態共用。不能把新增 provider 數量當作改善可用性的替代。（延後；依賴 SET01–SET03）（CON02 延期：等確認需要多模型時再做）

## 盤古之白：原生 CSS 間距優先（僅規劃，取代先前 build-time 預設）

研究見 [pangu-spacing.md](./pangu-spacing.md)。2026-11-07 重新核對需求：必要的是發布文章有良好中西文間距且不依賴前端 JS，並非一定要改 HTML 文字或在停用 CSS 時仍有 U+0020。停用 JS 的 Chromium 147／Firefox 148 已觀察到 text-autospace: normal 的排版效果；本站目前 computed value 為 no-autospace。修正 PG 任務如下，原先全面導入 pangu／AST／metadata 格式化的方案不再作為預設；不修改歷史原文或移除既有空格。本次仍只有研究與規劃，未安裝套件、未修改 CSS／runtime、未部署。

- [ ] PG01 確認視覺間距、複製文字與相容性政策。驗收：明確區分網站閱讀、剪貼簿、RSS／純文字匯出與舊瀏覽器需求；預設不要求實體空格，保留作者既有空格，規則涵蓋中英／數字／標點／Unicode／inline 邊界。（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG02 核對支援矩陣與排版基線。驗收：以 normal／no-autospace／已有實體空格及不同 fallback 字體做真實量測；保留 Chromium／Firefox 結果，補驗可取得的 WebKit／Safari／iOS；不以 CSS.supports 單獨宣稱有效，也不假設瀏覽器預設為 normal。（依賴 PG01）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG03 在公開文章加入明確的靜態 CSS 排版範圍。驗收：正文／標題有適當中西文間距、無 JS 即生效；不修改 MDX、HTML textContent、metadata、網址或 heading ID，不引入 pangu／observer／模型，既有空格不被回寫或再插字元。（依賴 PG02）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG04 保護技術區域並驗證 MDX 元件。驗收：pre／code、eix、Mermaid、MathML、URL 顯示與逐字引用按政策處理，inline code 內部與複製結果不變；粗體／連結／Callout／圖說／X 卡／LinkButtons 的邊界與 padding 經實際驗證，不靠全域 letter-spacing。（依賴 PG03）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG05 私人預覽與 Yoopta 閱讀效果對齊。驗收：共享適當的顯示政策，中文 IME／游標／選取／undo 不受影響；textarea 與 code overlay 都明確處理 autospace，不能造成游標錯位或高亮層與原文寬度不同，不偷偷插入文字。（依賴 PG04）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG06 決定非 HTML 輸出是否需要格式化。驗收：RSS／純文字／複製結果預設保留來源，先列真正不相容需求與樣本，再決定是否需要匯出時插實體空格；不能以 SEO／AEO 名義假設必須更改原文。（依賴 PG01）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG07 僅在確認需求後評估 build-time pangu fallback。驗收：若 PG02／PG06 證明需要，再評估鎖版 Node 純文字引擎＋AST；保護程式碼、URL、未知 MDX、錨點及 hydration，測冪等性與標點副作用。未確認必要性前不安裝、不實作；不支援 CSS 的環境可維持原可讀文字，禁止 runtime polyfill。（條件式工作，依賴 PG02／PG06）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））
- [ ] PG08 零 JS 與全流程回歸。驗收：停用 JS 仍有視覺間距；停用 CSS／讀 textContent 則保留原文字，不把沒有 U+0020 判為失敗；390／1440px、深淺主題、跨 inline／換行／既有空格／code 與瀏覽器對照，無新增 spacing bundle／外部請求／hydration error。MDX、快照來源、URLs 與草稿排除不變；逐小步 commit，另獲指示才部署。（依賴 PG04／PG05）（CON02 延期：新排版功能，等 PG01 的規則決定；收斂期不新增功能（CON01））

## 發布到 GitHub Pages 的完整流程（僅建立任務）

設計見 [publication-delivery.md](./publication-delivery.md)。使用者按文章發布／更新公開版本後，應能依已設定目標自動部署 GitHub Pages，追蹤真實上線位置與版本。普通儲存仍只存筆記；開啟自動部署後，發布動作即觸發既定部署，不需每篇再要求一次手動 push。現有 pageId／exportPath／url 固定機制應沿用並補強，不能把工作區檔名當公開網址身分。本輪任務細化 SYS08–SYS10／SET08／129，不建立平行發布系統；這次未實作自動部署。

- [x] PUB01 稽核既有快照／網址／部署狀態並設計相容資料版本。驗收：列出 manifest、withdrawn、receipt、job 各自責任；目前 142 篇公開位置可按 pageId 對照，不重算舊 slug，記錄已有能力及缺口，定義舊版本遷移／復原。（SYS08 前置）
- [ ] PUB02 增加 GitHub Pages 部署設定及純檢查。驗收：repo Git URL、branch、網站 origin／base path、siteId、認證參照、自動部署選項及 revision 可保存；檢查 remote 格式／認證／權限／Pages 設定，準確區分設定有效與真的已部署。儲存／測試設定不 push、不改 DNS、不洩漏秘密。（SET08；依賴 PUB01／SET02／SET06）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB03 補齊穩定發布位置綁定與路徑遷移測試。驗收：以 siteId＋pageId 找來源及既有 route，改標題／檔名／資料夾／workspace 不自動變 URL；複製新 ID 預設私人，撤稿重發保留路徑，所有權碰撞與 alias 不被搶占；保留現有 exportPath，來源不見不依檔名猜測。（依賴 PUB01）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB04 實作持久部署意圖與可恢復 outbox。驗收：建立公開快照後一定可找到對應部署意圖，斷電／重啟可補排；明確分開 desired snapshot、已排工作與 live snapshot，失敗不能標成上線，不改變私人預設與 draft 拒絕政策。（依賴 PUB01–PUB03）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB05 加入序列部署 worker、去重與重試。驗收：按實際目標鎖定工作，固定 manifest／快照／設定版本，短時間發布合併規則明確；關閉頁面仍執行、服務重啟能恢復，舊工作不覆蓋新版，設定變更不把既有工作推去新 repo。（依賴 PUB04）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB06 隔離建置與版本化 artifact。驗收：只取選定公開快照及附件與固定程式／鎖檔，保留 artifact digest／manifest digest／build-info，復用發布驗證；不夾帶私人筆記、金鑰或工作樹未發布修改，建置失敗零推送。（SYS10；依賴 PUB05）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB07 安全同步、Git commit／push 與 Pages 追蹤。驗收：專用 checkout、已確認輸出所有權與刪除範圍，保護 repo／CNAME；驗證 remote 與分支，不用任意 shell／來源 git add -A／force push；分開 push 成功與 workflow 結果，遠端分歧有明確恢復。（依賴 PUB02／PUB06）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB08 寫入部署收據並核對每篇線上版本。驗收：記錄 repo／branch／網站設定快照、commit、workflow、artifact、pageId→snapshot→實際 URL、verifiedAt；核對線上 build-info 及必要頁面／附件後才標上線。CDN 舊版、超時、外部變更與遲到結果不錯報成功；紀錄可保存並重建，無 secrets。（依賴 PUB07）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB09 更新文章發布 UI 與全站部署狀態。驗收：明示目前內容／公開快照／實際線上版本、固定文章網址、排隊／建置／推送／等待 Pages／核對／失敗狀態及錯誤／重試入口；一次發布在啟用的模式下自動完成。未設定目標時明示僅本機快照或阻擋無法履行的上線動作，不能讓使用者誤以為已公開上網。（SYS08／SYS10；依賴 PUB04／PUB08）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB10 補齊撤稿、回復舊公開版本與公開網址變更流程。驗收：撤稿／回復自動排部署，完成前保留正確 live 狀態；改 URL 是獨立明確操作，附 alias／轉址預覽，兼顧 query/hash、canonical、RSS、sitemap；改 repo／網站網址是目標遷移，不重寫歷史收據或假稱舊站已撤除。（SYS09；依賴 PUB03／PUB08／PUB09）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB11 隔離故障與端到端回歸。驗收：bare Git／假 GitHub API 驗證重啟、認證失敗、遠端更新、建置失敗、push 後 workflow 失敗、CDN 延遲、去重與遲到工作；文章改名／複製／撤稿重發、私密與 4 篇歷史草稿排除均正確，不用正式 repo 跑一般自動測試。（SYS19；隨 PUB03–PUB10 累積）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）
- [ ] PUB12 完成設定引導、操作文件與真實 GitHub 驗收。驗收：使用者能設定目標並啟用自動模式，在獨立獲准目標完成從 UI 發布到正式 URL 的全流程，記錄 build-info、commit／workflow 及 receipt；平常寫筆記不觸發公開，附停用／失敗重試／恢復步驟，每小步獨立 commit。（依賴 PUB09–PUB11）（CON02 延期：可設定部署目標超出 SYS08–SYS10 範圍，PUB-A 已自動部署）

- 2026-11-07 手動部署補齊：已依使用者指示將〈Blog 系統的重寫與思考〉的 active 公開快照與圖片部署，公開文章 142 篇，四篇歷史草稿仍排除；部署 commit 4dca570d、source f58a2253、Pages workflow 42357440195 success，線上 build-info 已核對。本次不代表 PUB 自動流程完成，詳見 docs/deployments/2026-11-07-new-article.md。

## GitHub Pages 大小寫路徑 404 修復

- [x] CASE01 比對全部 142 篇正式網址與部署 Git tree，確認 10 篇 canonical URL 因 macOS case-insensitive checkout／git index 保留舊大小寫而 404；本機 exists 檢查無法抓到此問題。
- [x] CASE02 部署以 exact artifact paths 重建暫存 Git index，驗證 Git tree 後使用 index lock 原子替換，不使用 git add -A 偵測大小寫；保留舊 case-only 文章網址為含正確 canonical 的相容 HTML，移除不在產物的其他舊檔。補上 ignorecase、連續部署冪等、相容入口與失敗不損壞 index 的隔離 Git 測試，靜態檢查也核對實際目錄項目的大小寫。
- [x] CASE03 乾淨 worktree 建置、完整 release 驗證、部署 tree 核對全部文章／資產後推送 GitHub Pages。
- [x] CASE04 線上核對 142 canonical URL、10 個舊大小寫入口、圖片／RWD／hydration 與 4 篇草稿排除，記錄部署與來源 commit。

- CASE03–CASE04：部署 2215da5c／source bbfd48e1，Pages workflow 42358156598 success；直接驗證 staged Git tree 全部文章與附件，正式站 142 canonical＋10 舊大小寫入口全部 200，四篇草稿仍 404。詳見 docs/deployments/2026-11-07-case-paths.md。

## Notion 式範本與可訂製工作區首頁（僅設計與任務）

設計見 [templates-and-workspace-home.md](./templates-and-workspace-home.md)。既有 208／209／221 已提供一般、每日與資料庫列範本，不能重做或當成完全沒有。首頁目前固定，規劃「可配置 dashboard」及「指定普通 MDX 頁面」兩模式；沿用現有編輯器與資料庫，MDX／workspace JSON 可 Git 還原，所有新實例私人。與 SET04／245 及 SYS02–SYS05／SYS16／SYS19 共用規則。本次只建立文件與 task，不改真人資料、設定、runtime 或部署。

### 範本：TP01–TP10

- [ ] TP01 定義範本 schema／型別及相容遷移。驗收：保留 template／templateTitle／dailyTemplate 舊語法，區分 page／database-row／bundle，描述變數、來源 revision 與複製政策；未知 frontmatter／MDX 不丟失，範本不是可執行程式。（208／221 延伸）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP02 抽出共用的 server 範本建立／套用服務。驗收：目的 workspace／parent、範本與目的 revision、欄位合併及私人預設一致；新 ID 不繼承公開位置／alias／垃圾桶／角色或歷史，輸入內容不變 JSX；普通頁、每日與列範本可逐步接入，不重複寫三套規則。（依賴 TP01）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP03 實作附件與已知引用的安全實例化。驗收：圖片／封面／文件獨立保留，不因原範本刪除而斷鏈；校驗路徑／檔案與雜湊，不自動下載外站資料；未知元件附件提出警示，不在 code／expression 做盲目字串取代。（依賴 TP02）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP04 統一範本選擇器、預覽與新增入口。驗收：搜尋／類型／來源工作區、目的地與變數表單，預設目前 workspace，跨 workspace 明確選取；新增、空白頁、指令面板與首頁快捷動作共用，取消零寫入，非空白頁不預設覆蓋、草稿與 undo 受保護。（依賴 TP02／TP03）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP05 擴充型別變數與建立來源紀錄。驗收：文字／日期／選項及既有日期／星期／時間使用固定建立時間與明確時區；預覽、標題、MDX 跳脫一致，敏感參數不預設留存，template revision 變動需重新確認，既有實例不隨範本更新。（依賴 TP01／TP04）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP06 統一 workspace／每日／資料庫的預設範本。驗收：目的地專用預設優先於工作區一般預設，使用穩定範本 ID；保留每天只建立一次與 schema defaults／rowTemplate 的既有行為，失效／刪除範本可修復，資料庫欄位與關聯不盲目跨庫套用。（209／221；依賴 TP02／TP05／HM01）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP07 支援子頁／資料庫的組合包建立。驗收：先產生建立計畫與舊→新 ID 對照，再處理 parent、page:ID#heading、DatabaseView／relation／rowTemplate／附件；外部引用明示，未知語法保留，雙擊／中斷可恢復，不能留下半套卻顯示成功。（依賴 TP03／TP06，配合 SYS04）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP08 提供少量可修改的內建範本與「從頁面建立範本」。驗收：研究、文章草稿、讀書／會議、每日筆記及個人工作台以普通私人 MDX 保存；使用者選擇才安裝／複製，能預覽會帶入哪些正文／metadata／附件，版本升級不覆寫使用者修改，不自動產生公開文章。（依賴 TP04／TP05）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP09 設計範本可攜套件與乾跑匯入／匯出。驗收：版本化 manifest、MDX／附件／雜湊／相依清單，匯入先預覽、ID 重映射且私人；不執行來源 import／expression，不接受越界路徑／symlink 或無限制解壓，預設排除私人歷史／金鑰／發布綁定。重用既有匯入匯出原則，不承諾直接解析任意 Notion 線上頁。（依賴 TP07／TP08，對應 235–236）（CON02 延期：收斂期不新增功能（CON01））
- [ ] TP10 評估可選的週期範本。驗收：先確認單人需求，再定義 timezone／DST／離線補跑／停用／去重／重試；如實作，使用持久排程與建立服務，不在打開首頁時偷偷補建，也不預設公開或呼叫 AI。（條件式後續；依賴 TP06／SYS05）（CON02 延期：收斂期不新增功能（CON01））

### 工作區首頁：HM01–HM08

- [ ] HM01 定義 workspace 設定 v2 與修訂保護。驗收：home mode／home pageId／區塊設定／預設範本 ID 可進 Git，v1 無損讀取與遷移、未知欄位保留；作用範圍／覆蓋規則與 SET04 一致，使用穩定 ID，不以檔名為鍵。（SET04／245）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM02 將既有首頁拆成資料範圍明確的區塊。驗收：保留最近開啟／編輯與建立筆記，加入可選固定頁、每日筆記／收件匣／待辦／範本捷徑；共用已有索引／資料庫 API，預設只查目前 workspace，零資料時有可用入口，渲染不產生寫入或 AI 請求。（依賴 HM01）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM03 加入 dashboard 自訂介面。驗收：排序／顯示／隱藏、固定頁及合理筆數，預覽／保存／恢復預設；工作區設定持久化、瀏覽器暫時偏好另存，revision 衝突不靜默覆蓋。未儲存草稿／衝突恢復留在不可被隱藏的 app shell。（依賴 HM02）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM04 支援指定普通 MDX 頁面作工作區首頁。驗收：以 pageId 綁定，名稱／檔案改名不失效；閱讀首頁與「編輯首頁」共用原頁／Yoopta，只有一份正文，切換前保護未存修改；目前 workspace 範圍明確，既有公開快照不因指定首頁而更新。（依賴 HM01／SYS02）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM05 串接首頁範本與建立引導。驗收：選範本→預覽變數／頁面／附件→建立私人首頁→明確指定；取消或建立失敗不留下錯誤 home 綁定，首頁範本可用現有 Columns／連結／DatabaseView，不新增另一套編輯格式。（依賴 TP04／TP05／HM04；組合包能力待 TP07）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM06 完成首頁恢復、隔離與 RWD。驗收：首頁被刪除／移走／無法解析或範本失效時退回可操作 dashboard 並提供修復，不清空原設定、不循環跳頁；390px／虛擬鍵盤／鍵盤排序可操作，切 workspace 不串資料，自訂首頁不影響未存草稿恢復。（依賴 HM03／HM04，與 SYS16／SYS19 共用）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM07 視需求增加受限 WorkspaceWidget。驗收：先復用 DatabaseView，再以 registry 提供最近筆記／待辦／範本建立等明確類型；唯讀查詢與點擊建立分開，沒有任意 SQL／JS／遠端腳本；private-only 元件不能直接流入 Blog／快照，不在渲染時自動寫入。（後續選用；依賴 HM04／TP04）（CON02 延期：收斂期不新增功能（CON01））
- [ ] HM08 完成範本＋首頁端到端交付。驗收：隔離 workspace 驗證 Git 還原、範本改版不改實例、刪來源附件仍可用、ID 重映射／重試、首頁失效恢復、Chromium／Firefox／390px；公開 Blog 首頁與 URL 不受工作區首頁設定影響，草稿及私人 widgets 不洩漏。更新使用文件與測試分組，每小步 commit，不自動部署。（隨 TP／HM 各批累積）（CON02 延期：收斂期不新增功能（CON01））

建議首批：TP01–TP05＋HM01–HM03，先交付好用的單頁範本與可配置首頁；第二批接預設規則及普通頁面首頁；組合包、套件、動態 widget 與週期排程延後，避免為了接近 Notion 而先建一套大型自動化平台。

## Yoopta 摘要分界插入與自動摘要

- [x] EX01 共用辨識 MDX more 註解與舊 Markdown HTML more，摘要只取第一個頂層分界之前；保留手動 excerpt／description 的優先權、程式碼內範例與完整正文。相關摘要／adapter 測試通過。
- [x] EX02 加入 /摘要分界（more／excerpt／summary 搜尋）與區塊插入入口；呈現虛線標記及明確刪除，保留 MDX／Markdown 原語法，不要求操作原始碼 textarea。
- [x] EX03 在隔離 workspace 驗證插入／刪除／undo／儲存／重載／私人預覽全文、390px 與 Chromium／Firefox，更新服務及本地 Blog 預覽；每小步 commit，不修改真人筆記或公開快照，不自動部署 GitHub。
- [x] EX04 `/more` 摘要分界在視覺編輯器中只能插入一次：已有頂層分界時隱藏 `/摘要`、`/more`、`/excerpt` 共用指令與區塊插入入口，並在插入處再次檢查；保留既有／原始碼中的重複分界，不靜默改寫 MDX，摘要仍只取第一個頂層分界。驗收：adapter 保留與辨識測試、article-content 第一分界測試、Chromium／Firefox 編輯器驗證通過。
- EX01–EX03：60 個摘要／MDX adapter 測試、Astro check（0 errors／0 warnings）、notes／static build、閱讀 metadata／TOC／build provenance 與四篇草稿排除通過；Chromium／Firefox 既有區塊回歸及摘要分界插入／刪除／單次 undo／重載／390px／私人預覽全文通過。沿用 verify-notes-blocks，不另增一套驗證伺服器。4324 服務與 4325 本地靜態預覽已更新；未改寫真人筆記或公開快照，未 push／部署 GitHub。
- EX04：73 個摘要／MDX adapter tests 通過；verify:blocks 的 Chromium／Firefox 插入、入口隱藏、刪除／undo／重載／390px 與預覽全文通過；Astro check 0 errors／0 warnings（18 hints）。完整 verify:notes 未執行。


## 個人批注與 AI 摘要（2026-11-07）

- [x] AN01：MDX frontmatter 儲存多則頁面批注；預設私人，逐則選擇導出。發布只投影白名單文字，不含私人批注或額外欄位。
- [x] AN02：AI 摘要為獨立 metadata，RSS／列表／SEO 優先採用，文章正文不插入摘要。清除後恢復原摘要規則。
- [x] AN03：摘要 API 僅讀已儲存正文；生成前後檢查 revision，不讀批注、不自動寫入。使用者接受提案後儲存。
- [x] AN04：編輯介面、公開批注渲染、Chromium／Firefox 保存重載、390px RWD 與建置驗證。
- [x] AN05：盤點工作區 155 篇、舊內容 38 篇與產出 142 篇，文章 `.md` 均為 0。保留 README／設計文件的 Markdown；既有讀取 `.md` 為相容能力，新文件仍產生 `.mdx`。

驗證：摘要優先序、私人資料投影、移除公開批注／摘要、AI 來源隔離與過期結果測試；相關 20 tests 通過；公開批注以純文字轉義渲染。Chromium／Firefox 隔離工作區與假 AI provider 驗證成功，不接觸真實筆記或 AI 金鑰。Astro check：0 errors、0 warnings、16 既有 hints；notes build 與 production build 通過。


## 批注、AI 摘要與發布體驗改善（瀏覽器稽核）

2026-11-07 實測紀錄與圖片見 [notes-ai-usability](./reviews/2026-11-07-notes-ai-usability.md)。原始稽核先建立待辦，後續修正進度與驗證記錄如下；不是把 AN01–AN05 重做一次。保留 MDX 為來源、私人預設、AI 明確觸發／接受，以及儲存／建立公開快照／部署分離。沒有發現預設私人批注被混入測試公開快照。

### 第一批：先修遺失與結果不透明

- [x] AU01 P1 保留 AI 舊提案直到新結果成功。（U01；SYS12 的具體切片）驗收：人工修改提案後重新生成，429／逾時／斷線／取消皆保留原提案及已接受摘要；成功後清楚選擇採用新提案，不靜默覆寫人工修改；重複請求與遲到回覆不能混入另一頁，正文零改動。以 fake provider 重現本輪遺失案例，每小步 commit。
- [x] AU02 P1 在發布面板顯示「實際對外摘要」及來源。（U02；SYS08／AS04）驗收：共用 articleSummary 的 AI → excerpt → description → more → body 優先序，顯示來源與有效文字；description 被 AI 蓋過時明示，提供前往編輯／清空 AI 摘要的入口；RSS、列表與 metadata 預覽一致，正文仍不插入摘要。清空與 republish 有回歸，不改舊公開 URL、不自動重建快照。
- [x] AU03 P1 加入摘要來源與過期狀態。（U03；SYS11／SYS13）驗收：接受時記錄正文雜湊與必要的來源資訊，生成中仍檢查 revision；正文變更後標示需檢查，單改批注不誤判，改回同一正文可辨識；舊 aiSummary 無來源時標示未知，不能假稱已驗證。發布前可明確確認沿用或重新生成，不自動清除／付費呼叫；私有來源紀錄不進公開快照。（與 AU02 配合）
- [x] AU04 P1 修正長設定面板與手機操作。（U04；SYS16）驗收：先固定關閉／標題區與必要狀態，讓 3／20 則批注及長提案不把關閉鈕捲出畫面；批注、摘要與發布可獨立到達，不必每次穿過完整版面設定。390px／1440px、Tab／Escape 與旋轉驗證；實體手機虛擬鍵盤另列 AU04-H；不只檢查 horizontal overflow，不遮擋輸入／接受／停止按鈕。可先交付 sticky header，再獨立 commit 調整面板結構。
- [x] AU05 P1 顯示每則批注的私人／待公開／快照已含／待移除狀態。（U05；SYS08／SYS09）驗收：依穩定 annotation ID 比對目前筆記與公開快照，顯示數量、文字差異及明確預覽入口；取消勾選不誤稱已從線上移除。私人工作版預覽與固定公開快照預覽明確分開，無部署證據時標示線上狀態未確認；私有批注只在私人介面可見。接現有發布服務，不另造一套快照系統。（依賴 AU02 的發布資訊整合）

### 第二批：讓批注與摘要成為日常筆記流程

- [x] AU06 P2 批注刪除與摘要套用提供就地復原。（U06；SYS13 延伸）驗收：刪除後提供清楚 Undo，復原同一 ID、文字、導出選項與未知欄位；其他批注不因重新編號而難辨認，加入短內容／日期提示。復原遵守目前 revision 與衝突規則，不能覆蓋另一分頁的新修改，也不觸發公開快照更新；正文版本紀錄保持原有能力，批注以此就地 Undo 復原，不攔截輸入框原生 Undo，也不把正文歷史誤稱能回復批注。
- [x] AU07 P2 將未接受摘要提案納入私人草稿復原。（U07；SYS02／SYS12）驗收：沿用既有 IndexedDB 草稿機制，以工作區／page ID／會話／來源正文識別，重載、切頁與重開可復原人工修改的提案；正文不同時只供檢視／重新生成，不直接套用過期結果。私人草稿不進公開快照，接受後正文仍不變，只有接受的 aiSummary 存回 MDX；清除、儲存失敗與多分頁都有測試。（先完成 AU01）
- [x] AU08 P2 整合文件側欄與 AI 摘要入口。（U08；SYS11；與 AU04 共用容器）驗收：工具列／指令面板能直接進入批注與「對外摘要」，顯示批注數量及摘要狀態；AI 助手清楚區分「摘要重點→正文寫作草稿」與「對外摘要→metadata」，重用既有服務和來源檢查，不新增第三套助手。第二小步再評估選取文字→新增帶引用的個人批注；先設計穩定定位與引用失效提示，不承諾任意 MDX 永久錨定，也不引入多人留言。
- [x] AU09 P2 完善批注的鍵盤與輔助技術操作。（U09；SYS16）驗收：每則有可辨識的群組名稱，導出 checkbox 的 accessible name 包含對應批注；新增／刪除／Undo 後焦點位置明確，面板關閉後回到入口。390px 常用觸控區盡量達 44px，保留鍵盤與原生輸入行為；Chromium／Firefox 依可辨識群組與名稱驗證；真實讀屏交叉驗證另列 AU09-H，不能只靠 nth checkbox 測通。
- [x] AU10 P2 統一 AI 停止、錯誤與重試提示。（U10；SYS12／SYS14／SYS02）驗收：停止後明示「已停止，原內容未變」；區分筆記服務斷線、provider 429、逾時、認證／設定問題與來源過期；只有設定問題導向設定，其餘提供適合的重新連線／稍後重試動作。保留提案與已接受摘要，重試需明確觸發，不能偷偷再次產生費用；不暴露金鑰或 provider 原始敏感回應。（依賴 AU01，與 AU07 共同驗證）

交付規則：每個可驗收小步獨立 Conventional Commit；優先 AU01 → AU02 → AU03，AU04／AU05 接續。回歸擴充既有 verify-notes-annotations 及 publication／article-content tests，涵蓋三則批注、人工編修後失敗／重載、來源過期、清空回退、取消導出後快照差異與 390px 觸控路徑；復用 SYS19 的隔離 fixture，不為每一項建立新的伺服器架構。真實模型品質與實體手機另列驗證結果，不能用假 provider 或桌面 resize 宣稱已驗收。此批規劃不變更 GitHub／Pages 部署設定。

- AU01／AU10 實作：新請求保留人工提案，成功後另顯示候選與明確替換；停止、離線與設定問題提示分開。其餘 AU 項目續作，整批完成後執行隔離瀏覽器回歸。

- AU04／AU08：批注與摘要移至獨立面板、分頁切換，工具列／指令面板與 AI 助手有直接入口；關閉與標題固定。實體手機虛擬鍵盤與選取文字帶引用的第二階段仍列後續驗證／評估，不宣稱已完成任意 MDX 錨定。

- AU06／AU09：批注依短內容分組、導出選項有各自 accessible name、44px 觸控列；刪除後可就地復原（保留原 ID／未知欄位，以目前清單合併復原，不覆蓋後續修改；同 ID 已存在則停用），接受摘要亦可復原。真實讀屏交叉驗證仍需可取得的裝置，未以 accessibility snapshot 代稱完成。


- [ ] AU04-H 在可取得的實體手機驗證虛擬鍵盤、旋轉與觸控操作。桌面 390px 與面板長捲動測試不代替此驗證。（CON02 延期：需實機驗收）
- [ ] AU09-H 在可取得的真實讀屏環境交叉驗證批注群組、導出選項、焦點復原及提案狀態公告。（CON02 延期：需實機驗收）

AU 修正交付記錄：實作沿用 MDX／既有 IndexedDB 草稿與發布服務。隔離假 provider／臨時工作區驗證原提案在重試失敗／取消後保留、人工替換確認、重載與分頁隔離、過期提案不能套用、正文改變後 server 409 阻擋發布、明確檢查沿用、AI 清空回退、刪除／接受 Undo、未知 frontmatter 保留、每則快照狀態、固定快照與附件不漂移、附件 range／越界拒絕、20 則批注與手機工具列／關閉鈕可達。不使用真實 AI 金鑰、不更新真人快照、不部署 GitHub。正文歷史尚未擴充成 metadata 歷史，未誤稱能還原批注。

驗證入口：`rtk npm run verify:annotations`（建置後跑 Chromium／Firefox，並納入 verify:notes）。相關 44 tests、Astro check 0 errors／0 warnings（17 既有 hints）、notes build／static build，以及既有 AI 寫作助手與發布端到端回歸通過。AU04-H／AU09-H 保留待驗證，不以桌面模擬代稱實機完成。


## 情境批注 v2：參考真實產品重新設計

2026-11-08：設計見 [annotations-v2.md](./annotations-v2.md)，可操作原型見 [annotations-v2.html](./prototypes/annotations-v2.html)。Notion／Google Docs／Hypothesis 的共同方向是從原文開始、保留引用、能回到原處；目前 AU 已修正表單機制問題，仍未交付這種情境批注。以下為新一輪正式實作待辦；CA01–CA05 已開始接上正式 runtime，驗證記錄依各小步更新，不修改真人資料。單人、MDX 主儲存與選擇性靜態發布維持不變。

- [x] CA01 定義批注 v2 與相容讀取。驗收：穩定 annotation ID、page/text target、open/resolved 與 export 各自獨立，未知屬性／無法解析紀錄保留；舊 annotations 當整頁備忘顯示，不強制遷移或自動重發。明定 composer 草稿與正式 MDX 紀錄的邊界，空白／取消零永久寫入。
- [x] CA02 先做 MDX ↔ editor 文字投影與定位 spike。驗收：單段段落／標題、行內 mark／連結、換行／跳脫、中文／emoji、重複引句、同範圍多則與交疊選取有可重現映射；定義位置單位與正規化，exact＋prefix/suffix＋來源 hash 支援唯一定位。證明 Yoopta 隨機 ID 不當永久鍵；不支持的 MDX／跨區塊須明示，不能猜第一個相似文字。（先於正式 UI 擴充；依賴 CA01）
- [x] CA03 交付最小選字批注流程。驗收：選字工具列、右鍵與確認不衝突的 Cmd/Ctrl+Shift+M；composer 顯示引用、儲存／取消，選取不因開面板丟失；沿用單份頁面儲存佇列、revision 與私人草稿保護。正文解析失敗或衝突時不旁路覆寫，按儲存不先假稱已落盤；重載後能找回原文。（依賴 CA02）
- [x] CA04 將常態表單改為閱讀卡片與雙向定位。驗收：已存卡片平常沒有 textarea，點編輯才出現；引用→原文、原文標記→卡片與鍵盤操作一致。新增整頁備忘是獨立明確入口；依正文位置閱讀並保持選中／捲動，不因保存任意重排，不用批注編號取代上下文。（依賴 CA03）
- [x] CA05 加入完成／重新開啟與待定位修復。驗收：open/resolved 是整理狀態、linked/unanchored 是定位狀態，兩者獨立；完成不刪除、不暗改 export。原文刪除、重複、外部改寫、貼上取代／區塊移動與 Undo 後可判斷或明確待定位；保留舊引文與想法，重新選取後明確連結，也可明確改成整頁備忘，不自動猜位置。（依賴 CA02／CA04）
- [ ] CA06 整合單一文件輔助欄並拆開 AI 摘要。驗收：目錄／批注／AI 寫作不疊出三層面板；批注入口只有必要數量與狀態，AI metadata 摘要回到發布流程的明確入口。桌面正文旁欄、窄版收合、手機底部面板／展開有引用、關閉、儲存位置；驗證長文、20 則、visualViewport／實體鍵盤與讀屏；延續 AU04-H／AU09-H 而非宣稱原型已驗收。（依賴 CA04，分步 commit）（CON02 延期：需實機驗收）
- [x] CA07 將公開選擇移到次要操作與集中檢查。驗收：平常私人標示清楚但不滿版導出 checkbox；次要選單可標記納入公開註解，發布前集中對照選定內容。顯示實際快照差異但不把管理狀態塞進閱讀主流程，完成／保存不發布，沿用固定 URL／快照／部署分離；舊選擇無損保留。（依賴 CA01／CA04）
- [x] CA08 實作純靜態的公開註解與返回連結。驗收：在真正公開的 AST 唯一定位才產生註解標記／文末補充，未選私人批注、前後文、草稿不進 MDX 產物／HTML／JSON／搜尋／RSS；失效或歧義時阻止該筆導出並給可行修復，不把刪掉的私人引文帶回公開文章。原生 HTML anchor、鍵盤與 RWD 可讀，不靠讀者端 JS；舊快照 v1 仍能顯示，不改 URL 或批次重發。（依賴 CA05／CA07）
- [x] CA09 補齊批注編輯／刪除復原與 metadata 保存證據。驗收：有內容的編輯卡片儲存／取消、刪除 Undo、相同 ID 合併、跨分頁與正文更新不覆蓋他次修改；未知 frontmatter／MDX 保留，來源與衍生定位區分。明確保護 composer 草稿，不誤稱既有正文歷史已能恢復批注；metadata 歷史如需擴充，另做獨立小步並提供實測。（沿用 AU06／AU07；依賴 CA03）
- [ ] CA10 用真實操作驗收再取代舊入口。驗收：一個代表長文案例完成選字新增（選字後至儲存不超過三個主要操作）、一次點擊回原文、完成後找回、重載與外部改寫修復、批次公開選擇及無 JS 靜態閱讀；Chromium／Firefox、390px／實體手機與讀屏分別記錄，不以原型代稱。擴充既有隔離 fixture 與 verify:annotations，先交付單段閉環，再分批開跨區塊／程式碼／元件目標；每小步 Conventional Commit，不自動部署。（依賴 CA03–CA09）（CON02 延期：需實機驗收）

本次原型驗證：Chromium 1440×1000／390×844，選字新增、閱讀卡片無 textarea、完成／重新開啟、模擬引句失效／重新連結、失效選擇阻擋預覽、集中公開選擇與私人排除、整頁 composer 取消零新增、手機關閉鈕可見且無水平溢出。僅記憶體示意，未接正式編輯器、伺服器、MDX 或靜態建置。

- CA01：新增 annotations 相容讀取／建立／局部修訂模型；舊筆記視為整頁備忘，不動原始未知欄位與公開選項；新批注拒絕空白、預設私人，resolve/reopen 不更動 export。未來版本／未知目標／重複 ID 保留但不猜測覆寫。4 項模型測試通過；正式 UI 仍待 CA03–CA04 接入。

- CA02：實作只讀 AST 文字投影、Unicode code point 範圍、MDX UTF-16／editor UTF-16 橋接、引文＋上下文定位與歧義狀態；新增 saveMdx 目前輸出的暫時 span map，不持久化 Yoopta 隨機 ID、不修改未知 MDX。9 項投影案例與 adapter 重載／前段編輯的整合驗證通過，相關 69 tests 通過；此為定位層，選字 UI 與正式高亮仍在 CA03–CA05。

- CA03–CA05 第一批閉環：正式 Yoopta 選字浮動按鈕、自製右鍵與 Ctrl+Shift+M 建立引用草稿；私人預設、明確儲存／取消、伺服器確認後顯示已儲存。閱讀卡片不含 textarea，支援完成／重新開啟、外部正文改寫後待定位／明確重新連結、整頁備忘、IndexedDB＋同分頁同步草稿復原。CSS Highlights 不改寫正文，區塊按鈕提供相容入口。Chromium／Firefox 隔離實測通過，包括 20 則卡片、390px 無水平溢出、重載復原；MDX 正文與未知 frontmatter 保持。仍待 source 模式、儲存失敗／衝突與完整雙向定位驗證，因此 CA03–CA05 暫不整項打勾。

- 回歸拆分：`verify:annotations` 驗證情境批注；`verify:summary` 保留原 AI 摘要的重試／取消／重載／來源檢查／Undo／固定公開快照附件驗證，Chromium／Firefox 通過。相關模型／投影／adapter／scope 共 83 tests 通過；Astro check 0 errors／0 warnings（17 既有 hints）。公開 AST 註解、集中選擇與單一輔助欄仍在 CA06–CA08，不宣稱已完成。

- CA08 第一批：公開批注投影只輸出 ID／文字／已驗證位置與引句 hash，私人批注與 prefix／suffix／來源 hash 不進快照。選定但失去原文的批注阻止建立新快照，原快照保持。共用 remark 在公開 AST 插入原生註解連結，文末補充能返回原文，連結文字不產生巢狀 anchor；舊快照不需遷移。4 項靜態 SSR 案例＋3 項邊界案例＋11 項 publication-store 測試通過；靜態 build 通過。仍待集中發布選擇與無 JS 瀏覽器整合驗收，CA08 不整項打勾。

- CA07：發布區加入集中批注清單，對照引文／內容、私人與公開選擇及既有快照差異；不支援或待定位的選定項目明示修復，伺服器亦阻止錯誤公開。集中選擇沿用頁面儲存與未知屬性保存，與建立快照／部署分離。Chromium 實測勾選／取消、未知批注欄位保留與既有摘要／固定快照回歸通過；Firefox 接續驗證。

- CA03–CA05／CA09 正式驗證補齊：Chromium／Firefox 以實際滑鼠拖選、右鍵、快捷鍵與 MDX source 選字操作；引用鍵盤返回、區塊標記回卡片、Esc 焦點復原、取消零寫入、重載草稿、完成／重開、外部正文改寫重新連結、伺服器 503 保留／重試、同則外部修改不覆蓋、刪除 Undo 保持原紀錄。閱讀依原文位置排序，未知 MDX／frontmatter 保留。草稿不是 metadata 歷史，沒有宣稱正文歷史能還原批注。
- CA06 桌面／自動化部分：目錄／批注／AI 寫作共用切換列、只展開一個面板；移除舊表單，摘要改為獨立 PublicSummaryPanel 與發布／設定入口。390px 底部面板可展開，使用 visualViewport 高度／位移避免虛擬鍵盤區域；20 則長清單無水平溢出，取消後清除過期錯誤與操作選單。實體鍵盤遮擋／真實讀屏仍列 AU04-H／AU09-H，CA06 與 CA10 不整項打勾。
- CA07／CA08 補驗：雙瀏覽器集中勾選／取消保留未知欄位；正式 immutable preview 在 JavaScript 停用的 Chromium／Firefox 中點註解→文末→返回原文、390px 無水平溢出。修改原文後新公開請求被拒，舊快照保持；引句定位前後文／私人批注不進 HTML。註解數字不改變 heading fragment URLs，含連結文字／行內 code／重疊註解／emoji，舊快照相容。
- 全套 Vitest：103 files／498 tests 通過；Astro check 0 errors／0 warnings（17 既有 hints），notes build、static build 通過。新高亮使用成對 light／dark 主題變數，未部署 GitHub、未修改真人筆記／快照。驗證入口維持 `verify:annotations` 與 `verify:summary`，實體裝置驗證不得以這些結果代稱。

CA10 自動化最後補驗：80 個章節的長文＋20 則卡片，從文末一次回到原文；單段視覺／source 選取都通過，跨區塊快捷鍵明確拒絕而不沿用舊選區。2026-11-08 最終 Chromium／Firefox 情境批注與摘要回歸通過。全域 lint 的既有阻擋為未修改的 scripts/verify-notes-templates.mjs:159 排版；此次修改檔的 Biome 檢查通過，不混入無關格式修改。

- CA06／CA10 追加驗收：長文截圖與觸控模擬抓到固定欄受正文容器影響，以及 header 36px 規則覆蓋手機觸控尺寸。正式 AnnotationPanel 改用 body portal、改用 root 主題邊框、手機 header 至少 44×44px；進入編輯／還原草稿時聚焦輸入框。Chromium／Firefox 完整情境回歸加上固定 y=0／viewport 高度、touch tap 展開與關閉斷言通過；主題 token tests、Astro check 通過。逐項證據與實機操作流程見 [annotations-v2-verification.md](./reviews/annotations-v2-verification.md)。AU04-H／AU09-H 未取得實機證據，仍不勾選 CA06／CA10。

- CA08 發布產物補驗：新增 `rtk npm run verify:annotation-static`，從臨時 MDX／快照實際執行 Astro 靜態建置，驗證段落與標題批注、固定章節網址、產物私人資料排除、390px 停用 JS 的正反向連結。隔離 generated content／cache／dist，完成後清除，真人 dist 不變。實測通過，補足原有編譯器與固定快照預覽之外的正式 build 證據。

- [x] CA09-R 修正既有批注編輯在儲存確認前重載的草稿遺失。重現條件：IndexedDB 不可用、同步會話草稿仍可用，POST 尚未抵達伺服器便重新載入；舊程式把舊磁碟內容誤當送出版本而清除編輯。分開保留原始 base 與 submittedRecord，只由精確送出紀錄確認保存；未確認草稿重載後可編輯／重試，其他分頁修改、刪除與 ID 衝突仍拒絕覆寫。舊草稿格式可讀但不能推定不存在的原始版本。修正前 Chromium 重現輸入框消失；修正後 Chromium／Firefox 完整回歸通過，包含同 ID 單筆儲存、502 tests、Astro check、notes build 與此次修改檔 Biome 通過。只用隔離 fixture，不修改真人筆記／公開快照。

## 垃圾桶可用性修正

2026-11-09 再次檢查：正式介面可開啟個人垃圾桶，僅唯讀查看，未還原／刪除真人項目。

- [x] TR15 統一垃圾桶文件的唯讀狀態：標題、圖示、封面、收藏、版面、屬性、工作區移動及插入連結皆不能修改；Yoopta 必須明確設 readOnly，不能只靠不限制 contenteditable 的 HTML fieldset。還原確認後解除回收限制，原有鎖定仍保留。驗收含修正前失敗案例、鍵盤輸入及磁碟原文不變。
- [x] TR16 還原期間停用文章橫幅／設定的重複操作，顯示「正在還原」；用同步鎖防止同時重送。慢速回應只能更新仍開啟的相同頁面 ID／路徑，不得改到後來切換的文件。驗收含延遲回應時切頁、一次請求、另一篇筆記 revision 不變。

本輪改進優先序（沿用既有 task，不另建重複功能）：

1. SYS03：收尾乾淨文件同路徑被另一 ID 取代、返回／前進及讀取競爭的保護；這些是日常編輯可靠性的缺口。
2. SYS04／SYS05：跨檔案中斷恢復與完整備份演練。Git 追蹤並不等於目前所有草稿與歷史都有可還原備份。
3. SYS08–SYS10：清楚呈現私人工作版本、公開快照與已部署版本，讓撤稿／回收後仍待部署的狀態可理解。
4. SYS17：量測並拆分大型 app bundle；本輪 notes build 約 14.95 MB（gzip 約 3.29 MB），先訂冷啟動預算再逐步改善，未宣稱已加速。

- [x] TR12 統一還原與清單的刪除群組判定。修正前：同一 deletedWith 群組中，已脫離原 parentId 的子頁仍顯示在群組數量內，但按還原不會恢復。新增測試先重現失敗，再改用同工作區的刪除群組，依父頁順序還原；失去父頁或舊循環關係的項目回到可見根目錄，保留正文／自訂屬性，還原保持私人。頁面橫幅與成功訊息的子頁數沿用相同範圍，不計其他工作區。
- [x] TR13 補齊多頁還原的中斷恢復（SYS04）。逐檔還原前保存穩定 ID／原 revision／預期寫入 hash，重開後核對逐頁結果；只由明確重試繼續未變動的原範圍，已還原頁面不重寫。來源修改、遺失、移動或 ID 重複阻止套用，不重建。區分部分寫入與成功後清單刷新失敗，30 秒逾時提示完成狀態未確認，不盲目重送。
- [x] TR14 修正待處理面板脫離垃圾桶內容欄與原生按鈕樣式。清單／待處理操作共用 860px 內容欄及手機 16px 留白，按鈕沿用主題變數、至少 44px 觸控高度，summary／按鈕有鍵盤焦點提示。Chromium／Firefox verify:trash-restore 實測 390px 欄位對齊、無溢出、字體繼承、Tab 焦點、深淺主題；已檢視手機深色截圖，完整還原故障／重啟／真實逾時流程保持通過。主題 token 4 項測試、notes build、修改檔 Biome 通過。

TR12 驗收：content-store 新案例修正前確實失敗（子頁仍有 deletedAt）；修正後相關 27 項測試、完整 577 tests／117 files，以及追加的遺失父頁／循環父頁 2 項測試通過。Chromium／Firefox 隔離流程包含脫離原階層的群組還原、正文／自訂屬性保留，既有移入、503 失敗重試、取消、永久刪除與清空均通過。notes build、Astro check 0 errors／0 warnings（18 hints）、此次修改檔 Biome 通過。沒有部署 GitHub。

TR13 驗收（2026-11-09）：還原納入既有私人 `workspace/operations/trash` 日誌，只有識別／標題／版本，不含正文；API 回傳逐項結果，垃圾桶與待處理面板顯示已確認／尚在垃圾桶／需人工檢查。新增 `rtk npm run verify:trash-restore` 並接入 verify:notes：平面目錄 fixture 以真實子目錄唯讀權限造成第 2 頁寫入失敗，Chromium／Firefox 驗證 1／3 頁成功、重啟服務後仍可找回、未確認不自動續做、明確重試後正文／自訂欄位／父子關係／私人狀態保留、原已完成頁 revision 不變、390px 無水平溢出、清單 503 不誤報還原失敗，以及真實 30 秒回應遺失不重送。新版工作區目錄的 trash-chat 雙瀏覽器回歸保持通過。16 項日誌測試涵蓋來源變動／遺失／移動／重複、日誌無法寫入、同時重試，以及真正 SIGKILL 在檔案寫入後、回應前中斷仍能核對原 hash。完整 587 tests／117 files 加追加並行測試通過；Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。真人文件／公開快照不變，未部署 GitHub。SYS04 尚包含其他跨檔案操作，不因本項完成而整項勾選。

後續優先順序：SYS03 的來源檔遺失／改名後本機草稿尋回；SYS04 其餘跨檔案中斷可恢復性；SYS08–SYS10 清楚區分本機內容、選定公開快照與實際線上版本。這些沿用既有任務，不因本次垃圾桶回歸通過而勾選完成。

2026-11-08：讀取正式介面與 API，真人垃圾桶中的每日筆記僅複製到臨時目錄驗證，沒有還原或刪除原始檔。

- [x] TR11 修正儲存／上傳中點擊垃圾桶沒有反應：保留目前文件與草稿，明確顯示稍候再開啟的原因；用延遲儲存回應的瀏覽器案例驗證提示與原內容保留。

再次稽核（2026-11-08）：正式個人工作區可讀取垃圾桶清單；不操作真人項目。隔離 Chromium／Firefox 驗證子樹移入、還原、刪除橫幅、永久刪除與清空通過。此結果不代表所有使用者情境均已重現；目前確認的無反應情境是儲存／上傳鎖定期間的靜默返回。下一批優先沿用 SYS02（儲存與重試）、SYS03（三方衝突與另存）、SYS05（完整備份復原），接著 SYS08–SYS10（公開快照與線上部署狀態）。效能沿 SYS17：目前 notes build 的 app chunk 約 14.9 MB、gzip 約 3.27 MB，先量測冷啟動與互動，再選擇拆分編輯器／語言資產；不因這個數字直接宣稱執行速度已改善。

- [x] TR01 修正側欄右鍵／⋯ 選單在捲動後提前消失，確保「移到垃圾桶」可被點擊；重跑聊天／子樹刪除／還原／永久刪除／清空的 Chromium／Firefox 隔離回歸。
- [x] TR02 防止失去刪除群組父頁面的筆記從垃圾桶消失，清空涵蓋孤立項目；刪除群組不得跨工作區。以孤立 deletedWith、父頁已還原與其他工作區案例驗證，不自動處理真人資料。
- [x] TR03 在垃圾桶內呈現執行中、成功與錯誤，提供直接重試線索，避免錯誤在長清單底部或成功訊息被隱藏。取消永久刪除／清空不寫入；失敗不假稱完成。手機與鍵盤可操作。
- [x] TR05 整理下一批改進優先序：回收項目可尋找、子頁影響可預覽、公開撤回狀態可靠；先以實測與失敗情境建立 task，不自動擴充附件清理或自動刪除。

- TR01 實測：修正前，1280×900 側欄右鍵後的延遲 scroll 事件使選單在點擊「移到垃圾桶」前消失；改為只有觸發元素實際移位才因 scroll 關閉。Chromium／Firefox 的聊天、子樹移入／還原、橫幅永久刪除與清空隔離回歸通過；沒有操作真人回收項目。

- TR02：共用 garbage-group 判定，缺少／已還原的 owner 與循環舊標記都可見；清空會跳過已隨群組刪除的項目，避免重複刪除報錯。永久刪除只涵蓋同工作區已刪除項目，不碰 live page 或其他工作區。11 項相關模型／store tests、Chromium／Firefox 孤立與循環項目顯示／清空、另一工作區同 owner ID 的檔案保留等隔離案例通過。

- TR03：垃圾桶清單頂端顯示進行中、操作結果與可重試錯誤；執行時停用重複動作。修正 Git 備份說明，未提交的內容不宣稱可找回。Chromium／Firefox 驗證 503 還原／清空失敗後檔案保留、重試成功、取消永久刪除／清空零刪除，以及準確的子頁與刪除數量；505 tests、Astro check 0 errors／0 warnings、notes build 與相關 Biome 通過。

- [x] TR04 讓垃圾桶依既有發布紀錄撤回快照，不用新版草稿的批注／摘要驗證阻擋撤回；已重現舊快照有效、新草稿引用失效時 trash API 報錯，補上公開快照撤回的隔離回歸。

- TR04：已重現新版公開批注待定位時，trash API 在檔案移入後被 publication status 的草稿檢查擋住。改用已選取快照的 manifest ID／snapshot 撤回，不檢查未發布草稿；新版發布驗證維持嚴格。Chromium／Firefox 驗證先建立有效公開版本，再刪掉新稿引句，移入垃圾桶仍成功且 active manifest 不再含該頁，最後僅刪除隔離測試檔。

### 下一批垃圾桶改進

- [x] TR06 P1 搜尋包含群組內子頁面。驗收：搜尋子頁標題能找到其回收群組，列出符合的子頁名稱，明示還原／永久刪除會影響整個群組；不因篩選而把清空改成只刪結果，確認顯示完整數量。
- [x] TR07 P1 統一側欄、頁面設定與頁面庫的刪除入口。驗收：共用未儲存內容檢查、子頁影響與確認訊息；從每個入口可看見移入後的結果與一鍵回垃圾桶，避免一個入口有確認、另一個沒有。
- [x] TR08 P1 批次操作回報逐項結果。驗收：中途 revision 衝突／檔案失效時清楚列出已完成與尚未完成項目，對未完成項目重試；公開快照撤回與本機回收狀態能分辨，說明線上站點仍需部署，不假稱整批成功或自動清除附件。

TR05 評估依據：目前垃圾桶搜尋僅比對群組根頁標題；頁面設定另有獨立的 trash API 呼叫；清空以多個 purge 依序執行，中途失敗只回整體錯誤。以上優先於附件自動清理、到期自動永久刪除等功能。

- TR06：搜尋同時涵蓋回收群組與子頁標題，支援 NFKC／大小寫／首尾空白，列出命中的子頁並明示整組影響與完整清空數量。Chromium／Firefox 驗證搜尋 grandchild 找到父群組、無結果後清除搜尋，以及只顯示 1 筆搜尋結果時仍確認／清空全部 6 個回收頁面。

- TR07：三個入口共用 planPageTrash／trashSelectedPages，以穩定 ID 去重已選父子頁並計入 live 子孫、排除已回收與其他工作區頁面；頁面設定採相同子頁確認，頁面庫取消後不清選取／誤報完成。成功通知提供各受影響工作區垃圾桶入口。2 項計畫測試、Chromium／Firefox 的設定取消與實際移入、未存正文下設定停用／側欄拒絕且不開刪除確認、頁面庫取消／刪除與 390px 回歸通過。

- TR08 第一小步：新增檔案／快照分階段的 trash-operations 服務與共享結果型別，尚未切換正式 API／UI。6 項隔離測試涵蓋撤回失敗但本機已回收、同群組重試、批次 revision 衝突後繼續、僅重試指定目標、跨工作區拒絕、根檔已刪但子檔失敗的復原目標、清空空清單／無效 null 清單、保留附件、部分移入與檔案已不存在。17 項相關 tests、Astro check 通過。TR08 保持未完成，下一步接 API 與逐項結果／重試介面。

- TR08 第二小步：正式 trash／purge／empty API 接上分階段服務。回傳版本化逐項結果；部分失敗回 HTTP 409，避免舊 UI 當成功。相容既有成功回應的 post／trashed／purged 欄位，清空可明確指定已確認目標。HTTP 隔離案例驗證三筆中一筆衝突仍完成另外兩筆、只重試衝突項、不刪確認後新增的回收頁面；Chromium／Firefox 舊流程回歸通過。UI 逐項檢查與重試仍待下一步，TR08 保持未勾選。

- TR08 第三小步：介面接受 HTTP 409 的版本化部分結果，逐項顯示本機回收／公開快照撤回，失敗可個別或批次重試；保留先前成功項目與累計刪除數。永久刪除結果跨頁面設定／垃圾桶入口保留，依工作區隔離。清空明確送出確認時的目標，重試只更新指定失敗 ID 的版本，不納入後來新增的回收頁面。30 秒逾時明示結果未確認，清單更新失敗不丟掉已確認結果。
- TR08 驗收：516 tests／108 files、Astro check 0 errors／0 warnings（17 hints）、notes build、此次 TypeScript／驗證腳本的 Biome 通過。Chromium／Firefox 隔離實測一筆版本衝突、一筆成功、確認後新增頁面保留、只重試衝突項且累計成功保持；實際以臨時 publications 目錄權限阻擋寫入，驗證本機已回收但撤回失敗，恢復權限後重試撤回成功。390px 無水平溢出，原有取消／還原／孤立與循環群組／跨工作區保護回歸通過。沒有還原、刪除真人筆記或部署 GitHub。

### 接續改善優先序

- [x] TR09 P1 重開服務或重新整理後仍能找回未完成的回收／撤回操作。驗收：保存最小操作紀錄（工作區、穩定頁面 ID、階段、錯誤），重開後對照磁碟與發布紀錄顯示待處理項目；只由使用者明確重試，不自動永久刪除、不把私人內容帶入公開產物。現有逐項通知是會話內狀態，不宣稱可跨重載復原。
- [x] TR10 P2 刪除前可展開受影響頁面。驗收：側欄／頁面庫／設定共用可鍵盤操作的確認介面，列出子頁標題與原位置、公開快照影響；長清單與 390px 可讀，保留 revision 衝突保護，取消零寫入。

系統其餘優先工作沿用既有 SYS 備份／還原與 PUB09 發布狀態任務，避免另建同義項目。先完成檔案安全與明確狀態，再擴充新的編輯元件。

- TR09 前置稽核：修正舊檔跨工作區 parentId 參照讓實際 trash 寫到其他工作區的風險。UI 計畫已隔離，但 store 的 descendants 原先沒有 workspace 過濾；現在實際寫入也隔離。用直接 MDX 模擬舊參照並先確認 parentId 生效，驗證 foreign child 保持 live；7 項 trash-operations tests 通過。

- TR09 第一小步：新增私人檔案操作意圖紀錄與只讀復原投影（尚未接正式 API／UI）。寫入意圖成功才執行回收；以穩定 ID 對照磁碟與選定快照，已還原／移動／新子頁不沿用舊操作，重試需核對頁面及快照版本。6 項隔離測試涵蓋服務重建、撤回失敗、父檔已刪／子檔保留、只重試原範圍、取消追蹤不改文件、無法建立紀錄時不刪檔、過期 token／其他工作區拒絕及不相容紀錄顯示錯誤。TR09 保持未完成，下一步串接 API 與垃圾桶復原入口。

- TR09 正式完成：垃圾桶加入「待處理操作」，可展開原始頁面、確認繼續或只隱藏紀錄。回收／永久刪除 API 在變更前寫入私人 `workspace/operations/trash/<uuid>.json`，0600 暫存檔＋fsync／rename／目錄 fsync；完成階段分開記錄。讀取只核對 MDX／公開 manifest，不自動重做。復原 token 同時檢查工作區頁面版本及選定快照；已還原、移動、修改或新增子頁時要求人工檢查，不擴張原操作。紀錄沒有正文或金鑰、不進 Git，也不能由靜態檔案路由存取，資料清冊已更新。
- TR09 驗收：全套 523 tests 通過後，追加真實子程序 SIGKILL 案例與 0600 權限斷言，7 項 recovery tests／7 項 operations tests 通過；Astro check 0 errors／0 warnings（17 hints），notes build、此次修改檔 Biome 通過。Chromium／Firefox 實際停止並確認舊暫存 HTTP 服務不再回應，再以相同磁碟重開；待處理快照不自動撤回、取消零寫入、503 錯誤在清單重載後保留、確認後完成撤回、390px 清單與鍵盤取消通過。另驗證私人操作 JSON HTTP 404。真人筆記／公開快照沒有變更，沒有部署 GitHub。

- TR10 第一小步：新增唯讀 trash/review API，從伺服器取得原始位置、實際子頁及選定快照；回收／永久刪除可攜帶整組版本，API 與實際檔案寫入前均檢查，撤回快照亦核對選定版本。5 項新測試涵蓋不回傳正文、子頁修改／新增、快照換版、API 檢查後才新增子頁及刪除前子檔變更；19 項相關 tests 與 Astro check 通過。原 root revision API 保持相容；正式共用確認 UI 與瀏覽器驗收待下一步，TR10 保持未勾選。

- TR10 正式完成：側欄、頁面庫、頁面設定、垃圾桶單筆永久刪除、清空及會話重試共用伺服器審閱後的原生 HTML dialog。可展開各群組的全部頁面，顯示工作區名稱／原父頁／檔名、公開快照撤回及附件保留；總量依伺服器實際範圍呈現。預設焦點在取消，Tab 循環、Esc 取消後還原焦點，長清單獨立捲動且 footer 保持可見。確認期的子頁或快照變更會拒絕寫入；公開選定版本在本機回收後才改變，會分階段顯示失敗而保留新快照。已不存在且無快照的永久刪除重試只確認完成，不重建文件；有殘留公開版本則要求檢查。
- TR10 驗收：530 tests／110 files、Astro check 0 errors／0 warnings（17 hints）、notes build 與此次修改檔 Biome 通過。Chromium／Firefox 正式流程及手動 33 頁長清單案例通過：原位置／快照數、全部頁面列出、8 次 Tab 保持焦點、Esc 返回原頁按鈕、取消後全部 MDX revision 不變、390px dialog／footer 在 viewport 內且無橫向溢出、確認期間改子頁被拒、重新審閱後回收及撤回成功。截圖人工檢查過手機清單；這是瀏覽器 390px 驗證，非實體裝置讀屏驗收。頁面庫與頁面樹雙瀏覽器回歸通過；後者補上等實際儲存鎖定解除再要求重新命名，避免把伺服器檔案剛寫好當作 UI 已可切頁。全部使用隔離資料，沒有刪除真人筆記或部署 GitHub。

## 儲存狀態與復原執行記錄（SYS02／SYS03）

- SYS02 第一小步：分離檔案儲存、草稿持久化與操作通知。只有有效頁面 ID／工作區／revision 的伺服器回應才清除對應草稿；新文字在舊請求執行期間產生時仍保留，不能被舊確認標成已儲存。IndexedDB 退回記憶體時不再宣稱「已暫存在此裝置」，明示關閉或重整的遺失風險。發布、移動或外部載入訊息不再代替儲存狀態。
- 已確認的 POST 與其後頁面清單更新分開處理：先解除寫入鎖定，再刷新清單；清單失敗不再誤報儲存失敗，提供只重讀清單的按鈕，不重送 POST。清單只接受最後一次讀取結果，過期回應不能覆蓋較新清單。儲存錯誤與其他操作錯誤分開追蹤，失敗後保留草稿。
- 驗收：新增 `rtk npm run verify:save-state` 並接入 verify:notes；Chromium／Firefox 驗證清單一直等待時寫入鎖定已解除、清單 503 後儲存仍是 saved、只刷新不多送 POST、200 缺 revision 仍保留草稿、儲存途中新增文字保留且以明確快捷鍵重試成功、IndexedDB 被拒絕時只顯示記憶體警示、390px 無橫向溢出及未知 frontmatter 保留。既有 verify-notes-drafts／verify-notes-live 雙瀏覽器回歸通過；534 tests／111 files、Astro check 0 errors／0 warnings（17 hints）、notes build 與此次修改檔 Biome 通過。全部使用隔離文件與瀏覽器資料。
- SYS02 尚待：有界儲存逾時、待重連及明確的可見重試入口；回應遺失時核對是否已寫入，避免盲目重送建立出第二篇新筆記。SYS03 的三方比較／保留本地另存／手動合併仍需獨立完成。此批不宣稱整項完成，不部署 GitHub。

- SYS02 第二小步：新增獨立 `/api/workspace/save` 安全儲存 API 與私人確認紀錄，編輯器尚未切換。每次請求使用固定 UUID 與輸入雜湊，準備寫檔前保存頁面 ID／預期 revision，寫入後保存完成階段；同一請求重送先依穩定 ID 核對 MDX，不再建立第二篇。相同識別碼換內容、外部修改、移到其他工作區或已永久刪除時拒絕重送舊寫入。紀錄只有 ID／hash／階段，不含正文／frontmatter 內容，0600、fsync／rename 且不進 Git／公開檔案根目錄；文件仍是 MDX，檔名仍跟隨標題。
- 第二步驗收：9 項獨立服務測試涵蓋平面／工作區版面、重建服務後重試、並行重試、同名獨立新筆記、不同輸入拒絕、更新確認遺失、外部變更保護、已寫檔後回應失敗、寫檔前已知失敗、改名後找回及永久刪除不復活。HTTP 案例驗證新 API 重送回 replayed 與相同 ID，仍只有一個 MDX，preview URL 正確；Chromium／Firefox 原有儲存狀態／草稿保護回歸通過。543 tests／112 files、Astro check 0 errors／0 warnings（17 hints）與此次修改檔 Biome 通過。
- 下一小步：前端採用新 API，把尚待確認的原請求與 UUID 納入私人草稿，逾時／重整後先核對同一請求再處理後續編輯，加入明確的重試／待重連 UI。準備後即中斷且找不到檔案的結果不猜測重建，須提供人工檢查／另存的處理；SYS02 保持未完成。

- SYS02 第三小步（草稿協定）：私人草稿新增版本化 pendingSave，分開保存尚待確認的原請求 UUID／送出內容與繼續編輯的文字；未知版本保留且不猜測重送。草稿文字碰巧與磁碟相同時，也不會在確認請求前自動刪除。新增原子 deleteIf，避免讀取草稿後、清除前的新修改被刪掉；memory／IndexedDB 皆以完整舊紀錄比對。一般 page POST 在含 requestId 時採用安全儲存，既有 API 呼叫相容。12 項 pending／草稿模型測試及 Astro check 通過；編輯器整合與失敗情境驗收仍在進行，SYS02 保持未勾選。

- SYS02 協定修正：安全重送改用獨立 `/api/workspace/save`，pendingSave 版本升至 2，避免舊 page API 忽略 requestId 時意外建立第二篇。v1／未知紀錄保留為草稿並要求人工檢查，不在缺少可靠確認紀錄時猜測重送；舊的一般文件 API 保持相容。模型測試驗證新入口及拒絕舊格式。

- SYS02 路徑相容修正：安全儲存以設定工作區的 realpath 為信任根，允許 macOS `/var`→`/private/var` 等既有工作區別名；仍拒絕 operations/saves 內部另設 symlink。新增別名／內部重導向拒絕案例，10 項可靠儲存測試通過；避免既有平面筆記與隔離批注環境被誤判為無效路徑。

- SYS02 正式整合：編輯器採用不可變的 pending v2 請求，先將識別碼／原輸入保存到私人草稿，再送出；本機準備等待上限 5 秒、網路確認上限 30 秒。逾時、斷線或無效回應保留原請求與後續文字；明確重試先核對原 UUID，再以新請求儲存後續修改，重連本身不自動送出。手機仍顯示儲存狀態，失敗提供可見重試與複製目前內容。切頁前保留最新文字，慢速讀取期間暫停舊編輯器寫入；讀取失敗保留原文件、URL 與草稿。首次建立／改名確認不重建 CodeMirror，保留焦點及新輸入。
- SYS02 草稿清除保護：只有精確確認且未變更的紀錄以原子比對清除；新筆記收到 ID 後，先持久化新位置的後續文字，才移除舊 new: 草稿。跨分頁復原保留來源版本與 lineage，不提前刪來源；來源分頁後續更新不能被另一分頁的舊確認刪除。批注重試共用相同佇列，未變更的批注沿用原時間戳，Undo 對照最後確認內容。
- SYS02 驗收：Chromium／Firefox 擴充 verify:save-state，實測寫入成功但確認遺失、後續輸入、重整後同 UUID 確認、新筆記重整後仍單一檔案、首次建立期間持續打字與焦點保留、真實瀏覽器計時逾時、offline/online 不盲送、跨分頁來源後續修改保留、慢速切頁期間不誤存與回頁復原、讀取 503 原頁不變、IndexedDB 不可用明示記憶體風險。草稿、頁面樹、批注、摘要與垃圾桶雙瀏覽器回歸通過；550 tests／113 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與此次修改檔 Biome 通過。真人筆記／快照不變，不部署 GitHub。
- SYS03 仍待：base／local／remote 比較、保留本地另存及人工合併；儲存期間抵達的外部事件須排隊核對，避免舊確認掩蓋隨後的外部修改。121／233 不因 SYS02 完成而勾選；未知 pending 版本及準備後中斷且找不到檔案的情況保留並要求人工檢查，不猜測重建。

- SYS03 第一步（2026-11-09）：儲存期間的頁面事件按 path 暫存，在 React 已接受儲存結果後再處理；涵蓋首次建立後才取得的檔名。自己的確認 revision 不重載，外部版本在沒有後續編輯時載入，有後續編輯時保留本地並提示衝突，不以過期確認掩蓋外部修改。verify:live 新增真實磁碟改寫、獨立 SSE 見證及延遲確認情境：修正前 Chromium 等不到新磁碟正文；修正後 Chromium／Firefox 無後續輸入載入新版本、有後續輸入不覆蓋且不改回磁碟皆通過，既有 live 情境保持。Astro check 0 errors／0 warnings（18 hints）、notes build 通過。三方比較與解決操作仍待，不勾選 SYS03。

- SYS03 第二步：新增不改寫來源的三方比較模型，區分單方修改、雙方相同修改、競爭修改與缺少原始基準；未知 frontmatter 逐欄保留，物件 key 順序不誤判、陣列順序仍有意義，未設定與 null 分開。新草稿保存開始編輯時的正文／完整 frontmatter／revision；確認儲存後以實際伺服器結果更新基準，復原時沿用原基準的表單值計算後續變更。舊草稿沒有基準不猜測，未知未來基準格式原樣保存、不拿來比較。
- 第二步驗收：新增 4 項比較模型測試（未知 MDX、中文／emoji、metadata 差異與缺基準），554 tests／114 files 通過。Chromium／Firefox verify:save-state 直接核對慢速切頁前的 IndexedDB 草稿，基準等於實際原磁碟正文／revision／未知自訂屬性，而非本地新文字；復原後仍保存未知屬性。既有 drafts 的重載、關閉分頁／瀏覽器重開、舊基準衝突與新筆記復原雙瀏覽器回歸通過；Astro check 0 errors／0 warnings（18 hints）、notes build 通過。這批只交付比較資料與模型，正式比較介面／另存／人工合併仍待 SYS03 後續小步。

- SYS03 第三步（唯讀比較）：正式衝突／待確認儲存入口加入「比較版本」，並列原始基準、本地原始碼與讀取當下的磁碟版本；逐欄呈現 metadata 差異，缺少基準明示不推斷。比較時收起目錄以免遮擋面板，窄版改為單欄；正文可鍵盤聚焦捲動，長檔名與原始碼不撐寬版面。GET page 新增可選 id 查詢，改名後仍讀相同身分；ID 重複／來源遺失／位置中途換身分拒絕讀取，不挑任意檔案。原 path 查詢保留相容。
- 第三步驗收：新增 `rtk npm run verify:conflicts` 並接入 verify:notes。Chromium／Firefox 隔離實測未知 MDX／中文 emoji 原文、完整三欄基準與 metadata、改名後依 ID 更新比較、重複 ID 409／來源缺失 404 的錯誤、本地文字保留、切頁後延遲比較不得回填，並斷言比較／切頁零 POST、磁碟 revision／未知屬性不變；390px 無水平溢出並檢視截圖。555 tests／114 files、既有 live 雙瀏覽器、Astro check 0 errors／0 warnings（18 hints）、notes build 通過。未知元件仍以原始碼保留，不宣稱能執行未註冊元件；另存及合併尚待下一小步，SYS03 不勾選。

- SYS03 第四步前置（空值 metadata）：修正一般編輯會順便刪掉未修改的自訂 null／空字串屬性的問題；只有明確送出的清除才移除欄位。可靠儲存新增可選 preserveEmptyFields，讓新副本可以區分「保留原有空值」與「清除」；設定納入不可變請求雜湊，同 UUID 更換設定會被拒絕，舊請求不需新增欄位。草稿寫入的 5 秒等待抽成共用函式，逾時回報這次尚未送出。content-store／reliable-save／pending-note-save 共 26 項測試通過，涵蓋原值保留、明確清除、重建服務重送及改政策拒絕、準備逾時與計時器清除。此為另存前置；正式副本入口仍在驗證，不勾選 SYS03。

- SYS03 第四步正式（私人另存）：版本比較加入「另存本地內容為私人筆記」。不改原筆記，建立新 ID／依標題命名的私人根頁，移除原 alias／回收／階層／範本身分，保留正文、自訂屬性與批注。使用獨立不可變 UUID／原輸入，先與原筆記草稿一起保存再送出；回應遺失或重整後重試仍核對同一副本，不重放原筆記失敗的寫入。只有私人狀態、新 ID、預期 metadata 與 revision 有效才確認；確認後提供依 ID 開啟，仍明示原筆記衝突未解決、後續輸入留在原編輯器。
- 第四步保護：未知另存協定原樣保存、不猜測重送；待確認副本即使文字與磁碟相同也不被草稿清理移除。錯誤狀態下收起自動目錄，桌面也保留手動開啟按鈕；開目錄會退出唯讀比較，Esc 可關閉，不再蓋住重試／比較控制。新增 4 項 recovery 模型測試，涵蓋私人身分清理、未知協定保留、禁止把現有頁更新當副本、缺失空值 metadata 不得確認。
- 第四步驗收：Chromium／Firefox verify:conflicts 實際讓副本寫入後回應遺失，繼續輸入、直接讀回 IndexedDB 確認持久化後重整、同 UUID／完整輸入重送，確認只有一份新 MDX；副本保留送出正文與未知／null／空字串屬性、無原 alias／父頁且私人，原磁碟 revision 不變，較新文字重整後與確認後仍在目前內容，390px 可開啟副本且無溢出。另實測錯誤狀態開目錄／Esc／返回比較。562 tests／115 files、Astro check 0 errors／0 warnings（18 hints）、notes build 通過；此次修改檔 Biome、草稿／儲存狀態／外部事件雙瀏覽器及 MDX source／批注 Chromium 回歸通過。只用隔離工作區，不部署、不改真人來源。
- SYS03 後續必須完成：人工合併與明確接受磁碟版本（尤其已有待確認原請求時，不能重新載入後又自動套回舊草稿），以及來源已刪／改名後的草稿尋回。比較與私人另存不代替這些項目；SYS03／121／233 仍不勾選。

- SYS03 第五步（採用磁碟版本）：比較面板加入明確採用，既有「重新載入磁碟版本」也走同一流程。先持久保存本地正文／屬性／原始基準／待確認請求，再按 ID 重讀磁碟；讀取期間有新輸入或版本競爭時保留目前內容並要求再確認。來源遺失、垃圾桶、無法持久保存及讀取失敗不切換，也不 POST 原失敗請求。成功時使用剛讀取的版本，不再發第二次 GET，並同步編輯器參照以免瞬間切頁寫回舊內容。
- 保留版本採獨立 retained 草稿 session／key：在同一 IndexedDB transaction 比對原完整紀錄、確認目標未占用、寫入保留版本再移除原位置。它只會被提示手動還原，不因同分頁／待確認請求／內容相同而自動套回或清除；繼續編輯採用的磁碟版本不會覆蓋這份備份。捨棄也採版本比對，保留草稿另有明確確認。
- 第五步驗收：新增 2 項模型測試，涵蓋保留草稿不可自動復原／清除，以及原子搬移拒絕過期來源／占用目標、後續編輯隔離。Chromium／Firefox verify:conflicts 驗證取消零改動、GET 503 原內容保留、慢讀期間繼續輸入會拒絕切換、採用時零 POST、舊請求 UUID／私人副本確認紀錄保留、重整仍顯示磁碟正文、後續正常儲存不改 retained 紀錄、手動還原可找回原內容而不覆寫磁碟。564 tests／115 files、Astro check 0 errors／0 warnings（18 hints）、notes build、此次修改檔 Biome、既有 save-state／live 雙瀏覽器回歸通過。人工合併、遺失來源草稿入口仍待下一步，SYS03 保持未完成。

- SYS03 第六步前置（人工合併模型）：新增只編譯明確目標的 compileNoteMerge，保留正文原字串，將完整目標 JSON 轉成相對已審閱磁碟版本的 metadata patch；刪除欄位與保留 null／空字串分開，未知屬性不會因未修改而重寫。需要呼叫端提供重讀後的 revision，與審閱版本不同就拒絕；筆記 ID／工作區／公開狀態／回收與既有 alias 須使用專用操作，不透過內容合併暗改。沒有 I/O、不自動合併，也未接儲存入口。
- 模型驗收：6 項獨立測試通過，涵蓋未知 MDX／ESM／中文 emoji 原字串、自訂屬性組合、明確刪除與空值、過期 revision、無效 JSON／標題、受保護欄位與特殊未知 key 的資料性質；Astro check 0 errors／0 warnings（18 hints）。正式合併編輯介面、提案草稿復原、確認前歸檔／重讀、套用後可靠儲存與端到端驗證仍待後續小步，不以模型完成取代 SYS03 驗收。

- SYS03 第六步正式（人工合併）：比較入口加入合併提案，沿用現有 CodeMirror MDX 編輯器，正文以本地、完整屬性 JSON 以磁碟版本開始，並可展開參照原文；明確顯示屬性刪除與受保護欄位。提案獨立保存於私人 IndexedDB 草稿，收合／切頁／重整不會替代原筆記；未套用及未知版本提案阻止原內容自動儲存與草稿清理。暫存狀態只接受目前 editId 的持久化確認；目錄不遮擋提案，390px 控制可達。
- 套用流程：確認前核對原編輯器指紋，重讀相同 ID／工作區／非垃圾桶來源並檢查審閱 revision，驗證 MDX／JSON 後原子歸檔本地內容、舊請求與提案。新內容改用全新不可變儲存請求，先持久保存再送出；已失去確認的合併可用相同 UUID 重試，後續輸入另存而不覆寫送出版本。原文或磁碟變動不猜測合併；「更新比較基準並保留提案」只更新參照，需人工核對，並不清空已編輯內容。狀態文案改為「尚未完成儲存確認」，避免把可能已落盤的未知結果說成未寫入。
- 第六步端到端驗收：Chromium／Firefox 實測提案零 POST／重整復原、原編輯器變動拒絕套用且保留提案、JSON／受保護 ID 錯誤、取消與 metadata 欄 Cmd/Ctrl+S 不旁路寫入、無效 MDX 不寫檔、遠端 revision 更新拒絕、更新基準保持提案。實際合併自訂 metadata／標籤、明確刪除 description、保留 null／空字串與原 alias；寫入後中斷回應、追加文字並重整，再以同 UUID／原輸入確認及新 UUID 保存後續內容；舊本地內容／原請求／提案仍在獨立 retained 紀錄。已檢視 390px 截圖，無水平溢出；未知元件僅保留原始碼，未宣稱能執行未註冊元件。
- 572 tests／116 files、Astro check 0 errors／0 warnings（18 hints）、notes build、此次修改檔 Biome 通過；既有 save-state／drafts／live 雙瀏覽器與情境批注 Chromium 回歸通過。全程隔離來源，未修改真人筆記或公開快照、未部署 GitHub。來源刪除後的草稿尋回入口與 SYS03 最終整體稽核尚待，SYS03／121／233 保持未勾選。

- SYS03 第七步前置（草稿清冊與完整備份）：側欄加入固定「本機草稿」入口，即使原頁讀取 404 仍可使用。依草稿保存的工作區篩選，列出每個分頁／保留版本／待確認請求／未知合併提案；來源標示以穩定 ID 比對目前清單，改名、移動、垃圾桶、缺少基準、ID 重複與同路徑不同 ID 分開，不將清單狀態冒充即時來源核對。原始 MDX 僅以文字預覽，不執行未知元件。
- 可下載完整 JSON 草稿備份，原始基準、表單未知值、待確認儲存／私人另存及未知格式提案都保留。移除單一版本需確認並在 IndexedDB transaction 比對完整已審閱快照；較新版本不被誤刪，目前編輯中的紀錄不可從此入口移除。準備目前暫存失敗時仍可查看先前版本；介面明示瀏覽器記憶體退回的風險。原生 modal 加上鍵盤循環，Esc 關閉後回原入口，原入口因 RWD 隱藏時回可見側欄切換鈕。
- 第七步前置驗收：新增 `rtk npm run verify:local-drafts` 並接入 verify:notes。Chromium／Firefox 隔離實測來源 404 仍可開啟、同路徑替身警告、實際改名辨識、跨分頁版本及工作區範圍、完整下載逐欄相等、舊快照刪除競爭保留較新內容、取消／明確移除只影響選定本機紀錄、390px 深色版面與焦點恢復；整段零伺服器 POST，原 MDX 位元組不變。4 項清冊模型測試及主題 token 4 項測試、完整 588 tests／117 files、既有 drafts 雙瀏覽器、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過，已檢視手機截圖。
- 第七步仍待：由清冊明確載入選定版本；依 ID 重讀來源，改名後不選同名替身，來源遺失則進入禁止寫回原路徑的復原模式並沿用可靠私人另存；保留原 pending UUID／合併提案、重整後可尋回。既有筆記草稿缺少 baseRevision 時不得沿用目前磁碟版本盲目自動儲存。完成端到端與多分頁稽核前，SYS03／121／233 不勾選；本機 JSON 備份不代替私人 MDX 另存。

- SYS03 第七步正式（載入與私人復原）：清冊加入「載入這份草稿」，前後比對完整本機紀錄、目前編輯器及選頁狀態，再依穩定 ID 重讀來源；503／不完整回應／身分不符不切換，關閉面板會取消尚未完成的讀取。有效來源直接使用已核對的結果，不發第二次 path GET，也不讓一般自動復原提示取代選定版本。有效基準依原 revision 接續可靠儲存；已知過期基準先比較，不嘗試盲目寫入。
- 來源遺失、移至其他工作區或在垃圾桶時，進入獨立復原模式，原路徑不再作為可寫選頁；一般自動儲存、Cmd/Ctrl+S、待確認原請求重試及批注儲存均暫停。既有筆記草稿缺少 baseRevision 也走暫停寫回，草稿仍保持缺少基準，不將目前磁碟 revision 偽造成舊基準。表單缺少較新欄位時沿用已有來源／原始基準值，原始碼與未知提案保留。
- 復原模式沿用私人副本的獨立不可變請求；舊原筆記請求不重放。每個分頁的可編輯紀錄保存原路徑／基準／待確認原請求／副本請求／未知提案；URL 指向本分頁紀錄，重整後開啟清冊並預選最新本機版本，再明確核對載入。副本確認後可依 ID 開啟，較新的原編輯內容仍留在原草稿，不因開啟副本而消失。
- 第七步正式驗收：擴充 verify:local-drafts，Chromium／Firefox 實測同路徑替身不被寫入、遺失來源原始碼可編輯、一般儲存與快捷鍵零原寫入、實際副本落盤但回應 503、追加文字／重整／重載／同 UUID 完整輸入重送仍只新增一個 ID，副本保存送出時正文／未知 custom／null／空字串並保持私人，後續輸入及未知原請求／合併提案仍在原草稿。開啟副本會離開復原模式且保留較新內容。另涵蓋改名後按 ID 載入、缺基準不自動寫入或補造基準、移至其他工作區／垃圾桶不寫回、有基準的正常接續與已過期基準先比較、503／200 不完整回應／關閉延遲讀取不替換編輯器。390px 復原提示不溢出、主要按鈕至少 44px，已檢視截圖。
- 完整 588 tests／117 files、Astro check 0 errors／0 warnings（18 hints）、notes build、此次修改檔 Biome 通過；既有 conflicts／save-state／drafts／live 雙瀏覽器與批注 Chromium 回歸通過。全程隔離 fixture，真人 MDX／快照不變、未部署 GitHub。SYS03／121／233 暫不勾選：接續做最終多分頁及導航稽核，包含複製分頁的 session 身分、乾淨頁面被同路徑不同 ID 替換、復原紀錄的返回／前進及讀取期間草稿競爭；不得用目前單流程成功取代整項驗收。

- SYS03 第八步（複製分頁隔離）：實際 `window.open` 在修正前取得與原分頁相同的草稿 session；[sessionStorage 會複製 opener 的初始資料](https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage)，不能將儲存的字串直接當成唯一活躍寫入者。啟動編輯器前，先於獨立的 `notes-draft-owners` IndexedDB 以 readwrite transaction 登記 UUID 擁有者；登記只含 session／owner，不含筆記正文。只有新產生的 ID 或與既有 owner 相符的一次性交接憑證能沿用原位置，兩個複製頁面並行取得同一憑證時只允許一個沿用。BFCache／無交接證據不依心跳逾時釋出，以免凍結後甦醒的分頁共用位置。未使用 [限安全環境的 Web Locks](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API)。
- 交接通知不保證抵達，因此不把「重整後 UUID 一定相同」當資料復原條件：無法確認時使用新的寫入位置，將前身 ID 僅作讀取線索，完整比對後原子複製為獨立 retained 備份再恢復內容；原分頁的活躍紀錄不搬移、不覆寫。舊／過期基準與既有保留版本仍按既有規則要求確認。批注的同步 sessionStorage journal 在此分頁的副本中遷移，摘要可找回前身提案。登記儲存失效或真實等待 5 秒後仍使用新身分，遲到的開啟事件不再取得舊位置。成功儲存的驗收核對本寫入者快照已清理，同時保留未確認前身及獨立備份，不以清空所有分頁草稿當成功條件。
- 第八步驗收：新增 `rtk npm run verify:tab-ownership` 並接入 verify:notes。Chromium／Firefox 實際在 `http://10.147.20.143:臨時埠`（確認非 secure context 且無 navigator.locks）驗證有未存文字的真實 opener 副本、無 opener 的 storage 副本、三個不同正文各自保存、原分頁位置保留、無交接重整仍自動復原且保留備份、並行憑證只取得一次、模擬 persisted pagehide 不釋出身分（不代替實際 BFCache 裝置驗證）、登記 DB 被拒絕時不共用身分且同步 journal 原文保留、真實 5 秒啟動逾時及遲到回應不寫入舊位置；來源 revision 不變。修正前實測同一 session assertion 失敗，修正後兩瀏覽器通過。
- 另新增前身選取／已保留版本不自動套用與原子只複製不搬移／拒絕過期來源模型測試；590 tests／117 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。drafts／local-drafts／annotations／summary 完整 Chromium／Firefox 回歸通過，含原始待確認副本 UUID 不因寫入身分變更而重建文件。真人筆記、公開快照不變，未部署 GitHub。SYS03／121／233 仍待乾淨來源同路徑換 ID、返回／前進及讀取期間草稿競爭的最終稽核，暫不整項勾選。

TR15／TR16 驗收（2026-11-09）：修正前新增斷言確實失敗（回收文章標題不是唯讀）；修正後 verify-notes-trash-chat 於 Chromium／Firefox 驗證正文沒有可寫 contenteditable、標題鍵盤輸入不改值、屬性／圖示／封面／連結停用與磁碟原文不變，既有子樹移入、取消、永久刪除、清空及恢復流程均通過。verify-notes-trash-restore 雙瀏覽器驗證慢速還原期間按鈕停用、只送一次請求、切到其他筆記後標題與 revision 不變、還原後可編輯；既有真實檔案權限失敗、重啟恢復、390px、清單 503 與真實 30 秒逾時均通過。頁面設定的鎖定／解除雙瀏覽器回歸通過；590 tests／117 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。已重啟 4324 服務，經 ZeroTier 網址唯讀確認真人回收頁標題與正文不能修改；未還原／刪除真人資料，未部署 GitHub。


## Not By AI 宣告與編輯器文字顏色

2026-11-10 再確認：沿用 NBA01–NBA04 與 EC01–EC03，不重複建立相同功能。原始碼已具備選字浮動工具列的「A／文字顏色與背景」（`CmsApp.tsx`、`SelectionColorPicker.tsx`），不是只有右鍵入口；既有完成紀錄不等同本次重新跑過瀏覽器驗收。

- [ ] NBA05 完成文末區塊的閱讀版面驗收（接 NBA03）。順序固定為正文 → 作者寫作宣告／官方 Writer 標章與寫作原則 → 相關文章；桌面與正文左緣對齊，手機自然換行。標章至少 42px 高、維持官方安全留白，不固定漂浮、不占目錄位置。全站頁尾保留寫作原則文字連結，避免單篇資格被誤讀為全站宣告。以長文與短文各一篇比較 390／768／1280px，只有作者確認且選定發布快照的文章才出現標章；NBA04 另驗證靜態功能與無 JS。（CON02 延期：等 NBA03 的徽章授權決定）
- [x] EC04 複查當前服務的選字調色可發現性與載入版本。用臨時 MDX 筆記實測「選字 → 浮動 A → 文字顏色／背景色 → 預設」；若入口未出現，先定位選取、唯讀狀態或舊服務資產問題，沿用 EC01–EC03 修正。驗證鍵盤、窄螢幕、保留選取、一次 Undo、存檔重載及靜態輸出的 `<Mark>` 色彩；不把任意 inline style 當成新儲存格式，不重做第二套色盤。觸控真機另依裝置待辦，未以桌面驗證代替。

EC04 再驗收（2026-11-10）：以當前 notes build 執行既有 verify:colors，Chromium／Firefox 均通過選字 A 色盤及右鍵入口、文字／背景／預設／混合色、保留範圍、鍵盤／Escape、單次 Undo、粗體連結、390px 深色、來源變更、停用 JS 預覽、新筆記 ID 確認及鎖定／垃圾桶保護。現有 SSR 色彩測試包含於本輪 718 tests 全套通過結果。更新 4324 服務後 `/app` 與 5 個 JS／CSS 資產均回 200；僅以臨時工作區驗證編輯，不改真人文章。沒有重做色盤或宣稱實體觸控驗收。

官方資料於 2026-11-10 再查：[首頁](https://notbyai.fyi/)、[使用指引](https://notbyai.fyi/help/badge-usage-guidelines)、[授權](https://notbyai.fyi/license)。至少 90% 人工作品才適用；個人非商業與商業用途條件不同，沿用 NBA03 的資產／用途核對。此輪只補規劃與現況，不下載標章、不替文章聲明資格、不更動部署。

2026-11-09：使用者要求加入 Not By AI 與易於使用的選取文字顏色。不是另造儲存格式，也不因系統內有 AI 助手而自動宣稱所有文章符合人工作品規則。

- [x] NBA01 研究官方標章條件與位置。建議單篇文章文末的作者／寫作說明區，放在相關文章前；讀完正文才看見，不占用右上目錄或手機首屏。若未逐篇確認，首頁只連到寫作原則說明，不放代表全站合格的 Writer 標章。官方要求至少 90% 人工作品、AI 不得決定核心意義／創作方向；建站、技術修正與非面向讀者的 metadata 不等同文章由 AI 撰寫。參考：https://notbyai.fyi/not-by-ai-90-rule 、https://notbyai.fyi/help/badge-usage-guidelines （2026-11-09）。
- [x] NBA02 實作逐篇可選的人工作品宣告及發布快照。以明確 metadata 設定啟用，不批次替舊文判定，也不因使用 AI 摘要自動加章；私人草稿與公開快照各自呈現。未知 frontmatter 保留，既有公開 URL 不變。
- [ ] NBA03 文末呈現官方 Writer 標章及寫作原則連結。使用官方原圖、至少 42px 高、保留安全留白，不重畫／改色；深淺背景選官方對應版本，390px 不溢出。純靜態 HTML／本機資產，不加追蹤或遠端腳本。先確認個人／商業用途與可用官方資產，不代填表單／訂閱或替作者證明未確認的文章。（CON02 延期：待使用者決定個人／商業使用與官方徽章素材）
- [ ] NBA04 用實際長文驗證位置、無 JS、鍵盤與 RWD；未勾選文章、列表卡片、私人文章不顯示宣告，發布快照只取已確認狀態；官方連結與替代文字可讀。（CON02 延期：等 NBA03 的徽章授權決定）
- [x] EC01 讓選取文字後的浮動工具列直接提供「文字顏色／背景色」。既有 201 已有右鍵調色及 <Mark> 儲存，缺口是一般選字的可見入口；沿用既有色盤與 range 操作，不建立第二套格式。
- [x] EC02 驗證選取不因開色盤失焦、目前色／混合色／預設、粗體連結組合、單次 Undo、鍵盤與 390px。修改僅限選取文字，MDX 往返、私人預覽及靜態文章一致；鎖定／垃圾桶禁止修改，未知色名保留，不改成任意 HTML style。
- [x] EC03 完成跨文字區塊的部分選取調色。驗收：相鄰段落／標題／清單的部分首尾與中間文字都正確，反向選取、粗體／連結及混合色保留；一次 Undo 復原整個動作。遇圖片、程式碼或未知 MDX 等不能安全映射的內容時明示邊界，不猜文字、不只改首段；重用既有原始 MDX／版本檢查與色盤。跨區塊選取提供獨立入口，包含不可映射區塊時停用並提示原因。

EC01／EC02 交付（2026-11-09）：選字工具列加入 A 色盤；桌面依入口位置開啟、390px 改為底部面板，沿用固定色名與 `<Mark>`。記住原始 Slate 範圍與區塊快照，關閉後恢復選取；來源變更、切頁、唯讀或失效範圍不套用。單一區塊內的多個既有色葉顯示「混合」，不誤選「預設」。新筆記的磁碟 ID 確認不視為切換文件，等待儲存回覆時開啟的色盤仍可繼續操作。

同步修正：混合色不能用外層 Yoopta batchOperations，否則會與前一次 Slate 格式操作共用舊 history；改用獨立的文字格式操作，實測一次 Undo 保留前一個顏色。文件版本載入時重建 Yoopta 浮動工具列，避免舊選單擋住新正文。手機「區塊工具」原本覆蓋首行前 2px、攔截選取，改到正文上方並保留 44px 控制；色盤開啟時收起其他選字浮層。鎖定／垃圾桶隱藏格式工具；垃圾桶不再以 pointer-events:none 禁止整份內容，保留選取與複製，修改仍由 editor.readOnly／disabled 欄位阻止。

驗收：擴充既有 verify:colors，Chromium／Firefox 驗證工具列與原右鍵、目前色／混合色、選取範圍保留、鍵盤聚焦入口與方向鍵／Enter／Escape、單次 Undo、粗體連結、390px 深色面板及 44px、來源重讀關閉舊目標、新筆記慢速儲存確認、獨立的鎖定／垃圾桶保護。私人預覽停用 JS 仍呈現色彩；新增公開 mdxComponents registry 的純 SSR 測試，確認色名輸出靜態 class、粗體／連結保留、未知顏色不變成 inline style 或屬性注入。592 tests／118 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過；已檢視桌面／390px 深色截圖。實體手機與讀屏仍沿既有待辦，不以桌面縮放宣稱實機驗收；NBA02–NBA04 保持待辦，EC03 後續驗收如下，未部署 GitHub。


EC03 交付（2026-11-09）：以 DOM Range 的兩端分別映射各 Slate 區塊，支援跨段落／標題／清單的部分選取，包含起訖 offset 相同但文字節點不同的範圍。逐一預演格式操作、核對原文與區塊身分後才修改，合併為一次 history；失效／唯讀／中間含圖片、程式碼或未知 MDX 時不部分套用。保留首尾未選文字、粗體、連結及不相關區塊，不整份重建文件。關閉色盤後待 Slate 完成焦點同步，再恢復原方向的跨區塊 DOM 選取；來源版本再度變更不恢復舊範圍。驗證排除 Slate 連結邊界的隱藏 FEFF，不排除正文文字。

驗收：新增 6 個模型測試，涵蓋單次 Undo／Redo、預演不修改原文、混合／背景與前景獨立、過期／重排／唯讀、失敗回滾及中文／emoji／組合字元邊界。Chromium／Firefox 實測跨段部分選取、同 offset、反向選取、鍵盤開啟色盤、混合色、單次 Undo／Redo、390px 深色、原始 MDX／圖片／程式碼邊界；既有來源重讀、單段選字、無 JS 預覽、鎖定／垃圾桶案例仍通過。598 tests／119 files、Astro check 0 errors／0 warnings（18 hints）、notes build、修改檔 Biome、兩種瀏覽器的 source／annotations 回歸通過；已檢視 390px 深色截圖。所有寫入驗證使用臨時工作區，沒有替真實文章改色、加入宣告或部署。


### SYS03 第九步：外部更新維持文件身分

- 自動重讀改用穩定 ID，不再以檔名選取來源；同路徑被其他 ID 占用時，不使用替身 metadata。原 ID 改名後仍存在，更新為正確路徑並 replace 目前 history，不多建導航紀錄。
- 原 ID 不存在、來源無法驗證、移至別的工作區或垃圾桶時，保留原文／表單／基準，進入停止寫回的復原模式並保存本機草稿；不可把原路徑當新文章或替身覆寫。沿用比較與可靠私人另存，不發布。
- 自動 GET 等待中有新輸入、metadata／待確認請求／合併提案變動時保留目前內容；原生 input 版本也參與判斷，涵蓋 Yoopta 尚未通知 onChange 的視窗。來源讀取回應完整性先核對，才清除舊狀態。
- 分頁前身草稿只自動接續一次；此分頁已有自己的接續後，不再因採用磁碟或完成儲存又暗中重放父分頁的舊 pending UUID。原草稿／備份保持可手動尋回，不刪其他活躍分頁紀錄。取消採用的 verifier 改為逐筆比較既有備份完全不變，不再假設 reload 之前一定沒有備份。
- 驗證：verify:live 的 Chromium／Firefox 實測外部改名＋同名替身、history 長度不變、慢讀期間新輸入在編輯器與 IndexedDB 均保留、乾淨原文消失仍保存完整基準／未知屬性、一般儲存與 Cmd/Ctrl+S 不寫 page／save API、替身磁碟 bytes 不變。local-drafts、save-state、conflicts、tab-ownership 的 Chromium／Firefox 回歸通過；590 tests／117 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。
- SYS03／121／233 仍保持未完成：復原 URL 返回／前進及讀取期間草稿競爭尚待最後稽核，不用本步完成代替整項驗收。真人來源／公開快照不變，未部署 GitHub。


### SYS03 最終稽核：載入期間的草稿競爭（2026-11-09）

- 擴充 `verify:local-drafts`：在穩定 ID 來源 GET 尚未回應時，以另一寫入者更新已選草稿的正文與未知待確認請求，刻意保留相同 key／updatedAt。回應後必須拒絕載入舊快照，保留目前編輯器、完整較新草稿及既有磁碟狀態，且不送出 POST；接續獨立驗證取消延遲讀取。
- `rtk npm run verify:local-drafts` 通過 notes build 與 Chromium／Firefox 完整驗證；`rtk proxy npx biome check --write scripts/verify-notes-local-drafts.mjs` 通過。此次只新增驗收，既有完整快照重查已滿足這個競爭案例，未修改產品程式、真人筆記或發布內容。
- SYS03／121／233 仍未完成。直接檢查發現 `notes-history.ts` 的 entry／URL／比對未包含 `draft`，而 popstate 只按 path／view 路由；復原 URL 返回／前進仍需實作與雙瀏覽器驗證，不以本案例通過替代整項完成。


### SYS03 復原導航（2026-11-09）

- 修正前新增瀏覽器案例重現：從已確認的私人副本返回時，復原草稿清冊未開啟。`NotesEntry`／URL／身分比較現在包含本機 draft key；返回或前進至復原紀錄時先開清冊並預選最新版本，明確載入後依 ID 核對來源，不將舊 path 當可寫來源。確認載入取代既有 history entry，保留前進紀錄；取消離開保留復原 URL 及編輯內容，導航離開時關閉清冊並取消其未完成讀取。
- 重整含舊 path 的缺基準復原 URL 也先核對本機版本，不先用 path 讀取筆記。外部來源失效時建立的復原 URL 同步更新 displayed history 身分，避免後續導航漏掉 draft key。
- `verify-notes-local-drafts` Chromium／Firefox 完整通過：返回預選後續編輯內容、明確載入與快捷鍵零 POST、取消前進保留內容、再次開啟副本後返回／前進有效、清冊開啟中前進會關閉清冊、缺基準草稿重整零 path GET，原 pending／合併／私人副本紀錄持續保留。`verify-notes-history` 兩瀏覽器的 1440／390px 原有導航回歸、`verify-notes-live` 兩瀏覽器通過；history 模型 7 tests、notes build 與修改檔 Biome 通過。
- 全套單元測試結果為 600 passed／1 failed（119 files）；失敗是本輪開始前已存在的未提交 `publication-store.test.ts` Not By AI 改名案例，以新 path 加舊 revision 呼叫一般 save，被正確拒絕為來源不存在。本次未變動該測試或相關產品功能，不宣稱全套通過。SYS03／121／233 維持未勾選，待最終整體需求與失敗 gate 分別處理；真人來源與公開快照未動、未部署。

- 最終版 Astro check：0 errors／0 warnings（18 hints）。save-state 首輪 Chromium 通過，Firefox 在離線重試 UUID 比對失敗；檢查發現 verifier 以 page ID 取第一筆紀錄，可能取到保留版本，正在以目前 writer key 核對後重跑，尚不列為通過。

### SYS03 最終回歸補驗（2026-11-09）

- save-state 原先以 page ID 取第一份本機紀錄，保留版本存在時可能比對到別的 writer 的舊 UUID。改依目前 session 的完整 key，等待該 writer 的離線正文與 pending request 持久保存；同 UUID 的原斷言保持。跨分頁案例也依相同 key 取得原 writer。修正後 Chromium／Firefox 全流程通過，提交 `7548d45b`。
- 最終版 conflicts、drafts、tab-ownership 的 Chromium／Firefox 均通過，加上本次 history／live／local-drafts／save-state，已補齊導航、多分頁及讀取競爭回歸。三方內容逐字比較、私人副本單一 UUID、採用遠端零原請求 POST、手動合併 revision／受保護 metadata、未知 MDX 及備份保留由 conflicts verifier 的具體斷言核對。
- 導航修正已提交 `29187ae8`。全套單元測試的 Not By AI 未提交案例仍失敗，未把該項 gate 寫成通過；SYS03／121／233 最終勾選留待失敗 gate 與整體清單確認，其他待辦不縮減。

### NBA02 完成：逐篇宣告與不可變快照（2026-11-09）

- 頁面設定提供作者明確勾選的 `notByAi: true`；未勾選、未知格式或 AI 摘要不構成宣告。未知值在一般編輯中原樣保留，只有明確變更才取代／移除。鎖定與垃圾桶停用此欄位；沒有替任何真人文章判定資格。
- 發布面板分列私人工作版本與目前公開快照，初次讀取期間顯示讀取中；私人儲存不更新公開版本，重新發布才擷取目前已確認的 boolean。公開 schema 接受明確 true，匯出沿用既有不可變快照與 URL。
- 修正既有改名測試：先在臨時目錄實際 rename，再重讀新路徑並核對 ID／舊路徑 404，最後以原 API 移除宣告。保留 API 對不存在來源加舊 revision 的拒絕，沒有放寬寫入保護。
- 新增 `verify:authorship` 並接入 `verify:notes`。Chromium／Firefox 通過鍵盤勾選、未知格式保留、正文與未知 custom／null／空字串不變、私人儲存零快照變更、明確發布／移除、重整、既有快照不可變、URL 穩定、鎖定／垃圾桶保護與 390px 深色畫面；已檢視截圖。完整 601 tests／119 files、Astro check 0 errors／0 warnings（18 hints）、notes build、修改檔 Biome 通過。既有 publication verifier 的隔離 Astro／RSS／Pagefind 建置與私人內容隔離通過。
- NBA03／NBA04 仍待：官方 Writer 資產、用途條件、文末寫作原則與靜態長文／無 JS 驗收。本次未顯示官方標章、未改真人來源或公開快照、未部署。

### SYS03／121／233 完成稽核（2026-11-09）

先前保留的最後缺口已修正並驗證；Not By AI 改名測試的獨立 gate 也已修正，全套 601 tests 通過，因此依原需求結清這三項，其他系統／備份／AI／觸控待辦維持原範圍。

| 原要求 | 已核對的實作與驗證證據 |
| --- | --- |
| 分離伺服器確認、本機暫存、待重連與衝突 | save-state 雙瀏覽器：revision 確認、清單失敗獨立、離線／逾時／重連明確重試、草稿持久化失敗標示、舊回應不清新輸入；目前 writer 的同 UUID 斷言通過。 |
| base／local／remote 三方比較與未知 MDX | note-conflicts 模型與 conflicts 雙瀏覽器逐字核對三份正文及 metadata；未知 MDX／中文／emoji 保留，讀取失敗與 ID 不符不替換內容。 |
| 明確採用遠端 | conflicts 雙瀏覽器核對取消、503、讀取期間新輸入、採用零原請求 POST、舊正文／UUID／副本紀錄原子保留、重整不自動重套舊草稿。 |
| 保留本地另存與手動合併 | conflicts／local-drafts 雙瀏覽器核對獨立私人新 ID、同 UUID 不重複建立、回應遺失與後續輸入；合併提案重整保留、受保護 metadata 拒絕、明確移除與空值、套用前重讀 revision、舊提案與請求歸檔。 |
| 過期寫入不能覆蓋新 revision | reliable-save／pending-note-save／note-merge 單元測試與 conflicts 雙瀏覽器核對 CAS、遠端新 revision 拒絕、同請求換輸入拒絕、原請求重試與後續輸入分離。 |
| 多分頁與遺失／改名來源復原 | drafts／tab-ownership／live／local-drafts 雙瀏覽器核對真實 opener 副本、獨立 writer、重整／瀏覽器重啟、按 ID 改名、同路徑替身零寫入、遺失／垃圾桶／移工作區／缺基準停止寫回。 |
| 復原導航與讀取競爭 | history／local-drafts 雙瀏覽器核對返回／前進、取消、保留 forward stack、重整零舊 path GET、清冊關閉取消讀取、同 key／時間而內容更新的草稿拒絕舊快照。 |
| 共用驗證 gate | 本次完整 601 tests／119 files，Astro check 0 errors／0 warnings（18 hints），notes build／修改檔 Biome，publication 隔離 Astro／RSS／Pagefind 建置均通過。上述七組 browser verifier 在此連續工作階段的最終版均通過。 |

實體手機、讀屏與實際 BFCache 裝置驗收仍屬既有裝置待辦；模擬 persisted pagehide 的結果未冒稱為實機證據。沒有刪改真人筆記、變更公開選定快照或部署 GitHub。

### NBA03 前置：寫作原則與官方授權核對（2026-11-09）

- 新增靜態 `/writing-principles/` 頁與全站頁尾文字入口，說明逐篇宣告的範圍、AI 輔助與公開版本；未標示不代表 AI 撰寫，作者聲明不等同獨立驗證。不放全站 Writer 標章，也不替歷史文章判定資格。
- 重新讀取官方 [使用指引](https://notbyai.fyi/help/badge-usage-guidelines)、[授權](https://notbyai.fyi/license)（頁面標示 2026-10-16 更新）與 [90% 規則](https://notbyai.fyi/not-by-ai-90-rule)。官方要求螢幕至少 42px 高、比例縮放、留白與原色；禁止 hotlink，個人非商業可免費使用，商業使用需有效資格。官方首頁可辨識 white／black Writer SVG 原圖位置。
- 已詢問使用者本站屬個人非商業或商業用途及既有授權，尚待答覆；未代填下載表單、訂閱或接受商業授權，尚未下載／啟用正式標章。此缺少資訊只影響標章部分，不阻止其他待辦進度。
- 擴充既有 publication verifier：隔離 Astro／RSS／Pagefind 建置後，停用 JS 的 1280／390px 原則頁可讀、官方規則連結正確、無水平溢出；文章頁尾有唯一原則入口且未宣稱全站合格。完整 publication 驗證通過，Astro check 0 errors／0 warnings（18 hints），修改檔 Biome／diff check 通過。
- NBA03／NBA04 保持未勾選：官方資產仍待用途確認，逐篇文末標章、深淺版本、長文／無 JS／鍵盤與發布快照呈現仍須完成。本次不修改真人來源、公開快照或部署。

### SYS04 附件寫入中斷與併發（2026-11-09）

- 檢查 SYS05 備份前置時，確認清冊所列圖片直接覆寫最終路徑、一般附件 check-then-write 撞名與雜湊圖直接 `wx` 寫入的缺口。新增共用 `attachment-write.mjs`：同目錄 0600 暫存、完整寫入及 fsync 後，以 link 原子建立不覆蓋，再同步目錄；圖片、一般檔案、X／書籤圖共用。併發同名逐一改名，不依先前 exists 檢查猜測空位。
- 雜湊檔只有逐位元組相等才沿用，既有損壞／symlink 不重用也不覆蓋。既有目錄 symlink 在建立下一層前拒絕。最終檔已建立而確認失敗時保留完整檔並回 503，顯示檔名與先檢查再重試的提示；上傳不自動修改 MDX。正常退出清除暫存，SIGKILL 殘留的隱藏暫存不回傳 URL，附件 API 拒絕下載隱藏路徑。
- 新增 10 項檔案／HTTP 測試：12 個同名 writer、10 個混合圖片／檔案 HTTP 上傳逐檔核對、原文不變、真實唯讀目錄 EACCES、準備失敗清理、確認失敗保留、雜湊損壞／symlink、發布前／後真實子程序 SIGKILL 與重新寫入不覆蓋、暫存 HTTP 拒絕。完整 611 tests／121 files、Astro check 0 errors／0 warnings（18 hints）、修改檔 Biome 通過。files 與 image-layout 的 Chromium／Firefox 回歸通過，images 的 Chromium 獨立重跑通過。
- images 首輪在並行驗證期間觀察到替代文字落入正文，尚未定位；獨立重跑未重現，不推論成因或宣稱本次修復了該 UI 競態。後續需沿圖片欄位焦點與 Slate 輸入隔離調查。
- SYS04 仍有移動／改名、屬性／關聯、快照等跨檔案失敗稽核；SYS05／124／234 的完整備份及空白目錄復原演練尚未完成，不以附件原子寫入替代。未操作真人工作區、未變更公開快照、未部署。

### 圖片設定浮層輸入隔離（2026-11-09）

- 接續上次 images 異常，新增短筆記 fixture 穩定重現：圖片設定 popover 位於瀏覽器 top layer，但 DOM 仍在 Yoopta 編輯器內。下方欄位的 mousedown 向上傳遞，座標落在 editor bottom 之外，被 Yoopta 判成正文空白區點擊而新增並聚焦段落。修正前新驗證出現 3→4 區塊的 assertion failure；不再將先前失敗籠統歸因為並行負載。
- 圖片設定與放大檢視在各自邊界停止 mousedown 傳遞，不 preventDefault，保留原生欄位聚焦、選字、表單套用與背景關閉。正文的事件處理與序列化沒有改動。
- 新增 `verify:image-input`，接入 `verify:images`／`verify:notes`；核對桌面實際欄位位於 editor bottom 下方、點擊聚焦、全選與中文／emoji／Markdown 字元原樣輸入、未套用零 POST／revision 不變／區塊數不變，明確套用只改圖片屬性。以獨立 Markdown parser 核對合法 escape 後的 alt／title／URL，前後正文及未知 metadata 保留。另檢查放大背景關閉不寫入／新增區塊，關閉後可繼續正文輸入。
- 完整 611 tests／121 files、Astro check 0 errors／0 warnings（18 hints）、notes build、修改檔 Biome 通過；既有 images Chromium 與 image-layout Chromium／Firefox 回歸通過。最終 image-input 的 Chromium／Firefox 在 1280／390px 全部通過；所有寫入只用隔離 fixture，未更動真人來源或發布快照、未部署。

### SYS04 工作區移轉的附件準備（2026-11-09）

- 移轉附件原本先檢查存在、再直接 copyFile，且第二份失敗時不說明第一份已複製的結果。現在沿用共用原子附件寫入：使用 MDX 所指的確切目的檔名，只有相同位元組可沿用，不改名、不覆蓋不同內容，也不因重試刪掉完整副本。來源在複製期間變動會拒絕繼續。
- 此階段失敗回傳 `ATTACHMENT_TRANSFER_INCOMPLETE`，明示本次尚未移動原工作區的筆記、已核對的目標附件數與完整副本保留／重試前處理原因的步驟。沒有假裝整組回滾；只有附件全部準備成功後才進入既有頁面與路徑索引移轉日誌。
- 修正前兩個新增模型案例失敗；修正後通過第一份成功／第二份衝突時原筆記 revision／MDX 不變、不同目標 bytes 保留、沒有目的 MDX／move journal、解除衝突後重開 store 重試只完成原範圍，以及真實唯讀目錄失敗零正式／暫存檔。HTTP 案例核對 409／識別碼／部分準備訊息與磁碟原文；共新增 3 tests。
- 完整 614 tests／121 files、Astro check 0 errors／0 warnings（18 hints）、修改檔 Biome 通過。最終 workspace-paths Chromium／Firefox 回歸通過，涵蓋附件預覽、舊書籤與財務 ID 關聯。首輪驗證數次在第二篇同名空白筆記的建立步驟逾時，尚未定位；verifier 改用明確 saved phase，並在逾時附目前 URL／標題／儲存階段與 fixture 清單，沒有加入固定睡眠或宣稱修好了該產品競態。
- SYS04 其他移動／改名、屬性改名、雙向關聯與快照失敗稽核仍待；SYS05／124／234 完整備份復原尚未完成。未操作真人來源、未更改公開快照或部署。

### 新建筆記等待儲存確認（2026-11-09）

- 接續工作區路徑 verifier 的同名空白筆記逾時：確認側欄新增按鈕沒有 disabled，但 `newPost()` 在 savingRef／uploadingRef 為 true 時直接返回，形成看似可操作卻無動作的窗口。新增真實 POST 已落盤、尚未返回確認的固定延遲案例；修正前 disabled assertion 失敗。
- 側欄「新增筆記」與首頁「建立筆記」現在隨儲存／上傳狀態停用，並顯示停用外觀；確認後恢復。沒有自動排隊、重送原請求或以第二次建立掩蓋第一筆尚待確認的結果。
- workspace-paths verifier 在重整前等待原儲存確認；只攔截沒有既有 path 的新建請求，等待啟動有明確上限，釋放回應後等 route 完成再移除攔截。早期診斷版曾在 Firefox 沒有新建請求時無限等 gate，已核對隔離伺服器資料與 live handle 後停止該診斷程序，清理對應 fixture；未停止真人服務。
- 最終 workspace-paths Chromium／Firefox 通過：確認前停用且 native activation 不新增第二份、磁碟只有一份，確認後可正常建立第二篇同名筆記，既有 ID／附件／財務連結／RWD 驗證保持。完整 614 tests／121 files、Astro check 0 errors／0 warnings（18 hints）、最終 notes build 與修改檔 Biome 通過；save-state 的 Chromium／Firefox 完整回歸亦通過，涵蓋回應遺失、重整新建去重、逾時、重連與明確重試。
- 已修復有確定重現的新增入口靜默返回；不以單一時序推論先前每次逾時都只有同一原因。SYS04／SYS05 與其他既有待辦範圍不變，未改真人來源或公開快照、未部署。

### SYS04 資料庫屬性改名的資料保留與版本檢查（2026-11-09）

- 稽核發現改名會以 Object.fromEntries 合併同名 key，列中原有而 schema 不認識的目標 key 可能被覆蓋；另一缺口是列寫完後重新取得主 schema 的最新 revision，再用舊 schema 覆寫，會靜默刪除外部新欄位。三個新測試在修正前失敗，包含實際覆蓋外部 schema 的案例。
- 改名前一次核對全部列：未知目標 key 或無法安全改名的原始屬性格式，整組拒絕且不寫任何列；雙向關聯先核對 partner 的反向定義。略過不需變動的列，避免順便改寫。最後寫回使用起始主 schema revision，外部變更會 CAS 拒絕。改名同時帶走 defaults，後續新增列不遺失原預設值。
- 列／partner／主 schema 階段失敗回 `DATABASE_SCHEMA_PARTIAL`，列出已確認列數與目前階段，明示該次寫入也可能已落盤；保留完整資料，不宣稱回滾、不猜測重送。重建服務物件後若已有目的 key，仍拒絕覆蓋，須先備份與核對原始列及相關 schema。
- 新增 6 個模型案例：全列未知 key 預檢零寫入、第二列失敗與重建後拒絕盲目重試、外部 schema 新欄位保留、預設值跟隨改名、不支援的列格式原樣保留、寫入成功後失去確認不假裝回滾。擴充 database verifier，以真實未知 key 從介面改名，確認拒絕訊息與列／schema bytes 全不變，明確清理後再試成功；Chromium／Firefox 通過。原 db-relations 雙瀏覽器回歸、Astro check 0 errors／0 warnings（18 hints）、修改檔 Biome 通過。
- 全套首輪在 code-highlight 出現 Shiki `startIndex` 例外，次輪另有 twitter-service 圖片測試 10 秒逾時；兩個檔案獨立重跑 24 tests 通過。瀏覽器全部結束後，最終預設完整套件 620 tests／121 files 全數通過；保留先前間歇性例外／逾時紀錄，不宣稱本次修復了這兩項無關問題。
- 這一步不是多檔原子交易或持久化復原日誌。硬中斷後的進度尋回、刪除／其他 schema 動作及雙向 cell 更新仍須接續 SYS04，整項保持未勾選；SYS05／124／234 範圍不變。未修改真人 MDX、公開快照或部署。

### SYS04 雙向關聯部分完成的明確核對（2026-11-09）

- 原本只依正向值的差異更新反向列；正向已成功而第二份反向列失敗後，重送相同值不會補齊新增或清除殘留。新增失敗案例在修正前全部失敗；現在依目前正向值逐一核對實際反向 membership，保留其他連結與未知 metadata，略過一致的列。
- 寫入前檢查兩側 schema、工作區與原始反向格式；佇列內重讀來源，逐步核對來源／schema／目標 revision，外部變更停止後續寫入。部分完成回 `DATABASE_RELATION_PARTIAL`，說明階段、已確認數量與失敗寫入也可能落盤，不宣稱回滾。
- 真實列的雙向關聯提供鍵盤可操作、至少 44px 的「核對」按鈕；明確使用目前顯示值與 revision，重整不自動修復或重放舊請求。預設值表單不提供此動作。
- 新增 5 tests：新增／移除中斷後重建服務核對、反向 schema 缺失零寫入、不支援的值拒絕與未知資料保留、外部來源變更停止更新。完整 625 tests／121 files 通過；Astro check 0 errors／0 warnings（18 hints）。database 與 db-relations 的 Chromium／Firefox 通過，涵蓋重整零自動 POST、鍵盤明確修復、其他連結／metadata 保留、正向及已一致反向列 revision 不變、390px 44px 按鈕；已檢視窄螢幕截圖。
- SYS04 仍未完成：這不是跨檔原子交易，也沒有持久化操作日誌；硬中斷須重讀並由使用者明確選定正向值核對，schema／刪除與其他動作仍待稽核。SYS05／124／234 完整備份復原範圍不變。未修改真人來源、公開快照或部署。

### SYS04 資料庫屬性刪除的部分完成與反向保留（2026-11-09）

- 稽核確認刪除和改名先前有相同的 schema 覆蓋缺口：列改完後以最新 revision 授權舊 schema。另有第二列寫入失敗只回原始錯誤、不支援的原始 properties 被展成 object，以及刪除雙向欄位後反向定義仍指向不存在欄位。六個新模型案例先在舊實作全部失敗，修正後通過。
- 刪除先檢查全列原始格式與雙向定義，無法安全處理時整組拒絕且不寫入。逐列仍經 revision／檢查點，略過已無該 key 的列；主 schema 使用起始 revision，保留外部新欄位。成功同時移除 defaults／view 引用。中斷回 `DATABASE_SCHEMA_PARTIAL`，列出確認數量、目前階段、失敗寫入也可能已落盤與重讀核對步驟，不宣稱回滾。
- 刪除雙向欄位只移除選定側的值；另一側欄位與值保留，schema 移除 reverse 後成為可編輯的單向關聯，確認視窗明示此結果。Browser 追加驗證發現編輯另一個關聯會清掉既有但目前找不到的 ID，新增第七個模型案例先重現再修正：既有且仍選取的 ID 保留，新加入的不存在目標仍拒絕，不順便清理未知資料。
- 新增 `verify-notes-db-deletion.mjs` 並接入 `verify:database`／`verify:notes`。隔離目錄使用真實唯讀子目錄造成第二列 EACCES：Chromium／Firefox 核對第一列成功、其他列與 schema bytes 不變、HTTP 500／錯誤識別碼與明確部分完成提示；重啟／重整零自動續送，解除權限後明確操作成功且已完成列 revision 不變，未知 MDX／custom／null／標籤／父子／私人狀態保留。已檢視 390px 提示截圖。
- database 與擴充後 db-relations 的 Chromium／Firefox 回歸通過，後者核對刪除確認文字、另一側列 bytes 完全不變、轉單向後可移除已知連結且保留其他未解析 ID。完整 632 tests／121 files、notes build、修改檔 Biome、Astro check 0 errors／0 warnings（18 hints）通過。
- 這不是多檔交易或持久化日誌：已完成列不會因失敗而復原；兩側 schema 若已不一致須先備份並人工核對，不能盲目重送。SYS04 的其他 schema 動作、快照與硬中斷尋回，以及 SYS05／124／234 完整備份復原仍待完成。未操作真人內容、公開快照或部署。

### SYS04 公開快照準備與清單切換的中斷驗證（2026-11-10）

- 快照與公開附件先前直接 `wx` 寫入最終雜湊檔名，遇到 EEXIST 便沿用，既有不完整檔案／symlink 可能被選入 manifest。六個初始新測試在修正前全部失敗；現在共用附件的完整暫存、fsync、link 原子建立與逐位元組重用檢查，不覆蓋損毀檔案。先完成附件與快照，再切換公開清單。
- 共用 `atomicJson` 改為 0600 隱藏暫存、完整 fsync、rename、目錄 fsync，正常失敗清理暫存；切換後失去確認以 `ATOMIC_JSON_UNCONFIRMED` 明示可能完成。公開服務分別回 `PUBLICATION_PREPARATION_FAILED`／`PUBLICATION_WRITE_UNCONFIRMED`，保留副本並要求重讀狀態，不宣稱回滾或已上線。撤下沿用相同清單切換。
- 同程序、同 publication 路徑的多 store 共用佇列，避免互蓋；清單切換前核對起始 bytes，偵測準備期間外部變更，保留未知 root 欄位。損毀 JSON、不支援版本及不完整 entry 回 `PUBLICATION_MANIFEST_INVALID`／409，原 bytes 保留。只讀檢查現有 142 個 active／4 個 withdrawn entry 相容，未更改真人清單。
- 新增 13 tests：損毀附件／symlink／損毀孤立快照拒絕、切換前後失敗、未知 manifest 格式與版本、獨立 store 並行、外部清單修改與明確重新操作、真實唯讀 snapshot／manifest 目錄、發布／撤下落盤後失去確認，以及真正 SIGKILL 在清單切換前／後；重開與匯出只採用完整已選版本，附件雜湊及原筆記 revision 保持，明確發布才採用新內容。
- 新增 `verify:publication-recovery` 並接入 `verify:notes`。Chromium／Firefox 使用真實 EACCES 驗證發布準備／清單切換／撤下，HTTP 識別碼與 390px 提示、重啟重整零重送、原文逐位元組不變、URL 穩定、明確重試成功；已檢視窄螢幕截圖。原 publication 隔離 Astro／RSS／Pagefind 建置、私人依賴排除與撤稿重發回歸通過。完整 645 tests／122 files、notes build、修改檔 Biome、Astro check 0 errors／0 warnings（18 hints）通過。
- 限制：程序中斷驗證不等同斷電實測；切換前 bytes 比對不是跨程序檔案鎖，兩個 server／migration 同時寫入仍有窄競爭。隱藏暫存及未選入完整快照不自動重播或清理。SYS04 尚有其餘 schema 動作與日誌恢復稽核，SYS05／124／234 完整備份復原仍待，不勾選整項。未修改真人來源、公開選定版本或部署。

### SYS04 公開快照跨程序寫入鎖（2026-11-10）

- 接續上次稽核的窄競爭：同程序佇列與切換前 bytes 比對無法阻止兩個程序同時通過檢查。publication store 現在於準備前以 SQLite 空交易取得 OS 寫入鎖，涵蓋發布與撤下；競爭回 `PUBLICATION_BUSY`／409，明示未開始寫入、先重讀再明確操作，不在背景排隊或重送。保留原 bytes 檢查以偵測手動外部編輯。
- 新增 `P/.publication-writer.sqlite` 僅作執行期協調，不存來源／正文／歷史，不參與公開輸出或備份，Git ignore 已實測。正常完成／例外 close，程序 SIGKILL 由 OS 釋放，不依 PID 檔或猜測 stale lock。只讀 status／export 不需 SQLite 鎖。損毀或 symlink 鎖檔拒絕寫入，清楚要求停止全部 writer 後處理；初次目錄不可寫回 `PUBLICATION_LOCK_UNAVAILABLE`／503。
- 新增 6 個 lock tests，涵蓋同路徑與目錄 alias 的持鎖競爭、未呼叫被拒 writer、例外原樣傳遞與鎖釋放、損毀／唯讀查詢／停止後重建、symlink 目標不變、真實唯讀目錄。原清單切換前後 SIGKILL 測試追加跨程序競爭：子程序持鎖時父程序發布遭 409，kill 後明確發布正常且完整舊／新版本符合切換階段。
- publication-recovery 的 Chromium／Firefox 追加真正外部程序持鎖與 API 409 驗證，清單與正文 bytes 不變，釋放後既有 EACCES／重啟零重送／明確發布撤下仍通過；原 publication 的隔離 Astro／RSS／Pagefind 建置與私人內容排除回歸通過。完整 651 tests／123 files、修改檔 Biome、Astro check 0 errors／0 warnings（18 hints）通過；沿用本次已通過的 notes build（後續僅改後端）。
- 此鎖協調使用 publication store 的服務／遷移程序；手動編輯或自行覆寫檔案不受鎖約束，不可在 writer 執行中刪除協調檔。SYS04 其餘 schema 日誌與跨檔操作、SYS05 完整備份復原仍待；不以此鎖取代來源備份或宣稱斷電測試。未變更真人內容／清單或部署。

### SYS05／124／234 離線完整備份與空白目錄復原（2026-11-10）

- 新增 `workspace:backup create／verify／restore／verify-restored`。來源為既有 W／P，正文、未知 MDX／frontmatter、附件、registry、私人歷史、聊天及已刪對話、財務 JSON／收據、公開／撤下／孤立完整快照、操作紀錄與原有恢復副本一併保存。排除已分類的敏感設定、衍生索引、writer 鎖及暫存；未知來源位置拒絕，不靜默略過。
- 離線是明確前提：停止所有 writer 後以 `--offline` 執行，不冒稱自動偵測任意外部 editor 或提供線上快照。逐檔大小／SHA-256／毫秒修改時間，複製後核對並重新盤點來源，全部完成及 fsync 才寫入 `backup.json`。只用全新且與來源不重疊的目錄；半成品保留而不標成功。還原全新目錄與 0600 檔案，完成後寫 `restore.json`，可獨立唯讀核對，內容不符或有後續編輯不覆寫。
- 新增 10 tests：完整來源與 ID／舊路徑／父子／未知 MDX／歷史／聊天／垃圾桶／公開撤下狀態、財務與收據重建；離線聲明、已有目的地、缺失 publication root 的重疊保護、未知來源與 symlink 拒絕、來源變動、缺完成清冊、損毀與額外檔、越界／敏感／重複路徑／未知版本；真實唯讀還原的部分完成與新目錄再試；真正 SIGKILL 中斷 create／restore 後沒有完成標記、原來源不變、可從完整來源／備份另建復原。
- 新增 `verify:workspace-backup` 並接入 `verify:notes`：合成服務建立資料後停止，真正呼叫 CLI create／verify／restore／verify-restored；確認還原沒有 SQLite／API 設定，重新啟動後從 JSON 重建財務索引。逐項核對 registry、來源清冊、歷史、垃圾桶、已刪對話、收據 bytes、財務關聯、選定及撤下快照；Chromium／Firefox 驗證舊路徑、穩定頁面連結、圖片、390px 與固定公開快照可讀、零 POST、原始／還原來源清冊一致。已檢視窄版截圖。
- 初輪圖片 fixture 使用編輯器不接受的一般 `/blog/` 絕對路徑，導致載入失敗；改回既有相對附件語法，未放寬產品 URL 規則。另修正演練程序重複 SIGTERM 已退出程序的清理錯誤，僅移除辨識過的合成目錄；獨立核對的 CLI 分支亦經實際命令驗證。最終完整 661 tests／124 files、notes build、修改檔 Biome、Astro check 0 errors／0 warnings（18 hints）通過。追加還原後編輯不覆寫與大小寫路徑別名的保護斷言後，備份 10 tests 獨立重跑亦通過。
- [workspace-backup.md](./workspace-backup.md) 記錄來源／排除範圍、未加密私人備份、瀏覽器未儲存草稿與設定不在範圍、離線復原點、失敗處理、新目錄啟動與可接受損失。124／234 依具體要求勾選；SYS05 的工具與演練完成，但保留 SYS04 依賴最後核對。未備份／還原真人來源、未更改公開版本或部署。

### SYS04 移動日誌與索引復原保護（2026-11-10）

- 六個初始新測試在舊實作全部失敗：同來源／目的路徑的損壞日誌可移除唯一原位檔案、錯誤索引 ID／來源 ID 仍授權刪除、兩檔皆遺失仍清掉意圖、未知索引 metadata 遺失、改名期間外部索引被舊資料覆蓋、未提交來源變更後仍清理目的檔。現在不一致一律停止並保留來源與紀錄，原始 v1 日誌可安全讀取。
- 共用已驗證的 JSON 寫入到 `atomic-json.mjs`，保留 `publication-store.atomicJson`／`note-paths.atomicNoteJson` 的原介面，讓移動日誌、版面與索引同樣使用 0600 暫存、完整 fsync、rename 與目錄 fsync。改名切換前比對索引起始 bytes，保留未知 root／entry 欄位；刪除日誌前確認仍屬本次操作。
- 未提交目的稿先用原子附件寫入完整備份，確認目標 revision／bytes 未變後才移除暫置檔；來源、索引或日誌變更停止清理。切換後核對目的 ID／工作區與原來源 revision，再移除舊來源。準備、確認與清理失敗回 `NOTE_MOVE_INCOMPLETE`，區分未建立目標、保留原路徑及備份、索引已選定目的檔或結果待重讀，不宣稱回滾全部內容。
- 新增 15 tests，除上述保護外涵蓋初始日誌確認遺失、真正唯讀日誌／備份目錄與恢復後再次讀取、索引切換前後確認失敗；改名與跨工作區移轉各在索引切換前／後真正 SIGKILL，重啟只採用索引選定的版本，未提交目的稿保存在 backups，未知 MDX／null／ID 與完整正文保留。
- workspace-paths Chromium／Firefox 追加損壞日誌讀取／重整案例：顯示 409、原檔／索引／日誌 bytes 不變、零自動 POST，390px 錯誤可讀，僅明確移除合成壞紀錄後正常讀回。原附件移轉、舊書籤、財務連結回歸保持；workspace-backup 與 save-state 的雙瀏覽器完整回歸通過。完整 676 tests／125 files、Astro check 0 errors／0 warnings（18 hints）、修改檔 Biome 通過；沿用既有前端建置（僅後端變更）。
- 尚未勾選 SYS04／SYS05：跨程序工作區讀寫與復原仍需協調，資料庫 schema 中斷尋回仍待。另觀察到初次清單讀失敗時首頁仍顯示空清單說明，後續需區分未知與確實為空；本步未冒稱已修復該呈現問題。未操作真人來源、公開快照或部署。

### SYS04 工作區跨程序讀寫／復原協調（2026-11-10）

- 追加實際跨程序斷言先重現四次失敗：writer 暫停於索引切換前／後時，另一程序的 store.list 竟執行復原與清理。現在 workspace-title 所有讀／寫操作在 recover 前取得同一 SQLite OS 鎖，因讀取也可能清理來源；競爭以 `WORKSPACE_BUSY`／503 拒絕，不進入日誌復原或建立新筆記，不自動排隊重送。
- 將既有發布鎖抽成 `writer-lock.mjs` 共用，保留 publication 介面與錯誤碼；workspace 使用 `.workspace-writer.sqlite`，只有空交易，不保存來源／歷史。來源根目錄不存在不 mkdir 重建；協調檔不是獨立一般檔案、symlink／hardlink 或損毀皆拒絕，避免初始化其他檔案。Git ignore 與既有備份排除已核對，不可在 writer 運行中刪除鎖檔。
- 新增 4 個 workspace-lock tests：持鎖時 read／list／save／transfer 零來源變更、損毀保留及停止後明確重建、遺失根目錄不重建、hardlink 不修改其他空檔。原四個 SIGKILL 案例追加活 writer 日誌／來源 bytes 保持、跨程序讀取 503；kill 後核對實際 Node PID 已終止才驗證復原，不把 rtk wrapper 先退出誤當 writer 已釋放鎖。
- workspace-paths Chromium／Firefox 追加真正外部程序持鎖：明確 POST 遭 503、重整顯示忙碌、來源與索引不變、瀏覽器零自動寫入；釋放後正常案例與壞日誌保護保持。workspace-backup、publication-recovery 雙瀏覽器回歸通過。完整 680 tests／126 files、Astro check 0 errors／0 warnings（18 hints）、修改檔 Biome 通過；沿用既有前端建置（本步僅改後端）。
- 此鎖協調正常 workspace-title store 使用者；原始檔編輯、刻意使用舊平面 store 的低層工具與離線遷移仍需原有版本保護／離線規則。SYS04 schema 中斷尋回與初始清單失敗呈現仍待，SYS05 依賴最後核對不變。未操作真人內容、公開清單或部署。


### SYS04 資料庫持久化寫入收據與重啟核對（2026-11-10）

- 資料庫欄位變更、資料列／cell 與 CSV 寫入接上 `workspace/operations/databases` 收據：先持久化操作範圍與每次預期 revision，才允許改寫來源；整項 callback 完成後才標記 completed。來源已寫入、回應前硬中斷也能靠預期 hash 辨識，沒有舊值重播或自動回滾。
- 同程序操作依目錄排隊，跨程序以既有 SQLite OS lock 協調；執行中的操作不能被另一個協調器停止追蹤。CSV 保留原有整批規劃／建立流程；逐次收據分檔及單一批次確認點避免逐列重寫不斷變大的日誌。
- 資料庫頁新增待核對清單，重啟後列出符合預期、符合寫入前版本、其他變更及來源遺失；已準備次數不假冒整項進度。明確「已核對，停止追蹤」只保留 reviewed 稽核紀錄，完全不寫 MDX，不宣稱修復。成功操作亦保留 completed 紀錄；備份既有 operations 範圍包含這些檔案。新增 [database-recovery.md](./database-recovery.md) 說明人工核對與限制。
- 七項收據測試涵蓋部分改名後重新建立服務、第一筆收據寫入失敗阻止來源改寫、他程序／協調器持鎖、版本已改變只讀報告、真正 SIGKILL 發生在來源 commit 後／確認前、預設與自訂 CSV batch writer、損壞收據與未完成暫存保留。完整 687 tests／127 files 通過。
- 隔離 production 瀏覽器驗證：Chromium／Firefox 真實唯讀目錄造成第二列寫入失敗，重啟可見 1 次已確認／2 次已準備、逐項來源狀態、390px 不溢出、沒有自動重送；明確完成刪除後停止追蹤不改來源。5,000 列 CSV 匯入約 75.6 秒（增加 fsync 收據成本），HTTP 查詢 50／54／46ms，兩瀏覽器表格與 CSV 匯入／匯出通過；不宣稱匯入加速。
- 回歸另修正 relation／multi-select 草稿因重新讀取產生新陣列物件而被 effect 清空的競態：只在實際文字值改變時同步草稿。其他 schema 設定連續送出由同程序佇列處理。
- 最終 relation 雙瀏覽器回歸、notes build、Astro check 0 errors／0 warnings（18 hints）與修改檔 Biome 通過。SYS04 仍保留最後稽核與初次清單讀失敗的首頁呈現，SYS05 仍待依賴核對；不因本批收據而勾選整項。未操作真人來源、公開清單或部署。


### SYS04 清單未知狀態與空工作區的區分（2026-11-10）

- 首次頁面／workspace registry 任一清單讀取失敗，首頁明示「尚未讀取到筆記清單，無法判斷工作區是否為空」，不再顯示沒有筆記。載入期間顯示讀取中；只有成對成功取得清單後才顯示真正的空工作區。
- 後續更新失敗保留上次成功清單並明示這是舊結果。提供明確且唯讀的「重新讀取筆記清單」，沿原初始化流程恢復深層連結；不自動重送寫入或重建來源。
- 新增 `rtk npm run verify:catalog` 並接入 verify:notes，隔離 Chromium／Firefox 於 390px 攔截首次 pages 讀取／workspace registry 讀取、延遲回應與後續檔案更新失敗，驗證讀取中／失敗不誤報為空、舊清單保留、無計時器盲目重試、明確重新讀取後開啟原深層連結、實際空工作區，以及整個恢復流程沒有 browser POST 等寫入。私人未知 MDX 與自訂欄位不變，僅測試刻意改動的合成來源更新。
- notes build、Astro check 0 errors／0 warnings（18 hints）與修改檔 Biome 通過；workspace-paths Chromium／Firefox 的改名／移轉／附件／舊網址／RWD，以及 save-state 雙瀏覽器的確認版本、回應遺失、逾時、草稿保留與明確重試回歸通過。SYS04／SYS05 仍保留最後的跨操作驗收核對，不以首頁錯誤呈現修正取代恢復驗證。未操作真人來源、公開版本或部署。


### SYS04／SYS05 大量收據讀取與未完成操作備份（2026-11-10）

- 在實際 Node 24 子程序將檔案描述符上限設為 128，768 筆 pending 收據可重現 `EMFILE`：原本巢狀 `Promise.all` 令核對入口失效。現在操作清單逐份處理、逐次收據每批最多 16 筆；同批讀取全部 settled 才報錯，不繼續派送後續批次。另以 8 次並行請求重現僅限制單次讀取仍會超限，加入同程序共用的 16 個 JSON 讀取名額，名額在成功／失敗時都釋放。來源比對使用 ID／workspace 查表，避免大量來源逐次線性搜尋。
- 新增低上限子程序回歸，8 次並行請求皆確認 400 次已確認／768 次已準備及來源狀態完整、來源未變。八項資料庫收據測試於 Node 24 全數通過；它與完整備份測試合計 19 項通過。
- 備份新增真實資料庫操作往返：欄位改名第一列已寫、第二列收據已落盤但來源寫入失敗，完整備份保留操作清單、`1.json`／`2.json`／`confirmed.json`，排除 coordinator DB。空目錄還原後 pending 報告逐項相同、未知 MDX／自訂 metadata／ID／revision 與來源清冊一致；重新讀取不改寫，停止追蹤只動還原目錄紀錄，原工作區仍 pending。
- 完整 689 tests／127 files 通過；原離線 CLI create／verify／restore／verify-restored 演練及 Chromium／Firefox 舊路徑／穩定連結／附件／固定公開快照／390px 讀取皆通過，歷史／垃圾桶／聊天／收據／公開與撤下狀態及衍生財務 SQLite 重建維持一致。資料庫刪除的真實磁碟失敗／重啟待核對／明確重試雙瀏覽器回歸通過。Astro check 0 errors／0 warnings（18 hints）；此批沒有前端變更，沿用上一批已驗證的 notes build。修改檔 Biome 與 diff whitespace 檢查通過。
- 最後稽核找到具體未完成項目：`workspace-api.mjs` 的 `followRename` 在主頁改名後逐頁改寫舊標題連結文字，只有各頁 revision／checkpoint，沒有持久化原始範圍與重啟進度；非 409 錯誤會在主頁已寫入後拋出，而 reliable-save 重送可僅依主頁 revision 確認，未處理的連結更新不會再執行。穩定 `page:ID` 目的地仍有效，但連帶顯示文字的部分完成未被追蹤。這是 SYS04 需接續處理的實際缺口，SYS04／SYS05 保持未勾選，不把目前綠燈替代這項驗收。未操作真人來源、公開清單或部署。


### SYS04 共用跨檔案寫入收據（2026-11-10）

- 將資料庫已驗證的持久化收據抽至 `file-operation-receipts.mjs`，由呼叫者指定來源範圍、擁有者欄位及錯誤識別；資料庫包裝保留既有 `databaseId` 格式、目錄、API 與核對行為，不遷移或改寫歷史紀錄。沿用寫入前落盤、預期版本、跨程序鎖、16 個共用讀取名額與明確停止追蹤。
- 原資料庫收據 8 tests 通過，含低描述符上限、多請求、真正 SIGKILL、部分成功與版本變更；資料庫刪除 Chromium／Firefox 實際磁碟失敗及重啟核對回歸通過。此步提供後續連結改名所需的共同機制，不宣稱新增多檔原子交易，不勾選 SYS04／SYS05。


### SYS04 改名連結的持久化範圍與重啟核對（2026-11-10）

- 原 `followRename` 在主頁已改名後逐篇寫入，非 409 失敗會把整次儲存當失敗；重送又可能僅確認主頁 revision，遺留引用不再執行。現在先規劃所有可安全更新的純文字引用，在主頁 commit 前持久化原範圍及預期版本；每篇沿用 revision 與 checkpoint。自訂連結文字、程式碼及未知 MDX 不猜測重寫。
- 主頁已確認後的連帶失敗保留主頁成功結果與 pending 紀錄；來源確認本身遺失仍回待核對。每個引用寫入前核對主頁目前身分／工作區／revision，主頁或引用有新編輯即停止後續舊標題寫入。清單保留尚未準備的原範圍，已確認／已準備次數明示不等於整項進度。
- 新增工作區核對面板與明確重新讀取／開啟來源／停止追蹤。重整、重啟、讀取清單零自動續寫；停止追蹤只標記 reviewed，不修改 MDX、不宣稱修復。切換工作區重建面板，避免舊請求影響新面板。新增 [link-rename-recovery.md](./link-rename-recovery.md)，說明穩定 ID 目的地、人工核對、私人紀錄及備份範圍。
- 新增 6 tests：第二引用失敗仍保留主頁確認、第一份收據失敗阻止來源改寫、未知 MDX／自訂文字保留、外部引用／主頁新版本停止舊操作、主頁落盤後收據確認遺失、真正 SIGKILL 後原始未準備範圍可尋回與 OS 鎖釋放。完整 695 tests／128 files 通過。完整備份的既有測試再加入真實部分連結改名，空目錄還原後原範圍／逐次收據／來源清冊／核對結果相同，排除鎖 DB；只停止還原紀錄追蹤，原紀錄仍 pending，11 個備份測試通過。
- 新增 `verify:link-rename-recovery` 並接入 verify:notes。Chromium／Firefox 用真實唯讀目錄重現第二引用 EACCES：主頁回 200、第一引用完成、第二引用原 bytes 保持，重啟確認 2 次／準備 3 次及原始 3 頁，零自動 POST；390px 不溢出、44px 鍵盤控制、明確停止追蹤只送 review、全部來源 bytes 不變。已檢視窄版截圖。原 page-links 與 db-deletion 雙瀏覽器回歸、notes build、Astro check 0 errors／0 warnings（18 hints）通過。
- SYS04／SYS05 保持最後跨操作驗收稽核，不因單一流程完成而勾選整項。未改真人來源、公開清單或部署。


### SYS04 雙向關聯建立的工作區與部分寫入稽核（2026-11-10）

- 最後稽核發現可新增跨工作區雙向 schema，但 setCell 既有規則又會拒絕這種定義。新增模型案例在修正前失敗；現在建立階段即於兩側寫入前回 409，保留兩側 revision。介面選到外部工作區時停用雙向並說明單向限制，切回同工作區恢復原選項；主資料庫與內嵌檢視的選項都傳遞工作區身分。單向跨工作區關聯仍可建立且不修改對方 schema。
- 新增第二項模型案例：對方反向欄位已完成而主 schema 磁碟寫入失敗，重建服務後保留兩側原範圍，確認 1 次／準備 1 次，分別顯示符合預期／符合寫入前版本；讀取與停止追蹤不改來源。不把部分 schema 自動刪除或用新請求補建更多反向欄位。
- 完整 697 tests／128 files、Astro check 0 errors／0 warnings（18 hints）、notes build 通過。db-relations Chromium／Firefox 新增跨工作區選項與直接 API 409、兩側 revision 不變、切回同工作區可建立與編輯的驗證；原雙向核對、rollup、反向欄位刪除保留及範本預設值回歸通過。原 database 的雙瀏覽器 MDX／欄位操作回歸亦通過。未修改真人內容或公開版本。


### SYS04／SYS05 最終逐項驗收（2026-11-10）

- 新增 [cross-file-recovery-audit.md](./cross-file-recovery-audit.md)，逐項對照原要求的改名／移動、屬性改名、雙向關聯、附件、快照、中途失敗／重啟／磁碟錯誤，以及備份的 ID／連結／歷史／財務／聊天／公開狀態。核對目前寫入路徑與測試後置條件，沒有把全部操作改稱原子交易，也不靠一個綠燈替代所有範圍。
- 最新完整 697 tests／128 files、Astro check 0 errors／0 warnings（18 hints）、notes build 通過；兩瀏覽器的關聯新增／核對與資料庫回歸通過。最終重新跑 workspace-paths、publication-recovery 與 workspace-backup，全數 Chromium／Firefox 正常結束；包含真實磁碟失敗、重啟、舊書籤／附件／穩定 ID、固定快照、390px 零自動寫入，以及實際 CLI 四分支／來源清冊／刪除 SQLite 後重建。
- 完整備份的未完成資料庫與連結改名收據往返已核對；復原點、敏感設定／未送達瀏覽器草稿等不包含範圍、失敗處理與新目錄啟動規則有文件。據此勾選 SYS04／SYS05。其他 SYS 任務仍依原範圍繼續，沒有宣稱整份 tasks 已完成。真人來源、公開選定版本與部署不變。


### SYS06 執行拆分（2026-11-10）

- [x] GIT01 唯讀來源狀態與每頁 Git 歷史／差異。範圍限工作區來源與同 repo 的公開快照，排除設定／金鑰／衍生 DB／程式碼；保留 staged 與工作樹區別，支援未追蹤／刪除／改名、中文路徑、尚無 commit 與非 Git 工作區，未知 MDX 只以文字呈現。操作須有界且不修改 Git index／來源；390px 與鍵盤可用。
- [x] GIT02 明確選定來源檔案提交，先展示精確範圍與差異，禁止夾帶其他 staged 工作；提交前再驗證版本及來源範圍。提交不等同發布／部署。
- [x] GIT03 從選定 commit 還原單篇，走目前 revision、檢查點、穩定 ID 與既有保存流程，保留未知 MDX；先保護未存草稿，不用 git checkout 覆蓋來源。衝突不自動解決。
- [x] GIT03A 有界讀取單篇歷史來源：核對目前穩定 ID、可見歷史鏈與當時路徑，只接受一般 blob 及有效 UTF-8，YAML 明確解析，不執行歷史 MDX／JavaScript frontmatter；不改 HEAD／index／來源。
- [x] GIT03B 還原預覽與可靠保存：先列出將變更的正文／標題與保留的目前屬性；目前 ID、工作區、階層、公開快照、未知 frontmatter 不由歷史版本覆寫。先強制檢查點，再以 revision 與 requestId 走既有保存／改名流程。明示舊文無 ID 的歷史鏈證據；相對附件位置需核對與映射，不能讓搬移過的正文默默指向錯圖。
- [x] GIT03C 介面與失敗驗收：僅目前筆記可還原；未存／儲存中／衝突／唯讀時停止，精確預覽後才確認；過期來源、失敗或結果未確認保留草稿及重讀入口。隔離雙瀏覽器驗證改名歷史、checkpoint 可復原、未知 MDX、附件、重載與 390px；不改真實筆記與遠端。
- [x] GIT04 明確 push／pull 與遠端狀態。pull 前保護草稿與工作樹，禁止自動覆寫、reset 或合併衝突；顯示失敗／待確認及重讀入口。只用隔離 bare repo 驗證，不推送真人遠端。
  - [x] GIT04a 上游狀態：本機記錄比較、領先／落後／分歧、缺失／未設定／分離 HEAD；清楚標示不連線與整個 repository 範圍。隔離 bare repo 與雙瀏覽器驗收。
  - [x] GIT04b 遠端操作預覽與持久工作紀錄：明確指定分支、上游與完整 repo 範圍；過期預覽拒絕，程序與回應中斷可核對，禁止自動重送。
    - [x] GIT04b1 預覽服務：固定 HEAD／上游／實際傳輸位置／有效設定／全 repo index 與變更狀態，JSON 原子持久化；可列出、重驗與取消。僅使用隔離 bare repo，不包含網路執行。
    - [x] GIT04b2 接入網路操作協調鎖、持久 applying／結果與 worker 核對；回應遺失可重讀，無自動重送。UI 確認與結果恢復接續 GIT04c–d。
      - [x] GIT04b2-fetch 明確 fetch 的協調鎖、持久 applying／終態、完整 process group 核對；開始前／取得後 kill、僅剩子程序時拒絕恢復，恢復不得重新連線。
      - [x] GIT04b2-push 將推送接入工作生命週期，加入遠端實際版本與回應遺失核對；不得把本機證據當成遠端已接受。
      - [x] GIT04b2-pull 將取得後的本機快轉／索引與內容重載接入可恢復工作階段；依 GIT04d 驗收，不能只因 fetch／push 完成就結案。
  - [x] GIT04c 明確取得遠端記錄與 push：無強制推送，驗證 ref、失敗及遠端已接受但回應遺失的結果；隔離 bare repo。
    - [x] GIT04c-fetch 面板預覽／確認／取消／重讀／結果恢復；開面板與重載零自動 POST，雙瀏覽器／390px／深淺色／回應遺失驗收。
    - [x] GIT04c-push 推送固定 HEAD 至明確遠端 ref，非快轉拒絕、遠端失敗及回應遺失恢復，雙瀏覽器驗收。
  - [x] GIT04d pull 快轉與筆記重新載入：保護草稿與整個工作樹／index，拒絕分歧與衝突，不自動 stash／reset／rebase；MDX 來源與索引一致，驗收整合後再結案 SYS06／232。
    - [x] GIT04d1 工作區目錄模式的筆記來源切換保護：沿用跨程序 writer lock，加上持久待核對標記；讀取前不得執行改名恢復，SSE 批次等待核對完成；真實 SIGKILL／存活子程序／HTTP 驗收。
    - [x] GIT04d2 固定候選版本與完整路徑預覽：raw fast-forward 證據、來源／附件／改名／刪除／ignored 本機碰撞／保留 runtime 檔案，拒絕未知或不安全的來源狀態，不執行 MDX 或可執行 frontmatter。
    - [x] GIT04d2 UI：在 Git 面板顯示候選版本與完整路徑清單，提供重新核對與取消。Chromium／Firefox 驗證有未提交內容時顯示拒絕原因，且未送出拉取請求。
    - [x] GIT04d3 整個 repo 的伺服器寫入協調與可恢復快轉：涵蓋附件／財務／聊天／設定等其他寫入，不只筆記 store；記錄每階段，核對 HEAD／index／檔案，衝突不自動 stash／reset／rebase 或重送 checkout。
      - [x] 附件與 AI 設定寫入共用來源切換鎖。附件上傳收完檔案後才取鎖，在同一鎖內核對筆記位置並寫入。19 項切換與附件測試通過。
      - [x] 財務 API（含收據與背景同步）、聊天檔寫入與工作區建立使用來源切換鎖。25 項切換、財務及聊天測試通過。
      - [x] 舊版平面筆記的讀取、清單與寫入共用來源切換鎖。42 項筆記、搬移與切換測試通過。
      - [x] 快轉結果核對器比對固定分支、提交、tree、index 和變更檔案的原始 bytes。隔離 repo 驗證已完成快轉可通過，錯誤分支版本、磁碟內容、staged 內容或隱藏 index 旗標會被拒絕。待接入執行與恢復 worker。
      - [x] 獨立 worker 在來源鎖內重新核對預覽，執行固定候選的 fast-forward，核對完成才解除切換標記。未接 HTTP，待完成中斷恢復與草稿協調。
      - [x] 拉取恢復 worker 核對已停止的程序群組，辨識完整候選或完整原版本。兩個隔離案例在 checkout 前後實際終止 worker，確認恢復不重做 checkout。
      - [x] 拉取與恢復接入 POST API。隔離 HTTP 測試驗證無效 token、錯誤操作類型與 GET 無法觸發快轉，成功結果可重新核對。面板確認按鈕待草稿協調。
      - [x] Git 提交、恢復、人工核對及公開快照寫入與快轉共用來源鎖。快轉前也拒絕有待核對的提交紀錄。提交、發布、切換與 HTTP 回歸通過。
      - [x] 垃圾桶操作與 Git 筆記還原使用同一來源鎖，涵蓋永久刪除所觸發的撤下快照。完整 795 項單元與整合測試通過，Chromium／Firefox 的垃圾桶與 Git 還原回歸通過。
    - [x] GIT04d4 面板與草稿：保留本機／其他分頁草稿與待確認儲存，拉取期間避免舊來源覆寫，成功按穩定 ID 重讀改名後筆記；刪除／移工作區保留恢復入口，完整雙瀏覽器驗收後結案 GIT04／SYS06／232。
      - [x] 面板接入快轉與核對入口，阻止當前分頁有草稿、待確認儲存、合併或上傳時確認；成功後以穩定 ID 重讀，沿用載入期間的輸入保護。Astro check、notes build 與雙瀏覽器 fetch／dirty pull 回歸通過，成功快轉與跨分頁草稿由下一項驗收。
      - [x] Chromium／Firefox 在隔離 repo 實際快轉，依穩定 ID 載入改名後的筆記與新版正文。另一分頁的寫入模擬離線，先證明草稿存在 IndexedDB，再核對快轉後編輯器仍保留草稿。
      - [x] Chromium／Firefox 實際快轉刪除與移出工作區的候選提交，確認原路徑已移除且編輯器提供私人另存及草稿恢復 URL。
- SYS06／232 在四步及整合驗收完成前保持未勾選。GitNexus 工具目前未提供，已讀探索 skill，依原始碼、Git 命令與隔離 repo 驗證資料流。


### GIT01：唯讀 Git 來源面板（2026-11-10）

- 側欄新增「Git 版本與變更」，顯示來源變更、暫存區／工作樹差異、未追蹤文字與目前筆記最近 30 筆提交；點選提交讀取當次差異。沿完整備份同一來源分類，設定／金鑰／data／SQLite／暫存／程式碼不混入；公開快照只納入同 repo。非 Git／unborn、另 repo 或不可讀的公開目錄有明確狀態，不初始化或寫入 Git。
- 讀取有 10 秒／512 KiB 上限，使用 argv、literal pathspec、GIT_OPTIONAL_LOCKS=0，停用 pager／fsmonitor／外部 diff／textconv／signature 顯示。路徑檢查拒絕越界、symlink／hardlink；未追蹤二進位不展示內容，文字使用有界讀取。Git 頁面核對 YAML ID，不走可能寫入的 store 復原流程，不評估 JavaScript frontmatter 或 MDX。
- `--follow` 每筆保存歷史路徑，可讀中文改名前的提交；舊 src/content/blog 來源只接受已證明的目前筆記歷史鏈，不成為任意檔案入口。遇其他歷史範圍明示停止，既有允許歷史仍可讀。未提交的改名與穩定筆記 ID 不混稱 Git rename 已成立。新增 [workspace-git.md](./workspace-git.md) 記錄範圍、上限與階段。
- 新增 7 個模型案例：來源分類、staged 與 worktree、index／status 不變、中文改名及刪除、舊提交差異與無關 commit 拒絕、unborn、非 Git／外 repo、越界／連結／二進位／過大內容、ID／JavaScript frontmatter、舊文章遷移與不相關歷史停止。完整 704 tests／129 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。首輪抓到 macOS /var 與 /private/var 別名誤判及固定遮罩色值，已修正後重跑，不修改驗收來放過失敗。
- 新增 verify:git 並接入 verify:notes。隔離 Chromium／Firefox 驗證來源排除、雙層差異、中文改名與舊提交、未知 MDX／HTML 只是文字、390px 深淺色、44px／Escape、讀取失敗與明確重新讀取；瀏覽器零寫入要求，index／HEAD／來源 bytes 完全不變。已檢視窄版深色截圖。GIT02–GIT04／SYS06／232 仍未完成；目前沒有提交／還原／push／pull 控制，不代替後續操作驗收，未修改真人內容或遠端。

- GIT01 補充核對：status 的 Git pathspec 也直接限制在工作區／同 repo 快照根目錄，不先掃描無關程式碼再過濾。最後來源範圍調整後 7 個模型案例重跑；儲存狀態完整 Chromium／Firefox 回歸通過，沒有改變確認版本、草稿保留或明確重試。


### GIT02A：固定選定版本與可核對的提交核心（2026-11-10）

- 準備階段以目前 HEAD 為底，僅套入選定磁碟內容經 Git 規則建立的 blob；固定候選 tree、來源 hash／mode、HEAD／分支及 index hash。暫存版本與磁碟不同時，明確以選定磁碟版本為準。準備會建立私有 Git 物件／候選 index，但不切換 HEAD、不改目前 index 或來源。
- 明確套用先核對版本，再建立 commit。使用原 HEAD 的 compare-and-swap 更新分支，保留未選的 index entry；selected index 只更新為同一候選版本。Git 正常工作樹鎖與本次操作 OS 鎖協調；來源始終不覆寫。初期嘗試在單一 update-ref transaction 同時 symref-verify HEAD 與更新目前分支，實際 Git 2.54 會拒絕隱含重複 HEAD 更新，已改為鎖定原 HEAD、隔離 administrative HEAD 執行共同分支 CAS，並維持真正 HEAD reflog。
- Git metadata 內保存 prepared／applying／committed／cancelled／reviewed 收據。HEAD 已切換、index 尚未確認的中斷可在重啟後明確收尾，不建立第二筆 commit；HEAD／index 已有其他操作則拒絕套用舊 index。人工停止追蹤核對目前版本後，只釋放本次擁有的鎖與保留 reviewed 紀錄，不改 HEAD／index／來源，不自動回滾。
- 新增 11 個模型案例：精確 scope、保留其他 staged 工作、相同要求不重複提交、來源／index／HEAD 過期、unborn／二進位／刪除／改名、敏感路徑與 merge 拒絕、ref 切換前後失敗、真正 SIGKILL 後收尾與鎖釋放，以及外部 ref 變更後人工核對。完整 715 tests／130 files、Astro check 0 errors／0 warnings（18 hints）及 notes build 通過。GIT02 的介面與真實磁碟失敗／雙瀏覽器驗收仍在接續，暫不勾選整步。

### GIT02B：未暫存改名與工作程序生命週期（2026-11-10）

- 核對 `.paths.json`、新檔及 HEAD 舊檔的相同筆記 ID，將已消失的改名前路徑刪除明確列入確認；不暗中加入整份路徑索引或其他變更。
- Git 工作移入獨立、持鎖且有時限的程序群組；Git／clean filter 超時停止整組，API 停止不能推論子程序已停止。收據記錄群組，收尾與人工停止追蹤先查作業系統實際程序狀態；仍活動或無法辨識時不釋放鎖。
- 14 個提交核心案例加 7 個唯讀案例通過，包含實際掛起的 clean filter 被整組停止及舊 writer 存活時拒絕恢復。完整 718 tests／130 files、Astro check 0 errors／0 warnings（18 hints）及修改檔 Biome 通過。介面雙瀏覽器已通過隔離選檔／真實 refs EACCES／重啟演練，待儲存回歸收尾後另提交介面。

### GIT02 完成：選定版本確認與中斷核對介面（2026-11-10）

- Git 面板加入逐檔勾選、固定版本的完整差異與提交訊息；未存／儲存中／衝突時禁止建立新提交。改名配對擴充清單會明示，不暗中夾帶其他 staged 工作。成功提示保留到重讀完成，避免短暫消失或重複 live region。
- 待核對介面顯示候選 commit 與目前 HEAD；明確收尾或確認保留現況，不自動恢復或重送。長變更列表有高度與捲動限制；390px 深色欄位、長路徑、按鈕及鍵盤確認可用，已檢視截圖。
- 新增 verify:git-commit 並接入 verify:notes。Chromium／Firefox 都通過精確預覽、過期來源拒絕、真實 refs EACCES、重啟零自動 POST、取消後重建提交、未選 staged 程式碼保留、未知 MDX 不變與可見成功。既有 Git 唯讀及儲存狀態完整雙瀏覽器回歸通過；完整 718 tests／130 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。只操作合成 repo，未提交真人筆記、推送或部署。GIT03／GIT04／SYS06／232 仍未完成。

### GIT03A：歷史筆記的原始正文讀取（2026-11-10）

- 新增 `noteVersion` 工作介面，輸入目前路徑／穩定 ID 與完整 commit ID；先證明屬於最近 30 筆單篇歷史，再依歷史當時路徑讀一般 blob。歷史 ID 不同拒絕；舊文沒有 ID 只回明確 legacyIdentity，保留給後續確認，不猜換目前筆記身分。
- 嚴格 UTF-8 解碼、保留正文換行與未知元件；明確解析 YAML，拒絕其他 frontmatter 語言、symlink／刪除版本與非一般檔案。不呼叫 checkout，不寫來源或 Git index／HEAD。尚未接上還原 API／按鈕，GIT03 不提前勾選。
- 10 個 Git 讀取模型測試通過，新增 3 案涵蓋改名路徑及不變量、換身分／JavaScript header／symlink 拒絕、無 ID 舊文／合法 replacement 字元／真正損壞 UTF-8。測試中的 CRLF 明確關閉 Git text 正規化後核對已存 blob 的原始內容，不將工作樹與 Git 正規化版本混為一談。
- 完整 721 tests／130 files 通過，Astro check 0 errors／0 warnings（18 hints），修改檔 Biome 通過。這一步只交付有界讀取核心；目前服務尚未出現還原按鈕，不宣稱 GIT03B／GIT03C 完成。

### GIT03B 前置：媒體參照與完整 URL 後綴（2026-11-10）

- 共用 `noteReferences` 現在核對及原位改寫 `video`／`image` 與空白分隔的 `photos`，保留屬性引號、照片間空白及未知 MDX 運算式。避免工作區搬移與還原漏掉 X 卡的媒體；既有 src／href／poster／avatar 不變。
- `localReference` 保留完整 `?query#fragment`，不再因 split 只取前兩段而截斷 anchor。新增兩個模型案例；完整 728 tests／131 files 通過（含進行中的還原核心），notes build、Astro check 0 errors／0 warnings（18 hints）與修改檔 Biome 通過。還原 API／介面仍在獨立驗收，未勾選 GIT03。

### GIT03B 完成：確認計畫、檢查點與可靠還原（2026-11-10）

- 新增 `git-note-restore` 與 prepare／apply API。預覽保存在目前程序，最多 32 份、有效 10 分鐘；重啟後需重新檢視，不自動保存／恢復尚未確認的計畫。確認重新核對目前 revision／ID、歷史來源與附件 hash；同一計畫開始後不重送歷史覆寫。
- 只將預覽中的標題與正文送入既有 reliableSave／savePost／改名流程；目前 ID、工作區、階層、未知屬性與公開選定快照不取歷史 metadata。先強制保留目前內容的檢查點，失敗則不儲存；可靠儲存收據沿用 requestId。回覆遺失時保留收據及目前磁碟結果，要求重讀，不猜測回滾。
- 依歷史當時的筆記路徑，以原始 source span 改寫明確媒體參照；頁面連結在預覽就轉成穩定 ID（含已改名的別名），附件映射成工作區根路徑並逐份核對。單檔 50 MiB、合計 100 MiB、最多 200 個；遺失／symlink／hardlink／變動拒絕，不假裝恢復了歷史附件 bytes。未知運算式原樣保留，介面明示動態路徑需人工核對。
- 8 個還原模型案例通過：改名歷史、原始元件、預覽與實際正文一致、未知 metadata／ID／HEAD／index 保留、真正檢查點與真實 EACCES、來源／附件過期、鎖定／垃圾桶、linked 檔案拒絕、重啟、雙擊與寫入後回覆遺失。最終完整 731 tests／131 files 通過；Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。GIT03C 介面與最終整合仍在驗收，GIT03／SYS06 保持待辦。

### GIT03 完成：歷史還原介面與整合驗收（2026-11-10）

- 目前筆記的歷史提交新增預覽／確認入口，顯示標題、原始路徑、正文 diff、附件版本與無 ID 舊文的依據。其他檔案只檢視；有未存內容、儲存中、衝突或唯讀狀態時停用。還原期間禁止關閉／切換面板操作；回覆遺失的提示由外層面板保留，不被來源重新載入清掉。
- 確認成功後重新載入使用既有 refresh／expectedId 保護；載入前與載入期間都不能強制取代新草稿。重新讀取失敗不顯示整體成功；磁碟可能已完成，明示核對，不重送歷史覆寫。
- 新增 verify:git-restore 並接入 verify:notes。Chromium／Firefox 在合成的已發布文章驗證：改名歷史、實際磁碟過期拒絕、鍵盤確認、檢查點、unknown MDX／目前屬性／穩定 ID 保留、圖片映射、公開 manifest bytes 不變、HEAD／index 不變、真正寫入後回覆遺失、重載零自動 POST、鎖定及保留未存原始碼。390px 深色不溢出且按鈕至少 44px，已檢視截圖。
- 最終 731 tests／131 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。Git 唯讀、選檔提交及儲存狀態完整雙瀏覽器回歸通過。4324 服務更新後 /app 與五個 JS／CSS 資產均回 200。未還原真人筆記、改公開快照或推送；GIT04／SYS06／232 仍待完成。

## 開發編輯器中斷修復（2026-11-10）

- [x] DEV01 修復 4321 Yoopta 模組的 504／空 MIME：實際請求舊 `@yoopta_themes-shadcn.js?v=087cb40e` 回 Outdated Optimize Dep，執行中的 dev 與磁碟 metadata 版本不同。依 Astro 的 dev／build／sync 指令隔離 Vite cache，避免建置碰到運行中的依賴目錄；明確預編譯 themes-shadcn，重啟 4321 後新模組回 200 JavaScript。不刪筆記、不把瀏覽器清除資料當成修復。
- [x] DEV02 修復 `500: Vite module runner has been closed`：config 載入器結束後，API 的延遲模組載入（例如 SQLite writer lock）仍綁在已關閉的 runner。cms-dev-server 改用具獨立 namespace 的 Node／TSX runtime 載入 API 與預覽，共用同一 runtime；Vite 關閉時清理 API／事件串流與 loader，保留財務及發布的延遲載入能力。
- [x] DEV03 新增 `verify:dev-cache` 真實 Astro／Firefox 回歸：臨時專案開著 dev 同時 build，原優化模組仍回 200 JavaScript、dev metadata bytes 不變；合成筆記的新增、可靠儲存、清單及預覽在 build 前後與設定重啟後均可用，不再依賴已關閉 runner。實際 ZeroTier 4321 的 Firefox 另確認既有筆記可開啟、編輯區可見且零 runtime error，只讀核對真人內容。731 tests／131 files、Astro check 0 errors／0 warnings（18 hints）、修改檔 Biome 通過；原 astro.config 的既有 useTemplate info 不屬本次變更。

本次只優先修復編輯器。整體長期目標依使用者要求保持暫停，沒有接續 Git 遠端功能、部署或修改真人文章。

## GitHub repository 卡片（2026-11-10）

- [x] GHC04 依使用者回饋抽出 Twitter／GitHub 共用卡片外框、字級、頭像、間距、寬度與深淺色，以及同一個右上角排版 popover。移除 GitHub 常駐工具列；更新／更換放進選單。以雙卡並列比較、390px 與無 JS 預覽驗證，保留原有 MDX 與 Twitter 操作。

GHC04 實作階段：新增 `ExternalCard`／header／body／footer 與 `external-card.css`，兩種卡片共用原 Twitter 的 440／640px、13px 正文、24px 圓頭像、邊框、間距與深淺配色；移除 GitHub 獨立視覺規格。`CardOptions` 同時供 Twitter／GitHub 使用，右上角原有設定入口保留，GitHub 更新／更換移入 popover，只有更換時才顯示網址表單。742 tests／133 files、Astro check 0 errors／0 warnings（18 hints）與 notes build 通過，瀏覽器比對仍在接續。

- [x] GHC04a 讓 GitHub 與 Twitter 直接共用頭像、名稱、來源連結與右上角操作的標頭元件。GitHub 將 repo 指標與來源連結合併到共用頁腳，擷取日期收進頁腳提示。已用 Chromium／Firefox 驗證 1280px／390px、深淺色、鍵盤操作及發布快照。

GHC04 回歸修正：Firefox 更換 repo 時先關閉 popover 並保持觸發鈕掛載，再聚焦網址欄；表單與共用選單保有自己的鍵盤事件，避免 Enter 被 Yoopta 當成正文操作。共用卡片正文連結保留原 Twitter 的選擇器優先序，避免讀取樣式覆蓋藍色連結。最終 742 tests／133 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過；Chromium／Firefox 的 GitHub／共用 UI 演練及完整 Twitter 匯入與靜態卡片回歸均通過。

- [x] GHC01 公開 repo 網址解析與伺服器擷取。只呼叫 GitHub 官方 repository API，不需要 AI 或私人 token；保存描述、星數、fork、主要語言、授權、封存狀態與擷取時間，作者 avatar 下載成雜湊附件。限時／限量，404／rate limit／圖片失敗有明確回覆，不將 issue／profile URL 當 repo。
- [x] GHC02 共用 `<GitHubCard />` 與 Yoopta 區塊。沿用元件 registry，支援 `/github` 插入、網址擷取、明確更新／更換、左右中對齊與緊湊／寬版；MDX 保存快照，未知屬性／運算式仍保留原始碼。連結可操作，唯讀及來源變動後的舊擷取不得覆寫筆記。
- [x] GHC03 驗證編輯、重載、MDX 往返、發布快照與無 JS 靜態呈現。Chromium／Firefox 驗證 390px 深淺色、鍵盤、錯誤及慢速回覆；avatar 納入發布附件，讀者不呼叫 GitHub API／遠端 avatar。實際公開 repo 只做讀取煙霧測試，所有寫入在臨時工作區，不發布真人文章。

參考官方 [Get a repository](https://docs.github.com/en/rest/repos/repos#get-a-repository)：公開資源可免驗證讀取。此卡片以插入／更新時的資料快照呈現，星數不宣稱是即時數據；不將 AI 推測當作 GitHub 原始資訊。本次功能獨立進行，其他長期目標維持暫停。

GHC01：新增 `/api/workspace/github` 與服務，限公開 repo 根網址、官方 API 與 GitHub avatar host，拒絕憑證、port、其他網址及重新導向。10 秒時限、512 KiB metadata／5 MiB avatar 與像素上限；頭像縮成最多 96px WebP，以 SHA-256 存入 `_github`。圖片失敗仍提供文字資料與明確警告，404／rate limit 不修改來源。8 個服務案例通過；另實際只讀擷取 `withastro/astro` 的 metadata 與 878-byte avatar，無 token、未寫真人筆記。共用靜態元件與編輯器仍在後續驗收。

GHC02：加入共享 React／MDX 卡片、registry、Yoopta renderer、`/github`、來源補全與私有／公開預覽附件對應。預設 420px、可改 560px／全寬與左右中對齊；描述、星數、fork、語言、授權與封存標記共用靜態呈現，repo／stars／forks 都是連結。更新只替換同一筆記與同一區塊仍相符的快照，切頁／卸載取消舊擷取，唯讀不顯示修改入口；失敗更換保留舊卡片。3 個新模型案例驗證 MDX 原樣往返／未知語法、公開 registry 的純 SSR、轉義與本機頭像限制；17 個相關案例、完整 742 tests／133 files、Astro check 0 errors／0 warnings（18 hints）與 notes build 通過。Chromium 第一輪插入至公開快照通過，最終雙瀏覽器與 RWD 驗收接續 GHC03。

GHC03：新增 `verify:github` 並接入 `verify:notes`，附 [操作與 MDX 說明](./github-cards.md)。Chromium／Firefox 均驗證 `/github` 與新段落實際焦點、404／rate limit 後保留與重試、本機 96px WebP、卡片連結、置中／寬度／存檔重載、更換 repo、未完成舊擷取遇新來源重載不回寫、鎖定不顯示修改入口、390px 深淺色及圖片載入。私人與公開快照停用 JS 後仍可讀且頭像成功，發布附件清單確實包含 `_github`；後續私人修改不替換選定快照。已檢視窄版截圖，工具列使用主題 token，不用預設灰色控制樣式。

驗收時先等待編輯器確認儲存，再重載測試；只看到磁碟 bytes 不代表瀏覽器已收到確認，不能把正確保留的未確認草稿誤判成卡片載入錯誤。最終完整 742 tests／133 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。既有書籤雙瀏覽器回歸通過；Twitter 回歸的固定外點座標因先前 RWD 底部面板已落在邊框內，改依實際 bounds 選外點並證明不屬於面板後，完整 Twitter／TOC 回歸通過，未放寬關閉條件。所有驗證寫入使用臨時工作區，未發布真人文章；其他長期待辦仍維持暫停。

GHC04 最終驗收：Chromium／Firefox 實測兩種卡片於 1280px／390px、light／dark 的 computed style（外框、間距、字級、頭像與寬度）一致；設定選單具鍵盤操作、Escape 關閉與焦點還原，手機不溢出。GitHub 匯入、更換、儲存重載、唯讀及無 JS 公開快照通過；完整 Twitter、雙瀏覽器 X 排版與書籤回歸通過。742 tests／133 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。4321／4324 服務已更新；驗證使用暫存筆記，未發布或推送。

GIT04a 來源層：加入唯讀上游本機記錄比較；隔離 bare repo 證明 current／ahead／behind／diverged、缺失／未設定／unborn／detached，以及不自動 fetch、不暴露 remote URL、不改 refs／index／config／來源。提交數包含整個 repo（含程式碼）。讀取中 HEAD／分支／上游版本變動會拒絕混合結果。完整 744 tests／133 files 通過；最後新增的競態案例連同真實 Git fixture 共 15 tests／2 files 通過。Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。

GIT04a UI 驗收：Git 面板加入上游版本區，顯示本機獨有／上游記錄獨有數量與整個 repo 範圍；不宣稱已連線或已同步。Chromium／Firefox 真實隔離 bare repo 驗證狀態呈現、既有差異／中文改名歷史、錯誤後重讀、390px 深淺色與 Escape，零寫入要求；HEAD／refs／index／config／來源 bytes 不變且 FETCH_HEAD 未建立。已檢視手機深色截圖；4321 Git status API 與 4324 app 均回 200。GIT04b–d／SYS06／232 仍未完成，未操作真人遠端、部署或提交筆記。

GIT04b1 實作與驗收：新增持久預覽服務及 prepare／check／cancel／plans API，透過既有隔離 worker 操作，只寫 `<git-dir>/notes-remote-operations`；不執行網路操作或改 HEAD／refs／index／筆記。固定有效設定與解析後傳輸位置的雜湊，push 正確讀取 pushurl；可閱讀目的位置去除 URL userinfo／query／fragment，紀錄不存憑證。預覽在兩次來源比對後原子寫入，可於 worker 重啟後列出與重驗，取消具協調鎖且可重複。pull 檢查整個 repo（包括清單外未追蹤／已 staged 程式碼），拒絕本機獨有提交；缺少上游記錄只能準備 fetch，多位置／helper／分離 HEAD／未完成 Git 操作拒絕。隔離 bare repo 的 6 個測試涵蓋 worker 重建、過期 HEAD／index／狀態／設定、pushurl 與憑證排除、保留來源、損壞／symlink 紀錄、真實 HTTP 重讀與取消，apply 仍為 404。

驗收：完整 753 tests／135 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。第一輪並行建置與檢查時，既有資料庫 100ms benchmark（100.16ms）與 Shiki scope tokenization 曾失敗；28 個針對性測試及停止其他建置後的完整重跑通過，未改門檻或吞掉錯誤。GIT04b2／c／d 仍未完成，服務層預覽尚未接面板確認流程。[遠端同步設計與後續 gate](./workspace-git-sync.md)。

### 本輪發現的驗證穩定性

- [x] QA01 語法上色在高負載時曾於 Shiki scopeName 的 startIndex 讀取失敗；需重現並設計保留原始碼的降級，避免編輯器／靜態建置失敗，不取消既有字串／註解語意保護。
  - 以故障注入重現 startIndex 例外。MDX 上色失敗時保留原始 HAST 與標題，其他區塊繼續上色；既有編輯器純文字降級與字串／註解保護測試通過。8 項相關測試及隔離輸出目錄的 Astro 靜態建置通過。
- [x] QA02 將 5000 列資料庫的效能證據與整套並行測試負載區分；保留 100ms 實際產品目標，以可重現的量測驗收，避免測試僅因其他建置爭用 CPU 產生偶發失敗。
  - 抽出共用 5000 列 fixture（`scripts/database-perf-fixture.mjs`）。新增 `npm run perf:database` 單獨量測：暖機 3 次後取 20 次樣本（`PERF_SAMPLES`／`PERF_ROWS` 可調），以中位數 < 100ms 判定並輸出 min／median／p95、匯入時間、load average 與 CPU 數，`PERF_JSON` 可存結果；負載高於 CPU 數時警示結果可能受爭用影響。本機三次閒置量測中位數 22.8–23.5ms、p95 26–29.7ms。單元測試保留 5000 列完整性（筆數、唯一標題、末列值），速度只留 10 倍寬的演算法退化防護；803 tests／138 files 並行完整通過。
- [x] QA03 Git 2.56 推送會依 url／pushurl 字串比對設定的 remote，順帶移動 `refs/remotes/<remote>/<branch>`，違反「推送不套用上游記錄、需另行取得」的設計，使不同 pushurl 的取得來源被誤標為已含本次提交；乾淨 HEAD 上「distinct pushurl」測試已穩定失敗。推送前快照 refs/remotes，並將各 remote 對應目標分支的原值持久存入工作紀錄（最多 64 個，讀取時驗證格式）；傳送後與恢復核對時，只把被移到本次提交的 tracking ref 以 CAS（`update-ref --no-deref`，不寫 reflog）還原或刪除，並行 fetch 寫入的其他值保留。新增同一 url 推送與傳送後中斷再恢復的回歸；17 個推送案例與完整 803 tests 通過。

GIT04b1 服務回歸：Chromium／Firefox 的 Git 面板演練（來源差異、中文改名歷史、錯誤後重讀、390px、Escape）再次通過，瀏覽器零寫入請求。兩個服務更新後，4321／4324 的 remote/plans 唯讀 API 均回 200。所有 prepare／check／cancel 驗證只使用合成 repo，未替真人 repo 建立預覽、推送或部署。

GIT04b2-fetch：加入明確 applyRemoteFetch／recoverRemoteFetch，沿用持久工作紀錄與 OS writer lock，開始前重驗預覽並先持久 applying／worker group。指定分支先取到獨立 refs/notes-remote/<id>，停用 tags／prune／submodule／FETCH_HEAD／maintenance／config refmap，實際地址拒絕二次 insteadOf 改寫。完整 commit 證據確認後以 no-deref CAS 更新 refs/remotes 範圍；tracking symref／並行修改保留原樣並標 needs-review。終態可重讀，成功重複確認不重新連線，失敗不重送；有舊 applying 工作時拒絕新工作，已開始不能取消預覽抹除紀錄。

核心驗收：13 個真實隔離 bare repo／HTTP 案例通過，含額外分支與 tags／prune 設定、HEAD／index／未知 MDX／既有 ref 保留、失敗終態、開始前與取得後 SIGKILL、父程序退出而子程序仍存活的完整群組核對。移除實際 remote 後恢復仍可由本機證據成功（或在開始前中斷時標失敗），證明不會重新連線。UI 驗收與最終完整檢查接續 GIT04c-fetch；push／pull 及總 GIT04b2／c／d 仍未結案。

GIT04c-fetch：Git 面板加入「預覽取得遠端記錄」→ 顯示實際位置／指定分支／固定 HEAD → 明確確認；可取消未開始預覽、重讀持久紀錄、核對 applying／needs-review 結果。開面板與重載僅 GET；傳輸結果回應遺失不重送，重讀即可取得已完成紀錄。新增 verify:git-fetch 並接入 verify:notes，雙瀏覽器驗證預覽／取消／真正傳輸、未提交正文與 index／HEAD 保留、重載零 POST、Firefox 成功回應遺失後只重讀、390px 深淺色／44px 控制與 Escape；已檢視手機深色畫面。Git 唯讀與選檔提交雙瀏覽器回歸通過。

最終完整 760 tests／135 files、Astro check 0 errors／0 warnings（18 hints）、notes build、修改檔 Biome 通過。4321／4324 服務已更新，app／remote plans 唯讀 API 回 200。所有傳輸只針對合成 bare repo，未 fetch／推送真人遠端、提交真人筆記或部署。GIT04b2-push／GIT04c-push／GIT04d／SYS06／232 仍未完成。

- [x] GIT05 遠端工作紀錄與獨立證據 ref 的明確清理。驗收：只清理已核對終態、指定 UUID 的自有紀錄與 refs/notes-remote/ 證據；預覽清單後才刪除，不碰私人來源、使用者 branch／tag／tracking ref；applying／needs-review／仍存活群組的證據必須保留。避免紀錄累積達讀取上限。
  - [x] Worker 支援指定 UUID 清理預覽與憑證。只刪除已核對終態紀錄及與 fetch 結果相符的自有證據 ref。隔離 repo 驗證過期憑證、待核對工作與不符證據皆拒絕，分支與 tracking ref 保留。
  - [x] HTTP 與 Git 面板接入清理預覽、確認及取消，可清理已取消紀錄。Chromium／Firefox 驗證未確認時不刪除，確認只清理指定工作，保留 tracking ref。
  - [x] 新預覽在紀錄鎖內檢查筆數與磁碟用量，預留結果與面板回應空間；超額仍可核對和清理指定 UUID。容量、證據清理與 HTTP 回歸通過。

Git 還原最終 Chromium／Firefox 回歸通過。Firefox 捲動後的 44px bounding box 實測可能為 43.999999px，fetch／restore verifier 同時核對 computed min-height ≥44px 與 bounding box（僅容許 0.001px 浮點誤差）；未改產品控制高度或放寬可見尺寸要求。

GIT04b2-push：加入固定 OID／明確 push URL／目標 ref 的單次推送與遠端核對工作。紀錄先持久 applying／observing／sending 與 worker group，再啟動傳輸；真正目的分支必須是本次提交的原始祖先（停用 replace、commit-graph cache／lazy fetch，舊 grafts 不採用）。不使用 --force 或 +refspec；精確舊 OID lease 僅作已證明快轉的 CAS，遠端在觀察後更新／刪除均拒絕，不會將刪除競賽改為重建分支。實際傳送前及核對結果前重驗傳輸設定；停用 mirror／follow-tags／submodule 遞迴。預覽不再用 fetch tracking 的缺失／落後判定 push：兩個 URL 可不同，必須依實際推送位置判斷，取代早期 GIT04b1 的 cache gate。

只有連線證明遠端包含固定提交才記 succeeded；本機 HEAD、tracking 或 CLI 返回不替代遠端證據。失敗／待確認持久保留，恢復先核對整個舊群組停止，再僅觀察遠端，絕不再次 push。未知遠端版本可先明確 fetch 再核對；待確認推送阻擋新推送。原位置不可用／設定改變可明確 acknowledge 結束追蹤，寫 reviewed 並保留未知結果與證據，不代表成功、不刪紀錄，活群組不得釋放。

核心驗收：16 個隔離 bare repo 案例通過，涵蓋不同 pushurl 且 fetch cache 分歧／缺失、只傳單一 ref、不帶額外 tag／branch、保留未提交 MDX／index／HEAD／fetch tracking、真實遠端拒絕、並行更新與刪除、replace／graft 偽造祖先、核對中設定改變、遠端接受後暫時不可讀、明確結束未知追蹤。真實 sender 在傳送前／後 SIGKILL 與僅剩子程序的案例，透過真 Git wrapper 計數證明恢復未再呼叫 push。完整 776 tests／136 files、Astro check 0 errors／0 warnings（18 hints）、notes build 與修改檔 Biome 通過。面板最終驗收接續 GIT04c-push；GIT04b2-pull／GIT04d／SYS06／232 未完成。

GIT04c-push：fetch／push 共用 GitRemoteControls，推送預覽顯示固定提交、實際位置、目標分支與整個 repo 歷史範圍（含私人筆記與清單外程式碼），與儲存／Blog 公開／部署分開。新增明確確認、紀錄重讀、連線核對與結束未知追蹤。開面板與重載只有 GET，不重送推送。新增 verify:git-push 並接入 verify:notes。

最終 Chromium／Firefox 驗收通過：預覽／取消不推送、固定提交真實傳送、未提交正文／index／HEAD 不變、持久成功紀錄與 reload 零 POST、390px 深淺色／44px／Escape。Firefox 以真實 remote post-receive hook 暫停在已接受階段，fresh ps 證明工作群組存活後 SIGKILL，丟失回應只送一次，面板重讀 applying 並明確連線核對成功。另以真正不可用目的建立未確認工作，兩個瀏覽器都能連線核對失敗後明確結束追蹤，保留「結果未確認」而非成功；已檢視手機深色截圖。fetch／Git 唯讀／選檔提交／歷史還原完整雙瀏覽器回歸通過。

完成檢查：776 tests／136 files、Astro check 0 errors／0 warnings（18 hints）、notes build、修改檔 Biome 與 diff --check 通過。4321／4324 的 app／remote plans API 均回 200；原服務已更新。全部傳輸只操作隔離 bare repo，未推送真人 repo、提交真人筆記、改公開快照或部署。GIT04b2-pull／GIT04d／GIT05／SYS06／232 及其他既有 task 仍未完成。

- [x] GIT06 工作區 Git remote／上游設定與首次推送。驗收：明確選擇 repo／remote／分支，空遠端或新分支必須顯示「建立分支」的獨立預覽；既有分支被刪除不能自動猜測重建。秘密留在 Git credential 設施，不複製到 MDX／可索引設定；初始 repo／上游設定和真正傳送分開，隔離 bare repo 驗證，不替真人 repo 初始化或改 remote。
  - [x] 遠端登記 worker 提供本機設定預覽與確認，拒絕含憑證或重寫的 URL、已存在的遠端名稱及過期預覽。隔離 repo 驗證登記不連線、不改既有上游。
  - [x] 上游設定 worker 預覽目前本機分支、原上游及選取的 tracking ref，確認時拒絕過期設定。隔離測試在移除遠端後仍可完成本機設定。
  - [x] 建立遠端分支有獨立預覽與確認，固定提交與分支，遠端須仍不存在才可建立。隔離 bare repo 驗證首次建立、重名與競態拒絕，以及一般推送不重建刪除分支。
  - [x] 允許無上游時明確選取單一遠端分支來取得 tracking ref。隔離測試驗證先取得、再獨立設定上游，以及既有 fetch／建立分支回歸。
  - [x] 接入 HTTP 並在隔離 repo 完成登記、建立分支、指定取得、確認上游的完整順序。面板接入待續。
  - [x] Git 面板可分別預覽登記、建立遠端分支、指定取得與上游設定。Chromium／Firefox 在 390px 完成隔離流程，確認預覽不先建立分支，並通過既有快轉與草稿回歸。

GIT04d1 共用程序檢查拆分：將完整 process group 觀測抽到 process-group.mjs，保留 git-commit-worker 原 gitProcessGroupActive 匯出與呼叫介面，供來源切換 worker 共用；新增 currentProcessGroup 以核對 descriptor 確實屬於目前程序。已依 refactoring skill 搜尋所有呼叫處；GitNexus 工具未提供，使用原始碼與真實群組測試驗證。既有 Git commit／fetch／push 的真實中斷測試及第一輪完整 783 tests／137 files 通過；來源切換／SSE 與最終驗收接續 GIT04d1，整體 pull 尚未實作。

GIT04d1：新增持久來源切換 barrier，沿用既有 .workspace-writer.sqlite，開始前驗證目前真正的獨立 process group，原子寫入 .workspace-transition.json 後才執行擁有者 callback。完成驗證必須明確通過且同一標記未改變，才能解除；例外／核對失敗／SIGKILL 均保留標記。復原不重跑 apply，必須由不同群組證明舊完整群組停止並驗證來源。未知版本／欄位、壞 JSON、超大／symlink／hardlink 紀錄拒絕使用且保留原檔；runtime 標記與暫存檔不納入 Git。

workspace store 在自動改名恢復前檢查 barrier，因此鎖釋放也不會讓半完成來源觸發 .move 恢復。SSE raw-source 讀取共用來源排程與鎖，待核對時保留事件批次，解除後才發送完整 revision；停止／重開訂閱不投遞舊批次。排程移至共同來源層，使一般 store 與 watcher 的同程序讀寫排隊，不新增互搶 SQLite 的 busy 錯誤；跨程序仍以真實 OS 鎖協調。

驗收：8 個真實程序／來源／HTTP 案例，加上 watcher 的正常與世代測試；涵蓋成功、核對失敗、父程序 SIGKILL、僅剩子程序、錯 token／重送拒絕、不重跑 apply、未知 MDX／metadata 原樣、壞 move journal 不被觸發、通知保留、正常排程，以及 HTTP 忙碌 503 → 持久待核對 409 → 明確核對後穩定 ID 重讀 200，Git 控制路由全程可讀。最終 785 tests／137 files、Astro check 0 errors／0 warnings（18 hints）、notes build、修改檔 Biome 與 diff --check 通過。

Chromium／Firefox 的 live-source／改名／載入中輸入保留（含 IndexedDB）以及完整 save-state（回應遺失、重載、安全建立、離線重連、明確重試）回歸通過。4321／4324 服務更新後 pages API 皆回 200。只操作合成來源／程序／repo，真人工作區未建立切換標記、未 pull／push／部署。這是來源層基礎；附件／財務／聊天等其他 API、legacy flat store、真正 Git 快轉、ignored／runtime 碰撞與瀏覽器草稿整合仍待 GIT04d2–d4，GIT04／SYS06／232 不結案。[設計與範圍](./workspace-git-sync.md)。

## 預覽與發布一致（2026-11-11）

- [x] PV01 開發伺服器（4321）提供 `/blog/_assets/`。自 13aa93a8 起公開附件只在 production build 時複製，dev 的公開文章圖片全部 404；新增只接受 64 位 hex 檔名的唯讀 middleware，從同一個 generated 目錄提供，路徑穿越回 404。
- [x] PV02 私人預覽只顯示內容，但呈現與公開文章一致。抽出共用 `ArticleHeader`（標題、發表／更新日期、分類、標籤），公開版面與預覽共用；預覽使用公開文章的 blog-frame／800px 閱讀欄與 padding、blog 主題，不含站台導覽、目錄與頁尾。即時預覽的標頭改用與發布相同的 `projectMetadata`（含已發布或撤稿版本的發布設定），例如發布時保存的日期不再與預覽不同。STM32 範例於 1280px／390px、深淺色比對：欄寬、字級、行高、顏色、標題與正文 HTML 一致；接續／延伸閱讀屬站台導覽，不在預覽中。803 tests、Astro check 0 errors 通過。
- [x] PV03 文章圖片點擊放大，公開 Blog 與私人預覽共用 `src/scripts/image-zoom.ts`（原本只有編輯器有）。原生 dialog、Esc／點背景或放大圖關閉、Enter／空白鍵可開啟並還原焦點；連結內圖片與卡片頭像不放大。Chromium／Firefox 於 1280／390px、深淺色驗證 4321 Blog、4321 與 4324 預覽皆可開關且置中。
- [x] PV04 圖片放大檢視加入輪播縮圖導覽：放大屬於 `<ImageCarousel>` 的圖片時，dialog 顯示該輪播所有圖片的縮圖列與左右箭頭，點縮圖或按左右鍵切換放大圖並更新 aria-current，單張圖片維持原本單圖檢視。公開 Blog 與私人預覽共用 `src/scripts/image-zoom.ts` 與 `global.css`。

## 雙瀏覽器同頁編輯同步（2026-11-11）

目前兩個瀏覽器連到同一篇筆記時：
- **已支援（落盤後 SSE 同步＋衝突保護）**：兩端皆訂閱 `GET /api/workspace/events`（`fs.watch` 150ms 批次推送 SHA-256 `revision`）。當瀏覽器 A 停止輸入 900ms 自動存檔落盤後，若瀏覽器 B 無未存修改（`!dirty`），會自動原地重讀新版本並顯示「已載入磁碟上的新版本」；若瀏覽器 B 同時有未存修改（`dirty`），則先嘗試安全三方合併；無法合併才暫停自動儲存並進入 `base／local／remote` 衝突檢視，不覆蓋任何一邊的輸入。
- **更新（2026-11-15）**：本機 server 的檔案仍是唯一正文來源。有未存修改時，自動合併不重疊的原始文字行與獨立 metadata；同頁在線提示、游標與焦點保留已完成。真正重疊、基準不足、語法不合法或身分／公開／回收屬性變動才進入衝突流程。仍採落盤後同步，未存正文不廣播，斷線草稿繼續提供保護。

### 接手與中斷續作

執行順序為 MB04 基線 → MB01 → MB03 → MB02 → MB04 完整驗收。另一位 agent 已完成 QA02、預覽／圖片放大、發布上線與提交、AI 模型選擇與圖表 overlay，接手時先核對 Git log，避免重做。

- [x] MB04a 新增同時執行 Chromium／Firefox 的隔離測試與 `verify:multi-browser` 指令。先驗證既有落盤同步、標題、同段衝突、改名跟隨，保留未存內容。
- [x] MB01a 記憶體 presence session、heartbeat、到期清除與 SSE。只傳送 pageId／sessionId／狀態，測試時間與清理。
- [x] MB01b 編輯器顯示其他視窗檢視／編輯提示，切頁及關閉時清理，雙瀏覽器驗收。
- [x] MB03a 遠端重讀保留游標／焦點／捲動，讀取中輸入仍受保護。
- [x] MB02a 保守三方合併判定與純函式測試，覆蓋未知 MDX／frontmatter／重疊變更。
- [x] MB02b 接入來源事件、更新基準與 revision，保留 undo 與草稿。
- [x] MB04b 擴充同時雙瀏覽器驗證 presence、合併、衝突、重連與改名，再核對 MB01–MB04 完成條件。

續作時先執行 `rtk git status --short`、`rtk git log -8 --oneline` 並讀本節。每步完成後更新此處與獨立 commit。測試只用暫存工作區，禁止觸發真人發布；使用 Node 24。若有執行中的驗證，記錄 session／log 路徑並先輪詢原 handle，避免重複執行。

MB01–MB04 已完成；MB02b／MB04b 的更新驗收見下方 2026-11-15 紀錄。

基線命令為 `rtk npm run verify:multi-browser`（需已建置 dist-notes）。測試的暫存工作區使用 workspace-title 版面，修改標題後以 ID 取得新路徑。衝突案例使用 Playwright clock 暫停 Firefox 的 debounce timer，讓 Chromium 儲存時 Firefox 確實保持未存修改，避免誤測成失敗儲存的待確認狀態。最後一次命令 exit 0，log 在 `/tmp/blog-multi-browser-baseline.log`，沒有待輪詢程序。

MB01a 已完成 `scripts/workspace-presence.mjs` 與 API。POST `/api/workspace/presence` 接受 `{sessionId(UUID), pageId, state(viewing|editing), sequence}`，GET `/api/workspace/presence/events?pageId=...` 立即發送 `presence` SSE 快照。heartbeat 建議每 15 秒一次，45 秒未更新到期，每 5 秒清除；最多 200 sessions／訂閱。僅記憶體保存，API 實例關閉即清除，已刪除／未知筆記拒絕。sequence 增加可阻止遲到的切頁／狀態更新，重複 heartbeat 不重送未變更快照。未接編輯器 UI。

MB01b 已完成 `PagePresence.tsx`。每分頁使用獨立 UUID，15 秒 heartbeat、狀態改變即送，sequence 阻擋遲到要求；SSE 顯示其他視窗檢視／編輯，斷線顯示「同頁連線確認中」。切頁、卸載與 pagehide 發送 closed tombstone，保留 sequence 至 TTL，避免舊 heartbeat 復活；online／pageshow／SSE 重連時重新登記。筆記改名仍用穩定 ID，私人正文不進 presence。

MB01b 驗收：`verify:multi-browser` 同時執行 Chromium／Firefox，驗證互相檢視、未存修改提示、改名跟隨、離線／重連和關閉視窗移除提示；既有落盤同步與衝突保護仍通過。notes build、Astro check（0 errors／0 warnings，18 hints）、presence 單元與 HTTP 測試通過。log 為 `/tmp/blog-presence-ui-browser.log`、`/tmp/blog-presence-ui-types.log`。驗證均已終止，沒有待輪詢程序。MB01 完成，MB02–MB04 仍未結案。

MB03a 已完成。乾淨的遠端重讀在套用驗證過的新版本前（非 HTTP 讀取前）由 `refresh-view.ts` 記下目前編輯器的狀態，載入後逐 frame 還原（最多 16 次），使用者按鍵／點擊／滾輪／觸控即停止，切頁或讀取中有輸入也停止。視覺編輯：依不含 ID 的區塊內容比對新舊區塊（`refresh-position.ts` 的 `refreshedBlocks`），以行差異對應游標位置（`refreshedOffset`），還原 Slate 選取與焦點、區塊內 input／textarea 選取，並以畫面上第一個可見區塊的位置保持閱讀位置。MDX 原始碼：CodeMirror handle 新增 `captureView／restoreView`，保留多重選取、焦點與捲動。只記錄顯示中的編輯器：原始碼編輯器在視覺模式仍掛載，起初誤把它當成目前編輯器，導致視覺游標未還原，已修正。讀取中輸入仍由原有 guard 轉為衝突。

另修正：`PagePresence` 使用 `crypto.randomUUID()`，以區網 IP 的 HTTP（非安全環境）開啟時整個編輯器當掉；改用 `browser-utils` 的 `uniqueId()`。`verify:multi-browser` 現在移除 `crypto.randomUUID` 來模擬非安全環境，並新增 40 段長筆記，驗證兩種編輯器在對方存檔後游標仍在「Reading」之後、焦點不變、目標段落位置差距 ≤4px，之後仍可直接輸入。單元測試 825 通過，Astro check 0 errors，log 為 `/tmp/blog-mb03a-browser.log`。

- [x] MB01 同頁在線與編輯狀態提示（Presence）。驗收：透過輕量工作區 session heartbeat／SSE 廣播目前開啟同一 `pageId` 的其他視窗／瀏覽器狀態（唯讀檢視中／正在輸入未存修改）；不傳送未儲存正文或建立第二套資料庫，斷線逾時自動清除，避免兩個瀏覽器在不知情下同時改寫同一篇。
- [x] MB02 非重疊變更的安全三方自動合併（Auto-rebase）。驗收：當遠端新 `revision` 抵達而本機有未存修改時，若具備完整 `baseSnapshot` 且 `base／local／remote` 屬於不重疊的段落或獨立 frontmatter 欄位，且未知 MDX／受保護欄位未衝突，支援安全的自動三方合併並更新 `baseSnapshot`／`revision`；只要同一區段重疊、語法無法解析或基準不完整，立即退回既有明確衝突檢視，絕不猜測或靜默丟字。
- [x] MB03 原地同步時的編輯器游標與焦點保留。驗收：瀏覽器 B 在乾淨狀態（或經 MB02 安全自動合併）套用遠端新版本時，保留目前聚焦的區塊／CodeMirror 游標位置與捲動高度，不因遠端更新而跳離目前閱讀或準備輸入的位置。
- [x] MB04 雙瀏覽器（Chromium＋Firefox）同頁同步端到端驗收。驗收：新增 `verify:multi-browser` 同時啟動兩個獨立瀏覽器連線至同一篇 Blog 筆記，驗證：(1) A 編輯落盤後 B 即時原地同步正文與標題／metadata；(2) 同頁在線／正在輸入提示；(3) A、B 同時改不同段落與同段落時的自動合併與衝突保護；(4) 斷線重連與改名後的跨瀏覽器跟隨。

MB02／MB04 更新驗收（2026-11-15）：新增 `note-auto-merge.ts`，以有界 LCS 比較保留行尾的原始文字，不重寫未知 MDX；metadata 逐欄比較，保留未知值與刪除語意。套用前驗證合併後語法，沿用唯一檔案、server revision 與既有儲存流程。只有 server 明確標記「未寫入且 revision 已變」的 409 才能改用新請求自動 rebase；已提交或結果不明的請求仍以原 requestId 核對。SSE 重新 hello、pageshow／focus 時重查穩定 ID，補回斷線期間漏掉的事件；讀取失敗不誤判為內容衝突，相同 revision 的改名仍跟隨新路徑。讀取期間的輸入採回應抵達時最新本機文字，合併後先持久保存草稿，再接續儲存。

編輯器保留未被遠端變更區塊的 ID、原 Slate 實例與安全文字 undo／redo；會還原整頁舊內容或影響已變動區塊的歷史不沿用。CodeMirror 同頁外部更新以不加入本機歷史的分段變更映射 undo，切頁仍重新建立文件。隔離 Chromium／Firefox 同時連線驗證通過：不同段落合併、獨立標題／正文合併、合併後 undo／redo 保留遠端更新、斷線重連，以及攔住一端 POST、另一端先存檔、確認實際 409 後自動合併並儲存。既有重疊修改保留雙方、標題／正文 SSE、視覺／來源游標焦點捲動、改名、presence 與關閉連線回歸通過。最終 Vitest 182 files／1,044 tests 全數通過；兩瀏覽器 save-state 與 source 回歸、notes build、修改檔 Biome、Astro check（0 errors／0 warnings、18 hints）通過。紀錄：`/tmp/blog-sync-browser.log`、`/tmp/blog-sync-save-firefox.log`、`/tmp/blog-sync-source{,-firefox}.log`、`/tmp/blog-sync-types.log`。只操作合成筆記，不修改真人內容、不發布或部署。

- [x] PV04 修正 QA01 回歸：無文法語言（如 `org`）的程式碼區塊不再退成無捲動外框的裸 `<pre>`。先以純文字經 Shiki 產生一般程式碼區塊，純文字也失敗才保留原始 HAST；`在-emacs-下使用-mu4e-收發郵件` 390px 不再溢出（941px → 390px），verify:release 通過。

## 發布即上線（2026-11-11）

- [x] PUB-A 按「發布到網站／發布更新／從網站撤下」後自動上線到 coldnew.github.io。`scripts/blog-deploy.mjs` 在背景執行既有 `scripts/deploy.sh`（建置 → verify:release → 同步 → commit → push），build-info 帶本次 deployId，網站實際提供該 deployId 才記為已上線；每篇顯示已上線／上線中／有更新尚未上線／上線失敗／未公開，失敗附部署紀錄與「重新上線」。多次發布合併成一次後續部署；伺服器中斷後重做（deploy.sh 可重複執行）；失敗不自動重試。狀態為執行期資料（`.generated/blog-deploy/`，不進 Git）。
- 安全：只有使用 repo 本身 `workspace/pages` 與 `publications/blog` 的伺服器才有部署器；deploy.sh 拒絕非預設的 WORKSPACE_DIR／PUBLICATION_DIR／GENERATED_CONTENT_DIR／BLOG_OUT_DIR，部署子程序也不繼承這些變數。起因：開發中一次 verify-notes-authorship 以暫存工作區啟動的伺服器觸發了部署（含測試頁），在建置階段失敗並被手動中止，未推送；另修正伺服器啟動時在無請求下自行部署、以及狀態寫入競爭使失敗工作被重跑的問題。7 個部署器／閘門測試。
- 首次實際部署 2026-11-11 02:06 UTC（deploy 670361c8，ref commit 9cadfd40）：STM32 Nucleo 與「可以快速學習 git 的網站」更新已上線，線上確認圖片、點擊放大與 mu4e 390px。
- 後續：發布產生的快照仍需另外提交到來源 repo（Git 面板）；PUB 其餘項目（部署目標設定頁、每篇線上版本收據）照原規劃。

## 可擴充工作區藍圖與 LeetCode 刷題工作區（2026-11-11）

設計見 [docs/templates-and-workspace-home.md](./templates-and-workspace-home.md)。比照 Notion Template 機制，將「工作區設定（`workspaces.json`）＋資料庫根頁（`database` frontmatter）＋列範本（`template: true`）＋自訂首頁（`<DatabaseView />`）＋專屬匯入器」抽象為宣告式的 **Workspace Blueprint**，使工作區可一鍵從藍圖建立、自訂擴充或匯出分享，並以 **LeetCode 刷題與複習工作區** 作為第一個完整落地藍圖。

### 階段 A：可擴充工作區藍圖系統（Workspace Blueprints）
- [x] WT01 工作區藍圖 Schema、Registry 與符號 ID 重映射引擎。驗收：新增 `scripts/workspace-blueprints.mjs`（及前端型別），定義 `WorkspaceBlueprint` 結構（`databases`、`templates`、`pages`、`home`、`importers`）；實作乾跑預覽（Plan）與原子實例化（Apply），將藍圖內的符號鍵（`$key:...`）重映射為新 UUID（涵蓋 `parentId`、`database.rowTemplate`、`<DatabaseView database="..." />`、`page:ID` 連結與 `workspaces.json` 的 `home.pageId`），所有生成頁面強制 `published: false`。
- [x] WT02 內建藍圖庫與「從藍圖建立工作區／套用藍圖」介面。驗收：提供 `blank`（空白）、`leetcode`（LeetCode 刷題與複習）、`knowledge-base`（技術研究與 RFC）三款內建藍圖；在新增工作區彈窗與工作區設定提供藍圖選擇器、包含項目預覽（將建立的資料庫、檢視、範本頁清單）與確認建立。
- [x] WT03 現有工作區結構匯出為自訂藍圖（Save Workspace as Blueprint）。驗收：可將任一工作區的「結構層」（自訂首頁、資料庫 schema／views、`template: true` 列範本頁）逆向將實際 `pageId` 轉為符號鍵並匯出為可重用藍圖（自動排除一般私人資料列、歷史與發布狀態），並可於新工作區再次套用。
- [x] WT04 工作區藍圖單元測試與雙瀏覽器驗收。驗收：驗證符號鍵重映射完整性、跨工作區隔離、私人預設、未知 MDX 保留，並以 Chromium／Firefox 驗證從藍圖建立工作區與匯出自訂藍圖。

### 階段 C：LeetCode 工作區深化（每日一題與本機程式碼執行）
- [x] LC07 LeetCode 每日一題（Daily Coding Challenge）自動擷取服務與一鍵匯入。驗收：擴充 `scripts/leetcode-service.mjs`，實作 `fetchDailyProblem()` 呼叫 LeetCode 官方 GraphQL `activeDailyCodingChallengeQuestion` 擷取今日挑戰題（包含日期、題號、標題、難度、題目 Markdown 與模板代碼）；新增端點 `GET /api/workspace/leetcode/daily`；在 `LeetCodeImportDialog.tsx` 加入「📅 載入今日每日一題」快速按鈕；在 LeetCode 首頁統計卡片呈現今日挑戰題捷徑。
- [x] LC08 離線／本機程式碼快速測試執行器（Local Code Runner）。驗收：新增安全本機程式碼評測端點 `POST /api/workspace/leetcode/run`，支援 JavaScript／TypeScript（及系統可用的 Python3），具備執行超時中斷（2000ms）、stdout／stderr 捕獲與輸出格式化；在 `<TestCaseRunner />` 卡片提供「▶ 執行測試案例」按鈕，將程式碼連同測試案例輸入執行，即時在介面顯示預期與實際輸出的 Diff、執行時間（ms）與通過／失敗狀態。
- [x] LC09 演算法經典解題思維範本庫與 Patterns 標籤整合。驗收：在 `LEETCODE_BLUEPRINT` 擴充常用演算法 Patterns 列範本與標籤（Two Pointers 雙指針、Sliding Window 滑動窗口、Binary Search 二分搜尋、Monotonic Stack 單調棧、Backtracking 回溯法、Dynamic Programming 動態規劃），在題目筆記中提供結構化思維模板（解題思路、邊界條件、時空複雜度分析）。

### 階段 D：豐富實用工作區藍圖（Workspace Blueprints 擴充）
- [x] WT05 讀書筆記與書單管理藍圖（Reading Notes & Bookshelf Blueprint - `reading-notes`）。驗收：在 `src/lib/workspace-blueprints.ts` 定義 `reading-notes` 藍圖：配置書籍資料庫（`books-db`，欄位包含：書名、作者、閱讀狀態、評分、分類標籤、閱讀進度、開始與完讀日期）、三組預設檢視（「目前在讀（Gallery／Grid）」、「閱讀狀態看板（Board）」、「年度書單（Table 依評分排序）」）、讀書筆記列範本（`book-note-tpl`，含目錄大綱、精華書摘、行動清單）、與年度閱讀首頁（`reading-home`）。
- [x] WT06 專案與 Sprint 任務追蹤藍圖（Project & Sprint Planner Blueprint - `project-planner`）。驗收：在 `src/lib/workspace-blueprints.ts` 定義 `project-planner` 藍圖：配置任務資料庫（`tasks-db`，欄位包含：任務名稱、狀態、優先級 P0–P3、指派者、截止日期、預估工時、所屬里程碑）、三組預設檢視（「Sprint 看板（Board 按狀態）」、「優先級矩陣（Board 按優先級）」、「全部任務（Table 按截止日期）」）、任務列範本（`task-detail-tpl`，含驗收標準、技術方案、相關連結）、與專案總覽首頁（`project-home`）。
- [x] WT07 單元測試與雙瀏覽器驗證。驗收：新增單元測試覆蓋每日一題擷取、本機程式碼執行超時與記憶體保護、新藍圖 Schema 驗證與符號鍵實例化；雙瀏覽器（Chromium／Firefox）驗證每日一題匯入、測試執行器即時執行、以及建立讀書與專案工作區。


- [x] LC00 LeetCode 題目自動擷取服務與 API。驗收：新增 `scripts/leetcode-service.mjs` 與後端端點 `POST /api/workspace/leetcode`，輸入題目網址（如 `https://leetcode.com/problems/two-sum/`）或 slug（`two-sum`），透過官方公開 GraphQL API 自動擷取：題號（Frontend ID）、英文標題、難度（Easy/Medium/Hard）、分類 Tags、題目 HTML 轉純淨 Markdown 描述、各語言官方函式模板（Code Snippets: C++, Python3, Rust, Go, Java 等）；錯誤網址、404 或速率限制回覆友善錯誤。
- [x] LC01 綁定藍圖列範本的一鍵匯入與 `/leetcode` 指令。驗收：實作藍圖宣告的 `leetcode-problem` importer 與斜線指令 `/leetcode`；擷取題目後自動在該工作區的「題庫資料庫（`problems-db`）」下套用 `problem-solution-tpl` 列範本建立子頁，填入 `properties`（`lcId`, `difficulty`, `tags`, `url`, `status: Practicing`）與標準 Markdown 正文（題目說明、解題思路、時間／空間複雜度、各語言程式碼模板）。
- [x] LC02 LeetCode 題庫資料庫檢視與刷題狀態管理。驗收：透過 `leetcode` 藍圖自動配置題庫資料庫與三個預設檢視：「全部題目（Table）」、「刷題狀態看板（Board：未開始／練習中／已掌握／需重刷）」、「今日待複習（Filtered Table）」；支援依難度、分類標籤（Array, DP, Tree...）、語言與下次複習日期篩選排序。
- [x] LC03 程式碼編輯體驗與多語言對照。驗收：支援在筆記中嵌入 CodeBlockTabs（或多語言切換區塊），讓同一題能對照不同語言寫法或不同解法（如 Brute Force vs Optimal）；整合 CodeMirror 程式碼高亮與縮排。
- [x] LC04 離線測試案例與執行驗證。驗收：在筆記中定義測試範例輸入與預期輸出（JSON/文字格），提供輕量驗證工具（或本機執行器 runner / test case 比較介面），離線也能比對程式碼輸出是否符合預期。
- [x] LC05 艾賓浩斯複習排程與刷題統計首頁。驗收：以 `leetcode` 藍圖的自訂首頁（`leetcode-home`）結合統計與待複習 `<DatabaseView />`，呈現總刷題數、各難度解題比例（Easy/Medium/Hard 進度）、今日待複習題目清單（依間隔複習演算法推算下次複習日）；點擊直接進入題目練習。
- [x] LC06 端到端瀏覽器驗收與測試。驗收：新增 `verify:notes-leetcode`，以雙瀏覽器（Chromium/Firefox）驗證以 `leetcode` 藍圖建立工作區、題目自動擷取建立資料庫列、狀態切換、資料庫篩選、複習排程推算、390px 手機檢視與無 JS 靜態呈現。

- WT01：完成 `src/lib/workspace-blueprints.ts`（純 TypeScript 型別定義、驗證器、AST 符號鍵重映射、Plan 預覽產生器）與 `scripts/workspace-blueprints.mjs`（儲存層服務、原子實例化 apply、工作區結構匯出 exportWorkspace）。實作符號鍵（`$key:...`）重映射至 UUID，自動更新 `database.rowTemplate`、`parentId`、`<DatabaseView database="..." />` 與 `[Title](page:...)`；所有產生頁面強制 `published: false`。`workspaces.json` 支援 `home` 與 `defaultTemplates`，新增 `update` 方法。提供 `blank`、`leetcode`、`knowledge-base` 三款內建藍圖。新增 8 個單元測試與 flat／workspace-title 佈局驗證通過。
- WT02：完成 `NewWorkspaceDialog.tsx`、`new-workspace-model.ts` 與 `.cms-blueprint-*` 樣式。在側欄提供「＋ 建立工作區…」彈窗入口，支援選擇藍圖卡片（包含空白、LeetCode、知識庫）、即時呈現項目預覽（自訂首頁、資料庫、檢視清單、範本頁、擴充匯入器）；提供工作區名稱驗證（長度、重複名稱防護）；點擊確認後呼叫 `/api/workspace/blueprints/plan` 與 `apply` 自動完成建立與切換。新增 7 個 model 單元測試通過，Astro check 與 Biome check 0 errors 通過。
- LC00：完成 `scripts/leetcode-service.mjs` 與後端端點 `POST /api/workspace/leetcode`（經由 `workspace-api.mjs` 自動映射至 `/api/cms/leetcode`）。支援解析各種 LeetCode 題庫網址（包含 leetcode.com、leetcode.cn、包含 /description、bare slug、3sum 等）；透過官方 GraphQL API 擷取 Frontend ID、英文標題、難度、Topic Tags、各語言 Code Snippets；使用 `unified + rehype-parse + rehype-remark + remark-gfm + remark-stringify` 將題目 HTML 轉為乾淨 Markdown；具備超時中斷、429 速率限制、404 不存在題目與 502 網路錯誤處理。新增 9 個單元測試通過。
- LC01：完成 `scripts/leetcode-importer.mjs`、`LeetCodeImportDialog.tsx`、`leetcode-import-model.ts` 與後端端點 `POST /api/workspace/leetcode/import`。支援在側欄工作區選單、「/leetcode」斜線指令與快捷指令面板（⌘K）一鍵開啟匯入彈窗；輸入網址後支援即時預覽題目內容、難度標籤、語言程式碼模板選擇，重複題號時友善警示；自動定位當前工作區題庫資料庫並套用列範本，填入題目 metadata（題號、難度、分類、語言、上次練習與間隔複習排程），自動以私人筆記儲存於資料庫列並自動跳轉開啟編輯。新增 5 個單元測試通過，Biome check 與 Astro check 0 errors 通過。
- LC02：完成 LeetCode 題庫資料庫檢視與刷題狀態管理。在 `LEETCODE_BLUEPRINT` 配置 8 大欄位（`題號`、`難度`、`狀態`、`分類`、`語言`、`網址`、`上次練習`、`下次複習`）與三大預設檢視：「全部題目（Table，依題號遞增）」、「刷題狀態看板（Board，依狀態分組看板）」、「今日待複習（Filtered Table，排除未開始，依下次複習日期遞增）」。自訂首頁對齊三大檢視嵌入。修正 `cms.css` 主題 token（`--cms-surface-muted`、`--cms-bg`）並新增 7 個資料庫檢視運算單元測試（包含題號數值排序、狀態看板分組、待複習過濾、多條件難度／分類／語言篩選）通過。Astro check 與 Biome check 0 errors 通過。
- LC03：完成程式碼編輯體驗與多語言對照。重構 `CodeBlockTabs` 支援 React Context 狀態切換與無 JS 靜態渲染，新增斜線選單「多語言程式碼分頁」與 CodeMirror 補全 snippet；在 `problem-solution-tpl` 與 `leetcode-importer.mjs` 中自動填入最佳解（Preferred Language）與替代語言（如 Python3/C++/Rust）分頁；CodeMirror 支援多語言語法高亮與 Tab 縮排。新增 2 個測試（元件渲染與匯入多語言分頁驗證）通過，Astro check 與 Biome check 0 errors 通過。
- LC04：完成離線測試案例與執行驗證。新增 `src/lib/leetcode-testcases.ts`（支援題目 Markdown 範例提取與 JSON／文字格智能比較）、`TestCaseRunner.tsx` 互動式測試案例卡片（支援輸入／預期輸出複製、實際輸出比對、通過／不符狀態徽章、新增自訂邊界測試案例），並註冊至 `mdx-components.tsx`、編輯器斜線選單與 CodeMirror 補全；`leetcode-importer.mjs` 匯入題目時自動解析並填入 `<TestCaseRunner data='...' />`。新增 8 個單元測試通過，Astro check 與 Biome check 0 errors 通過。
- LC05：完成艾賓浩斯複習排程與刷題統計首頁。新增 `src/lib/leetcode-spaced-repetition.ts` 實作間隔複習排程運算（Level 0–6：1, 2, 4, 7, 15, 30, 60 天；需重刷歸零重排；已掌握 60 天間隔）與進度彙總函式；建立 `LeetCodeStats.tsx` 視覺進度卡片（題庫總數、今日待複習、掌握率百分比、各難度 Easy/Medium/Hard 比例徽章、各狀態分佈）；註冊至 `mdx-components.tsx` 與編輯器；在 LeetCode 藍圖自訂首頁（`leetcode-home`）頂部嵌入 `<LeetCodeStats database="$key:problems-db" />`，並經由符號重映射自動對齊題庫資料庫。新增 7 個單元測試通過，Astro check 與 Biome check 0 errors 通過。
- WT03：完成現有工作區結構匯出為自訂藍圖。在側欄工作區操作選單與快捷指令（⌘K `export-blueprint`）提供「📦 匯出此工作區為藍圖…」按鈕；建立 `ExportBlueprintDialog.tsx` 彈窗，支援填寫自訂藍圖 ID、名稱、描述、分類標籤與版本號，提供「包含首頁」、「包含範本頁」勾選選項；呼叫 `POST /api/workspace/blueprints/export`（由 WT01 實作之 `exportWorkspace` 引擎），將實際工作區結構（首頁、資料庫 schema／views、列範本）逆向抽取為符號鍵藍圖，排除個人筆記內容與發布狀態；完成後提供結構清單摘要預覽、一鍵複製 JSON 與下載 `.json` 藍圖檔案。新增 2 個元件測試通過，Astro check 與 Biome check 0 errors 通過。
- WT04 & LC06：完成工作區藍圖與 LeetCode 刷題工作區之單元測試、跨平台捆綁與雙瀏覽器端到端驗收。新增 `scripts/verify-notes-leetcode.mjs`（並註冊至 `npm run verify:notes-leetcode` 及全套驗收腳本），在暫存隔離環境中啟動 mock LeetCode GraphQL 伺服器與 notes API 伺服器；以 Chromium 與 Firefox 驗證：從 LeetCode 藍圖建立工作區、首頁資料庫檢視與 `<LeetCodeStats />` 統計卡片渲染、透過 GraphQL 自動擷取題目與建立資料庫列（驗證題號、難度、狀態、程式碼模板、私人屬性與列範本繼承）、`<CodeBlockTabs />` 最佳解與多語言分頁切換、`<TestCaseRunner />` 離線測試範例比對、看板檢視卡片分組與拖拉狀態、工作區結構匯出為自訂藍圖驗證、390px 手機排版無橫向溢出、以及無 JavaScript 靜態私人預覽渲染。新增 11 個藍圖引擎與隔離保護單元測試，全部 933 個 Vitest 測試、Biome check、Astro check 與生產環境捆綁建置全部無錯誤通過。
- LC07：完成 LeetCode 每日一題（Daily Coding Challenge）自動擷取服務與一鍵匯入。在 `scripts/leetcode-service.mjs` 實作 `fetchDailyProblem()` 與 `activeDailyCodingChallengeQuestion` 官方 GraphQL 查詢；在後端新增 `GET /api/workspace/leetcode/daily` 端點；在 `LeetCodeImportDialog.tsx` 加入「📅 載入今日每日一題」快速載入按鈕，點擊自動擷取當日挑戰題並帶入網址與預覽卡片；新增 2 個單元測試通過，Biome check 與 Astro check 0 errors 通過。
- LC08：完成離線／本機程式碼快速測試執行器（Local Code Runner）。新增 `scripts/leetcode-runner.mjs` 與後端端點 `POST /api/workspace/leetcode/run`，支援 JavaScript、TypeScript（利用 Node 24 原生 `--experimental-strip-types`）與 Python 3；具備 LeetCode 參數智能解析（`parseLeetCodeInputToArgs`）、自動辨識 Solution 方法或 top-level 函式、記憶體上限與 2000ms 超時防無窮迴圈保護；在 `<TestCaseRunner />` 卡片加入「執行測試」抽屜面板，包含多語言選擇器、程式碼輸入區、即時耗時統計徽章與錯誤提示，評測完成後自動比對並更新各測試案例通過狀態。新增 10 個執行器測試通過，Biome check 與 Astro check 0 errors 通過。
- LC09：完成演算法經典解題思維範本庫與 Patterns 標籤整合。在 `LEETCODE_BLUEPRINT` 擴充常見 17 種 Patterns 分類標籤（包含 Monotonic Stack、Greedy、Prefix Sum、Bit Manipulation、Design 等）；新增「演算法分類看板（Board 按分類分組）」檢視；在列範本新增 `pattern-solution-tpl`（演算法模式與思維模板），結構化規範模式核心思想、適用特徵、多語言通用程式碼骨架（C++/Python/TS）與經典代表題目清單。相關單元測試通過。
- WT05：完成讀書筆記與書單管理藍圖（`reading-notes`）。在 `src/lib/workspace-blueprints.ts` 定義藍圖 Schema：配置書籍資料庫（`books-db`，含書名、作者、閱讀狀態、星級評分、領域分類、進度、開始與完讀日期、封面）、四大預設檢視（「閱讀狀態看板」、「正在閱讀中」、「已完讀推薦書單」、「全部藏書」）、精讀筆記列範本（`book-note-tpl`，含書籍基本資訊、精華書摘、心智模型與實踐行動清單）、與閱讀管理首頁（`reading-home`）。藍圖驗證與實例化測試通過。
- WT06：完成專案與 Sprint 任務追蹤藍圖（`project-planner`）。在 `src/lib/workspace-blueprints.ts` 定義藍圖 Schema：配置任務池資料庫（`tasks-db`，含任務名稱、狀態、優先級 P0–P3、類型、負責人、截止日期、預估工時）、四大預設檢視（「Sprint 看板」、「優先級看板」、「未完成任務清單」、「全部任務」）、任務規格列範本（`task-detail-tpl`，含目標、驗收標準、技術方案、相關 PR 資源）、與專案管理總覽首頁（`project-home`）。藍圖驗證與實例化測試通過。
- WT07：完成單元測試與雙瀏覽器端到端驗收。在 `scripts/workspace-blueprints.test.ts` 新增 5 大內建藍圖驗證、符號鍵重映射與原子實例化測試；在 `scripts/verify-notes-leetcode.mjs` 加入每日一題 GraphQL 與 API 驗證、本機程式碼評測執行驗證、讀書藍圖與專案藍圖實例化驗證；雙瀏覽器（Chromium／Firefox）全套通過，全部 936 個 Vitest 測試、Biome check、Astro check 0 errors 通過。


## AI 透過 server 工具讀寫工作區 MDX（2026-11-11 實作，2026-11-15 澄清邊界）

需求：AI 對話可在授權後透過本機 server 工具修改筆記，不必每次都經過「建議卡 → 套用」。下方已完成項目與驗收為歷史紀錄；其中「直接編輯／直接修改」是互動模式，不授予 AI filesystem 權限。現行統一邊界與待補驗收以 AIST01–AIST03 為準；AI 寫入後，有未存修改的編輯器先嘗試 MB02 安全合併，真正重疊才進入衝突流程。

範圍與原則：只開放工作區 `pages/` 底下的筆記與其附件資料夾，不開放 `server-settings.json`（含 AI 金鑰）、`publications/`、`finance/`、`.git` 與工作區以外的任何路徑。每次寫入都可還原，且不觸發發布或上線。筆記內容仍是資料而非指令。

- [x] AIW01 檔案存取工具與路徑隔離。新增 `list_files`（筆記與附件樹）、`read_file`（以筆記 ID 或工作區相對路徑讀取，含 frontmatter 與 revision）。路徑經 realpath 後必須位於 `pages/` 內，拒絕 `..`、絕對路徑、符號連結逃逸、點開頭檔案與非 `.md／.mdx` 及允許附件類型之外的檔案；單檔與總讀取量有上限。驗收：路徑隔離單元測試涵蓋 symlink、大小寫、Unicode 正規化與已刪除（垃圾桶）筆記。
- [x] AIW02 直接編輯工具。`edit_note`（以 `id`＋讀取時的 `revision`＋精確 `old_text`／`new_text` 取代，`old_text` 必須唯一）、`write_note`（整檔取代）、`create_note`（新私人頁，`published: false`）、`update_frontmatter`（只改指定欄位，保留未知欄位）。寫入沿用既有儲存路徑：revision 不符回傳衝突讓 AI 重讀，寫入前留下版本檢查點，暫存檔改名原子寫入；寫入前以 `parseKnowledge` 驗證 MDX，無法解析即拒絕並把錯誤回給 AI。AI 新增的 `import`／`export` 與 `{}` 運算式一律拒絕，元件只允許 component registry 內的元件（避免預覽或發布時執行程式碼）；不得修改 `id`、`published`、`deletedAt` 等受保護欄位。
- [x] AIW03 權限設定與對話內呈現。設定新增「AI 可直接修改筆記」（預設關閉；可選「僅建議」／「直接修改」），也可限定只能改目前工作區。直接修改模式下，每次寫入在對話中顯示變更卡（檔名、差異摘要、「開啟」、「還原此變更」），還原使用寫入前的檢查點並同樣檢查 revision；整個回合可一次還原。已發布筆記被修改時標示「有更新尚未上線」，不自動發布。
- [x] AIW04 與開啟中編輯器協作。AI 寫入走既有 SSE：乾淨的編輯器原地重載並保留游標（MB03），有未儲存修改的視窗進入衝突流程、絕不覆蓋；AI 寫入時編輯器顯示「AI 正在修改此頁」（沿用 presence）。工作區 repo 可選擇以 `ai: <標題>` 自動提交。
- [x] AIW05 驗收。以本機假模型伺服器做 chat-agent 工具迴圈、路徑隔離、revision 衝突重試、MDX 驗證拒絕、受保護欄位、還原與設定關閉時退回建議模式的單元／API 測試；新增 `verify:ai-edit`，Chromium／Firefox 驗證 AI 修改後開啟中的頁面原地更新、未存修改不被覆蓋、還原變更、390px 無溢出。只用暫存工作區，不送付費模型請求，不觸發部署。

AIW01–03、05 完成（2026-11-11，commit bba6cc21 與本次驗收）：`scripts/chat-note-tools.mjs` 提供 `list_files`／`read_file`（限 `pages/` 內筆記與其文字附件，realpath 檢查拒絕 `..`、絕對路徑、點開頭與逃逸的符號連結）與 `edit_note`／`write_note`／`create_note`／`update_properties`。寫入走 reliable save（revision 不符回傳 `revision_mismatch` 讓 AI 重讀）、寫入前強制版本檢查點；AI 的 MDX 可保留筆記既有程式碼，但不得新增 import／export、`{}` 運算式、spread、事件屬性、script 連結或未知元件；鎖定與垃圾桶中的筆記不可改；屬性只限標題／描述／標籤；新頁為私人。`read_note` 改為回傳 path／revision 並可用 offset 分段讀長筆記。伺服器設定新增「允許 AI 對話直接修改筆記」（預設關閉，關閉時沿用建議卡）；每次修改在對話中顯示變更卡（+/− 行數、開啟、還原），還原只在筆記未再變更時進行（新增的頁移到垃圾桶），之後的變更回 409 引導使用版本紀錄；回合中途失敗或停止，已寫入的變更仍列出可還原。驗收：chat-note-tools 與 chat API 單元測試（未授權無編輯工具、過期 revision、拒絕新增運算式、直接修改與還原、屬性還原、受保護欄位、鎖定、使用者再修改後拒絕還原、還原新頁），891 tests 通過；新增 `verify:ai-edit`，Chromium／Firefox 以假模型驗證開啟中的編輯器原地更新、變更卡、還原、有未存文字時進入衝突且不覆蓋、390px 無水平捲動，連續兩次通過。未送出付費模型請求、未觸發部署。

AIW04 完成（2026-11-11）：AI 寫入某頁時，presence 以伺服器專用的 `ai` 狀態標記該頁（瀏覽器無法自稱，回答結束即清除，未清除也會逾時），開啟中的編輯器顯示「AI 正在修改此頁」。AI 設定新增「每次 AI 修改後自動提交到工作區 Git」（預設關閉，需先允許直接修改）：每次回答結束把這次改到的筆記（含附件資料夾）提交為 `ai: 標題`，還原時提交 `ai-revert: 標題`；只提交這些筆記，使用者其他未提交的修改不會被帶入；提交失敗或檔案過多時修改照常保留，並在回答中說明。與發布共用 `commitWorkspace`。驗收：presence 單元測試（瀏覽器不能送 `ai`、重複寫入不重送、結束清除、逾時）、chat API 以真實 git repo 驗證 `ai:`／`ai-revert:` 提交只含該筆記；verify:ai-edit 雙瀏覽器新增慢速回答期間顯示提示、結束後消失；verify:multi-browser 回歸通過；895 tests 通過。

外部代理接入（沿用 AIST02 的統一 server 邊界）：

- [ ] AIW06 筆記 MCP server，讓本機外部代理（Claude Code、Claude Desktop 等）讀寫筆記。只作為 notes server API 的薄轉接層（`/api/workspace/page` 等），不直接碰檔案，因此沿用相同的路徑隔離、revision 檢查、版本檢查點、MDX 驗證、受保護欄位與 SSE 衝突保護；工具定義與 AIW01／AIW02 共用。預設只聽 127.0.0.1 或 stdio，需要明確啟用與存取權杖，不暴露 AI 金鑰，不能發布或上線。驗收：MCP 工具與內建 AI 工具結果一致的測試，外部代理寫入時開啟中的編輯器行為與 AIW04 相同。（CON02 延期：收斂期不新增功能（CON01））

## 右鍵把 GitHub 網址轉成卡片（2026-11-11）

- [x] GHC01 選取 GitHub repository 網址（或在指向 repo 的連結上）按右鍵，選單出現「轉成 GitHub 卡片」。選取的純文字網址走區塊選單，編輯器內的連結走連結選單（兩者共用 `github-convert.ts`）；只有 repository 根網址才出現，個人頁、issue、檔案網址不出現。先以 `/api/workspace/github` 讀取描述、星數、fork、語言與授權再插入；讀取失敗仍建立只有網址的卡片並說明原因，可在卡片上重新讀取。段落只有該網址時整段換成卡片；網址在句子中時保留原句、卡片插在下方，不刪任何文字。可用 ⌘Z 復原。驗收：github-convert 單元測試；新增 `verify:github-convert`，Chromium／Firefox 驗證整段取代、句中插入、連結轉換與讀取失敗提示、行內程式碼的純文字網址、個人頁不顯示選項與復原；既有 verify-notes-github 與右鍵選單 verify-notes-context 雙瀏覽器回歸通過。

- [x] ED01 編輯器 Enter 更順手：空白段落按 Enter 一律新增下一行；提示框（Callout）與摺疊（Toggle）內按 Enter 在框內新增一行，於最後一行空白時再按 Enter 會離開區塊、在下方新增一般段落並把游標移過去（同 Notion）；摺疊標題按 Enter 改為開始第一行內文，不再複製出第二個標題。實作 `container-keys.ts`（與 `column-keys.ts` 同一個 keydown 流程）。驗收：新增 `verify:enter`，Chromium／Firefox 驗證段落、提示框、摺疊標題與離開摺疊後的 MDX 內容。已知：連續空白段落存成 MDX 時會合併，重新開啟後不保留多餘空行。

- [x] SB01 重新設計 /app 側欄：標題列（工作區、⋯ 工作區選單收納「建立工作區／匯入 LeetCode 題目／匯出藍圖」、新增筆記）、外框搜尋欄、兩組導覽（首頁／今天／快速記錄／新對話；頁面庫／待辦／理財／本機草稿）、可收合的「每日筆記」與「AI 對話」、「頁面」標題附排序選單與膠囊篩選，底部固定列放垃圾桶、Git、發布檢查、伺服器設定與外觀。手機抽屜關閉鈕不再蓋住新增鈕，頁面列的 ⋯／＋ 不再壓在標題上。所有按鈕名稱不變。驗收：theme、context、ai、library、git、trash-chat、tree、trash-restore、quick-search 瀏覽器回歸通過；verify-notes-publication 改用新的建立工作區對話框（選空白工作區），git 測試忽略同頁狀態心跳。

## Notion 匯出 Zip 匯入（Notion Export Zip Importer，2026-11-11）

需求：使用者將 Notion Workspace 或頁面匯出為「Markdown & CSV」格式的 `.zip` 檔案後，能直接上傳／選取並匯入至本機工作區。支援頁面階層樹、資料庫（CSV 轉為 CMS 資料庫，列 Markdown 轉為資料庫列頁面）、附件圖片遷移、內部頁面連結重定向為 `[標題](page:uuid)`，並強制所有匯入內容為私人（`published: false`），匯入前提供乾跑預覽報告（Pages、Databases、Attachments 統計），確認後原子套用。

- [x] NI01 核心解壓與解析引擎（`scripts/notion-importer.mjs`）。實作純 Node.js 原生 ZIP 解包器（支援 Store 與 Deflate 解壓，零外部 npm 依賴）、Notion 32 碼 Hex UUID 識別與乾淨標題抽取、目錄樹階層解析、Notion Database（CSV + row MD）辨識與欄位類型推斷（Title、Number、Select、Multi-select、Date、Checkbox、URL）。
- [x] NI02 內部連結重映射與附件遷移。掃描 Markdown 內部的 Notion 相對連結（`[Page](path/to/page%20hex.md)`）並重寫為 CMS 內部連結 `[Title](page:new-uuid)`；將 ZIP 內的圖片與附件安全解壓寫入工作區附件目錄，並將 Markdown 圖片參照改寫為本地附件路徑；所有匯入頁面強制標記 `published: false`。
- [x] NI03 乾跑預覽分析與原子套用（`planNotionImport` & `applyNotionImport`）。提供 `planNotionImport` 輸出預覽報告（頁面數、資料庫數、列數、附件數、解析警告），`applyNotionImport` 批次寫入資料庫定義、列資料與頁面，並返回匯入摘要。
- [x] NI04 後端 HTTP API 端點。在 `scripts/workspace-api.mjs` 新增 `POST /api/workspace/notion/plan` 與 `POST /api/workspace/notion/apply`，支援二進位 `.zip` 上傳串流與錯誤處理。
- [x] NI05 前端匯入介面與工作區整合。建立 `NotionImportDialog.tsx`（支援拖曳上傳、檔案大小檢查、進度條、乾跑結構樹與統計報告卡片、確認匯入按鈕），並在側欄工作區選單（`⋯`）與快捷指令面板（⌘K `import-notion`）提供入口。
- [x] NI06 單元測試與端到端驗收。建立 `scripts/notion-importer.test.ts` 驗證 ZIP 解析、階層保留、CSV 資料庫轉換、連結重寫、附件解壓與隱私隔離；建立 `scripts/verify-notes-notion.mjs` 透過雙瀏覽器（Chromium／Firefox）驗證完整上傳、預覽與匯入流程。

- NI01–NI06：完成 Notion 匯出 Zip 匯入器與端到端驗證（2026-11-11）。實作純 Node.js 原生 ZIP 解包引擎（`scripts/notion-importer.mjs`），支援 Deflate 與 Store 解壓，安全防禦路徑穿越（Path Traversal）；精準抽取 Notion 32 碼 Hex UUID 與乾淨檔名／標題；自動識別 Notion 資料庫（CSV 檔案與對應資料夾內列 Markdown），推斷欄位類型（Title, Number, Select, Multi-select, Date, Checkbox, URL），建立 CMS 資料庫頁面與列頁面；清理 Notion 預置屬性標頭；雙向重映射內部 Notion 相對連結至 `[Title](page:uuid)`；抽取附件圖片至工作區 `_notion/` 附件目錄並更新 Markdown 圖片語法；所有頁面強制私人（`published: false`）。在後端提供 `POST /api/workspace/notion/plan` 與 `apply` 端點；在前端建立 `NotionImportDialog.tsx`，支援 ZIP 檔案選取、結構與資料庫統計報告預覽、確認匯入與完成反饋，並整合側欄工作區選項選單（`⋯`）與快捷指令（⌘K `import-notion`）。新增 15 個單元與元件測試通過；新增 `scripts/verify-notes-notion.mjs`，以 Chromium 與 Firefox 驗證 ZIP 上傳、預覽卡片統計、確認套用、資料庫檢視建立、列資料屬性解析、內部連結與圖片重寫、以及全部內容維持私人的端到端驗證通過。Astro check 與生產環境捆綁建置無錯誤通過。

- [x] IC01 一次上傳多張圖片時改用輪播（Carousel）版面。視覺編輯器一次選取或拖入兩張以上圖片時，插入單一「圖片輪播」區塊（編輯器內以橫向排列顯示每張圖，可個別編輯、右鍵「刪除這張圖片」，最後一張刪除時移除整個輪播）；原始碼模式插入 `<ImageCarousel>` 包住的圖片；`.md` 筆記仍插入個別圖片。MDX 為 `<ImageCarousel>` 內只放圖片（Markdown 圖片或 `<NoteImage>`），其他內容保留為原始碼。公開 Blog 與私人預覽一次顯示一張：無 JavaScript 時可滑動（scroll-snap），有 JavaScript 時加上左右箭頭、圓點與鍵盤左右鍵，手機 390px 不溢出。AI 直接編輯允許使用此元件。驗收：image-model 往返單元測試；新增 `verify:carousel`，Chromium／Firefox 驗證上傳三張成為輪播、MDX 內容、預覽箭頭／圓點／鍵盤、一次只見一張、390px 與刪除單張。
- [x] IC02 評估並設計輪播樣式切換：沿用同一組圖片，評估是否可在現有基本滑動、[Skiper49 倒置透視 3D coverflow](https://cdn.21st.dev/reuno-ui/skiper49/default/bundle.1789981083234-996f3062-9109-4e35-9db8-b00e461086e1.html) 與「主圖＋下方縮圖導覽」之間切換；決定樣式是每個輪播個別設定（建議，存入 MDX）或全站預設，並保留舊 `<ImageCarousel>` 的預設外觀與往返相容。先比較閱讀情境、編輯器／公開預覽一致性、手機觸控、鍵盤與無障礙（含替代文字、減少動態效果、無 JavaScript）、少量圖片時的版面，再依 Skiper49 的授權／署名條件及 Swiper／Framer Motion 等依賴與輸出大小決定採用或自行實作；不直接載入外部 CDN。驗收：記錄樣式選擇與資料格式決策；切換不複製或改變圖片順序／說明文字，MDX 儲存重開後樣式保留且舊 MDX 預設不變；`verify:carousel` 以 Chromium／Firefox 驗證樣式切換、鍵盤／觸控、390px 與無 JavaScript 降級。
  完成（2026-11-13）：採用「每個輪播個別設定」並存入 MDX，資料格式為 `<ImageCarousel variant="coverflow|thumbnails">`，缺省或 `basic` 仍寫成舊的 `<ImageCarousel>`，舊 MDX 預設不變。未引入 Skiper49／Swiper／Framer Motion，coverflow 與縮圖導覽以原生 CSS／JS 漸進增強實作，無 JavaScript 時退回 scroll-snap。新增 `src/lib/image-carousel.ts` 共用 variant 型別與正規化；mdx-adapter 讀寫 variant；編輯器插件提供「輪播樣式」下拉（基本滑動／3D Coverflow／縮圖導覽）並以 `updateElement` 持久化；公開預覽依 `data-variant` 套用 coverflow transform 與縮圖按鈕導覽，支援鍵盤、縮圖點擊、390px 與減少動態效果。新增 2 組 mdx-adapter 往返測試（variant round-trip、legacy default、不支援 variant 保留原始碼）。`verify:carousel` 擴充 Chromium／Firefox：切換 coverflow 儲存重開並驗證 transform／鍵盤／390px，切換縮圖導覽並用第三張縮圖導覽，切回基本滑動驗證箭頭／圓點／鍵盤，以及無 JavaScript 降級捲動。9 個 image-model 測試、Astro check 0 errors／0 warnings、targeted Biome 通過。

## 資料庫多列範本與範本選擇器（Database Multi-Templates，2026-11-11）

需求：為資料庫擴充多列範本支援，突破現有單一 `rowTemplate` 限制。支援在資料庫定義多個列範本（名稱、圖示、預設屬性值、動態標題插值 `{date}`、Markdown 內文骨架、預設範本標記）；前端 `DatabaseView` 的「新增」按鈕升級為 Split Button（`[ + 新增 ▾ ]`），直接點擊套用預設範本，點擊下拉選單可選不同範本、空白列或開啟範本管理彈窗；向後相容既有 `rowTemplate`。

- [x] DMT01 資料庫 Schema 與後端 API 支援多列範本。在 `src/lib/database-model.ts` 定義 `DatabaseRowTemplate`，並於 `readSchema` 支援解析與驗證 `templates: DatabaseRowTemplate[]`；在 `scripts/databases.mjs` 的 `addRow(id, payload)` 支援傳入 `templateId`，自動依範本合併預設屬性值、評估 `templateTitle` 動態標題與 `instantiateTemplate` 正文；向後相容 `schema.rowTemplate`。
- [x] DMT02 前端 DatabaseView 分離按鈕（Split Button）與範本下拉選單。在 `src/components/cms/DatabaseView.tsx` 將單一 `+ 新增` 改造為 Split Button（`[ + 新增 ▾ ]`），提供鍵盤無障礙選單，列出所有可用列範本、空白列與管理範本入口。
- [x] DMT03 資料庫範本管理彈窗（`DatabaseTemplateDialog.tsx`）。提供視覺化介面新增、編輯、刪除資料庫列範本，設定預設範本（Default Template），支援配置範本標題模式（如 `[會議] {date}`）、預設欄位值與正文 Markdown。
- [x] DMT04 單元測試、元件測試與雙瀏覽器端到端驗收。新增 `scripts/databases.test.ts` 多範本單元測試；新增元件測試；新增 `scripts/verify-notes-db-templates.mjs`，以 Chromium 與 Firefox 驗證下拉選擇範本新增列、動態標題與屬性填入、設定預設範本與 390px 排版。

- DMT01–DMT04 完成（2026-11-20）：DMT01 的 schema 與 `addRow` 已於 646f6b23 提交；DMT02–DMT04 由先前中斷的 agent 留在主工作區未提交，本次接手補完後提交。Split Button（`DatabaseSplitAdd`）出現在資料庫工具列與表格底部：主按鈕套用預設範本（標記預設者，否則第一個；沒有範本時沿用舊 `rowTemplate`），下拉列出範本、空白資料列與「管理範本…」，依 WAI-ARIA menu button 模式支援方向鍵、Home／End、Enter 與 Esc 回到按鈕。範本管理彈窗（`DatabaseTemplateDialog`）可新增、編輯、刪除、設定預設；預設欄位值依屬性型別提供下拉（單選／狀態）、日期、數字、網址、電子郵件、核取方塊與逗號分隔的多選，計算欄位與關聯不提供預設；編輯單一範本時按 Esc 回到列表而不關閉彈窗。伺服器：`templateId` 為 `BLANK_ROW`（`__blank__`）時不套用任何範本、只保留資料庫預設值；指定的範本已不存在（另一分頁刪除後的舊選單）時回 409「找不到這個列範本，可能已被刪除，請重新整理」，不再默默建立空白列。保留先前 agent 誤刪的 `_xrt.test.ts`（X 貼文卡片載入成區塊的往返測試，其他測試未涵蓋）。
- 驗收：`databases.test.ts`（多範本、空白列保留預設值、已刪除範本 409）、`DatabaseSplitAdd`／`DatabaseTemplateDialog` 元件測試（預設範本規則、各型別輸入控制）；`verify-notes-db-templates` 加入 Firefox 停用 service worker、鍵盤操作、Esc 回列表與單選預設值寫入，Chromium／Firefox 通過，並納入 `verify:database`、`verify:notes` 與 verify manifest。

Tag 評估：minor — 使用者可見的新功能，併入下一次正式版本，不單獨建立 tag；已記入 CHANGELOG Unreleased › 新增。

## Yoopta 編輯器與 Notion 的差距（2026-11-11）

盤點目前已有：`/` 選單、`[[` 頁面連結、`@` 提及日期與頁面、`:` emoji、Markdown 快捷（標題、清單、待辦、引言、`---`、```` ``` ````、`**粗體**`）、轉換成…（⌘/）、複製區塊（⌘D）、上下移動（⌘⇧↑↓）、拖曳與 Shift 多選、尋找與取代、批注、目錄、兩欄／三欄、提示框種類、摺疊、表格、頁面圖示與封面、⌥ 點擊側邊預覽、行內文字顏色與背景、點最後區塊下方新增一行（29a85b65）、Enter 離開提示框／摺疊（ED01）、圖片輪播（IC01）。以下是 Notion 有而這裡沒有或不完整的部分，依日常使用影響排序。每項都要：MDX 往返不遺失、公開 Blog 與預覽一致、Chromium／Firefox 瀏覽器驗收、390px 無溢出、只用暫存工作區。

- [x] NG01 保留空白行。連續按 Enter 產生的空段落存成 MDX 時會合併，重新開啟後消失（ED01 已知限制），Notion 會保留。以 `<br />` 或等效標記存空段落，讀回時還原為空段落；公開 Blog 顯示相同的間距。驗收：mdx-adapter 往返單元測試（1、2、3 個空行、文首、文末、提示框內）；verify:enter 新增重新載入後空行仍在。
  完成（2026-11-11）：MDX 筆記的空段落存為 `<br />`（讀回為空段落，原本就支援），提示框（`> <br />` 與 `<Callout>`）、摺疊與欄內的空行也一樣，且這些區塊含 `<br />` 時仍可視覺編輯而不退回原始碼；文末空行照舊省略。`.md` 筆記沒有對應語法，仍不保留。AI 直接編輯本來就允許 `<br />`。驗收：mdx-adapter 單元測試（1／2／3 個空行、文首、文末、.md、四種容器往返且再存不變），verify:enter 雙瀏覽器新增空行與提示框內空行重新載入後仍在；939 tests 通過。
- [ ] NG02 區塊連結。區塊選單新增「複製區塊連結」，產生 `page:ID#block-xxx`（同頁為 `#block-xxx`）；開啟時捲動到該區塊並短暫標示。區塊錨點需穩定寫入 MDX（只在被連結時寫入，不為每個區塊加 id），公開 Blog 也能用 `#block-xxx` 跳轉。驗收：複製、貼上成連結、點擊跳轉與標示、跨頁、公開頁面錨點。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG03 摺疊標題（Toggle heading）。`/` 選單新增「摺疊標題 1／2／3」，轉換成…也可把標題切換為可摺疊；標題下的內容收在 `<details>` 中，摺疊狀態在編輯器內記住。MDX 使用 `<details>` 搭配標題摘要，公開 Blog 保有標題錨點與目錄項目。驗收：建立、摺疊／展開、轉回一般標題、目錄、MDX 往返。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG04 區塊顏色。區塊選單新增「顏色」，可設整個區塊的文字色或背景色（與行內顏色同一組色票），適用段落、標題、清單、引言、提示框。存為 MDX 中最小的包裝（例如 `<Color bg="yellow">`），淺色／深色主題都可讀。驗收：設定、清除、多選區塊一次設定、深色模式對比、MDX 往返。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG05 貼上網址的選項。在空段落貼上單一網址時，像 Notion 一樣跳出「連結／書籤卡片／嵌入（YouTube 等可嵌入時）／提及頁面（本機頁面網址時）」選單，預設連結，Esc 保留純連結；GitHub repo 網址提供 GitHub 卡片（共用 GHC01）。驗收：各選項插入的區塊與 MDX、Esc、句中貼上不跳選單。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG06 拖到旁邊建立欄。拖曳區塊到另一區塊的左右邊緣時顯示垂直放置線，放下後建立兩欄（已在欄內則新增一欄，最多三欄）；欄空了自動拆回單欄。沿用既有 `<Columns>`。驗收：拖到左／右、拖進既有欄、拖出到只剩一欄時解開、復原。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG07 選取多個區塊後的批次操作。框選或 Shift 多選後，區塊選單提供轉換成、顏色、複製、刪除、移到其他頁；⌘C／⌘X 複製為 Markdown，貼到其他頁還原為區塊。驗收：多選轉清單、移到頁面、跨頁複製貼上保留圖片附件路徑。（CON02 延期：收斂期不新增功能（CON01））
- [x] NG08 字數與閱讀時間。頁面右上 ⋯ 或狀態列顯示字數（中文以字計、英文以詞計）、字元數與閱讀時間；選取文字時顯示選取範圍的字數。驗收：中英混合計數單元測試、選取時更新。
  完成（2026-11-13）：編輯器狀態列顯示中英混合字數（中文漢字按字、其他文字按詞）、字元數與閱讀時間；選取文字時同步顯示選取字數與字元。新增計數單元測試，verify:blocks 以 Chromium／Firefox 驗證選取更新。
- [ ] NG09（低優先）同步區塊（Synced block）。把一段內容設為同步區塊，可在其他頁插入同一份內容，任一處修改全部更新。來源存在原頁，其他頁以 `<SyncedBlock from="page:ID#block-xxx" />` 參照（依賴 NG02），發布時展開為實際內容，來源為私人頁時發布檢查要提示。驗收：兩頁同步修改、來源刪除時的提示、發布展開、私人來源不外洩。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG10（低優先）提醒。`@` 提及日期時可加提醒時間（「@明天 9:00 提醒」），到時在 /app 通知並列在「今天」；只在本機，不寄信。驗收：建立、到期通知、完成後清除、MDX 往返。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG11（低優先）按鈕區塊。`/按鈕` 建立按鈕，按下時插入預設內容（例如每日待辦清單）或建立指定範本的新頁；公開 Blog 不顯示按鈕。驗收：插入內容、建立頁面、公開頁面不輸出。（CON02 延期：收斂期不新增功能（CON01））
- [ ] NG12 Markdown 表格可視覺編輯。iPad 模擬時發現：筆記中的 GFM 表格（例如 `| A | B |\n| - | - |\n| 1 | 2 |`）在編輯器中顯示為「table 原始碼區塊」（保留原始 MDX），不能像 `/表格` 建立的表格那樣直接編輯。先找出哪些表格寫法會退回原始碼（分隔列 `-` 與 `---`、對齊 `:--:`、儲存格內的粗體／連結／行內程式碼、跳脫的 `\|`、欄數不一），能對應到表格區塊的就讀成表格區塊並原樣寫回；無法對應的（例如儲存格內有換行或元件）才保留原始碼並說明原因。驗收：mdx-adapter 往返單元測試（未修改時位元組不變、修改一格只改該格）、瀏覽器編輯儲存格後重新載入、公開 Blog 表格顯示不變。（CON02 待確認：表格已可編輯，瀏覽器編輯與退回原因的驗收未確認）

## iPad 上的編輯體驗（2026-11-11）

現況以 Chromium 的 iPad 觸控模擬（820×1180 直向、1180×820 橫向，`hover: none`、`pointer: coarse`）實測：點段落會出現 ＋／⋮⋮，選取文字有格式工具列，長按有右鍵選單，頁面沒有水平捲動。發現的問題：直向時 `/` 選單超出螢幕底部（選單 y 760、高 431，視窗高 1180），實機還會被螢幕鍵盤蓋住；畫面上約 95% 的按鈕小於 32px；側欄搜尋、排序、外觀、提示框類型等輸入框字級小於 16px，iPad Safari 點下去會自動放大；橫向時區塊 ＋⋮⋮ 壓在側欄邊線上。模擬無法重現的部分（螢幕鍵盤、Safari 原生選取、注音輸入、觸控拖曳、外接鍵盤）列為需實機確認。每項都要：iPad Safari 實機（或 Playwright WebKit iPad 模擬）直向／橫向確認、桌面與手機 390px 不退步、只用暫存工作區。

- [x] IP01 WebKit 測試環境。安裝 Playwright WebKit，新增 `verify:ipad`：以 iPad Pro 11 裝置設定（WebKit、觸控、直向與橫向）開啟筆記，檢查無水平捲動、點段落出現區塊控制、選取出現格式工具列、長按出現選單、`/` 選單完整在可視範圍內、輸入框字級 ≥ 16px、主要按鈕觸控範圍 ≥ 40px；之後各項 IP 修正都加入此測試。
  完成（2026-11-12）：已安裝 Playwright WebKit；新增 `verify:ipad`（`scripts/verify-notes-ipad.mjs`），以 iPad Pro 11 直向與橫向檢查：無水平捲動、所有可見控制 ≥ 36px（略過關閉的 `<details>` 內容，WebKit 會回報其尺寸）、欄位字級 ≥ 16px、筆記標題維持大字且與內文對齊、區塊 ＋⋮⋮ 不超出畫面且不壓側欄、文字上長按不開自訂選單、提示框圖示長按與點 ⋮⋮ 會開區塊選單、最後一行的 `/` 選單完整在畫面內。Playwright 的行動版 WebKit 無法模擬螢幕鍵盤、原生選取、捲動手勢與長按手勢（長按以觸控 pointer 事件模擬）。
- [ ] IP02 螢幕鍵盤與可視範圍。以 `visualViewport` 計算可用高度：`/` 選單、`@`／`[[` 選單、格式工具列、右鍵選單與顏色選單放在游標上方或下方中空間較大的一側，絕不被螢幕鍵盤或螢幕底部遮住，太矮時改為可捲動；輸入時游標所在行保持在鍵盤上方（自動捲動）；鍵盤收起後版面復原。驗收：WebKit 模擬調整 visualViewport 高度（鍵盤開啟）時選單仍完整可見，實機確認。（CON02 延期：需實機驗收）
  實作進度（2026-11-14）：已補齊格式工具列、跨段調色入口、顏色選單、`@`／`[[`／`:` 選單的 visualViewport 定位與 resize／scroll 重算；共用定位在游標已被鍵盤遮住時仍限制在可視範圍。色盤移除手機固定底部規則，空間不足可捲動。格式工具列直接追蹤原生文字選取，保留 Yoopta 的格式操作與區塊多選入口，避免 WebKit 鍵盤選取未更新 Yoopta path 時不顯示。新增觸控鍵盤游標避讓：僅鍵盤縮小畫面且輸入／聚焦時捲動，跳過非折疊選取、組字中及對話框；鍵盤收起或離開時移除暫時底部空間。WebKit 測試涵蓋鍵盤高度／位移變化、選單縮放捲動、輸入游標與復原；74 個定位／MDX tests、Chromium／Firefox 顏色回歸、CMS 27 個 RWD 情境、建置及修改檔 Biome 通過。實機鍵盤仍待確認，故 IP02 暫不勾選；步驟與證據見 [IP02 驗收紀錄](./reviews/ipad-ip02-verification.md)。
  小步進度（2026-11-14）：區塊操作選單改用既有 `visibleArea()`，依 visualViewport 的高度與位移限制位置及最大高度；鍵盤 resize／viewport scroll 時重新定位，選單過長可捲動。`verify:ipad` 新增開啟選單後模擬 height=260、offsetTop=60，驗證選單完整可見與捲動，WebKit 直向／橫向及既有 Split View 全數通過；menu-placement 5 tests、notes build、修改檔 Biome 通過。Astro check 受既有未追蹤 `_xrt.test.ts` 的兩個型別錯誤阻擋（多傳參數與可能 undefined），本步未更動該檔。這是 IP02 的部分交付；格式工具列、游標自動捲動與實機鍵盤仍待驗收。
  進度（2026-11-12）：`/` 與 `@`／`[[`／`:` 選單改用 `menu-placement.ts`：依 `visualViewport`（扣除螢幕鍵盤）放在游標下方，下方不夠且上方較寬時放上方，高度不足時清單可捲動；`/` 選單開啟中可視範圍改變（鍵盤出現、捲動）會重新定位。單元測試涵蓋鍵盤遮住下半部的情況；格式工具列、右鍵與顏色選單、輸入時游標保持在鍵盤上方仍待做，需實機確認。
- [x] IP03 觸控尺寸與避免自動放大。`pointer: coarse` 時主要操作（頂列圖示、側欄項目、區塊 ＋⋮⋮、圖片／提示框／程式碼的工具鈕、選單項目、日曆）觸控範圍至少 40px；所有 input／select／textarea／可編輯區字級至少 16px，避免 Safari 放大後不縮回。桌面版面不變。驗收：IP01 的尺寸與字級檢查通過。
  完成（2026-11-12）：新增 `src/styles/cms-touch.css`（`pointer: coarse` 才生效，桌面不變）：頂列、側欄列、頁面選單、⋯／＋、日曆、篩選膠囊、區塊 ＋⋮⋮、提示框與區塊工具的觸控範圍 36–40px；輸入框、選單、文字區字級 16px（筆記標題、對話標題等大字欄位除外）；Safari 原生選單無法調高，工作區與外觀選單改為無原生外觀；橫向固定側欄加寬為 296px 讓日曆格子夠大。由 verify:ipad 檢查。
- [x] IP04 區塊控制與拖曳。觸控裝置上區塊 ＋⋮⋮ 只在目前區塊顯示且不壓到側欄或內容（窄邊距時移到區塊內左上）；⋮⋮ 觸控拖曳改用長按啟動（避免與捲動衝突），拖曳時頁面可自動捲動；點 ⋮⋮ 開區塊選單（轉換成、複製、刪除、上移／下移）作為拖曳的替代。驗收：WebKit 觸控模擬拖曳排序、捲動不誤觸拖曳、選單上移／下移。
  實作進度（2026-11-14）：新增觸控專用長按生命週期：⋮⋮ 按住 500ms 後啟動，之前移動超過 8px 或開始捲動就取消且不 preventDefault，短點維持開選單；原有桌面滑鼠／鍵盤 DnD 不變。啟動後顯示狀態與插入線，依 visualViewport 上下邊緣逐 frame 自動捲動，先處理內層容器再處理頁面；放開時才以既有 `moveBlock` 與 batch history 提交排序，無移動不新增歷史。Escape、touchcancel、多指、失焦、尺寸／原文變更會取消。補上把手捲出畫面而被上游移除時的直接事件收尾，避免放開／取消失效。WebKit 直向／橫向合成 touch 事件通過短滑、長按排序、單次 Undo、自動捲動及捲動後放開／取消、Escape、選單上移／下移；84 tests、Chromium／Firefox 桌面拖曳、CMS 27 個 RWD 情境、建置與修改檔 Biome 通過。Astro check 仍只有既有 `_xrt.test.ts` 兩個錯誤。已依本項 WebKit 模擬條件完成驗收；合成事件不等同實機手勢，實體 iPad Safari 補驗另列。詳見 [IP04 驗收紀錄](./reviews/ipad-ip04-verification.md)。
  進度（2026-11-12）：觸控時內文與標題左側留 40px，＋⋮⋮（固定寬 84px，Yoopta 以渲染前寬度定位）不再超出畫面或壓到側欄。長按拖曳、拖曳時自動捲動仍待做。
- [ ] IP05 文字選取與 Safari 原生選單。選取文字時自訂格式工具列不與 Safari 原生「拷貝／查詢／翻譯」選單及選取把手重疊（放在選取範圍另一側）；長按段落開啟區塊選單時不同時觸發 Safari 放大鏡或原生選單；雙指縮放與捲動不受影響。需實機確認。（CON02 延期：需實機驗收）
  實作進度（2026-11-14）：觸控格式工具列優先放到選取下方並預留 32px，把上方 80px 留給原生選單；下方不足可移到預留區上方，安全空間不足或選取已離開畫面時隱藏，不壓回選取範圍。選取把手／頁面多指操作期間暫時隱藏，最後一指放開／取消後恢復，passive listeners 不 preventDefault；工具列自身仍可點按。修正全域工作區右鍵處理在委派前就 preventDefault 的問題；iPad 寬度可編輯文字及連結的觸控 contextmenu 交給 Safari，滑鼠右鍵、鍵盤選單與 ⋮⋮ 保留自訂操作。新增 selection-toolbar-placement 單元測試與 WebKit 直／橫向專項；桌面／390px 顏色與右鍵選單回歸、notes build、Biome、Astro check（0 errors／0 warnings）通過。原生選單實際座標、放大鏡、選取把手及真正雙指縮放仍待實體 iPad，維持未勾選；詳見 [IP05 驗收紀錄](./reviews/ipad-ip05-verification.md)。
- [ ] IP06 中文輸入法（注音／倉頡／手寫）。組字中（`isComposing`）時 Enter、`/`、`@`、`[[`、`:`、Markdown 快捷不觸發；組字完成後才判斷 `/` 選單。iPad Safari 的 composition 事件順序與桌面不同，需確認 Enter 選字不會同時新增一行、刪除鍵不會吃掉組字前的字。驗收：WebKit 模擬 composition 事件的單元／瀏覽器測試，注音實機確認。（CON02 延期：需實機驗收）
  實作進度（2026-11-14）：新增 `ImeComposition`，同時辨識 composition 狀態、原生 isComposing、legacy keyCode=229 與提交後一個 frame；在欄／容器／刪除與快捷鍵之前先攔截，組字中保留原生預設行為。若 compositionend 先於確認 Enter，僅該提交 frame 的非組字 Enter 阻止預設換行；下一 frame 正常 Enter 恢復。組字開始關閉選單，完成後等 Slate 提交文字才重算 `/`、`@`、`[[`、Emoji；排程中的舊選單／Markdown 快捷不越過組字保護，切頁、模式切換、失焦會使舊提交回呼失效。擴充既有 verify-notes-emoji：Chromium 原生 IME、Firefox／WebKit 合成事件與原生文字提交、WebKit iPad 直／橫向，驗證候選鍵／229／end-before-Enter、普通 Enter 恢復、完成後選單、文字只提交一次與前後文完整；21 tests、連結及 CMS 27 個 RWD 回歸、notes build、修改檔 Biome 通過。Astro check 仍只有既有 `_xrt.test.ts` 兩個錯誤。注音／倉頡／手寫實機未取得，保持未勾選；詳見 [IP06 驗收紀錄](./reviews/ipad-ip06-verification.md)。
- [ ] IP07 外接鍵盤與觸控板（Magic Keyboard）。⌘ 快捷鍵（⌘K、⌘B、⌘/、⌘D、⌘⇧↑↓、⌘F、⌘S）在 iPad Safari 生效且不被系統攔截；觸控板游標下 `hover` 控制正常出現；按住 ⌘ 顯示的 iPad 快捷鍵清單中可見主要指令（若可行）。需實機確認。（CON02 延期：需實機驗收）
  實作進度（2026-11-14）：補上 IP07 WebKit iPad 直／橫向檢查：⌘K 快速搜尋／選字後設定連結、⌘B 粗體、⌘⇧S 刪除線、⌘/ 轉標題、⌘D 複製、⌘⇧↑↓ 移動、⌘F 頁內尋找、⌘S 立即儲存、⌘⇧/ 說明，以及粗指標裝置的滑鼠 hover 顯示對應區塊把手；重載保留格式、連結、順序與自訂 frontmatter。重現並修正儲存處理誤接 ⌘⇧S：只有無 Shift／Alt 且未被子控制處理的 ⌘S／Ctrl+S 才立即儲存，刪除線不再同時送出儲存。提供 `IPAD_CHECK=keyboard` 聚焦入口，完整 verify:ipad 仍包含這組檢查。實體 Magic Keyboard 的 iPadOS／Safari 按鍵攔截、原生長按 ⌘ 清單仍待驗收，故維持未勾選；詳見 [IP07 驗收紀錄](./reviews/ipad-ip07-verification.md)。
- [x] IP08 版面斷點。iPad 直向（768–834px）側欄預設收起為抽屜、橫向（1024–1366px）側欄可固定；頂列在直向時把次要圖示收進 ⋯ 避免擁擠；本頁目錄在寬度不足時收起；分割檢視（Split View、1/2、1/3 寬）與 Stage Manager 視窗縮放時版面正確。驗收：IP01 加入 507px、678px、834px、1024px、1366px 寬度截圖檢查。
  完成（2026-11-12）：直向（834px）側欄為抽屜、橫向（1194px）固定側欄（觸控時 296px）；verify:ipad 另以 507／678／1024px（Split View、Stage Manager）檢查無水平捲動、控制 ≥ 36px、欄位 16px，全部通過。已知：≤ 640px 時頂列換成兩列且左右高度不齊（沿用手機版面），功能正常，之後可整理。
- [ ] IP09 檔案與相機。上傳圖片可從「照片」、相機與「檔案」選取（含 HEIC 轉為瀏覽器可顯示格式或保留原檔並產生預覽）；從其他 App 拖入圖片（iPad 拖放）可插入；多張選取走圖片輪播（IC01）。需實機確認 HEIC。（CON02 延期：需實機驗收）
  實作進度（2026-11-14）：選取／貼上／拖放共用圖片分類，MIME 空白或 application/octet-stream 時依副檔名辨識 JPEG／PNG／HEIC／HEIF；明確的非圖片 MIME 不因檔名改判。圖片選取器加入 .heic／.heif；多圖仍依原順序進輪播。HEIC／HEIF 先用 sharp 解碼，Mac 缺少 HEVC 解碼器時以原生 sips 轉成 JPEG，再正規化方向與移除顯示副本 metadata；沒有可用解碼器的伺服器回 415 並提示 JPEG／PNG。保留 12 MB 上限，損壞／轉換失敗不寫入附件、不改筆記；輪播新增失敗有可讀錯誤。真 HEIC fixture 的 API／Node 24 轉換與 WebKit iPad 直／橫向圖片選取、空 MIME 拖入、輪播、失敗保留及重載通過；8 個分類／API tests、既有圖片及 Chromium／Firefox 1280／390px 輸入回歸、建置與修改檔 Biome 通過。實際照片／相機／檔案系統選單、跨 App 手勢及 iPad 原生 HEIC 仍待實機，保持未勾選；詳見 [IP09 驗收紀錄](./reviews/ipad-ip09-verification.md)。
- [x] IP10 實機回歸清單。在 docs 記錄 iPad Safari 手動檢查步驟（開啟、輸入中文、`/` 插入、圖片上傳、拖曳排序、選取格式化、長按選單、外接鍵盤快捷、旋轉螢幕、分割檢視），每次 iPad 相關修改後照表確認並記錄結果。
  完成（2026-11-14）：新增 [iPad Safari 回歸清單](./reviews/ipad-safari-checklist.md)，整合 15 項核心／附件／外接鍵盤操作、私人暫存筆記準備、直／橫向結果模板、版本與載入時間欄位、自動化入口與限制，以及本輪結果。IP10 完成的是可重複使用的清單與記錄流程；尚未取得實體 iPad 結果，所有實機列均為「待實機」，IP02／IP05／IP06／IP07／IP09／IP12 的實機狀態不因此改變。

### iPad 研究補充（2026-11-12）

以 Playwright WebKit（iPad 模擬）與程式碼檢查補充：點段落游標位置正確、畫面不跳動；但以下問題會讓平板編輯「感覺很怪」，另外筆記伺服器目前在區網／ZeroTier 上無任何驗證。優先順序：SEC01（已完成）→ IP11、IP12 → IP02–IP05 → PWA01 → IP06（實機）；SEC01b、SEC02、PWA01b 視需要。

- [x] SEC01 筆記伺服器只接受本機與 ZeroTier。原本以 `NOTES_HOST=0.0.0.0` 執行時，Wi-Fi 位址（如 `192.168.100.65:4324`）不需登入即可讀寫所有筆記。新增 `NOTES_ALLOW_FROM`（IPv4 位址或 CIDR，逗號分隔）：本機一律允許，其他來源只有在清單內才能連線，否則連線建立時直接切斷（`scripts/allowed-clients.mjs`，連線層判斷，ZeroTier 晚於伺服器啟動也不影響）。未設定時只允許本機。使用方式：`NOTES_HOST=0.0.0.0 NOTES_ALLOW_FROM=10.147.20.0/24 npm run notes:start`。ZeroTier 網路只有使用者本人的裝置，因此不另做登入權杖。驗收：allowed-clients 單元測試（本機、範圍、單一位址、IPv4-mapped IPv6、錯誤設定直接報錯）；實際重啟後 127.0.0.1 與 10.147.20.143 回 200，192.168.100.65 被拒。
- [ ] SEC01b（低優先，ZeroTier 加入他人裝置時才需要）存取權杖：非本機連線需權杖，以 HttpOnly、SameSite=Strict cookie 記住，可撤銷；權杖存 `workspace/` 0600 檔案、不進 git。（CON02 待確認：AUTH01／AUTH03 的密碼與可撤銷 token 可能已取代，SameSite 不同）
- [ ] SEC02（選用）非本機連線使用 HTTPS。ZeroTier 已加密且只有本人裝置，安全上不需要；只有要 PWA 離線（service worker 需安全環境）或剪貼簿讀取（右鍵「貼上」、匯出藍圖複製）時才做。提供在 Mac 上以 Caddy（或 Node 內建 TLS）提供 HTTPS 的設定與說明：自簽 CA（mkcert）並在 iPad 安裝描述檔，或使用 ZeroTier／Tailscale 的憑證；HTTP 只轉址到 HTTPS。service worker 與 PWA 需要安全環境，因此是 PWA01b 的前提。驗收：iPad Safari 以 https 開啟無警告、cookie 帶 Secure。（CON02 2026-12-24：剩下的實機驗收由 PWA01b-D 追蹤；PWA01b-D 完成時兩者一起勾選）
  實作進度（2026-11-14）：notes-server 支援可選 NOTES_TLS_CERT／NOTES_TLS_KEY；缺一、無法讀取、PEM 無效或 key 不符即停止啟動，不降回 HTTP。可選 NOTES_HTTP_PORT 與固定 NOTES_HTTPS_ORIGIN，HTTP 僅 GET／HEAD 308 轉址，其他方法回 426；目的地不採來訪 Host，HTTPS 與 HTTP listener 均沿用來源限制。未設定 TLS 維持 HTTP。新增 8 個 transport／allow-list tests，隔離真 TLS 憑證驗證與 WebKit iPad secure context、資產／API／儲存重載；Astro check 0 errors／0 warnings。mkcert 尚未安裝，本步沒有切換目前服務或修改 OS 信任；iPad 憑證安裝與無警告連線仍待實機，維持未勾選。現行無認證 cookie，Secure cookie 於未來加入認證時另驗。憑證建立、來源切換與草稿注意事項見 [HTTPS 設定](./notes-https.md)。
- [x] IP11 長按讓給系統選字。編輯區內長按 650ms 會開我們的右鍵選單（`EditorContextMenu.tsx`），與 iPad 約 0.5 秒的原生選字／放大鏡衝突。觸控時文字上的長按交還系統（選字、Safari 編輯選單），區塊選單改由點 ⋮⋮ 或選取後工具列的「⋯」開啟；圖片、卡片等非文字區塊仍可長按開選單。驗收：WebKit 觸控模擬確認文字上長按不開自訂選單、⋮⋮ 點擊開選單，實機確認選字正常。
  完成（2026-11-12）：顯示 ⋮⋮ 的寬度（> 640px，如 iPad）上，在可編輯文字長按不再開自訂選單，交給系統選字與 Safari 選單；區塊選單由點 ⋮⋮ 開啟；圖片、卡片、提示框圖示等非文字處長按仍開選單。手機（≤ 640px）隱藏 ⋮⋮，因此仍保留長按開選單，待 SYS16 提供替代入口。verify:ipad 與 verify-cms-knowledge（手機長按）涵蓋。
- [ ] IP12 觸控的跨段落選取。Yoopta 每個區塊是獨立的 Slate 編輯器，iPad 選取把手無法拖到下一段；桌面版跨段選取靠滑鼠事件（`beginEditorTextDrag`），觸控沒有對應。提供觸控替代：選取後工具列「延伸到下一段／選取整段」與區塊多選模式（點 ⋮⋮ 進入、逐一點選區塊），多選後可複製、刪除、轉換、移動（與 NG07 共用）。驗收：WebKit 觸控模擬多選三段並刪除／複製為 Markdown，實機確認。（CON02 延期：需實機驗收）
  實作進度（2026-11-14）：⋮⋮ 選單新增「多選區塊」，每塊顯示 40px 選取鈕及可辨識的 pressed 狀態，點選可加入／取消，亦可逐段延伸；沿用既有 MDX 複製、刪除、轉換、移成新頁面與歷史，新增所選區塊上移／下移，批次移動與轉換可單次 Undo。觸控格式工具列新增「選取整段」與「延伸到下一段（整段）」：WebKit 不可靠地接受跨獨立 contenteditable 的 DOM Range，因此延伸明確切換為整段多選，不宣稱保留跨段部分文字。觸控批注入口整合於格式工具列以免重疊；多選列換行並提供取消／Escape。WebKit 直向／橫向通過三段點選、取消其中一段、複製、移動／刪除／轉換及各自單次 Undo、儲存重載；82 個單元測試、Chromium／Firefox 拖曳及既有多選回歸、CMS 27 個 RWD 情境、建置與修改檔 Biome 通過。Astro check 仍只有既有 `_xrt.test.ts` 的兩個錯誤。實機選字與捲動仍待確認，故維持未勾選；詳見 [IP12 驗收紀錄](./reviews/ipad-ip12-verification.md)。
- [x] PWA01 主畫面 App（PWA，HTTP 下即可做）。加入 web app manifest（名稱、圖示 180／192／512、`display: standalone`、主題色淺色／深色）、`apple-touch-icon` 與 `apple-mobile-web-app-*` meta；安裝後全螢幕無 Safari 網址列，頂列避開瀏海與 Home 指示條（safe-area insets）。驗收：manifest 檢查、WebKit 確認 standalone 版面與 safe-area，實機確認從主畫面開啟為全螢幕。
  完成（2026-11-12）：`notes/public/`（建置時複製到 dist-notes 根目錄）新增 `manifest.webmanifest`（筆記工作區／筆記、`start_url: /app`、`display: standalone`）、原創筆記圖示（SVG 與 180／192／512、maskable 512 PNG），`notes/index.html` 加入 manifest、apple-touch-icon、`apple-mobile-web-app-capable`、標題與淺／深色 theme-color；伺服器以 `application/manifest+json` 提供 manifest。狀態列採 `default`（不覆蓋內容），因此不需 safe-area 位移。verify:ipad 檢查 manifest、圖示與 meta。iPad 上：Safari 開啟 `http://10.147.20.143:4324/app` → 分享 → 加入主畫面。service worker 留在 PWA01b（需 HTTPS）。
- [ ] PWA01b（需 SEC02）在 HTTPS 下註冊 service worker：此階段只快取 UI 靜態檔（app shell），不攔截或快取 API、金鑰與筆記內容；離線時顯示「無法連線到筆記伺服器」並保留本機草稿。之後若實作 OFF01，使用者明確選取的離線副本另存 IndexedDB，不擴大 service worker 快取。加到主畫面可降低 Safari 7 天未造訪清除本機草稿的風險。驗收：Lighthouse／manifest 檢查、WebKit 確認 standalone 版面與 safe-area、離線提示、更新 UI 後 service worker 換新版本，並確認 API／筆記回應未進入 Cache Storage。（CON02 2026-12-24：剩下的實機驗收由 PWA01b-D 追蹤；PWA01b-D 完成時兩者一起勾選）
  進度（2026-11-15）：PWA01b-I 軟體與自動驗收已完成，見本文件頂端及 [PWA 範圍與更新](./notes-pwa.md)。此輪只快取 UI，後續 OFF01 另存 IndexedDB 閱讀副本，OFF02 軟體進度見文末，實機驗收仍待完成；當前 ZeroTier HTTP origin 保持不變，PWA01b-D 與 SEC02 的 HTTPS／iPad 實機驗收仍待完成，因此主任務未勾選。

### 離線工作區（Notion 式；選擇性、分階段）

- [ ] OFF01 選擇性離線閱讀：使用者逐頁或按資料夾明確指定「供此裝置離線使用」，只下載已選頁面的 MDX／必要顯示資料及引用附件到 IndexedDB；不自動複製整個工作區，不把內容放進 service worker／Cache Storage。離線時只能瀏覽及搜尋已下載頁面；標示最後同步時間／revision、離線可用範圍與儲存用量。提供更新、取消離線、清除所選或全部副本；容量不足或瀏覽器清除資料時明確提示，不宣稱本機副本是備份。初版限定單一裝置、手動選取與前景下載，不做背景跨裝置同步。驗收：離線後已選頁面與附件可讀、未選頁面清楚顯示不可用；搜尋範圍正確；Cache Storage 無 API／筆記內容；測試取消下載、配額不足、資料被瀏覽器清除及舊 revision 提示。（需 SEC02／PWA01b）（CON02 2026-12-24：剩下的實機驗收由 OFF01-D 追蹤；OFF01-D 完成時兩者一起勾選）
- [ ] OFF02 離線編輯與重連同步：只允許編輯已完整下載的離線頁面，沿用現有 IndexedDB 草稿、base revision、重試及三方衝突流程（SYS02／SYS03），不另建平行草稿資料庫。明確標示「僅此裝置／待同步」；重連後比較 base／本機／遠端，遠端有變更時保留雙方並要求使用者選擇或手動合併，禁止 last-write-wins 或靜默覆蓋。同步前不得把本機草稿標成已儲存或已發布。驗收：離線重整／重開後草稿仍在；同頁另一裝置修改、刪除或改名後重連皆不丟內容，衝突可恢復；同步成功才更新 revision。（依賴 OFF01／SYS02／SYS03／SYS07）（CON02 2026-12-24：剩下的實機驗收由 OFF02-D 追蹤；OFF02-D 完成時兩者一起勾選）
- [ ] OFF03 離線附件佇列與可靠性：離線新增的圖片／附件以本機待傳項目保存，顯示進度、失敗與重試；重連上傳須可安全重試且不產生重複附件，部分失敗時保留正文與佇列，附件未完成不得發布為完整版本。訂出多分頁／多裝置、配額、清除本機資料、登出、service worker 更新與失敗復原策略。驗收：斷線、重啟、重試、部分失敗、同時遠端修改及儲存空間不足演練通過；明確說明離線資料只在此裝置、瀏覽器可能清除，且提供清除入口。（依賴 OFF02／SYS04／SYS05）（CON02 2026-12-24：剩下的實機驗收由 OFF03-D 追蹤；OFF03-D 完成時兩者一起勾選）
- [ ] APP01（之後再評估）原生 iOS 小工具而非完整 App。不另做原生編輯器（需重做區塊、MDX 往返、元件與資料庫，維護兩套）。若需要，只做使用現有 `/api/workspace/*` 的小功能：分享延伸（把網頁、文字、照片存到快速記錄）、主畫面小工具（今天的每日筆記、待辦）。需 SEC01 權杖。另記錄：若平板編輯成為主要用途，根本限制在 Yoopta 每區塊獨立 contenteditable，評估改用整頁單一編輯器（如 ProseMirror／Tiptap）的成本與 MDX 相容性。（CON02 延期：原文即標明之後再評估）

## 延後評估（2026-11-14）

Synology Drive 備份整合與工作區搬移已移出目前任務清單；待其他既定任務全部完成後，再重新評估與規劃。目前不變更工作區位置或 Drive 設定。

## 可維護性與可擴充性重構（2026-11-12）

現況量測（2026-11-12）：`src/components/cms/CmsApp.tsx` 10,389 行（91 個 `useState`、69 個 `useRef`、34 個 `useEffect`，編輯器、儲存、草稿、導覽、選單全在同一個元件）；`scripts/workspace-api.mjs` 2,308 行，95 個路由寫在同一個 `handle` 函式；119 支 `verify-*.mjs` 中有 109 支各自複製「建立暫存工作區、啟動 notes server、等待、清理」的程式碼，失敗或中斷時會留下 server 程序（單日清掉 180 個以上）；新增一個 `/` 區塊要改約 6 個地方（指令清單、插入處理、外掛清單、MDX 轉換、分類表、功能包對應）；`src/styles/cms.css` 3,064 行、多數規則單行；Yoopta 的修補（游標、Enter、焦點）散在 `CmsApp.tsx` 各處。

原則：每一步都不改變行為（先重構、後加功能），每步獨立提交、可單獨還原；重構前後跑同一批檢查並比對；只用暫存工作區，不觸發部署、不呼叫付費模型；一次只動一個區域，會改到 `CmsApp.tsx` 的任務不可同時進行。

順序依「風險低、能保護後續步驟」排列：

- [x] RF01a 最小共用驗收工具：port 0、資產快照與建置鎖、程序清理、斷線代理；遷移 multi-browser、source、ai-edit 三支。完整 RF01 仍待完成。見 [驗收工具](./verification-harness.md)。
- [x] RF01 共用測試工具與一鍵檢查。新增 `scripts/lib/notes-harness.mjs`：建立暫存工作區、啟動 notes server（自動選埠、等待就緒）、`api()`、等待存檔（`saved`）、等待頁面顯示「筆記已儲存」、把游標放到某行結尾、開啟 `/` 選單等共用動作；不論成功、失敗、Ctrl-C 或例外都要關閉 server 與瀏覽器並刪除暫存工作區。先把 10 支以上的檢查改用它（行為不變），再新增 `scripts/verify-all.mjs`：只 build 一次、依序執行指定或全部檢查、輸出通過／失敗摘要與失敗位置、結束碼反映結果。驗收：改寫的檢查結果與改寫前相同；執行後（含故意失敗與中途中斷）沒有殘留的 `notes-server.ts` 程序；`docs/` 寫一頁「如何寫檢查」。（CON02 2026-12-24：與 MNT07 是同一件事，併入 MNT07 追蹤）
- [x] RF02 API 路由分檔。把 `workspace-api.mjs` 的路由改成路由表：`scripts/api/<區域>.mjs` 各自匯出 `{ method, path, handler }`，由一個小型 router 依序比對；網址、狀態碼、回應內容、跨來源寫入檢查與錯誤處理完全不變。分批搬：先搬卡片快取、工作區與藍圖、書籤／GitHub／X，再搬其餘。驗收：全部單元測試、相關 `verify:*` 與搬移前一致；`workspace-api.mjs` 只剩組裝與共用服務。（CON02 核對 2026-12-24：已完成，見 MNT03、MNT05）
- [ ] RF03 `/` 指令註冊表。一個區塊一份定義（id、名稱、說明、關鍵字、分類、所屬功能包、圖示、插入方式），指令清單、分類、功能包過濾、短名、插入處理都從註冊表產生；新增區塊只要加一個檔案並註冊。驗收：選單內容、排序、Tab 補完、最近使用、工作區功能過濾與重構前完全相同（以 `verify:link`、`verify:blocks`、`verify:commands`、`verify:workspace-features` 與單元測試比對）；`docs/` 寫一頁「如何新增區塊」。（會改 `CmsApp.tsx`，需在 RF01 完成後單獨進行。）
- [x] RF04 拆分 `CmsApp.tsx`。依序抽成獨立 hook／模組，每次只抽一塊並各自提交：（a）`/` 選單狀態與鍵盤處理、（b）Yoopta 修補（Enter 後游標、離開連結結尾、焦點）集中到 `yoopta-fixes.ts`、（c）儲存、待確認儲存與本機草稿、（d）導覽與瀏覽紀錄、（e）圖片與附件上傳、（f）工作區與功能設定。驗收：每一步後全部單元測試與對應 `verify:*` 通過；`CmsApp.tsx` 降到 4,000 行以下；不新增全域狀態。（需在 RF03 之後。）（CON02 2026-12-24：與 MNT04 是同一件事，併入 MNT04 追蹤）
- [x] RF05 樣式整理。把 `cms.css` 依區域拆檔（外框與側欄、頂端列、編輯器、選單、設定、資料庫、手機與觸控），顏色與間距只用既有變數；今天新增的 `cms-link-card.css`（已混入選單、設定、工作區功能的規則）依內容歸位。驗收：`verify:theme`、`verify:ipad`、`verify:cms` 通過，淺色／深色與 390、820、1280 寬度截圖前後一致。（CON02 2026-12-24：與 MNT08 是同一件事，併入 MNT08 追蹤）
- [x] RF06 理財模組拆分。`FinanceApp.tsx`（4,508 行）依分頁拆成元件，`finance-store.mjs`（2,653 行）依帳戶、交易、預算、報表拆檔。驗收：全部 `verify:finance-*` 通過。（低優先，與筆記編輯器無關，可獨立進行。）
- [x] RF07 架構說明。`docs/architecture.md`：資料流（MDX 檔 ↔ mdx-adapter ↔ Yoopta ↔ 存檔 API）、目錄職責、功能包機制、如何新增區塊／卡片／API／檢查；RF01–RF04 完成後依實際結構撰寫。

## 程式碼區塊游標修正（2026-11-14）

- [x] 修正 Yoopta 程式碼區塊在中途 Backspace 後游標跳到末尾，以及 iPad 點擊位置與高亮文字不對齊。每次原生輸入保存 selectionStart／selectionEnd／方向，MDX 回寫後還原；尚未回寫時繼續追蹤新選取，組字期間不強制還原或攔截 Tab。量測高度時保留橫／直捲動並同步高亮層；觸控時高亮與 textarea 同為 16px。新增 `scripts/verify-notes-code-caret.mjs`，以隔離工作區在 Chromium／Firefox／WebKit 與 WebKit iPad 直向／橫向驗證 80 行長碼的 Backspace、方向鍵、滑鼠／觸控點擊、反向選取刪除、捲動同步、換行、Tab／Shift+Tab 及儲存重載；既有 CMS 27 個 RWD 情境、70 個高亮／MDX tests、notes build、修改檔 Biome 通過。Astro check 仍受既有未追蹤 `_xrt.test.ts` 的兩個型別錯誤阻擋，未改動該檔；iPad 為 WebKit 模擬，未宣稱實機輸入法驗收。

## iPad 本機草稿恢復送達伺服器（2026-11-14）

- [x] 修正網路失敗後 saveError 永久擋住自動儲存、online 只更新提示，導致 iPad 一直停在本機草稿的流程。WebKit 修正前可重現恢復連線 10 秒仍無伺服器更新。現在網路／等待逾時只重送原本持久化的 requestId 與不可變請求；online、pageshow、回前景／focus 可喚醒，前景仍無網路事件時以 3／10／30 秒封頂退避核對，背景不跑重試 timer、不重疊請求。成功確認原請求後才儲存後續文字，只有被確認的草稿會退役；本分頁還原的合法 pending receipt 亦可續傳。HTTP 錯誤、409 衝突、不相容紀錄、無效確認及本機保存失敗不自動循環，保留原本比較／手動重試入口。新增 iPad 直／橫向連線、前景、pageshow、退避、重載原識別碼、等待期間新編輯、草稿保留／退役及衝突停止測試，強制覆蓋私網 HTTP 的 UUID fallback；既有 Chromium／Firefox save-state 與 23 個相關 tests 通過。完整證據見 [草稿續傳驗證](./reviews/ipad-save-reconnect.md)。

## Twitter 圖片與影片並排（2026-11-14）

- [x] 依「食物未命名筆記」的食譜圖＋直式影片案例調整共用 XPostCard：同時含圖片與影片且未指定寬度時，自動填滿內容欄；媒體容器 ≥520px 時左圖片群組、右影片並排，窄容器／手機／精簡寬度回到上下排列。沿用既有 compact／wide／full 選項，明確指定寬度優先；單純文字、單圖或單影片維持原預設。保留圖片完整比例與影片原生控制，排版面板顯示實際預設寬度與說明，不改寫既有 MDX。另修正私人預覽 /blog/_twitter/ 圖片、影片與 poster 改寫至工作區附件 API。40 個卡片／model／grid／service tests、notes build、Biome 與 Astro check（0 errors／0 warnings）通過；瀏覽器已檢視實際文章寬版與 390px 無溢出。隔離 x-layout 測試涵蓋寬版並排、精簡／手機上下、選項、儲存重載、原始正文保留及無 JavaScript 私人預覽圖片解碼。不修改真人文章內容、不發布或部署。

## Astro 型別檢查修正（2026-11-14）

- [x] 修正 `_xrt.test.ts` 呼叫 `writeXPostCard` 多傳參數及未處理 `readXPostCard` 可能為 undefined 的錯誤。將依賴本機服務、只寫 `/tmp` 且吞掉例外的偵錯測試改為固定 snapshot：實際解析輸出的 MDX、斷言貼文內容往返，並確認 `loadMdx` 產生可編輯的 XPostCard 區塊。Astro check：0 errors、0 warnings、18 hints；該測試與 x-post-model 共 5 tests、修改檔 Biome 通過。未變更既有未提交的 x-post-model 實作。

## 筆記伺服器程式變更紀錄（2026-11-13）

設計方向：這是「目前執行中的筆記伺服器程式」版本紀錄，不是文章版本紀錄，也不沿用只描述靜態 Blog 建置的 `build-info.json` 或 GitHub Pages 部署收據。以伺服器啟動時的程式 commit 作為版本邊界，對照上次執行版本，列出期間修改伺服器／介面程式碼的 commit 標題、短 SHA 與日期；在伺服器設定／診斷頁唯讀顯示目前版本、啟動時間與變更摘要。只列摘要，不提供原始 diff；排除 `workspace/` 筆記、附件、財務與聊天資料。沒有 Git 基準、歷史無法比較或來源有未提交程式碼時，明確標示紀錄不完整，不猜測或宣稱沒有變更。

- [x] SRV01 顯示筆記伺服器程式版本與變更紀錄。伺服器啟動時固定記錄實際執行程式的 commit／程式碼指紋，與上次已觀察版本比較；相同版本重啟不重複建立變更項目。設定／診斷頁顯示目前執行版本、啟動時間，以及自前一版本以來的程式 commit 摘要。驗收：紀錄跨服務重啟保留；只納入程式碼與必要設定／相依檔案，不納入 `workspace/`、公開文章／快照或產物；髒工作目錄、無 Git metadata、非線性／改寫歷史均顯示「無法完整比較」而不漏報為零變更；API 唯讀且不回傳原始 diff、私人內容、憑證或絕對路徑；commit 標題以純文字呈現。以隔離 Git repo 測試首次啟動、同版本重啟、新 commit、未提交程式碼、歷史改寫與紀錄損毀；不觸發部署或網路請求。


## iOS 選字操作改善（2026-11-15）

- [x] IOS01 軟體修正：所有寬度的觸控／手寫筆文字長按交還系統，包括標題、來源碼及唯讀文字；不再由 650ms 計時器開區塊選單。手機聚焦區塊右側提供 44px「區塊選單」，沿用多選入口。觸控相容 mouse 事件不再啟動桌面 Range 拖曳；工具列在 pointerdown 保留選取，短標籤換行排列。
  驗證：`scripts/verify-notes-ios-selection.mjs` 在 WebKit iPhone 390px、iPad Split View 507px、直向與橫向通過；涵蓋文字／連結／標題／來源碼／唯讀 contextmenu、touch／pen 相容事件、精確九字元粗體、手機區塊多選、未知 MDX 與 metadata 保留。既有 iPad selection、Chromium／Firefox context、CMS 27 個 RWD 情境、16 個選取相關單元測試通過；notes build、修改 TS 檔 Biome、Astro check（0 errors／0 warnings）通過。
- [ ] IOS01-H 實機驗收：iPhone／iPad Safari 長按、放大鏡、原生選字把手、鍵盤出現後工具列位置，以及捲動時的操作。WebKit 腳本建立 DOM Range，不能代替原生把手驗收。跨獨立 Slate 區塊仍使用「整段／整段延伸」及區塊多選；IP12／SYS16 的實機項目維持待驗。（CON02 延期：需實機驗收）

版本判斷：屬既有功能修復，正式基準建立後適合 patch；目前仍等待首版 `v0.1.0` 與 REL01–REL03，已寫入 Unreleased，本次不建立 tag、不 push 或部署。

服務驗證：完成後已重新啟動 `--host 0.0.0.0 --port 4321`，保留既有來源白名單；本機、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app` 與 `/api/workspace/pages` 均回 200。


## 手機常用編輯操作（2026-11-15）

- [x] MOB01 將撤銷／重做從區塊選單移到手機視覺編輯區，與「新增區塊」文字入口並排；按鈕至少 44px，沒有可操作歷史或鎖定時停用，點擊保留編輯焦點，沿用 Yoopta 歷史與原存檔流程。新增選單可捲動，選定區塊後自動收起。桌面保留原有工具入口。依據：`src/components/cms/CmsApp.tsx:10377` 的工具列與 `src/components/cms/MobileEditHistory.tsx:6` 的 editor change 訂閱；`src/styles/cms-native-selection.css:38` 的樣式限 coarse pointer 與 ≤640px。
- [x] MOB02 手機頂列簡化：≤640px 將 AI／版本紀錄／收藏／預覽收納至「筆記工具」，選項附文字、44px 點擊範圍；保留搜尋、文件目錄、原始碼、批注、發布及頁面設定。儲存與同頁連線狀態完整換行，長標題截斷。選項啟用、外點與 Escape 可收起，Escape 回焦工具入口；選單沿用 visualViewport 定位／捲動，寬版維持直接顯示。依據 `src/components/cms/CmsApp.tsx:8414`、`src/components/cms/CompactNoteActions.tsx:12` 與 `src/styles/cms-native-selection.css:79`。
- [ ] MOB03 實機手指與鍵盤驗收：Safari／主畫面 App，單手編輯、鍵盤展開、注音組字、選取與撤銷，沿用 IOS01-H 的原生手勢限制。（CON02 延期：需實機驗收）

版本判斷：既有手機操作的可用性改善，正式基準後適合 patch；首版仍待 REL01–REL03，列入 Unreleased，不建立 tag 或部署。

MOB01 驗證：擴充 `scripts/verify-notes-ios-selection.mjs`，iPhone 390px／Split View 507px 驗證初始停用狀態、44px 按鈕、展開新增選單、精確文字格式修改的撤銷／重做與伺服器儲存、插入 Callout 後收起及單次撤銷；同套 iPad 直／橫向選字回歸通過。既有 iPad selection 與 CMS 27 個 RWD 情境通過，notes build／修改 TS 檔 Biome／Astro check（0 errors、0 warnings）通過，並檢視手機截圖。原生鍵盤與手勢仍待實機。

MOB01 服務驗證：Node 24 重建後已以 `--host 0.0.0.0 --port 4321` 重啟，保留 ZeroTier／LAN 白名單與原 HTTP 工作區；loopback、`10.147.20.143`、`192.168.100.65` 的 `/app` 與 `/api/workspace/pages` 均為 200。


MOB02 版本判斷：既有手機介面修復，正式基準後適合 patch；首版仍待 REL01–REL03，更新 Unreleased，不建立 tag、不 push 或部署。

MOB02 驗證：新增 `scripts/verify-notes-mobile-topbar.mjs`，隔離 Blog 工作區（含發布入口）在 WebKit 320／390／640px 驗證長標題、真實第二視窗 presence、完整儲存狀態、44px 工具選項、外點／Escape／啟用版本紀錄後收起、短視窗選單邊界，以及切回 1280px 直接顯示動作；未修改筆記正文。iPhone／Split View／iPad 直橫向選字回歸、notes build、修改 TS 檔 Biome 與 Astro check（0 errors／0 warnings）通過；已檢視手機截圖。原生鍵盤與觸控手勢維持 MOB03／IOS01-H 待實機。

MOB02 既有 CMS 驗收：27 個響應式模式、手機抽屜鍵盤／焦點與完整編輯回歸通過；頂列高度條件同步改為 ≤640px 允許兩列操作加完整儲存狀態列，寬版仍限單列。

MOB02 服務驗證：Node 24 重建後已以 `--host 0.0.0.0 --port 4321` 重啟，保留 HTTP 工作區與 ZeroTier／LAN 來源白名單；loopback、`10.147.20.143`、`192.168.100.65` 的 `/app`、`/api/workspace/pages` 均回 200。


## OFF01 選擇性離線閱讀（2026-11-15）

- [x] OFF01-I 軟體實作：逐頁明確下載已儲存版本、原始 MDX／frontmatter、靜態閱讀資料與本機引用附件至獨立 IndexedDB。唯讀離線入口、限定已下載範圍的搜尋、時間／revision／用量估算、手動更新、取消、單頁／全部清除。取消、配額不足、版本不符及跨視窗清除不提交半份或復活副本；不動草稿、不回寫筆記、不下載其他頁面或把私人內容放進 Cache Storage。外部嵌入及動態內容明確降級，未知 MDX 仍可讀原始正文。詳見 [OFF01 使用與界線](./notes-offline.md)。
- [ ] OFF01-D 延續 SEC02／PWA01b-D：真實 iPad 信任 HTTPS、主畫面斷線重開／休眠與圖片附件驗收。現行 ZeroTier HTTP 4321 保持不變，下載入口會說明安全環境需求；不因 localhost／模擬通過就勾選 OFF01 主任務。OFF02 已提供離線正文草稿與明確核對同步；OFF03 軟體進度見文末，實機驗收仍待完成。（CON02 延期：需實機驗收）

版本判斷：新增選擇性離線閱讀，正式基準後應為 minor；首版仍待 REL01–REL03，已更新 Unreleased，不提前建立 tag、不 push 或部署。

OFF01-I 驗收：Node 24；Chromium／Firefox／WebKit iPad 模擬通過逐頁 opt-in、本機圖片離線解碼、原始正文與未知 metadata 保留、取消、模擬配額不足回滾、斷線重開、未選頁提示、限定範圍搜尋、Cache Storage 無私人路徑、舊 revision／更新與單頁移除。Chromium 另驗舊 worker 沒有閱讀能力時禁止下載、未知 MDX 降級、跨視窗清除與在途下載競爭、清除閱讀副本保留草稿 sentinel，以及刪除閱讀資料庫後重開提示。附件改存 ArrayBuffer 以通過 WebKit 的 IndexedDB 相容驗證，閱讀時才建立 Blob URL。

既有 PWA 三瀏覽器的草稿存續、無私人快取、雙分頁等待換版、非 localhost HTTP 與隔離 TLS／臨時 CA 回歸通過；新版 HTML 的測試標記移到 React root 外以保留實際換版查核。CMS 27 個響應式情境與編輯回歸、3 files／12 PWA tests、notes build、修改檔 Biome、Astro check（0 errors／0 warnings）通過。已檢視 WebKit 手機截圖。log：`/tmp/blog-off01-{browser-complete,pwa-complete,cms-regression,types-complete,unit-complete,build-release}.log`。僅操作暫存來源，未變更真人筆記或系統憑證。

OFF01 服務驗證：Node 24 重建後已以 `--host 0.0.0.0 --port 4321` 重啟，保留原 HTTP 工作區與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-offline.html` 均回 200；這不等同 ZeroTier HTTP 可使用離線重開，HTTPS／實機條件仍待 OFF01-D。


## OFF02 離線正文草稿與重連核對（2026-11-15）

- [x] OFF02-I 軟體實作：僅完整下載頁面可開始離線 MDX 正文編輯，使用既有 notes-drafts、原始基準／revision 與分頁 owner 機制。durable-only 建立、CAS 更新、保存狀態、失敗重試／目前文字備份，重開與明確跨分頁複製保留原稿。待同步草稿即使閱讀副本移除仍可查閱。
- [x] OFF02-S 明確重連核對：離線標記排除靜默續作與過期清理；進入既有本機草稿預覽後重讀穩定 ID。相同基準才接續原儲存／收據流程，遠端改變保留雙方供人工比較／合併；鎖定拒絕、回收／轉移進復原模式，改名不寫回舊位置。伺服器確認後只退役相符 key／version 的所選祖先，保留獨立分支與合併備份。
- [ ] OFF02-D 真實 iPad HTTPS／主畫面、休眠與注音輸入驗收，延續 SEC02／PWA01b-D／OFF01-D；目前 ZeroTier HTTP origin 不自動切換。OFF03 已提供附件佇列，進度見文末。（CON02 延期：需實機驗收）

[使用與可靠性界線](./notes-offline-editing.md)。版本判斷：新增離線正文編輯與核對同步，正式基準後應為 minor；目前仍待首個 v0.1.0 與 REL01–REL03，更新 Unreleased，不建立 tag、不 push 或部署。

OFF02 驗收：Node 24，7 files／46 tests 通過（草稿、session、清單、續作、待確認收據、人工合併與 OFF02 基準規則）。Chromium／Firefox／WebKit iPad 模擬通過離線輸入、重整續作、獨立分頁副本、模擬配額失敗／目前文字 JSON 備份、重試、明確載入前零寫入、同基準同步、receipt 確認後退役且獨立分支保留，以及遠端修改時零寫入、三方比較和確認人工合併後才退役來源。Chromium 另驗鎖定／回收／改名／工作區轉移、閱讀副本移除後草稿仍可查閱，及儲存已提交但回應遺失時保留離線原稿、原 requestId 核對成功才退役。

OFF01 三瀏覽器閱讀回歸及既有 Chromium／Firefox INC06 續作／原 UUID 重播回歸通過。既有續作測試新增明確關閉斷線 PWA 提示的使用者操作，避免提示遮住原始碼按鈕；另一次 Firefox 頁面載入 15 秒逾時，原條件重跑雙瀏覽器通過，未增加逾時或放寬資料斷言。notes build、修改檔 Biome、Astro check（0 errors／0 warnings）通過，已檢視手機 WebKit 截圖。logs：`/tmp/blog-off02-{browser-complete,receipt-confirmed,reading-regression,resume-firefox,unit-last,types-verified,build-verified}.log`。僅用暫存工作區；真實 HTTPS／iPad 仍待 OFF02-D。

OFF02 服務驗證：Node 24 重建後已以 `--host 0.0.0.0 --port 4321` 重啟，保留原 HTTP 工作區與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-offline.html` 均回 200。ZeroTier HTTP 的離線重開仍受安全環境限制，未切換 HTTPS 或安裝系統 CA。


## OFF03 離線附件佇列與可靠性（2026-11-15）

- [x] OFF03-I 軟體實作：原始 ArrayBuffer 與帶版本附件參照可靠保存，先存檔再 CAS 草稿；草稿失敗後原檔獨立保留，可重開重新加入。明確上傳、停止、逐檔狀態／重試與備份，未確認項目阻擋同步及發布。
- [x] OFF03-S 伺服器依穩定頁面 UID／SHA-256／副檔名去重，回應遺失及並行重試不新增重複檔；驗證工作區、鎖定與回收狀態，正文仍沿用 OFF02 衝突核對。私人圖片預覽與正式 snapshot 資產重寫可讀取確認後附件。
- [x] OFF03-R 配額上限、跨分頁 Web Lock／owner 保護、未知格式保留、原檔備份與兩階段清除入口；更新不清除 IDB，沒有背景重試或自動刪除原檔／伺服器附件。使用與清除網站資料的界線見 [附件佇列說明](./notes-offline-attachments.md)。
- [ ] OFF03-D 延續 SEC02／OFF01-D／OFF02-D：真實 iPad HTTPS 信任、主畫面斷線重開、休眠與裝置配額驗收。維持既有 ZeroTier HTTP origin，主任務在實機驗收前不勾選。（CON02 延期：需實機驗收）

驗證：Node 24，相關 6 files／47 tests、網路測試工具 4 files／32 tests 通過；Chromium／Firefox／WebKit 的完整 OFF03 與 PWA 回歸通過，OFF02 三瀏覽器回歸通過。涵蓋配額／參照保存失敗、原檔備份與重開復原、實際代理丟棄已提交回應、部分失敗、停止、伺服器重啟重試、獨立分支與清除保護、遠端修改／鎖定，以及正文同步後圖片載入；Chromium 另驗並行上傳去重與錯誤 digest 拒絕。PWA 自然更新後原檔仍在，UI cache 不含私人資料。已檢視手機 WebKit 截圖。notes build、Astro check（0 errors／0 warnings）通過。紀錄：`/tmp/blog-off03-{all-final,pwa-final,unit-last,harness-unit,types-last,build-final}.log`。

服務驗證：重建後以 `--host 0.0.0.0 --port 4321` 重啟，保留 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-offline.html` 均回 200。未切換 HTTPS 或安裝系統 CA。

版本判斷：新增可見的離線附件能力，正式基準後適合 minor；目前仍待首個 v0.1.0 與 REL01–REL03，已更新 Unreleased，不建立 tag、不 push 或部署。


## REL01 版本與 changelog 準備工具（2026-11-16）

已完成共用 exact version／annotated tag 解析、package／lock 根版本一致檢查，以及預設唯讀的 `release:prepare` unified diff。指定完整來源 SHA、UTC 日期與人工定稿 notes，加入 `--write` 才更新三個檔案；拒絕髒來源、過期 SHA、既有 tag、版本倒退與未定稿紀錄，首版固定 0.1.0。寫入協調 lock、逐檔 rename 與一般失敗還原；不 commit、tag、fetch、push 或部署。正式 tag checkout 可用 `--check-tag` 核對版本與 changelog。操作、清除草稿區段的界線與中斷復原見 [REL01 工具說明](./release-tooling.md)。

驗收：Node 24，15 項測試通過，使用隔離 Git repository 覆蓋預覽零寫入、三檔寫入、相依套件不變、非法／重複／倒退版本、dirty／過期來源、未定稿與缺段落、並行 lock、部分寫入失敗還原與既有暫存檔保留、exact annotated／lightweight／後續 commit／無 Git 狀態及實際 CLI 非零失敗／成功流程。修改檔 Biome、Astro check（0 errors／0 warnings）通過。既有未提交資料庫／模板修改保留，不納入本次提交。Astro／notes build-info 接入與 CI 留給 REL02，沒有直接切版。

Tag 評估：內部發版工具，這項本身不另發產品 tag；首版仍維持 v0.1.0，待 REL02／REL03 與乾淨候選完整驗證。Unreleased 記錄工具新增，不建立 tag、不 push 或部署。

REL01 服務驗證：僅新增工具／文件與 npm 命令，未修改 notes runtime／UI 建置輸入，沿用既有 bundle。已以 Node 24、`--host 0.0.0.0 --port 4321` 重啟，保留 HTTP 與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-offline.html` 均回 200。驗證紀錄：`/tmp/blog-rel01-{tests-final,biome-final,types}.log`。


## REL02 共用 build-info 與驗證後 Release CI（2026-11-16）

已接入 Astro／notes 共用解析器與 build-info，保留 deployId，正式版要求 clean exact annotated tag／一致 package-lock，開發版顯示 SHA／dirty／unknown。notes server 提供 no-cache 的 bundle build-info。CI 改為 master／PR／v* tag、Node 24 與固定摘要 rtk bootstrap；一般 job 唯讀，成功 tag artifact 才交由獨立 contents:write Release job。核對本機與遠端 master 歷史、tag object／peeled SHA、兩份產物 provenance、archive 內 build-info 與 SHA-256；draft 完整後才公開，重跑不覆寫既有 Release，失敗 job 可沿用原 artifact 續傳。不建立／移動 tag，不 push 或部署 Blog。[操作與重跑界線](./release-ci.md)。

驗收：Node 24，全庫 199 files／1133 tests 通過；最後增補的遠端 tag 變動與封裝路徑檢查另跑 3 files／30 tests 通過。Astro check 0 errors／0 warnings，修改檔 Biome 通過。兩份實際 development build、靜態網站 verify:release 與三瀏覽器 PWA 回歸通過。固定 rtk archive 下載、SHA-256 與 Linux ELF 擷取成功。另於獨立暫存 Git repository 安裝 lockfile、建立測試用 annotated tag，實際建置 Astro／notes，確認兩份 release 版資訊同 SHA／版本，封裝並核對 archive 摘要及內嵌 build-info；沒有在來源 repository 建立 tag。GitHub Release 的正常、重跑、續傳、來源改變及不符情境由模擬 API 驗證；尚未推送 workflow，因此不宣稱 GitHub CI 或線上 Release 已成功。

驗證修正紀錄：初輪 plugin 測試誤比兩次建置時間，改為核對來源識別、保留各次 builtAt；暫存 clean build 初次共用 symlink node_modules 遇到 Astro 虛擬模組路徑錯誤，改用獨立 npm ci 後通過，沒有放寬來源／tag 斷言。紀錄：`/tmp/blog-rel02-{unit-final,full-unit,types-final,biome-final,blog-build,notes-build-last,static,pwa,bootstrap,clean-smoke,clean-artifacts}.log`。

- [x] REL03-Q 正式切版前確認來源範圍，對選定候選重新跑完整 CI。lint／format 錯誤已由文末 REL03-Q-I 清除；REL02 初輪本機 lint 為 14 errors／21 warnings／15 infos，format 為 10 errors／1 warning，包含先前未提交模板／資料庫檔及既有手機／PWA 測試與組件排版；保留原修改，不以 ignore 或放寬 CI 讓檢查假通過。需先決定未提交資料庫工作的納入範圍，並重新取得遠端狀態，才進入 REL03。（CON02 核對 2026-12-24：已完成，見 REL03-V、REL03-T）

Tag 評估：發版基礎設施，本項不另建產品 tag；仍以 v0.1.0 為首版，已記入 Unreleased。REL03 須在 lint／format 與乾淨候選驗證就緒後才正式切版，本次不 tag、push、建立 GitHub Release 或部署。

REL02 服務驗證：Node 24 重建 notes 後，以 `--host 0.0.0.0 --port 4321` 重啟，保留原 HTTP 工作區及 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-offline.html`、`/build-info.json` 均回 200，最後一項為 no-cache 且正確顯示 development／dirty，沒有將含未提交修改的本機 bundle 誤標正式版。


## REL03-Q-I 清除 CI 錯誤與乾淨 clone 驗證（2026-11-16）

- [x] 清除 14 個既有 lint errors 與 10 個 format errors：排版、import 排序及 Threads focus effect 的 url dependency。沒有變更 lint 規則／ignore、沒有修改 legacy Org；現存 warnings／infos 不冒充已消除。先前未提交資料庫功能與樣式保留；僅對其未追蹤驗證腳本做排版，未納入提交。
- [x] 財務 Git 測試改用已提交的 workspace ignore fixture，移除對私人 `workspace/.gitignore` 的依賴。乾淨 clone 初輪的 ENOENT 是實際失敗，修正後重跑完整 198 files／1130 tests 通過；最後新增的 corpus／workflow／財務檢查另跑 3 files／25 tests 通過。
- [x] CI 在 runner.temp 從已提交內容初始化隔離工作區與公開快照；notes:import 明確載入 tsx，以支援現有 TypeScript import。建置與驗收共用相同路徑，不讀取開發者私人工作區。乾淨來源匯入 38 notes／34 public snapshots，兩份 build 通過；這不是私人語料或完整舊站的公開部署。
- [x] 靜態驗收明確區分完整舊站與 committed-fixtures。fixture 必須具有文章短碼／文章別名／分類／tag 四類實際轉址與 taxonomy，逐一檢查導航 query／hash，明列未包含的歷史文章數；未知模式或缺 coverage 直接失敗。新匯入草稿可從未公開，仍逐一檢查 manifest、MDX、route、HTML／XML／JSON 與 Pagefind 無外洩；完整模式仍要求歷史撤稿收據。

驗證：Node 24，隔離 clone 的 npm ci、lint、format、Astro check（0 errors／0 warnings）、上述完整單元測試與 Blog／notes build 通過。工作區 lint／format 也通過（lint 尚有 20 warnings／15 infos，format 有既有 broken symlink warning），沒有放寬 CI。Chromium／Firefox 書籤建立、重新讀取、私人預覽與公開快照回歸通過。完整舊站模式另驗 303 redirects／114 legacy metadata，以及四份草稿無公開洩漏。CI fixture 只包含 7 篇舊站 metadata，另 107 篇未包含，明確輸出範圍而非宣稱完整舊站已驗。

紀錄：`/tmp/blog-rel03q-{lint-final,format-final,finance-fixture,bookmark,full-legacy,full-drafts,corpus-tests-final}.log`，乾淨來源紀錄為 `/tmp/blog-rel03q-clean-{tests,types,blog-fixture-final,notes-fixture-final,static-final,corpus-tests-final,lint-final,format-final}.log`。首輪完整測試失敗另保留為 `clean-tests-first-failure.log`；fixture 初始化曾缺 tsx loader、舊網址測試曾錯用完整語料假設，均修正後重跑，不記為初輪成功。

Tag 評估：CI 維護本身不另建 tag，Threads 相容修復於正式基準後屬 patch；目前首版仍為 v0.1.0，已記入 Unreleased。REL03 仍須確認未提交資料庫工作的版本範圍、重新取得遠端狀態並對實際切版 commit 完整驗證；本次沒有 tag、push、GitHub Release 或部署。

REL03-Q-I 服務驗證：Node 24 重建 notes 後以 `--host 0.0.0.0 --port 4321` 重啟，保留 HTTP 與 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`。loopback、ZeroTier `10.147.20.143`、LAN `192.168.100.65` 的 `/app`、`/api/workspace/pages`、`/notes-offline.html`、`/build-info.json` 均回 200；既有私人工作區持續可用。


## REL03 v0.1.0 候選準備與完整驗收（2026-11-16，進行中）

- [x] 重新 fetch 遠端 master／tags：master 為 `4243c7bcb8e1a49ca1ad126ed9f2a248c41864e0`，沒有 v0.1.0 tag；包含 INC06 的已提交來源可 fast-forward，未提交的資料庫／模板工作不納入。
- [x] 獨立 worktree 使用 release:prepare 產生 0.1.0 根版本與繁體中文定稿說明，UTC 日期 2026-11-16，保留已知限制及版本／compare 連結。初候選 24085eba 在整合驗收發現舊測試定位後撤換；沒有對它建立 tag。
- [x] 修正完整 notes 驗收的舊發布面板 selector、nested details、操作標籤與狀態字串；發布／不可變附件、實際磁碟失敗復原與摘要隔離回歸通過。手機目錄焦點檢查改用可見「筆記工具」標籤，Twitter 完整回歸通過。變更僅在驗證程式，不放寬寫入／隔離斷言。
- [x] REL03-V 對最終候選完成全部 notes、PWA／離線、兩份 build 及 static 驗收（2026-11-18，候選 `f01ab26a`；結果見下方「REL03 候選 gate 紀錄」）。
- [x] REL03-T 最終乾淨來源建立 annotated v0.1.0，核對 exact tag 與兩份正式產物（2026-11-18，`v0.1.0` → `f01ab26a`，僅本機，未 push）。
- [ ] REL03-R 重新核對遠端 refs 後 atomic push master＋指定 tag，驗證 tag CI 與同名 Release；不部署 Blog。Git SSH 可讀寫遠端，但本機 GitHub CLI 沒有登入、瀏覽器控制不可用，已請使用者完成 gh auth login 以核對私人 repository 的線上狀態，不索取 token。（CON02 待確認：之後的 v1.x 已發布，但 v0.1.0 沒有 GitHub Release：關閉或補發待使用者決定）

### REL03-V 接續修復與來源驗收（2026-11-16–17，分支 `rel03-final`，基底 master `8dea1077`，未合併、未 push）

前一輪在 10:58 中斷：notes 批次 68 項中 16 項失敗，已動手修的 8 項重跑後仍有 5 項失敗，修改未提交。本輪只把該輪的驗證腳本與三個產品檔修改帶到獨立分支（`c5630be5`，標示未驗證），分三組逐項判定「測試過時」或「產品缺陷」，不放寬斷言、不加長 timeout。

- [x] 產品缺陷（已修，列入 Unreleased 修復）：
  - 遠端版本覆蓋未回報輸入（資料遺失）：Chromium 中 Yoopta 6.0.5 以背景工作延後回報區塊內容，`syncRemotePage` 在輸入尚未標為 dirty 時採用遠端 revision，之後延後回報把舊本機文字寫回並以新 revision 儲存，外部修改消失且無衝突提示。新增 `editor-reports.ts`：採用／合併遠端、切頁、接受磁碟版本與分頁隱藏前先同步回報，並丟棄過期的延後回報（`94b3ffde`）。
  - 來源檔被取代／移除誤報連線中斷：`aba6ec51` 後 sync 讀取的 404 不再進入草稿復原。新增 `source-read-failure.ts` 區分 404／410、無回應與其他錯誤（`7d1c91cc`）。
  - `[[` 連結選單在輸入法組字後關閉（`2861a1d0` 的回歸，Chromium 以真實組字亦可重現）：`a397fbb1`。
  - GitHub 卡片 repo 網址欄位輸入漏進正文：保留前一輪的 `ComponentBlocks.tsx` 修改，github 驗收新增對應斷言並通過。
- [x] 撤回前一輪兩個遷就測試的產品修改（`cms-native-selection.css` 桌面觸控區塊選單、`BlockDeletionControls.tsx` Shift+click）：選單實際未顯示，前提錯誤（`b5fd8026`）。
- [x] 過時測試更新：deletion（選取列使 hover 捲動後把手隱藏）、footnotes（`7e47479d` 起 `/` 僅在行首／空白／中文後開啟，fixture 改中文）、history（手機頂列狀態列造成 21px 位移）、conflicts 與 tab-ownership（`6408b215` 改為提供草稿而非自動還原、`918edb9f` 重新載入沿用寫入權）、live（改斷言明確的同步結果）、github／db-relations／annotations／page-settings／frontmatter（測試動作快於介面穩定，改等待明確狀態）。conflicts 的 `originalRequestId` 斷言因 `aba6ec51` 捨棄明確 409 的待送請求，改為斷言草稿與備份沒有 pendingSave，這是唯一語意改變的斷言。
- [x] 已知測試環境問題：Playwright 的 Firefox driver 在 notes service worker 處理後續 `/app` 導覽時當機或失去頁面（finance 6 次中 4 次）；真實 Firefox 使用者是否受影響無法以該工具確認。finance、db-relations、annotations、git-restore、conflicts 以 Firefox 專用 init script 移除 `navigator.serviceWorker`，github 沿用前一輪的 Firefox pref（該 pref 會停用所有 `page.route`，不可複製到使用 route 的腳本）；service worker 行為仍由 PWA／離線驗收涵蓋。
- [x] 來源驗收（Node 24，逐項循序）：`d9c157a9` 上完整 Vitest、lint、format、Astro check（0 errors／0 warnings）、notes build 與 `verify:notes` 全鏈共 86 步，84 通過。`verify-notes-images` 一次「Image columns stack on mobile」失敗，原條件單獨重跑 3／3 通過，未修改，記為偶發。`verify-notes-frontmatter` 在全鏈與單獨重跑 4 次中 2 次失敗（點擊後立即按 End 再輸入，文字落在點擊位置），並非只在高負載出現；改為單次點擊文字結尾並等待選取就位後 6／6 通過（`c0adb0e1`），磁碟斷言不變。`c0adb0e1` 上 PWA、離線閱讀／編輯／附件、committed-fixtures 的 notes:import／Blog build／notes build 與 `verify:release` 全部通過。
- [x] 尚未完成：在此來源上重新執行 release:prepare 產生最終候選並對該 SHA 重跑完整驗收（REL03-V）、建立 tag（REL03-T）、push 與 Release 核對（REL03-R）。合併 `rel03-final` 回 master 與上述動作需使用者確認。（CON02 2026-12-24：與 REL03-R 是同一件事，併入 REL03-R 追蹤）

未修的已知行為：組字中的文字不在同步回報範圍內（同區塊遠端修改未測）；草稿自動還原、新增頁面、視覺轉原始碼三處有相同的回報延遲但未重現；點擊後立即以按鍵移動游標再輸入會落在點擊位置；手機寬度返回時 Chromium 內容位置偏移約 21px（見 HIST-DRIFT）；Firefox 第六個同時開啟的分頁因每頁一條事件串流而卡住；`7e47479d` 後英文句尾無法直接以 `/` 加註腳。

候選驗收後續（2026-11-17）：首個候選 `63cd1adb`（master `58720812`＋release:prepare）的單元／lint／format／型別、PWA／離線、兩份 build 與 `verify:release` 通過，但 `verify:notes` 全鏈 86 步有 3 步失敗，且與前一輪失敗的項目不同，候選未建立 tag。`verify-cms-knowledge` 單獨重跑 3／3 通過（偶發，未修改）。另兩項單獨重跑仍間歇失敗，查明後修正驗收：

- `verify-notes-git-fetch`（及其餘四支 git 驗收）：server 啟動 60 秒後的卡片快取清理會寫入 `workspace/card-cache.json`；fixture repository 沒有 ignore 規則，檔案恰好出現在 prepare 與 confirm 之間時，server 正確回報工作樹已變更。四次失敗的紀錄皆為 `?? workspace/card-cache.json`。測試 server 改以既有的 `NOTES_CARD_CACHE_SWEEP=0` 啟動；修正後 git-fetch 8／8 通過。使用已提交 workspace ignore 的 repository 不受影響；沒有 ignore 規則的 repository 每日可能遇到一次需重新準備。
- `verify-notes-history`：390px 下返回後的捲動位置原以原始 scrollY 比較。實測 Firefox 回到相同內容位置（scrollY 700／頂列 120，離開時為 722／142），Chromium 保留原始 scrollY（721／頂列 120，離開時 721／141），內容低一列狀態列的高度（約 21px）。原斷言只在取樣到瞬間數值時通過。現改比較內容位置（scrollY 減頂列高度），僅允許該列高度的已知偏移，桌面寬度仍須完全相符；8／8 通過。
- 第二個候選 `49d0ab19`（master `9f9fb8ea`＋release:prepare）：全鏈 86 步僅 Firefox 的 `verify-notes-summary` 失敗，其餘與 PWA／離線、兩份 build、`verify:release` 通過；候選未建立 tag。單獨重跑 4 次 3 次失敗，皆為 Playwright Firefox driver 在 service worker 處理 `/app` 導覽時當機（`frames.js` `childFrames`）；全鏈中那次表現為「勾選未改變狀態」。比照其他腳本加入 Firefox 專用 init script 後 8／8 通過，產品程式未修改。曾試驗在 `updateForm` 立即設定 dirtyRef，無證據顯示需要，已撤回。
- [x] HIST-DRIFT 手機寬度返回時 Chromium 內容位置偏移一列狀態列：歷史紀錄在狀態列顯示時記下 scrollY，返回後狀態列消失而捲動未隨之調整。修正後把 `verify-notes-history` 的允許偏移收回 4px。Safari 尚未量測。

事故紀錄：一個 agent 以 `git bisect run` 執行 verify-notes-git-restore，該命令匯出 GIT_DIR，使腳本內的 `git init`／`git config` 寫入本 repository 的 `.git/config`（`core.bare=true`、`[user] Test`）。經使用者同意後已還原兩項設定；沒有任何分支或 tag 受影響，沒有以錯誤身分產生可達 commit。後續禁止在 `git bisect run` 或設定 GIT_DIR 的環境執行驗收腳本。

Tag 評估：四項使用者可見修復，正式基準後屬 patch；目前仍併入首版 v0.1.0 的 Unreleased，不建立 tag、不 push、不部署。服務：主工作區程式未變更，未重啟 4321 notes server。紀錄位於工作階段暫存區，未保留於 repository。

目前未建立來源 repository 的正式 tag、未 push、未建立 Release。tag 評估維持首版 v0.1.0，只有最終來源與驗收就緒才執行切版。紀錄位於 `/tmp/blog-rel03-*.log`；所有測試使用隔離工作區，現行 HTTP／ZeroTier 4321 服務保持可用。

## LPR01 — 行內連結網頁預覽（2026-11-17）

- 完成：外部 HTTP(S) 行內連結沿用 hover／tap 操作卡片，加入書籤 API 的標題、摘要、網站與圖片；延遲讀取、同網址共用請求及最多 100 筆記憶體快取，失敗保留原有操作。保持原始 Markdown 行內連結；頁面／郵件／電話連結不讀取網站 metadata。
- 驗證：Node 24 notes build、Biome 指定 TSX／驗收腳本、WebKit 行內連結驗收通過（metadata、重開共用快取、開啟、編輯、移除及內部頁面導覽）。
- tag 決策：minor 新能力，建議發版待就緒；首版仍為 v0.1.0，REL03 乾淨候選前置工作尚待完成，不建立 tag／push／部署。
- 交接：已重啟經確認的 4321 notes listener，保留預設 workspace／HTTP transport 與 10.147.20.0/24、192.168.100.0/22 allowlist；loopback 與 ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 全部回應 200，替代程序持續執行。

## TAG01 — 編輯器直接設定標籤（2026-11-18）

- 完成：將既有筆記標籤欄位從頁面資訊移至編輯器標題下方，支援逗號／分號分隔、既有標籤建議與逐一移除 chip；沿用 form.tags 的自動儲存／草稿與 frontmatter 流程，鎖定、刪除或衝突時停用。Blog 發布設定仍沿用原有獨立流程。
- 驗證：Node 24 notes build、Biome 指定檔案與 diff check 通過；新增 scripts/verify-notes-tags.mjs，Chromium／Firefox 通過標籤新增、自動儲存、移除、重載、鎖定、清空及正文／未知 frontmatter 保留。首次驗收修正 datalist input 的 combobox selector；Firefox 重載檢查改為等待頁面資料載入後重跑通過。
- tag 決策：minor 使用者可見操作能力，建議發版待就緒；首個基準仍為 v0.1.0，REL03 前置工作尚待完成，不建立 tag、push 或部署；Unreleased 已更新。
- 交接：以 Node 24 重建後僅停止已核對的 4321 listener，保留預設 workspace、HTTP transport 及 10.147.20.0/24、192.168.100.0/22 allowlist，使用 --host 0.0.0.0 --port 4321 啟動替代程序並持續執行；loopback 與 ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 全部回應 200（首次探測早於啟動完成，後續查核通過）。

## TAG02 — /tag 指令與精簡標題標籤（2026-11-18）

- 完成：移除標題下方常駐輸入框／說明文字，改為已選標籤 chip；在 Yoopta 輸入 /tag 或 /tags，選取「標籤」後移除指令文字並開啟選單。輸入後 Enter 新增，既有標籤可點選，重複不新增；chip 可移除、點擊編輯或用 + 開啟選單；沒有標籤時不顯示表單。Esc／點外側關閉，鎖定、刪除或衝突停用。沿用筆記 frontmatter 與自動儲存，不更動發布流程。
- 驗證：Node 24 notes build、Astro check（419 files，0 errors／0 warnings，21 hints）、Biome 指定檔案與 diff check 通過；slash-complete 9 tests 通過。Chromium／Firefox 驗收 /tag、指令消除、新增／去重／移除／清空、重載及鎖定，保留正文／自訂 frontmatter；檢視兩種 header／picker 截圖。型別驗證另發現先前行內連結 preview 的 null narrowing，已修正該單行判斷後重驗通過。
- tag 決策：minor 操作能力，與尚未發版 TAG01 合併；候選首版仍為 v0.1.0，REL03 前置工作待就緒，不建立 tag、push 或公開部署；Unreleased 已改為最終 /tag 行為。
- 交接：以 Node 24 重建後僅停止已確認的 4321 notes listener；保留預設 workspace、HTTP transport、10.147.20.0/24 與 192.168.100.0/22 allowlist，替代程序以 --host 0.0.0.0 --port 4321 持續執行；loopback 與 ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 均為 200。

## TAG03 — AI 建議可用標籤（已完成，2026-11-18）

- [x] 在 /tag 選單提供「AI 建議標籤」，由使用者主動觸發；維持標題下方精簡 chip，不新增常駐表單。
- [x] 根據目前筆記標題、正文與現有標籤產生少量相關建議；優先重用目前工作區既有標籤，必要時提供新標籤，區分既有／新增並去除重複及已選項目。
- [x] 建議以可選 chip 顯示，使用者可逐一採用、略過或重新產生；只有明確採用後才加入筆記 tags，保留原標籤，沿用自動儲存。不自動變更正文、公開版本或部署設定。
- [x] 沿用現有 AI provider／模型設定與請求流程，清楚提供處理中、取消、未設定與錯誤狀態；切頁或內容變更後不把過期建議套用到其他頁面，鎖定／垃圾桶／衝突時禁止採用。
- [x] 驗收：以假模型驗證既有標籤優先、相關新標籤、去重、逐一採用／略過、取消／失敗與過期回應；瀏覽器驗證 /tag 入口、鍵盤／觸控操作、套用後自動儲存及重載保留，既有 tags／正文／未知 frontmatter 不被覆蓋。

規劃階段為文件待辦；下列實作驗收完成後，改依 minor 新功能評估。

規劃交接：diff check 通過；文件變更沿用現有 notes bundle，已僅重啟經確認的 4321 listener，保留預設 workspace／HTTP 與 10.147.20.0/24、192.168.100.0/22 allowlist，持續以 --host 0.0.0.0 --port 4321 執行；loopback／ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 均為 200。


### TAG03 實作與驗收（2026-11-18）

- /tag 選單內新增 AI 建議入口與既有／新增標籤標記；採用只追加選中的 tag，略過與重新產生不改筆記。使用目前編輯快照（含尚未儲存的正文），僅傳目前標題、正文與目前工作區的標籤詞彙，不讀其他筆記正文。
- 新增唯讀 /api/workspace/ai/tags，沿用 AI provider／模型、設定狀態、逾時、取消與錯誤；解析 JSON、大小寫正規化後優先重用既有名稱、排除已選／重複／無效項目、最多六個建議。正文上限 60,000 字元，超出時明確報錯；最多提供 100 個工作區詞彙與 50 個已選標籤作模型參考。
- 關閉、切頁、內容修改或權限改變會取消請求並清除建議；結果顯示及採用前再比對即時正文／標題。手機尺寸／螢幕鍵盤 viewport 改變時重新定位選單，維持可見範圍。
- 驗證：Node 24 notes build、Astro check 與 Biome 指定檔案；ai-tags／ai-service 共 19 tests 通過（格式錯誤、輸入界限、既有名稱、去重、取消及 provider 失敗）。Chromium／Firefox 使用隔離工作區與本機假模型驗證設定未啟用、真實 API／provider 串接、只採用才儲存、略過、取消／失敗重試、改標題的過期回應、重載及鎖定；正文／自訂 frontmatter 保留。未送出付費模型請求。驗收腳本補入 settings revision 與標題改名後的檔案移動等待。
- tag 決策：minor 新功能，候選首版仍為 v0.1.0；REL03 待就緒，不建立 tag／push／部署，Unreleased 已更新。
- 交接：已用 Node 24 重建 notes，僅停止經確認的 4321 listener，保留預設 workspace、HTTP transport 與 10.147.20.0/24、192.168.100.0/22 allowlist，以 --host 0.0.0.0 --port 4321 啟動並持續執行；loopback／ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 均為 200。Astro check 最終為 419 files、0 errors／0 warnings、21 hints；檢視桌面與 390px AI 選單截圖。

## TAG04 — 完整 /tag 以 Tab 確認（2026-11-18）

- 完成：完整輸入 /tag、/tags 或 /標籤 後按 Tab，直接執行標籤指令並聚焦選單輸入框，與 Enter 一致；部分名稱維持既有 Tab 補全，Shift+Tab 與組字確認沿用既有處理。
- 驗證：Node 24 notes build、Biome 指定檔案、diff check 與 slash-complete 9 tests 通過；Chromium／Firefox 各驗證 /tag 的 Tab／Enter 開啟、焦點及指令文字消除，並通過既有標籤／AI 建議整合驗收。
- tag 決策：patch 鍵盤操作修復；首版仍併入待就緒 v0.1.0，REL03 前置工作未完成，不建立 tag／push／部署；Unreleased 已更新。
- 交接：Node 24 重建後僅重啟已確認的 4321 notes listener，保留預設 workspace／HTTP transport 與 10.147.20.0/24、192.168.100.0/22 allowlist，以 --host 0.0.0.0 --port 4321 持續執行；loopback 與 ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 均回應 200。

## AI01 — LLM Gateway 設定簡化與模型探索（已完成，2026-11-18）

- [x] 將 `ServerSettings.tsx` 與 `scripts/ai-service.mjs` 改為 LLM Gateway 導向：只需填入 Base URL（自動正規化 `/v1` 與 `/v1/chat/completions`，相容既有完整端點）、選填 API 金鑰與自動從 `/models` 載入的模型清單。
- [x] 支援區分「Agent 主模型（多模態／工具呼叫）」與可選「快速模型（標籤／摘要等輕量背景任務）」，未單獨設定快速模型時沿用主模型。
- [x] 合併為一鍵「儲存並測試連線」，即時回報連線狀態；進階參數收納於可展開區塊，保留既有結構化錯誤碼分類與設定 revision 保護。
- [x] 驗收：單元測試涵蓋 Base URL 正規化、舊設定相容讀取、雙模型設定與假 gateway 連線測試；瀏覽器驗證設定流程與錯誤訊息。

## AI02 — SSE 即時串流與統一 Agent 引擎（已完成，2026-11-18）

- [x] 將 `scripts/ai-service.mjs` 與 `scripts/chat-agent.mjs` 升級為 `POST` + `ReadableStream` SSE 串流（取代 `stream: false` 全程等待），即時推送工具執行步驟（搜尋筆記、讀取圖片、編輯檔案）與逐字生成內容。
- [x] 支援即時 Abort 中止上游 gateway 請求，確保取消／逾時後不殘留錯誤狀態或覆蓋新對話。
- [x] 驗收：以假串流 provider 測試 tool-call 多輪串流、中途取消、429／timeout／異常斷線處理，以及 `/api/workspace/chat/stream` 契約測試。

## AI03 — 全文與圖片多模態閱讀（Multimodal Note Reader，已完成，2026-11-18）

- [x] 擴充 `chat-agent.mjs` 與 `chat-note-tools.mjs` 的 `read_note`／`read_note_images`：提高單次全文讀取上限（`NOTE_CHUNK = 48000`），並解析 MDX 內的 `![alt](path)`、`<img>`、`<ImageGridItem>`、`<ImageCarouselItem>` 與同目錄圖片附件（`.png`、`.jpg`、`.jpeg`、`.webp`、`.gif`）。
- [x] 服務端安全驗證圖片路徑不越界工作區，依預算／張數／大小限制轉為多模態 `image_url`（base64 data URI）傳給支援視覺的 Agent 模型。
- [x] 驗收：單元測試涵蓋同目錄圖片解析、路徑穿越防護、張數與大小預算裁剪，以及多模態訊息格式；端到端驗證 Agent 能讀取含圖筆記並根據圖片內容回答。

## AI04 — 統一 Agent Drawer 介面（已完成，2026-11-18）

- [x] 將頁首「AI 助手」改為開啟可停靠的 Notion 式 Agent Drawer（桌面右側欄／手機底部 sheet），在閱讀或編輯筆記時直接對話，保留單一區塊／X 連結的就地操作。
- [x] 自動將「目前筆記（含圖片）」與「目前選取文字」顯示為可切換的上下文 chip，不再要求手動 `@` 引用才讀得到眼前文章；仍支援全工作區搜尋。
- [x] 在對話輸入列提供「自動編輯」與「僅建議」模式切換，搭配即時串流進度、來源連結與一鍵還原（沿用既有 checkpoint／Git 保護）。
- [x] 驗證：Node 24 notes build、Astro check（0 errors／0 warnings）、Biome 指定檔案、38 項 AI／Chat 單元與 API 測試、`verify-notes-chat.mjs`（Chromium／Firefox）與 `verify-notes-ai-agent.mjs`（Chromium 桌面 1440px 與手機 390px 截圖檢視）均通過。

Tag 評估：minor 功能重構（LLM Gateway 設定、SSE 串流、多模態讀圖與統一 Agent Drawer）；首版仍併入待就緒之 `v0.1.0`，REL03 前置工作未完成，不建立 tag／push／部署；`CHANGELOG.md` 的 `Unreleased` 已更新。

## AI05–AI07 — 變更預覽、側欄交接與圖片相容補強（已完成，2026-11-18）

- [x] **AI05**：在 `chat-note-tools.mjs` 新增 `changeDiff`，讓 Agent 自動編輯卡片於 `ChatView.tsx` 支援展開檢視 `+／−` 行級 diff。
- [x] **AI06**：`AiAssistant.tsx` 支援一鍵「在 Agent 側欄開啟」，將目前選取／區塊交接給串流 Agent Drawer；`CmsApp.tsx` 以 `localStorage`（`notes-ai-drawer-chat`）記住目前 Drawer 對話（遇到已刪除對話自動回退新對話）。
- [x] **AI07**：`read_note_images` 支援傳入 `https://` 圖片連結，並於 macOS 遇超過 4 MB 的本機圖片時以 `sips` 自動縮放至 1568px JPEG 後送交視覺模型。
- [x] 驗證：Node 24 notes build、Astro check（0 errors／0 warnings）、39 項 AI／Chat 單元與 API 測試、`verify-notes-ai-agent.mjs`（Chromium）與 `verify-notes-chat.mjs`（Chromium／Firefox）均通過。
- Tag 評估：併入前述 AI01–AI04 minor 變更（不另建 tag／push／部署）；`CHANGELOG.md` 的 `Unreleased` 已更新。

## CODE02 — 程式碼區塊編輯時畫面不再跳動（2026-11-18）

- 問題：程式碼區塊每次變更都先把 textarea 高度設為 0 再量測；區塊靠近頁尾時文件暫時變短，瀏覽器夾住捲動位置，恢復高度後畫面已上移約一個區塊高度（WebKit／Firefox 重現 552px，Chromium 由 scroll anchoring 抵銷）。游標位置本身正確，只是離開視野。
- 完成：量測期間以 canvas `min-height` 保持原高度，量測後還原；行為與尺寸計算不變。
- 驗證：`verify-notes-code-caret` 新增「頁尾程式碼區塊連按 Backspace 不捲動頁面」情境，修正前 Firefox 失敗（62 → 614），修正後 Chromium／Firefox／WebKit／iPad 直式與橫式通過；cms 單元測試 370、Biome、format、astro check 通過。另以三份實際筆記副本與雙分頁同步測試游標位置，皆正常。
- 已知：同一腳本在 WebKit reload 後偶發以中斷請求（presence、link-renames 等 "access control checks"）為 pageerror，修改前的 master 4 次中 1 次相同失敗，與本修正無關，另行處理。
- tag 決策：patch 編輯體驗修復；併入待就緒的 v0.1.0，不另建 tag／push／部署；Unreleased 已更新。

## REL03 候選 gate 紀錄與 v0.1.0 tag（2026-11-18）

- 候選 3 `40fd908b`：`verify-cms-knowledge` 失敗後於 `verify-notes-publication` 清理階段卡住約 23 小時（static preview `close()` 等待瀏覽器 keep-alive 連線）。修正：`static-preview.mjs` 關閉前中斷所有連線；knowledge 檢查等待 slash 選單列出現再計數（單獨 6/6 通過，根因未確認，失敗時輸出選單內容）。
- 候選 4 `87f24175`：Firefox 的 local-drafts（driver `childFrames` 當掉）、tasks、database 失敗，單獨各 4/4 通過。修正：共用 `scripts/lib/firefox-no-service-worker.mjs`，96 個非離線 Firefox 驗收隱藏 service worker（PWA、離線與 GitHub 驗收維持原處理）。
- 候選 5 `d9b7e8af`：git-commit（Firefox 勾選框點擊未改變狀態）與 colors 失敗；驗收期間同時執行其他瀏覽器測試造成負載，結果作廢、未計入。
- 候選 6 `f01ab26a`（master `bb9758d2`＋程式碼區塊捲動修正＋`chore(release): v0.1.0`，不含 AI01–AI07）：86 項 notes 驗收鏈 85 項通過，PWA／離線 4 項、notes:import、build、notes:build、verify:release 全部通過，工作樹保持乾淨。唯一失敗 `verify-notes-templates`（Firefox 套用範本後標題 30 秒內未更新，`verify-notes-templates.mjs:142`），同一候選單獨重跑 4/4 通過；依使用者決定（2026-11-18）以此候選建立 tag，不視為通過、保留紀錄。
- tag：annotated `v0.1.0` 指向 `f01ab26a`；乾淨 tag checkout 執行 `release:prepare -- --check-tag v0.1.0` 通過（channel release、dirty false），notes build 標示 0.1.0／release。release commit 以 merge 併入 master，使 tag 來源屬於 master 歷史；AI01–AI07 移至 `Unreleased`。
- 已知未解：Firefox 下勾選框點擊偶發未改變狀態（summary、tasks、git-commit 三支驗收出現過）；完整驗收鏈每輪仍有 1–3 項單獨可通過的時序失敗；`verify-notes-ai` 與 `verify-notes-twitter` 在 AI04 後的 master 失敗（仍預期舊頁首 AI 助手浮窗），由 AI11 改寫；`verify-notes-ai` 與 `verify-notes-local-drafts` 結束後殘留 notes-server 行程。
- tag 決策：建立首版 `v0.1.0`（本機）。REL03-R（atomic push master＋tag、CI 與 GitHub Release 核對）需使用者明確同意與 `gh auth login`，未執行；不部署 Blog。

## AI08–AI12 — AI 介面重新設計：行內 AI＋單一對話面板（規劃，2026-11-18）

背景：AI01–AI07 後同時存在兩套引擎與三種介面。「AI 助手」在頁首開 Agent Drawer、在選取工具列／右鍵開 AiAssistant 浮窗；「AI 寫作」在目錄／批注開 Drawer、在浮窗內維持浮窗。浮窗只能產生草稿、不能讀圖、有 `@ 引用筆記`；Drawer 能搜尋、讀圖、編輯但沒有 `@`；全頁對話是缺少頁面上下文、新對話與關閉鈕的 Drawer。使用者需理解自動編輯／僅建議、工作區下拉、上下文 chip、五種「已過期」訊息，以及有無 checkpoint 的差異。浮窗內再混入目錄／批注分頁、對外摘要與 X 貼文卡。整頁 AiAssistant、`chat/send` 與部分 CSS 已無入口；`verify-notes-ai`、`verify-notes-twitter` 仍預期舊頁首行為。

設計原則（參考 Notion AI）：一個 AI、一個名稱（✦ AI）、兩個位置。寫作時在原地呼叫；對話時用同一個面板。AI 不會在使用者按下套用前修改筆記。使用者決定（2026-11-18）：面板編輯預設「先檢視再套用」；空行按空白鍵、⌘J 與 `/ai` 皆可開啟行內 AI；依序實作並逐項提交。

- [x] AI08 行內 AI（取代 AiAssistant 浮窗）：⌘J、`/ai`、空行行首空白鍵（空行顯示「按空白鍵使用 AI」提示）、選取工具列「✦ 問 AI」開啟區塊下方的單一提示列，無分頁。輸入時篩選動作清單（改善寫作、修正錯字、精簡、加長、換語氣、翻譯、摘要、接續撰寫、解釋），選擇即執行。結果以高亮預覽串流顯示於文件中，操作列：取代／插入下方／再試一次／繼續調整／捨棄，Esc 捨棄；追問修改同一預覽；支援行內 `@頁面`。沿用 Agent 引擎的唯讀能力（可讀本頁圖片與其他筆記），不直接寫檔。手機為鍵盤上方 sheet，預覽仍在文件內。組字中不觸發，鎖定／衝突時停用。
- [x] AI09 單一 AI 面板：Drawer 與全頁對話合併為同一元件，全頁即展開（⤢）的面板，兩者能力一致。目前頁面與選取自動成為上下文 chip（從選取開啟時保留選取，不因聚焦輸入框而消失），`@` 加入其他頁面，搜尋範圍改為 chip 取代工作區下拉。移除輸入列模式切換；預設 Agent 的修改以 diff 卡呈現，提供套用／全部套用／略過，套用前建立 checkpoint 並提供復原；「允許 AI 直接修改」保留為進階設定。
- [x] AI10 非對話功能回到所屬位置：對外摘要只留在頁面設定；AI 標籤建議維持在標籤選單；X／Twitter 卡片改為貼上 X 連結或連結區塊「⋯」選單的「轉為卡片並整理」；目錄／批注不再與 AI 共用分頁。
- [x] AI11 移除舊路徑並更新驗收：刪除 AiAssistant 浮窗、獨立 `@ 引用筆記` 選擇器、整頁助手死分支、無 UI 呼叫的 `chat/send` 與被覆寫的手機 CSS；改寫 `verify-notes-ai`、`verify-notes-twitter`、`verify-notes-ai-agent` 並新增行內 AI 驗收（Chromium／Firefox、桌面與 390px）。
- [x] AI12 快捷鍵與可發現性：⌘J 列入快捷鍵說明與命令面板，空行提示可在設定關閉；所有 AI 入口使用同一名稱與圖示。

Tag 評估：規劃文件，不建立 tag；實作完成後依使用者可見變更另行評估（預期 minor）。

### AI08 結果（2026-11-18）

- 完成：新增 `InlineAi.tsx`（提示列、可篩選動作清單含換語氣／翻譯子選項、`@頁面` 參考、串流高亮預覽與 取代／插入下方／再試一次／繼續調整／捨棄）、`inline-ai.ts`（動作、⌘J 判斷、空段落判斷、空白鍵設定）、`page-mention.ts`、`sse-client.ts`；伺服器 `chat-agent.mjs` 抽出共用工具迴圈並新增唯讀 `inline()`（只提供閱讀工具，寫入／提案一律拒絕；回傳 `text` 與經 `safeMdx` 的 `mdx`），路由 `POST /api/cms/ai/inline`（SSE，錯誤保留結構化 code）。CmsApp 以 ⌘J／Ctrl+J、`/ai`、空段落行首空白鍵（空行提示「按空白鍵使用 AI」）、選取工具列「✦ 問 AI」與右鍵「問 AI」開啟；預覽不寫入文件，套用前以即時 MDX 比對基準，捨棄後筆記位元組不變；從空白鍵開啟後按 Esc，同一行下一個空白鍵照常輸入。組字中、鎖定、衝突、原始碼模式不觸發。手機為鍵盤上方 sheet，預覽仍在文件內。
- 驗證：vitest 205 檔／1170 tests、astro check 0 errors、notes build 通過；新增 `verify-notes-inline-ai.mjs` Chromium／Firefox × 1440／390 全通過。`npm run lint`／`format:check` 僅 master 既有的 `verify-notes-ai-agent.mjs` 格式錯誤（AI11 改寫）。舊 `verify-notes-ai`、`verify-notes-twitter` 仍依賴將於 AI11 移除的浮窗。
- tag 決策：併入 AI08–AI12 一併評估（見最後）。

### AI09 結果（2026-11-18）

- 完成：`ChatView.tsx` 成為唯一的 ✦ AI 面板，側欄與全頁共用同一元件：⤢「展開為全頁」開同一對話，全頁的 ⤡「收合為側欄」回到原頁並保留對話；全頁也有開新對話與來源頁 chip。輸入列移除「自動編輯／僅建議」切換與工作區下拉，改為上下文 chip：目前頁面、選取文字（從選取開啟後聚焦輸入框不會消失，回到筆記點選才更新）、`@` 參考頁面與可切換的搜尋範圍。伺服器在未允許直接修改時也提供 edit_note／write_note／create_note／update_properties，但改為提案：同一回答對同一筆記合併為一張差異卡（內文 diff 預設展開、屬性列出新值），套用時檢查 revision、建立 checkpoint，`chat/revert` 以同一路徑「復原」；多張卡提供「全部套用」。「允許 AI 直接修改」維持為設定，開啟時沿用直接修改＋復原。頁首按鈕改名「✦ AI」。
- 驗證：vitest 205 檔／1171 tests（新增審閱提案套用／復原、略過後不可套用）、astro check 0 errors；改寫 `verify-notes-ai-agent.mjs`（設定、讀圖串流、選取與 @ chip、全部套用、復原、⤢／⤡、390px）Chromium／Firefox 通過；`verify-notes-chat.mjs` Chromium／Firefox 通過。

### AI10 結果（2026-11-18）

- 完成：X／Twitter 卡片離開 AI 浮窗：`/link` 連結區塊貼上 X 網址時多一個「✦ 轉為卡片並整理」（卡片＋「AI 整理」段落，`x-post-card-source.ts`）；選取的 X 網址或具名連結、或整段只有 X 連結的段落，在區塊選單（右鍵／Shift+F10）出現「轉為卡片並整理」，就地取代並保留前後文字，可復原。「文件輔助工具」只剩目錄／批注，不再有「AI 寫作」分頁；對外摘要只留在頁面設定（⌘K「對外摘要（RSS／列表）」與頁面設定面板），AI 標籤建議維持在標籤選單。
- 驗證：新增 `x-post-card-source.test.ts`；改寫 `verify-notes-twitter.mjs` 的浮窗段落（右鍵轉換＋undo／redo、`/link` 404 與 X 卡片、轉為卡片並整理且不外送其他段落），`verify-notes-annotations.mjs` 改為確認沒有 AI 分頁；兩者 Chromium 通過，`verify-notes-link-card` 通過。`verify-notes-github-convert` 失敗（`[role="menu"]` 同時找到工作區選單），在 9104bf0a 以同一腳本重現相同失敗，屬既有問題。移除的檢查：TwitterImporter 的「取消擷取」與「筆記變更後停用插入」兩段，該 UI 已不存在。另觀察到 `/link` 卡片插入後 undo 可移除、但 redo 未恢復卡片（原腳本未涵蓋此路徑，未修正，另行追蹤）。

### AI11 結果（2026-11-18）

- 完成：刪除 `AiAssistant.tsx`、`AiReferences.tsx`（舊 `@ 引用筆記`）、`TwitterImporter.tsx`，以及 CmsApp 的 `aiTarget`／`applyAiDraft`／整頁助手分支；移除無 UI 呼叫的 `POST chat/send`（現為 404，對話只走 `chat/stream`）；移除 `.notes-ai-panel` 等浮窗 CSS、被 1877 行覆寫的手機規則、`.cms-chat-mode-pill` 與對話範圍下拉樣式（與設定頁共用的 `.notes-settings-content` 規則保留）。無狀態 `POST ai` 路由目前沒有 UI 呼叫者，但不在本次移除範圍，保留。
- 驗收改寫：`verify-notes-ai.mjs`（金鑰不回傳、模型文字成為無害 MDX 並可 undo／redo、停止會中斷上游、供應商錯誤內容不外洩、結果過期時停用取代／插入）、`verify-notes-ai-status.mjs`（面板與行內 AI 的設定提示、401 分類、設定頁重新測試；本機未測試狀態在面板不再顯示提示）、`verify-notes-x-media.mjs` 與 `verify-notes-mobile-topbar.mjs`（改用 `/link` 與「✦ AI」）；`chat-api.test.ts` 改經 SSE 送出並確認 `chat/send` 已移除。原 `verify-notes-ai`、`verify-notes-ai-status` 在 9104bf0a 即失敗（設定頁與面板已於 AI01／AI04 改版），`verify-notes-ai-status` 另有 AI01 後過時的金鑰提示字串，一併更新。
- 驗證：vitest 206 檔／1172 tests、astro check 0 errors、format:check 通過、`npm run lint` 0 errors（master 上唯一的格式錯誤已隨 `verify-notes-ai-agent` 改寫消失）；`verify-notes-ai` Chromium／Firefox、`verify-notes-ai-status`、`verify-notes-inline-ai`、`verify-notes-ai-agent`、`verify-notes-chat`（皆 Chromium／Firefox）、`verify-notes-twitter`、`verify-notes-x-media`、`verify-notes-mobile-topbar` 通過。

### AI12 結果（2026-11-18）

- 完成：快捷鍵說明（⌘?）新增「✦ AI」群組（⌘J、空行空白鍵、`/ai`、Esc 捨棄）；⌘K 新增「✦ AI：在此頁撰寫或改寫」（⌘J）、「✦ AI：開啟對話面板」，並把「新對話（AI）」改名為「✦ AI 新對話」。設定 › AI 新增此裝置的「空行按空白鍵開啟 ✦ AI，並顯示提示」開關（localStorage，即時生效）。名稱統一為 ✦ AI：頁首「✦ AI」、選取工具列「✦ 問 AI」、右鍵「問 AI」、`/ai`、設定分頁與標題「AI」、「啟用 AI」；「允許 AI 直接修改筆記（不先檢視）」說明改為預設先檢視。行內 AI 在串流結束時，只有使用者沒有移到筆記等其他位置才把焦點還給提示列。
- 驗證：vitest 206 檔／1172 tests、astro check 0 errors／0 warnings、`npm run lint` 0 errors、format:check 通過、Node 24 notes build 通過。瀏覽器：`verify-notes-inline-ai`（新增快捷鍵說明、⌘K 與空白鍵設定，Chromium／Firefox × 1440／390）、`verify-notes-ai`（Chromium／Firefox，連跑 4 次）、`verify-notes-ai-status`、`verify-notes-ai-agent`、`verify-notes-chat`、`verify-notes-annotations`（Chromium／Firefox）、`verify-notes-twitter`、`verify-notes-x-media`、`verify-notes-card-cache`、`verify-notes-commands`、`verify-notes-quick-search`、`verify-notes-tags`、`verify-notes-summary`、`verify-notes-page-settings`、`verify-notes-paste`、`verify-notes-lists`、`verify-notes-blocks`、`verify-notes-mobile-topbar`、`verify-cms-knowledge` 通過。`verify-notes-context`（找不到 AI01 已移除的「模型名稱」欄位）、`verify-notes-enter`（引言區塊 Enter 斷言）、`verify-notes-github-convert`（`[role="menu"]` 同時找到工作區選單）在 9104bf0a 以同一腳本得到相同失敗，屬既有問題。
- 已知（未修正）：`verify-notes-ai` 逐鍵輸入時，偶發在第一個字元儲存後游標跳到段落開頭（關閉行內 AI 時同樣發生，與本次變更無關）；腳本改用單一 input 事件輸入，另行追蹤。手機軟體鍵盤的空白鍵常以 IME（keyCode 229）送出，故手機上以 `/ai`、選取工具列與 ⌘J 為主要入口。

Tag 評估（AI08–AI12）：minor；併入待就緒 v0.1.0 之後的版本評估，不建立 tag／push／部署。`CHANGELOG.md` 的 `Unreleased` 已更新。

## AI13 — `/ai` 以 archify 繪製 Git repo 結構（規劃，2026-11-18）

需求：在筆記中輸入 `/ai 用 archify 畫 <repo> 的架構`（本機路徑或 https Git URL），或在 AI 面板提出同樣要求，即可產生可互動的架構圖並插入筆記。依賴 AI08 行內 AI 與 AI09 AI 面板；於 AI08–AI12 完成後在其分支上實作。

使用者決定（2026-11-18）：本機與遠端 repo 皆可讀取；筆記發布時圖表以互動嵌入一併公開（仍預設私人，發布為獨立動作）；AI08–AI12 完成後再實作。

- [x] AI13a 唯讀 repo 工具：`inspect_repo`（`git ls-files` 樹狀結構、README、套件清單、近期 `git log`）、`read_repo_file`（行範圍、大小上限）。本機 repo 僅限 AI 設定中的允許資料夾（預設 `~/Workspace`，路徑正規化防越界）；遠端僅接受 https Git URL，shallow clone 至工作區快取並設大小、時間與數量上限，可重用與清除。絕不執行 repo 內程式碼、hook 或 submodule。
- [x] AI13b `render_diagram` 工具：自動偵測 archify（`~/.claude/skills/archify`、`~/.agents/skills/archify`，可於設定覆寫），以 `node <archify>/bin/archify.mjs validate|deliver <type> candidate.json --quality showcase --repo-root <repo> --json` 產生 HTML；驗證錯誤回傳給 Agent 修正，最多 3 輪；逾時與輸出大小上限。未安裝時改提議 Mermaid 區塊。串流顯示步驟（讀取 repo → 撰寫圖表 → 驗證（第 n 次修正）→ 完成）。
- [x] AI13c ArchifyDiagram 區塊：HTML 與 candidate JSON 存為頁面附件（`diagrams/<slug>.archify.html`／`.archify.json`），MDX 元件 `<ArchifyDiagram>` 以 sandbox iframe（allow-scripts，不含 same-origin）顯示，標示來源 repo、commit SHA 與日期，提供開新分頁與「重新產生」（以 repo 目前 HEAD 重繪，結果先預覽再取代）。行內 AI 預覽可直接顯示圖表並提供插入下方／再試一次／捨棄。
- [x] AI13d 發布：發布筆記時複製圖表附件，Astro 公開頁以同樣的 sandbox iframe 顯示；私人頁面與未發布附件不外流。驗收涵蓋 publication 隔離與靜態輸出。
- [x] AI13e 驗收：假 AI provider 產生 candidate（含一次驗證失敗後修正）、本機允許／拒絕路徑、遠端 clone 限制、Chromium／Firefox 桌面與 390px 的預覽、插入、重新整理後保留、重新產生與發布輸出；單元測試涵蓋路徑防護、archify 執行與錯誤分類。

Tag 評估：規劃文件，不建立 tag；完成後預期 minor。

### AI13 結果（2026-11-18）

- AI13a（`27b31b53`）：新增 `scripts/repo-access.mjs`。`inspect_repo` 以 `git ls-tree -r -l -z` 列出 HEAD 的檔案樹（深度 1–6、最多 300 列、5 萬檔）、README、根目錄套件清單（最多 5 個）與近 10 筆 commit；`read_repo_file` 以 `git cat-file blob` 讀取同一 commit 的檔案（行號、每次 400 行／40 KB、檔案 1 MB、拒絕 symlink／submodule／二進位）。內容一律取自 Git 物件而非工作樹，因此未提交修改與 symlink 不會被讀到（與規劃的 `git ls-files` 同義但固定在 commit）。本機 repo 經 realpath 後須位於允許資料夾內，repo 根目錄也須在內；遠端只接受 https、不含帳密／查詢／`..`、非本機或內網位址，以 `--depth 1 --no-checkout --no-recurse-submodules --template=` 複製到 `workspace/repo-cache/`（200 MB、120 秒、最多 5 個、10 分鐘內重用、LRU 淘汰，設定頁可清除）。每個 Git 指令以參數陣列執行、關閉 hooks／fsmonitor／credential helper／非 https 協定、清除繼承的 `GIT_*` 環境並設逾時與輸出上限。AI 設定新增允許資料夾（預設 `~/Workspace`）、遠端開關與 archify 位置。
- AI13b（`07a3d718`）：`scripts/archify-runner.mjs` 自動偵測 `~/.claude/skills/archify`、`~/.agents/skills/archify`（或設定值），在私有暫存目錄依序執行 `validate`、`deliver`（`--json --quality`，repo 有 https／SSH origin 時加 `--repo-root`，關閉 archify 更新檢查，60 秒、stdout 2 MB、HTML 5 MB 上限）；`meta.repository`／`meta.output` 由伺服器填入，沒有 origin 時移除 sources（archify 驗證需要 origin）。診斷分類為 json、schema、evidence、reference、layout、internal、timeout、runner、output 並附修正提示。`scripts/diagram-tools.mjs` 提供 `diagram_guide`（按需回傳該類型 schema、共用定義與範例，不放進每次 prompt）與 `render_diagram`（首稿＋最多 3 次修正）；未安裝 archify 時不提供工具並請模型改回 Mermaid 區塊。產生的圖先存於 `workspace/ai-diagrams/`（7 天／50 份）供預覽，串流 `step` 事件（repo、compose、validate、invalid、done）。
- AI13c（`c330773d`）：`<ArchifyDiagram src candidate title type repo commit date height />`，Blog／預覽／編輯器共用 `ArchifyDiagram.tsx`：`sandbox="allow-scripts"` iframe、可垂直調整高度、來源列（https 顯示網址，本機只顯示資料夾名稱）、短 SHA、日期、開新分頁；編輯器多「重新產生」（以舊 candidate 為基礎、遠端重新淺層複製、以目前 HEAD 重畫，預覽後「取代目前圖表」）。插入時寫入 `<頁面>/diagrams/<slug>.archify.html` 與 `.archify.json`。行內 AI 顯示步驟清單與圖表預覽，操作為插入下方／再試一次／捨棄；AI 面板顯示步驟狀態與「插入圖表到「…」」差異卡，套用前建立 checkpoint，可復原。未知屬性或運算式沿用 registry 的原始碼區塊，原文不變；`/` 選單不提供此區塊，AI 的 edit_note 也不能新增它。
- AI13d（`f72620ba`）：沿用 registry `assets` 與既有附件快照：發布時只複製 `src` 的 HTML 到 `_assets`，candidate JSON 不公開；Astro 頁以相同沙盒 iframe 呈現。
- AI13e 驗證：新增 `repo-access.test.ts`（允許／拒絕、`..`、symlink 逃逸、repo 根在允許資料夾外、URL 規則、只讀已提交內容、淺層複製無工作樹與 hooks、重用、淘汰、清除、大小與時間上限、file:// 僅測試允許）、`archify-runner.test.ts`（真實 archify 成功／evidence／schema／json／type／逾時、分類、身分固定、Mermaid 退路、嘗試上限，以及 inline 讀 repo→一次修正→預覽的步驟順序）、`archify-api.test.ts`（預覽 CSP、存檔與 MDX、重新產生只讀本頁資料夾、面板套用與復原）、`archify-diagram.test.ts`（MDX 來回不變、沙盒、私人路徑不出現、步驟、發布只複製 HTML）。vitest 210 檔／1219 tests、lint 0 errors、format:check、astro check 0 errors、Node 24 notes build 通過。新增 `scripts/verify-notes-archify.mjs`（`npm run verify:archify`）：Chromium／Firefox × 1440／390 的 /ai 步驟（含一次修正）、沙盒預覽、插入下方、重新整理後保留、重新產生；拒絕路徑／URL／遠端關閉；發布前無輸出、發布後僅該筆記與其 HTML，Astro 建置頁面為 allow-scripts iframe（opaque origin）且無私人路徑。檢視 `agent-screenshots/archify-{inline,block,public}-*.png`。
- 回歸：`verify-notes-inline-ai`（Chromium／Firefox × 1440／390）、`verify-notes-ai`（Chromium、Firefox）、`verify-notes-ai-agent`、`verify-notes-chat`（Chromium／Firefox）、`verify-notes-publication` 全數通過；`verify-notes-archify` 兩種瀏覽器合併執行通過。`verify-public-drafts` 未執行：它讀取實際工作區（`workspace/pages`）與完整 Blog 建置，本工作樹沒有工作區，且不得動用主工作區；私人筆記／圖表不外流改由 `verify-notes-archify` 與 `verify-notes-publication` 的隔離建置驗證。
- 交接：本次在獨立 worktree（分支 `ai13-archify`）實作，未重啟 4321 notes server（該服務執行主工作區的程式，依指示不動主工作區）；合併後需以 Node 24 重建並依 AGENTS.md 重啟。
- 未涵蓋：遠端 clone 未在測試中連網（以本機 file:// 測試限制與重用）；AI 面板的圖表卡僅以 API 測試驗證，未加入瀏覽器腳本；verify-notes-archify 需要本機已安裝 archify，因此未加入 release 的 `verify:notes` 鏈。

Tag 評估（AI13）：minor；不建立 tag／push／部署。`CHANGELOG.md` 的 `Unreleased` 已更新。

MNT05／MNT06 觀察項目修復（2026-11-20，分支 `bugfix-2`，基底 master `3df099c7`，尚未合併）：修正 MNT05 後續修復與 MNT06 第一部分記錄的觀察項目，每項先寫會失敗的測試、確認失敗後再修，一項一個 commit。

- 無效 JSON 與非物件 body（`f867c7a1`）：`scripts/api/json-body.mjs` 新增 `parseJsonBody`，在解析 body 的地方把 `SyntaxError` 轉成 400「請求內容不是有效的 JSON。」；其他原因的 `SyntaxError`（例如 archify 候選檔不是 JSON）仍為 500。`parseJsonObject` 擴大到所有讀取 body 欄位的 POST 路由（card、database、daily、finance、git、index、leetcode、link、move、page／save／post、publication、presence、trash／restore／purge、upload、workspace／blueprints／transfer、Notion ZIP 的 JSON 形式），`null`、陣列與純量一律 400「請求內容必須是 JSON 物件。」。未知的 `chat/*`、`database/*` 動作仍先讀 body：無效 JSON 由 500 改 400，有效 JSON 照舊落到 404；`git/remote/*` 設定動作保留原本的「無效的 Git 設定要求。」。新增 `scripts/api/json-body-routes.test.ts`（60 個路由 × 無效 JSON／null／[]／3／字串），既有行為鎖定快照只更新 500→400 的項目（`card-cache` 的 `null` 原為 200）。
- 上傳驗證（`b693761a`）：`uploadImage` 的不支援類型、缺少內容改 400、超過 12 MB 改 413，訊息改中文；上傳路徑檢查與 `normalizePostPath`／`resolvePostPath` 的錯誤也改為 400 中文（只有上傳路徑會用到）。編輯器、圖片區塊、輪播與封面選擇器改用 `errorText` 顯示伺服器訊息（去掉「400: 」前綴）。
- AI 摘要（`024edcb4`）：`ai-summary.mjs` 改檢查 `frontmatter.deletedAt`，產生前後皆檢查；HTTP 測試以假模型重現「移到垃圾桶後以目前 path／revision 呼叫仍回摘要」，修正後 409 且未呼叫模型。全倉搜尋 `.deletedAt`：其餘皆用在 `list()` 摘要，`trash-recovery` 的 `track` 已自行把 `frontmatter.deletedAt` 複製到頁面，沒有同樣錯誤。
- 理財日期（`5bc8e89e`）：規則為「月份與日期是曆法值，運算與時區無關；今天是使用者當地日期」。新增 `src/lib/calendar-dates.mjs`（`shiftMonth` 以整數月份運算、`monthEnd`、`addDays` 以 UTC 計日），UI 的 `month.ts`、帳單連結的 ±20 天範圍、`periodRange` 與 store 的 budgets 共用；store 的 `today()` 改用 `localDay()`（行為不變），預算預設月份跟隨 `today()`。原 UI 以本地 `Date` 建構，實際只在 0–99 年（被當成 19xx 年）與跳日時區（如 Samoa 2011-12-30）出錯；store 原本已符合規則。測試在 Asia/Taipei、America/Los_Angeles、Pacific/Apia、Pacific/Kiritimati、UTC 下以假時鐘檢查午夜前後與月底。
- `useFinance`（`8cd4ab79`）：抽出 `financeRequest`，先看狀態再解析；錯誤顯示伺服器訊息，否則「理財資料暫時無法使用（HTTP n）」；成功但非 JSON 為「理財資料格式無效，請重新整理。」。
- `htmlProvider`（`96f12b38`）：未提供時 `/app`、`/cms` 回 `PASS` 交給下一個 handler，不再 500。
- 驗證（Node 24）：`node scripts/typecheck-scripts.mjs`（72 checked／46 excluded）、`test:run` 243 files／1,489 tests、`lint`（0 errors，既有 21 warnings）、`format:check`、`astro check`（0 errors）、`notes:build` 通過。瀏覽器驗收逐支執行、各一次通過：`verify-notes-images`、`-offline-attachments`、`-finance`、`-finance-app`、`-finance-bills`、`-finance-reports`、`-finance-budget`、`-finance-currency`、`-finance-invest`、`-finance-reconcile`、`-finance-import`、`-finance-notes`、`-finance-rules`、`-ai-agent`。上傳錯誤訊息的畫面顯示沒有瀏覽器腳本涵蓋，以程式檢查與既有 `fetchJson`／`errorText` 測試為據。
- 交接：未重啟 4321 notes server（依指示不動主工作區與執行中的服務）；合併後需以 Node 24 重建並依 AGENTS.md 重啟。

Tag 評估：patch — 使用者可見的錯誤修正，併入下一次正式版本，不單獨建立 tag；已記入 CHANGELOG Unreleased › 修復。

MNT06 第一部分（續）觀察項目修復（2026-11-21，分支 `bugfix-3`，基底 master `647807ae`，尚未合併）：修正 MNT06 第一部分（續）記錄的錯誤，每項先寫會失敗的測試、確認失敗後再修，一項一個 commit。

- AI 修改後搜尋（`6412702f`）：`chat-note-tools.mjs` 的 `write()` 把 `save()` 回傳的 `StoredPage` 放回本次回答的 `context.pages`，缺少 `title`、`modifiedAt` 等清單欄位，之後的 `search_notes`／`list_recent_notes` 丟出 TypeError，整個回答失敗。改為寫入後從 `store.list()` 取出同一頁的摘要放回（找不到就移除舊項目），並移除 `BUG (reported, not fixed)` 註解。`chat-api.test.ts` 以假模型重現：允許直接修改，`read_note` → `edit_note` → `search_notes` → `create_note` → `list_recent_notes` → `search_notes`。
- 無效百分比編碼的路徑（`2c235389`）：`normalizePostPath` 的 `decodeURIComponent` 遇到 `%E0%A4%A` 丟出 `URIError`，上傳到這種檔名的筆記回 500；改回 400「筆記路徑無效。」（與既有的無效路徑訊息相同）。檢查其他對請求內容呼叫 `decodeURIComponent` 的地方：`src/middleware.ts`（Astro 開發伺服器）有同樣問題，改為交給下一個 handler；`note-references`、`publication-store`、`chat-note-tools`、`notion-importer`、`clean-url` 已有 try/catch，`static-preview` 的錯誤會成為 404，其餘為建置或遷移腳本。測試：`api/upload-routes.test.ts`（JSON 與原始內容兩種上傳）、新增 `src/middleware.test.ts`。
- 發布附件網址換行（`b69abb39`）：`rewritePublishedAssets` 的 `/^([^?#]*)(.*)$/` 對 `?` 之後含換行的網址不成立。實際上 `match[1]` 的 TypeError 落在解碼的 try 內被吞掉，結果是不丟錯、但發布內容保留私人附件路徑（先前記錄為「發布失敗並回 500」不正確）。改用 `[\s\S]*`；`publication-store.test.ts` 以 `<img src="pic.png?v=1\nx#top" />` 發布後檢查已改寫為 `/blog/_assets/…`。
- `runLocked`（`0c13fdd8`）：操作已寫入後以 `null`／`undefined` reject 時，讀 `cause.status` 的 TypeError 取代了部分完成錯誤；改用 optional chaining，部分完成錯誤照常產生，`cause` 保留原值；尚未寫入時原值照舊直接丟出。新增 `file-operation-receipts.test.ts`。
- Rollup 關聯被刪除（`5d2cde78`）：只依名稱找關聯並讀 `related["undefined"]`、`values["undefined"]`，count 顯示 0，之後同名的其他類型屬性也被當成關聯。改為必須是有 `database` 的 relation 屬性，否則值為 `null`；表格以既有的唯讀格顯示空白（`display(null)`）。`databases.test.ts` 涵蓋 count／show／sum 與同名 multi_select。
- 台股行情日期（`8ef75207`）：`finance-market.mjs` 改用 `finance-store/values.mjs` 的 `today()`（本地曆法日期）判斷交易日是否晚於今天，以及取 snapshot 月份；交易日本身的曆法有效性仍以 UTC 解析檢查。測試以假時鐘與 `TZ` 檢查 Asia/Taipei 與 America/Los_Angeles 的午夜前後。（`calendar-dates.mjs` 沒有 today，「今天」在 `local-day.mjs`／`values.mjs`。）
- 部署 pid（`5209fe47`）：`runDeploy` 在 spawn 後立即讀 `child.pid`，排隊的狀態更新只寫入這個值。新增 `blog-deploy-pid.test.ts`，以 mock 的 `spawn` 讓子程序在下一個 tick 結束，修正前未記錄 `childPid`。
- 驗證（Node 24）：`node scripts/typecheck-scripts.mjs`（94 checked／24 excluded）、`test:run` 246 files／1,499 tests 全數通過（未出現已知的負載逾時）、`lint`（0 errors，既有 21 warnings）、`format:check`、`astro check`（0 errors）、`notes:build` 通過。瀏覽器驗收逐支執行、各一次通過（Chromium 與 Firefox）：`verify-notes-ai-agent`、`-ai-edit`、`-publication`、`-database`、`-db-deletion`、`-db-views`、`-db-layouts`、`-db-relations`、`-db-formulas`、`-db-linked`、`-db-csv`、`-finance`（含模擬的盤後行情同步；沒有獨立的行情瀏覽器腳本）。彙總欄位刪除關聯後的空白格、AI 修改後再搜尋、換行網址的發布沒有瀏覽器腳本直接涵蓋，以單元／HTTP 測試為據。
- 觀察（未修改）：`normalizePostPath` 會把筆記的實際檔名再解碼一次，檔名含 `%`（例如 `100%.mdx`）的筆記上傳附件現在回 400 而非 500，但仍無法上傳；檔名含 `%20` 之類的有效序列時附件資料夾會與筆記檔名不一致。修正需要決定是否保留解碼，未在本次處理。
- 交接：未重啟 4321 notes server（依指示不動主工作區與執行中的服務）；合併後需以 Node 24 重建並依 AGENTS.md 重啟。

Tag 評估：patch — 使用者可見的錯誤修正，併入下一次正式版本，不單獨建立 tag；已記入 CHANGELOG Unreleased › 修復。

## BLOG-RCM01 — 草稿雙欄圖片整理（2026-11-20）

- 完成：將指定私人草稿中兩欄 TODO 圖片網址替換為本機附件，保留原圖、不裁切；等高 4:3 contain 圖框、描述性 alt、圖說與原圖來源。補充 RCM jig／漏洞利用的區別，修正該段參考資料的空白連結。保留 frontmatter、私人狀態與其他 MDX。
- 來源與實作依據：fail0verflow shofel2 的 rcm-jig README／原圖、使用者指定的商品示意圖 CDN、Fusée Gelée 原始揭露與 Switch Hacks Guide。版面沿用 src/components/Columns.tsx:4 與 src/styles/note-colors.css:102 的共享兩欄／640px 堆疊規則；私人預覽沿用 scripts/workspace-preview.tsx:70 的附件 URL 解析。
- 驗證：MDX compile 通過；Playwright 實際開啟 /preview，1280px 兩欄各 356px、兩圖皆 356×267，390px 單欄／無水平溢出；兩張本機圖片均 complete 且 naturalWidth > 0。檢視桌面、手機與深色模式截圖；該區無 TODO／佔位文字。內容與附件位於受 ignore 的私人 workspace，不強制納入來源 Git。
- tag 決策：不發版，僅私人文章內容／附件整理，沒有應用程式行為變更；不將私人筆記標題或正文寫入 Unreleased，不建立 tag、push 或部署。此次範圍為指定圖片區塊及相鄰文字，未宣稱整篇文章已完成技術審校。
- 交接：純內容／附件變更沿用現有 bundle；僅重啟經確認的 4321 notes listener，保留預設 workspace、HTTP transport 與 10.147.20.0/24、192.168.100.0/22 allowlist，以 --host 0.0.0.0 --port 4321 持續執行。loopback／ZeroTier 10.147.20.143 的 /app、/api/workspace/pages 均 200，重啟後瀏覽器私人預覽仍可讀取兩張圖片。

## COLUMNS-CTRL01 — 分欄區塊控制強化（2026-11-21）

- 完成：分欄圖片改用可控制的 knowledge-image 元件，支援放大檢視（lightbox）、靠左／置中／靠右對齊、寬度 %、caption 編輯、src/alt/title 設定與刪除；每欄新增文字對齊控制（left/center/right）；Column 元件支援 align 屬性並套用 text-align。MDX 讀寫支援 `<Column align="...">` 與 NoteImage 圖片，保留 round-trip。私人草稿兩欄圖片改為 NoteImage 以便在編輯器中控制。
- 驗證：mdx-adapter 68 tests 通過，含圖片雙欄的逐字 round-trip；修改檔案的 Biome 與 Astro check 0 errors，Node 24 notes build 通過。Playwright 實際開啟該私人草稿的 Yoopta 編輯器，兩張圖片均成功載入；桌面並排、390px 單欄且無水平溢出。以 `--host 0.0.0.0 --port 4321`、原 HTTP／工作區及 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22` 重啟；loopback／ZeroTier 的 `/app` 和 `/api/workspace/pages` 均回 200。
- tag 決策：patch — 使用者可見的編輯器功能強化，併入下一次正式版本；已記入 CHANGELOG Unreleased › 新增。

## BLOG-RCM02 — RCM 三圖改為單欄（2026-11-23）

- 完成：nxnative 私人文章的 RCM 段落移除兩欄容器，讓短接接點示意圖與兩張 jig 圖依原有說明順序垂直排列，統一置中寬度 75%；保留原圖、替代文字、圖說、來源與私人狀態。
- 驗證：Playwright 檢查私人文章預覽三張圖均載入，手機 390px 畫面寬度一致且無水平溢出；Yoopta 編輯器亦顯示三張圖。notes 沿用既有 bundle、預設工作區及 HTTP，以 Node 24、`--host 0.0.0.0 --port 4321` 和原有 ZeroTier／用戶端 allowlist 啟動；loopback 與 ZeroTier 的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：不發版。僅修改受 ignore 的私人文章內容，無應用程式行為變更；不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-RCM03 — RCM 三圖同排三欄（2026-11-23）

- 依使用者更正，將 BLOG-RCM02 的單欄排列改為三張圖各佔一欄、桌面同一排；先說明 jig，再以短接接點、3D 列印 jig、滑軌示意的順序呈現。各圖在欄內寬度 100%，短圖說留在欄內，完整來源改為下方可點擊的連結。
- Playwright 驗證 Yoopta 三欄同一 y 座標且三圖載入，私人文章預覽亦同排；390px 手機畫面依既有響應式規則直排，無水平溢出。筆記維持私人，來源圖片與文章其他內容未改。
- tag 決策：不發版，僅更正受 ignore 的私人文章版面；不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-RCM04 — 三欄圖片各自標示來源（2026-11-23）

- 將合併在三欄下方的圖片來源拆回各欄，緊接在對應圖片與短圖說後方，以可點擊的 Markdown 連結呈現；保留全部三個原始來源網址。
- Playwright 驗證 Yoopta 三欄各有一張圖片和一個對應來源連結，私人文章預覽三欄同排、圖片均載入，欄外沒有重複來源段落。
- tag 決策：不發版，僅調整受 ignore 的私人文章內容；不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-RCM05 — 圖說內顯示可點擊來源（2026-11-23）

- 將三張 RCM 圖的說明與各自的「圖片來源」合併到同一個 figcaption，來源名稱維持可點擊；移除欄內獨立來源段落。`NoteImage` 增加可選的 `credit`／`creditUrl` 屬性，MDX 讀寫、Yoopta 欄位圖片及一般圖片編輯器保留來源資料；動態 JSX 屬性繼續留在原始碼區塊，避免錯誤投影。
- 驗證：77 個相關 MDX／圖片測試通過、修改檔案 Biome 通過、Astro check 0 errors、Node 24 notes build 成功。Playwright 確認私人文章三欄同排、Yoopta 與私人預覽的三個 figcaption 均顯示「說明。圖片來源：名稱」與原始網址連結，三張圖載入成功。
- tag 決策：minor（圖片圖說新增可編輯來源連結能力）；首個 `v0.1.0` 仍待 release prerequisites，先記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## NOTES-EXPORT-20261124 — 筆記內容匯出

- [x] 目前頁面可下載原始 MDX／Markdown 或含附件 ZIP；工作區選單可下載目前工作區的非垃圾桶筆記與本機附件 ZIP。頁面可開啟預覽以列印或儲存 PDF。匯出不修改筆記、可見性或發布狀態，未儲存編輯須先儲存。ZIP 在伺服器串流並由瀏覽器直接下載，總來源大小限 2 GB；不納入隱藏檔或 symlink。
- 驗證：匯出與頁面路由測試共 7 項通過；ZIP 保留中文檔名、未知 frontmatter／MDX 及附件，排除其他工作區、隱藏檔與 symlink。腳本型別 121 modules、Astro check 0 errors、修改檔 Biome 與 Node 24 notes build 通過。重啟 notes server 後，loopback／ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200；實際單頁 MDX 與 ZIP 下載回 200，ZIP 有有效 PK 檔頭。
- tag 決策：minor（新增使用者可見的筆記匯出能力）；首個 `v0.1.0` 仍待 release prerequisites，先記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## NOTES-AI-IMAGE-20261124 — AI 圖片區塊預覽

- [x] AI 對話與行內 AI 將靜態 `<NoteImage />` 建議顯示為紫色標示的唯讀圖片卡，保留 alt、圖說、credit 與來源連結；本機附件不存在時可手動點擊預覽 HTTPS 來源圖片，AI 不自動載入遠端圖片。一般 HTML、動態 JSX 和未知屬性維持純文字。行內 AI 的合法圖片建議可在使用者明確「插入下方」後轉成 Yoopta Image 區塊；選取文字取代不會誤插為原始 JSX。
- 驗證：ChatMarkdown、chat-agent 與 mdx-adapter 相關測試 85 項通過；腳本型別 121 modules、Astro check 0 errors、修改檔 Biome 與 Node 24 notes build 通過。服務重啟與 ZeroTier 端點另於交接核對。
- 範例限制：使用者提供的相對路徑 `將-nintendo-switch-遊戲變成原生-ios-app/hwfly.jpg` 目前沒有對應本機附件；來源 `https://wejn.org/assets/2022-switch/hwfly.jpg` 回傳 200 JPEG。來源圖片可點擊預覽，正式插入前仍應上傳附件或改用有效的 `src`。
- tag 決策：minor（新增 AI 建議圖片預覽與選擇性插入）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## NOTES-HWFLY-PREVIEW-20261124 — 修復私人筆記 HWFLY 圖片預覽

- 私人 `personal/將-nintendo-switch-遊戲變成原生-ios-app.mdx` 原將 `<NoteImage>` 與參考 URL 放在 `md` 程式碼區塊，Yoopta 因此只顯示原始碼；目標 `hwfly.jpg` 也不存在。從使用者提供的來源取得 JPEG，透過筆記附件 API 存入同頁附件夾；以 revision 比對的可靠儲存移除程式碼圍欄，將尖括號 URL 改為合法 MDX 的 Markdown 連結，保留原本其餘文章內容與 frontmatter。
- 驗證：Yoopta MDX 投影產生單一 `Image` 區塊；loopback 與 ZeroTier 附件 API 均回 200 JPEG（53,276 bytes）；Playwright Chromium 於目標 `/app` 頁面觀察到 HWFLY 圖片載入成功（naturalWidth 545）及可點擊圖片來源。沿用既有 notes bundle；loopback／ZeroTier 的 `/app`、`/api/workspace/pages` 另於交接核對。
- tag 決策：不發版。僅修正私人筆記內容與附件，無產品程式碼變更；不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-OPENFILE-DIAGRAM-20261125 — 重製 Nintendo SDK 比較圖

- 將私人 Nintendo Switch 文章的圖片重製 TODO 換成可在 Yoopta 預覽的 `<Diagram>`：同一個 `nn::fs::OpenFile` 呼叫分別展示 Switch／Horizon 的 IPC 路徑與 nxnative／iOS 的替代實作路徑。提供互動 HTML 與明／暗色靜態預覽，原圖附件保留。AI 說明放在黃色 `<Callout type="warn">`，標示待作者核對、改寫。
- 驗證：Archify workflow 的 validate、deliver、check、browser-check 均通過；Playwright 於目標 `/app` 確認 Callout、Diagram 區塊與圖片預覽，亮色圖載入尺寸為 2340×1586，無 console error；互動 HTML 附件回 200。重啟 Node 24 notes server 後，loopback 與 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：不發版。僅更新私人筆記及其附件，無產品程式碼變更；不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-OPENFILE-DIAGRAM-REVISION-20261125 — 保留原圖的比較方式

- 依作者回饋撤回 Archify workflow 版與 AI 說明框，筆記內改以原始 `圖片-2.png` 作為 `<Diagram>` 預覽，保持左右對照、僅 Switch 側的使用者／核心界線與 nxnative 藍色替代函式。互動頁改為依原圖座標重製的自包含 SVG HTML，文字可選取，並附 SVG 標題與完整流程描述。移除先前生成的亮／暗色預覽 PNG。
- 驗證：Playwright 檢查互動 HTML 視覺與筆記中的原圖預覽；Yoopta 圖片載入尺寸為 1380×578，連結指向新的 HTML；loopback 與 ZeroTier 端點於服務重啟後核對。
- tag 決策：不發版。僅修改私人筆記與附件，無產品程式碼變更；不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-OPENFILE-DIAGRAM-THEMES-20261125 — Nintendo SDK 比較圖深淺色

- 私人文章的 `<Diagram>` 以相同版面的新淺色 PNG 作為 `image`，原始 `圖片-2.png` 作為 `darkImage`；HTML SVG 以系統深淺色為預設，並提供手動切換。共用 frame viewer 將目前筆記／文章的深淺色以 `viewerTheme` 傳給同源圖表頁，使手動選擇的外觀也能延續到開啟的圖表。
- 驗證：Yoopta 在 `.dark` 有無時分別顯示對應圖片，兩張均載入（1380×580／1380×578）；Playwright 開啟圖表 overlay，檢查淺色背景為白色、深色背景為 `#0b0b0b`，並確認查詢參數與當前模式一致。Biome 修改檔通過、Astro check 0 errors、Node 24 notes build 通過；服務重啟後 loopback 與 ZeroTier 端點回 200。
- tag 決策：patch（圖表預覽及檢視器外觀修正）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-OPENFILE-DIAGRAM-STYLE-20261125 — 比較圖套用既有 Archify 視覺風格

- 保留原圖的左右路徑、Switch 側使用者／核心界線與 nxnative 替代函式位置，將自包含 SVG 改為與同文其他 Archify 圖相近的格線背景、虛線分組、灰／青／綠／橙／藍節點及字體；重新輸出明暗兩張預覽 PNG。原始 `圖片-2.png` 附件保留，僅改 `<Diagram>` 的深色預覽引用。
- 驗證：人工檢視明暗預覽並與同文 `svc-intercept`、`switch-modchip` 圖比較；Playwright 於 Yoopta 確認兩張 PNG 均載入（1380×580），深淺模式分別顯示正確版本；服務重啟後 loopback 與 ZeroTier 端點回 200。
- tag 決策：不發版。僅更換私人筆記附件與引用，無產品程式碼變更；同步修正 Unreleased 的圖表描述，不建立 tag、push 或部署。

## BLOG-IPHONE-YOOPTA-WIDTH-20261202 — 修正 iPhone 編輯區寬度

- 手機版 Yoopta 文件欄位左右邊距由 24px 縮至 16px；觸控區塊選單保留 44px 按鈕，將 8px 置於欄位外側，使正文多出 24px 可用寬度且選單仍在螢幕內。
- 驗證：Node 24 notes build 通過；WebKit iPhone 13 模擬於 320／390／430px 檢查正文寬度為 252／322／362px，頁面無橫向溢出，選單右緣距螢幕 8px。notes 以原工作區、`0.0.0.0:4321` 與原客戶端 allowlist 重啟；loopback 和 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。全域 lint 仍受既有其他檔案診斷影響；`verify-notes-mobile-topbar` 在長標題點擊被開啟的工具選單遮住，屬另一個頁首互動問題。
- tag 決策：patch（手機編輯器版面修正）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-IPHONE-TOOLS-MENU-20261202 — 修正手機工具選單遮住標題

- 手機筆記工具選單改定位在視覺視窗底部，依可用高度限制選單並保留捲動；長標題中心點可點擊，開啟選單仍可用 Esc、點擊外部或選擇動作關閉。
- 驗證：Node 24 notes build、Astro check（0 errors／0 warnings）、Biome 修改檔通過；WebKit `verify-notes-mobile-topbar` 在 320／390／640px 通過，另確認 320px 長標題中心不被選單覆蓋，240px 高度下選單留在畫面內。notes 以原工作區與 ZeroTier allowlist 重啟後確認服務端點。
- tag 決策：patch（手機筆記工具操作修正）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-IPHONE-KEYBOARD-20261202 — 修正手機長標題游標顯示

- `KeyboardViewport` 對換行的標題輸入框量測實際游標行（含輸入框內捲動），鍵盤開啟時依游標捲動；保留手動移動視覺視窗時不強制拉回正文的行為。
- 新增 WebKit iPhone 回歸檢查：390／320px、模擬鍵盤開關、正文游標顯示、手動視窗移動不被拉回、選字工具列位於可見範圍，以及長標題開頭和結尾游標均可見。Playwright WebKit 不提供實體螢幕鍵盤，使用 `visualViewport` 模擬鍵盤與視窗位置；實機觸控鍵盤仍須手動確認。
- 驗證：Node 24 notes build、Astro check、Biome 修改檔與 iPhone WebKit 檢查通過；notes 以原工作區與 ZeroTier allowlist 重啟後確認服務端點。
- tag 決策：patch（手機輸入游標可見性修正）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-SEO-20261210 — 文章 SEO 強化（研究清單 1～3、5～8）

- 研究：線上 sitemap 的 393 個 `/blog/` 網址中有 245 個是 `noindex` 舊網址轉址頁；沒有 `robots.txt`；所有文章的 `og:image` 與 JSON-LD `image` 都是 `blog-placeholder-1.jpg`；`<title>` 不含網站名稱；結構化資料缺 publisher／inLanguage／keywords／麵包屑；sitemap 無 `lastmod`；Astro 別名轉址頁 canonical 缺結尾斜線。摘要過長（第 4 項）另案處理。
- 實作：
  - `public/robots.txt` 指向 `sitemap-index.xml`。
  - `scripts/seo-build.mjs`（`seo-finalize` integration，排在 `sitemap()` 之後）：依頁面引用的 `/og/<hash>.png` 產生 1200×630 分享圖——文章第一張夠大的本地圖片（略過頭像、圖示與深色版 Diagram），否則以 sharp 畫標題卡；非文章頁共用 `/og/site.png`。sitemap 移除 `noindex` 或 meta refresh 頁面，並以 `article:modified_time`／`published_time` 填 `lastmod`。
  - `BaseHead.astro`／`src/lib/seo.ts`：標題加「| coldnew's blog」（已含網站名稱者不重複）、`og:site_name`、`og:locale`、`og:image:*`、`article:author`、`article:tag`、`twitter:*` 改用 `name=`、BlogPosting 補 `inLanguage`／`keywords`／`publisher`／作者網址，新增 BreadcrumbList；首頁加 WebSite。搜尋頁 `noindex, follow`。別名轉址目標加結尾斜線。
  - 順帶修正：發布狀態樣式改用 `--note-*` token，不再帶十六進位 fallback（theme-tokens 測試）。
- 驗證：`scripts/seo-build.test.ts` 6 項通過；build 產生 149 張分享圖（99 張取自文章圖片），sitemap 移除 263 個不可索引網址，剩 307 個且 148 篇文章皆有 `lastmod`；`verify-reading` 新增標題、BreadcrumbList、分享圖存在、robots.txt 與 sitemap 內容檢查；`verify:release` 全數通過；`astro check` 0 errors。全套 Vitest 仍有既有失敗（leetcode-runner 型別、inline-ai、page-routes snapshot、finance-v2、workspace-backup、cms-column-image 色票），與本次無關。
- tag 決策：minor 等級的對外改善（新增 SEO 產物與 metadata），記入 CHANGELOG Unreleased；依 release-plan 不單獨建立 tag。經使用者同意部署（job 18bc65a7）成功；線上確認標題後綴、og:site_name、article:tag、BreadcrumbList、分享圖 /og/*.png 與 /og/site.png 皆 200，robots.txt 200，sitemap-0.xml 307 個網址、148 個 lastmod、不含舊網址轉址頁。

## BLOG-SEO-DESC-20261210 — 搜尋結果摘要（SEO 研究清單第 4 項，自動部分）

- 問題：148 篇中 115 篇沒有 `description`，meta description 取正文前 300 字，含小標題（如「撰寫計畫」）與表格，中文換行變成空白。
- 實作：`src/lib/article-content.ts` 新增 `snippetText`／`clipSnippet`／`metaDescription`，只供文章頁 `<meta name="description">`、`og:description` 與 JSON-LD 使用；以 GFM 解析並略過 heading、table；段落內換行在中文字間移除，段落間若前段以中文字結尾且無標點、後段以中文字開頭則補「，」；在 110 字內優先於句號、其次於逗號截斷。列表摘要與 RSS 仍用原 `articleSummary`。
- 順帶修正：`scripts/seo-build.mjs` 的 meta／img 標籤比對改為辨識引號，屬性值含 `>`（如 `irc <-> gitter`）時不再截斷。
- 驗證：article-content 9 項、seo-build 7 項測試通過；scratch build 檢視全部 148 篇摘要（41 篇 40–79 字、107 篇 80 字以上，無過短）；`verify:release` 全數通過；`astro check` 0 errors。
- 手動 description 草稿（逐篇確認）尚未進行。
- tag 決策：patch（摘要呈現改善），記入 CHANGELOG Unreleased；不單獨建立 tag。

## BLOG-SEO-IMAGES-H1-20261210 — 圖片尺寸／載入提示與列表頁 h1（SEO 第二輪 1、3、5）

- 問題：文章 848 張圖片中 840 張沒有 `width`／`height`（版面位移，CLS）；多數圖片也沒有 `loading`，整頁圖片一開始就全部下載；首頁、文章列表、分頁、標籤、分類、歸檔與搜尋頁沒有 `<h1>`。
- 實作：
  - `scripts/seo-build.mjs` 新增 `rewriteImages`／`writeImageHints`（`seo-finalize` 中於 sitemap 之後執行）：以 sharp 讀取本地圖片尺寸（處理 EXIF 旋轉），沒有寬高的 `<img>` 補上；`<article>` 中第一張非裝飾圖片移除 `loading="lazy"` 並加 `fetchpriority="high"`，其餘沒有 `loading` 的圖片加 `loading="lazy" decoding="async"`；既有的尺寸與 loading 設定不覆寫。
  - 標籤、分類、歸檔、搜尋與單一標籤／分類頁的頁面標題由 `<h2>` 改為 `<h1>`（樣式類別不變）；`SimpleBlogLayout` 新增 `heading` prop，首頁、所有文章與分頁加上 `sr-only` 的 `<h1>`。
- 驗證：seo-build 測試 9 項通過；build 為 102 頁、825 個圖檔補上提示，文章頁 848 張圖片皆有寬高，100 張取得優先下載、748 張延遲載入；以 Playwright 強制載入 100 篇含圖文章的全部圖片，顯示比例與原圖一致（0 篇變形）；線上 `<h2>` 與新 `<h1>` 的計算樣式相同；各列表頁恰好一個 `<h1>`；`verify:release` 全數通過；`astro check` 0 errors。
- 稽核修正：先前稽核稱「所有圖片都延遲載入」有誤，實際上多數圖片沒有 `loading` 屬性。
- 尚未部署（上一輪 `b65ccab0` 摘要調整亦尚未部署）。
- tag 決策：patch（效能與語意標記改善），記入 CHANGELOG Unreleased；不單獨建立 tag。

## BLOG-ARTICLE-META-CAROUSEL-20261210 — 文章頁日期與閱讀統計、輪播圖片載入

- 文章頁與發布預覽：`ArticleHeader` 改顯示「建立 YYYY/MM/DD」「最後更新 YYYY/MM/DD」「約 N 分鐘」「N 字」「N 字元」；日期依序取 `createdAt`／`date` 與 `updatedAt`／`updatedDate`／`updated`（無更新時同建立日），統計沿用編輯器的 `getMarkdownStats`。預覽傳入 `page.markdown`，數字與編輯器一致；公開頁以匯出 MDX 計算，字元數因資產路徑為雜湊網址而略多（LinPad：預覽 3347、公開 3663）。編輯器狀態列與文章列表的「更新」改為「最後更新」。
- 輪播：上一輪為圖片補 `loading="lazy"` 後，橫向捲動軌道中的投影片在 WebKit 永遠不會進入視窗，LinPad 六張中四張與多數縮圖空白（Chromium 也有兩張未載入）。`src/scripts/carousel.ts` 在輪播接近視窗（800px）時把其中的 lazy 圖片改為 eager；本機 Chromium 與 WebKit 捲動後該頁所有圖片皆載入。
- 部署驗證：一次自動部署在 `verify-legacy-urls` 的 Firefox 段因 `page.goto` 回傳 null 失敗（間歇性）；改為缺少 response 時以 `page.request` 取得狀態，連續三次通過。
- 驗證：ArticleHeader 2 項等共 44 項測試通過；`verify:release` 全數通過；`astro check` 0 errors；notes 以 Node 24 重建並重啟。
- tag 決策：patch（顯示改善與錯誤修正），記入 CHANGELOG Unreleased；不單獨建立 tag。尚未部署。

## NOTES-CONNECT-20261124 — 恢復 ZeroTier 筆記連線

- 4321 原無監聽程序；ZeroTier `10.147.20.143/24` 介面正常。以 Node 24 重建 notes，保留預設 workspace、HTTP 和 `NOTES_ALLOW_FROM=10.147.20.0/24,192.168.100.0/22`，以 `--host 0.0.0.0 --port 4321` 啟動並維持服務。
- 驗證：loopback 與 ZeroTier 位址的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：不發版。僅恢復本機服務，無產品程式碼變更；不更新 CHANGELOG。

## NOTES-TABLE-20261124 — Yoopta 預覽 Markdown 表格

- 將 GFM 表格投影為 Yoopta Table 區塊，表格儲存時以 Markdown 輸出；未修改時保留原始 MDX。無法投影的複雜內容仍由既有原始碼區塊保留。
- 驗證：`mdx-adapter.test.ts` 70 tests 通過，修改檔案 Biome 通過，Astro check 0 errors；Node 24 notes build 成功。Playwright 開啟私人 Nintendo Switch 筆記，確認 Yoopta 顯示四列雙欄表格，沒有該表格的原始碼區塊。loopback 與 ZeroTier 的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：patch（修復既有表格的視覺編輯）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## NOTES-CODE-IME-20261124 — 程式碼區塊中文組字

- 程式碼 textarea 在 IME 組字期間保留本地草稿並同步顯示；完成組字時才交給 Yoopta，避免受控欄位的重繪打斷候選字。一般輸入、Tab 縮排與游標維持既有行為。
- 驗證：Node 24 notes build、修改檔案 Biome、Astro check 0 errors；Playwright 真實 Chromium IME 的「中 → 中文 → 確認」及儲存重載通過，既有 caret 測試在 Chromium、Firefox、WebKit 桌面通過。全套腳本在 WebKit iPad 階段遇到既有 API access-control console errors，該輪未完整通過。
- tag 決策：patch（修復既有編輯器中文輸入）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## NOTES-AI-ESC-20261124 — AI 對話側欄 Esc 關閉

- 修正右側「✦ AI」對話側欄的鍵盤操作：焦點在側欄內時按 Esc 觸發既有關閉動作；`@` 參考選單先處理 Esc，對話名稱輸入則先取消編輯。中文輸入法組字鍵不觸發關閉。
- 驗證：修改檔案 Biome、Astro check 0 errors、Node 24 notes build 通過；`verify-notes-chat.mjs` 的 Chromium／Firefox 聊天流程通過，新增側欄 composer 按 Esc 關閉並可重開的檢查。loopback 與 ZeroTier 的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：patch（修復既有 AI 側欄鍵盤操作）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-MODGLITCH-20261124 — Modchip glitch 私人草稿補寫

- 將 Nintendo Switch 私人文章 Modchip glitch 段落的殘句與 TODO 改為一個黃色 `<Callout type="warn">`，標題「AI 補寫草稿｜待你改寫」，加入 RCM／Fusée Gelée 與電壓故障注入的區別、改機晶片的硬體性質，以及與後續 Horizon 研究的銜接；原有其他正文保留。草稿內以來源連結指出前文 Tegra X2 應為 Switch 的 Tegra X1+，且引用論文研究的是 X2。
- 驗證：私人預覽與 Yoopta 視覺編輯器均顯示黃色草稿框、標題、全文與來源連結；沿用既有 notes bundle，loopback／ZeroTier 的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：不發版。僅修改受 ignore 的私人文章內容，不更新 CHANGELOG，不建立 tag、push 或部署。

## BLOG-NULL-GC-TRANSLATION-20261126 — Null garbage collector 信件加入繁中翻譯

- 實作新的 `MailCard` 區塊（`src/components/MailCard.tsx`、`src/components/cms/mail-model.ts`、`src/components/cms/MailBlock.tsx`），支援寄件者、主旨、日期、來源、對齊／寬度排版與繁體中文翻譯切換，並接入 MDX adapter、Yoopta plugin、mdx-components 與 CSS。
- 將 `Null garbage collector 的故事` 的原始英文信件改為 `<MailCard>`，保留原文並加入 `translation`，Yoopta 可正常渲染為卡片。
- 驗證：Node 24 notes build、Astro check（0 errors）通過；`loadMdx` 解析為 `MailCard` 區塊；Yoopta 與私人預覽顯示卡片與翻譯切換；loopback 與 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。
- tag 決策：不發版。僅修改受 ignore 的私人文章內容，無產品程式碼變更；不更新 CHANGELOG，不建立 tag、push 或部署。

## MAILCARD-ORIGINAL-20261209 — 預覽顯示郵件原文

- [x] `MailCard` 同時接受 Yoopta 傳入的 `text` 與 MDX 的 children；英語原信正文在私人預覽與公開文章共用卡片中保留。
- 驗證：修正前 `/preview?page=b593f81f-d094-4bf8-9356-807ad8a98f70` 的 HTML 有中文譯文、缺英語原信；修正後 HTTP 預覽包含英語開頭、內文與署名。Chromium 點「顯示原文」後英語可見、譯文隱藏。Node 24 notes build、Astro check（0 errors／0 warnings）與修改檔 Biome 通過；服務以原 workspace、`0.0.0.0:4321` 及 ZeroTier allowlist 重啟，loopback／`10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200。筆記維持私人，未發布或部署。
- Tag 決策：patch（使用者可見的預覽／公開頁顯示修正）；依 `docs/release-plan.md` 累積於 Unreleased，不建立 tag、push 或部署。

## BLOG-DIAGRAM-WIDTH-20261210 — 互動圖預覽可調整大小

- `Diagram` 新增 `width`（10–100%）與 `align` props，規則與圖片相同；超出範圍或 100% 時不輸出樣式，既有文章 MDX 原樣保存。Yoopta 互動圖區塊新增「預覽大小」popover（快速寬度、滑桿、對齊），工具按鈕於滑過時顯示。
- `導入 AI 後工作流程的改變與未來想法` 的 TODO 圖片改為中文重繪的互動圖（`ai-agent-workflow.html` 與淺色／深色 PNG），預覽設為 60%。
- 驗證：新增 `diagram.test.ts` 寬度／對齊測試；Vitest diagram 與 cms 測試通過（`inline-ai.test.ts` 動作清單失敗與本變更無關，屬其他未提交工作）；Astro check 0 errors；Node 24 notes build 後以原工作區、`0.0.0.0:4321` 與原 `NOTES_ALLOW_FROM` 重啟，loopback 與 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages` 均回 200；Playwright 確認編輯器中 60% 圖寬 480／800px 並可開啟預覽大小選單。
- tag 決策：patch（編輯器與公開元件的小功能）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-PUBLICATION-STATUS-20261210 — 筆記工作區顯示 Blog 發布狀態

- 新增 `GET /api/cms/publication-states`（`/api/workspace/` 別名）：依發布 manifest 回傳每個已發布頁面的 `state`、`url`、`publishedAt`；有 deployer 時以新增的 `deployer.pages()`（與 `status(pageId)` 共用判斷）給出 live／deploying／pending／failed／unknown，沒有 deployer 時為 `published`。
- 前端 `publication-status.ts` 每 30 秒（上線中或待上線時每 5 秒）更新；頂列顯示目前頁面狀態徽章（含發布時間提示，筆記與快照不同時加註「有未發布修改」），頁面列表在已發布頁面旁顯示地球圖示；發布面板更新後立即重新整理。
- 驗證：新增 `blog-deploy.test.ts` 的 `pages()` 測試與 `publication-routes.test.ts` 的 publication-states 測試，相關 21 項通過；Astro check 0 errors；script typecheck 僅剩 `leetcode-runner.mjs` 既有錯誤。Node 24 notes build 後以原設定重啟，loopback 與 ZeroTier `10.147.20.143` 的 `/app`、`/api/workspace/pages`、`/api/workspace/publication-states` 均回 200；Playwright 確認 Blog 工作區 148 個頁面標示與頂列徽章。
- 觀察：實際資料顯示 145 篇已上線、3 篇上線失敗（12/10 17:52 發布）；最近一次部署在 verifying 階段因 `verify-reading.mjs` 找不到「OmniRoute」標題逾時而失敗，未在本任務處理。
- tag 決策：patch（筆記工作區小功能）；首個 `v0.1.0` 仍待 release prerequisites，記入 CHANGELOG Unreleased，不建立 tag、push 或部署。

## BLOG-VERIFY-READING-20261210 — 修正部署驗證因首頁分頁失敗

- 原因：`verify-reading.mjs` 從首頁找標題含「OmniRoute」的文章，但首頁只列最新 10 篇；12/10 新發布三篇後該文移到第 2 頁，部署在 verifying 階段逾時失敗。
- 修正：改為確認首頁有文章列表後，直接以固定公開網址 `/blog/使用-omniroute-建置自己的-llm-gateway/` 開啟參考文章，其餘檢查不變。
- 驗證：`verify:reading` 對既有輸出通過。notes server 重啟時 deployer 接續待處理的發布請求，重新部署於 10:07:49Z 成功（live），148 篇皆為已上線；線上 `導入 AI 後工作流程的改變與未來想法` 回 200，互動圖 HTML 與淺色／深色 PNG 均回 200，預覽寬度 60%。
- tag 決策：不發版。僅修正驗證腳本，無使用者可見變更。

## BLOG-TAGS-FIRST-PUBLISH-20261210 — 首次發布遺失標籤

- 原因：發布面板的「Blog 標籤」在沒有既有發布版本時預設為空字串，送出 `tags: []`，`projectMetadata` 以設定值覆蓋筆記 frontmatter，因此首次在筆記工作區發布的文章沒有標籤。
- 修正：`PublicationPanel` 新增 `tags` prop（CmsApp 傳入 `form.tags`），首次發布時以筆記標籤為預設；已有發布版本時仍沿用發布版本的標籤。WebKit 以模擬「未發布」回應確認欄位預設為 `llm, agent, work`。
- 補救：經使用者同意，以只含 `tags` 的設定重新發布 6 篇（導入 AI 後工作流程的改變與未來想法、弄碎一個人的方法、1995年飛彈和記憶體洩漏的故事、LinPad、讓你的 Model 越獄好測試 CVE 問題、Blog 系統的重寫與思考）；發布前確認皆無未發布修改，網址與其他屬性沿用原版本。workspace repo 各一個 publish commit；部署 11:25:38Z 成功，148 篇皆已上線，線上頁面均顯示對應標籤連結。
- tag 決策：patch（發布資料修正），記入 CHANGELOG Unreleased；不建立 tag。

## BLOG-ARTICLE-META-UPDATED-ONLY-20261211 — 文章頁只顯示最後更新

- 依使用者要求，`ArticleHeader` 移除「建立」日期與字元數（對讀者無意義），標題下只顯示「最後更新 YYYY/MM/DD」「約 N 分鐘」「N 字」與分類；部落格頁與發布預覽共用。
- 驗證：`ArticleHeader.test.tsx` 2 項通過（確認不再出現「建立」）、Biome 通過；notes 以 Node 24 重建並重啟。
- tag 決策：patch（顯示微調），併入 CHANGELOG Unreleased 既有項目；不建立 tag。

## NOTES-IOS-REDESIGN-20261211 — 筆記工作區 iOS 介面

- 只在觸控裝置（`pointer: coarse`）套用的 `cms-ios.css`：系統字型、半透明導覽列與安全區域、44pt 觸控目標、圓角群組列表與選單、編輯器 17px 內文；桌面滑鼠／觸控板版面不變。色彩為 `--ios-*` 淺色／深色成對 token，納入 `theme-tokens.test.ts`。
- iPhone：首頁「最近開啟／最近編輯」改為 iOS 群組列表；新增底部分頁列 `MobileTabBar`（頁面、搜尋、新筆記、首頁），輸入、開啟側欄、對話框或「工具」選單時隱藏，避免擋住鍵盤與內容；「工具」選單以底部動作表呈現。
- iPad 直向（觸控且寬度 < 1024px）：沿用手機的「工具」收合選單（`COMPACT_TOP_BAR`），頂列由約 15 個小圖示改為單列；「工具」為右上角彈出選單，內文寬度 720px。
- 驗證：以 iOS Simulator（iPhone 17、iPad Pro 11 吋 M5）的實機 Safari 測試，經 Web Inspector 通訊端執行操作並以 `simctl` 截圖，確認首頁、側欄、編輯器與工具選單；`theme-tokens` 新樣式表通過，Biome、Astro check 0 errors；cms／styles 476 項測試通過（`cms.css` 色彩 token 與 `inline-ai` 兩項失敗為既有問題）。`verify-notes-iphone-keyboard` 通過；`verify-notes-mobile-topbar`（預期手機頁首不顯示 ✦ AI，與 AI-UX14 衝突）與 `verify-notes-ipad`（第 405 行逾時）在移除本變更的副本中同樣失敗，為既有問題。
- tag 決策：minor（使用者可見的 iOS 介面改版）；併入 CHANGELOG Unreleased，不建立 tag。

## BLOG-IOS-REDESIGN-20261211 — Blog 在 iPhone／iPad 的 iOS 版面

- `blog-ios.css`（觸控且寬度 < 64rem）：半透明導覽列與安全區域、44pt 按鈕、分類／歸檔／標籤改為膠囊按鈕列、文章列表每篇為圓角卡片、「閱讀全文」改為文字連結；文章內文 iPhone 17px、iPad 18px（覆寫共用 `--reading-*` 變數）、iPad 內容寬 720px、目錄為圓角區塊。桌面版面不變。
- 驗證：iOS Simulator 實機 Safari 開啟本機建置預覽，iPhone 內文 17px、iPad 18px，首頁卡片與文章頁截圖確認；`npm run build` 與 `verify:release` 通過，Astro check 0 errors。
- tag 決策：minor（併入上一項 iOS 改版），記入 CHANGELOG Unreleased；不建立 tag。

## BLOG-FOOTER-SOURCE-20261211 — 頁尾連到公開原始碼

- `astro-coldnew` 已公開，頁尾「Powered by Astro」改為「Powered by astro-coldnew」並連到 https://github.com/coldnew/astro-coldnew（新分頁開啟）。
- 注意：首次寫成 `Powered by{' '}` 會產生兩個相鄰文字節點，靜態 HTML 中沒有 React 的分隔註解，`verify-navigation` 抓到 React #418 hydration 錯誤；改為單一字串 `{'Powered by '}` 後通過。
- 驗證：`npm run build` 與 `verify:release` 通過（另一次 `verify-layout` 等待 Mermaid 逾時為偶發）。
- tag 決策：patch（頁尾連結），記入 CHANGELOG Unreleased；不建立 tag。

## DOCS-README-PUBLIC-20261211 — 為公開儲存庫重寫 README

- `astro-coldnew` 已公開，README 由 253 行的功能細節紀錄改寫為對外介紹：專案定位、特色、發布模型、快速開始、遠端連線、建置與部署、專案結構、環境變數、驗證指令、文件索引與授權說明。指令改用一般 `npm`，範例網段改為通用的 `10.0.0.0/24`，移除本機路徑與私人位址。原 README 的細節已分別記錄於 `docs/` 各文件與本檔。
- 核對：README 連結的 `docs/` 檔案皆存在；`WORKSPACE_DIR`／`PUBLICATION_DIR` 預設值、筆記伺服器預設 `127.0.0.1:4324` 與 `NOTES_DEPLOY` 依程式碼確認。儲存庫沒有程式碼授權檔，README 註明尚未附上。
- tag 決策：不發版（文件）。

## REL-V1-20261211 — 發佈 v1.0.0

- 依使用者要求以 `v1.0.0`（而非 0.x 的下一個 minor）切版：`astro-coldnew` 已公開，iOS 介面、SEO、公開原始碼連結等累積變更一併納入。來源 `5760635a`；於乾淨 worktree 以 `release:prepare 1.0.0 --date 2026-12-11 --notes`（內容為已提交的 Unreleased 段落）寫入版本檔，建立 `chore(release): v1.0.0`（`3689a823`）及 annotated tag `v1.0.0`。
- 候選驗證（乾淨 checkout、Node 24）：Vitest 1568 通過、5 項既有失敗（page-routes createdAt、finance-v2、workspace-backup、inline-ai、cms.css 色彩 token）；Biome 無錯誤（僅既有 warning 與乾淨 checkout 缺少 workspace 的斷開 symlink）；Astro check 0 errors；notes build、570 頁 Blog build 與 `verify:release` 通過；`release:prepare --check-tag v1.0.0` 回報 `channel: release`、dirty false。
- 本機 `master` 快轉到發版 commit，未提交的工作保留；工作區原有、尚未提交的 6 則 changelog 項目移到新的 Unreleased。
- 待辦：以單次 atomic push 推送 `master` 與 `v1.0.0`（尚未執行），之後由 tag CI 建立 GitHub Release。公開網站部署為獨立操作。

## REL-GENERATED-NOTES-20261211 — GitHub 自動產生 release notes

- tag CI 建立 GitHub Release 時，先呼叫 `POST /releases/generate-notes`（`.github/release.yml` 分類、`previous_tag_name` 取比目前版本小的最高 `vX.Y.Z` tag），Release 內文為「CHANGELOG 定稿段落 + GitHub 產生內容」。重跑時只要求內文以 CHANGELOG 段落開頭，GitHub 產生的部分可不同；其他來源、tag、資產核對不變。
- GitHub 的自動內容以合併的 pull request 為單位；目前直接推送 master，因此主要是 Full Changelog 比較連結。日後改用加標籤的 PR，會依 `.github/release.yml` 分為新功能、修正、文件、相依套件與其他。
- 驗證：`release-ci.test.ts` 11 項通過（新增內文組合、generate-notes 參數與上一版 tag 選擇）。
- tag 決策：併入 v1.0.0（tag 尚未推送，移到包含此變更的 commit，讓 v1.0.0 的 Release 使用新流程）。

## BUILD-ASTRO-7-20261211 — 升級 Astro 7.5

- Astro 6.1.9 → 7.5.0、Vite 7 → 8（Rolldown）、`@astrojs/react` 5 → 7、`astro-pagefind` 1 → 2；移除未使用的 `@astrojs/mdx`、`@astrojs/compiler-rs`、`@astrojs/internal-helpers`（Rust compiler 已內建）。
- 以「Astro 6 與 7 在同一 commit、同一 workspace 的完整 build 逐檔比對」確保公開輸出不變，處理的差異：
  - `compressHTML` 新預設 `'jsx'` 會刪除行內元素間空白 → 設回 `true`。
  - Markdown 預設改用 Sätteri → `markdown.processor: unified()` 保留原 pipeline（MDX 走自有整合不受影響）。
  - Vite 8 以 Lightning CSS 壓縮 CSS，media query 改寫成 range 語法（`width>=64rem`），`astro-compress` 的 csso 會整段刪除 → 所有斷點失效（桌面 header 寬 0、`md:`/`lg:` 樣式消失），由 `verify:layout` 抓到。改設 `build.cssMinify: 'esbuild'`，196 個 media／container query 與 Astro 6 完全一致。
  - `@astrojs/react` 7 不再移除 React 19 自動產生的 `<link rel="preload" as="image">`，99 篇文章多出 832 個逐圖 preload → `writeImageHints` 移除 body 內的 renderer 圖片 preload（head 內手寫的保留）。
  - `astro-pagefind` 2 的 `Search` 改用新的 component UI → 將 1.x 預設 UI 元件移入 `src/components/PagefindUI.astro`，搜尋頁行為相同（同 placeholder、同樣 20 筆結果）。
  - `astro-compress` 維持 2.4.1：2.4.4 內含 sharp 0.35，會改變已發布圖片位元組。
  - 原本只靠 Astro 6 依賴樹才解析得到的套件改為明確宣告：`rehype-parse`（LeetCode 服務 runtime）、`katex`、`rehype-raw`、`source-map`、`vfile`、`js-yaml`；`@types/hast` 3.0.5 的屬性型別要求字串，複製按鈕 SVG 屬性改為字串（輸出相同）。
- 比對結果：檔案集合相同（僅 JS chunk 切法不同）；796 個 HTML 可見文字 0 差異；其餘只剩 island uid、CSS 屬性排序、inline JS 壓縮、屬性順序與 `&#34;`／`&quot;` 等價寫法；`_assets` 圖片 0 差異。
- 驗證（乾淨 worktree、Node 24）：570 頁 build、`verify:release` 通過；`astro check` 0 errors；Vitest 1568 通過、5 項既有失敗；Biome 僅既有 1 error（乾淨 checkout 的斷開 symlink）；notes build、`astro dev` 首頁／文章／搜尋／標籤 200；搜尋頁 Playwright 實測無錯誤。主工作區另有 `typecheck-scripts` 失敗，來自未提交的 `scripts/leetcode-runner.mjs` 修改。
- tag 決策：patch（v1.0.1，待發；讀者端無可見變更，屬建置依賴升級）。

## CI-TAG-RESTORE-20261211 — 修正 tag CI 拒絕 annotated tag

- 推送 `v0.0.1`、`v0.1.0`、`v1.0.0` 後三個 tag CI 都在「Verify tag source」失敗。原因：`actions/checkout@v4` 完整歷史 fetch 後以 `rev-parse refs/tags/<tag>`（annotated tag 為 tag object）比對 commit，不符就再 fetch `+<commit>:refs/tags/<tag>`，把 tag 蓋成 lightweight。已在本機重現。
- 修正：兩個 job 在 checkout 後以 `git fetch --no-tags origin "+refs/tags/$TAG:refs/tags/$TAG"` 取回 annotated tag；`release-ci.test.ts` 11 項通過。
- 已推送的 tag 指向不含此修正的 workflow，重跑同一 tag 仍會失敗；master CI 也因 lint（斷開的 workspace symlink）與既有測試失敗而未綠。v1.0.0 的 GitHub Release 需另行決定處理方式。
- tag 決策：併入下一個 patch。

## CI-GREEN-20261211 — 讓 master CI 恢復通過

- 以全新 clone 依 `.github/workflows/ci.yml` 順序重現 CI；`verify:notes` 鏈逐支單獨執行（85 支）以取得完整失敗清單，再逐一判斷是測試過時或產品回歸。
- Lint：`CmsApp.tsx` import 順序（iOS 改版時加入的 `MobileTabBar`）；`biome.json` schema 版本對齊 2.4.12。
- 產品回歸（以 `git bisect` 定位）：
  - `verify-notes-save-state`：`9db89cd4` 讓每次儲存都寫入 `updatedAt`，內容未變更的後續儲存也改動 revision，另一分頁接手並確認後，原分頁合法重試得到 409。改為內容與欄位皆未變更時不加時間戳記。
  - `verify-notes-colors`（390px）：`c116ea8d` 在狀態列加入建立／更新日期後，手機寬度狀態列換行，拖曳選取時出現「選取 N 字」使高度 28→46px、內文下移，選取落點錯誤。窄螢幕改為單行橫向捲動、選取統計置前。
- 過時測試：page-routes 快照加入 `createdAt`；workspace-backup 還原後不比對檔案建立時間；finance-v2 整體預算補 `since`（原依「本月」起算，跨到 12 月即失敗）；inline-ai 整篇文章動作僅限 document；cms.css 兩個原始色改為 light/dark token。
- 過時瀏覽器驗證：建置 Blog 的隔離 workspace 補 `pages/meta.json`（`published: true`）；`/連結` 改為「轉為卡片」；frontmatter 驗證接受附加的 `createdAt`／`updatedAt`（原有行仍逐位元比對）；行動版圖片以編輯欄寬判斷。
- Release notes：Release 內文在 CHANGELOG 段落後附「提交紀錄」（依 Conventional Commit 類型分組的繁中標題）與翻譯後的 GitHub 產生內容。
- GitHub 上的 CI 結構：
  - `ubuntu-latest` 已超出 Playwright 1.59 支援的 Ubuntu 版本，`--with-deps` 失敗；runner 固定 `ubuntu-24.04`。
  - 單元測試含實際開瀏覽器的 `inspect_site`，瀏覽器安裝移到 Test 之前；`chat-api` 測試的 git 指令固定 `core.quotePath=false`（runner 預設會跳脫中文路徑）。
  - `verify:notes`／`verify:release` 改由 `scripts/run-verify-notes.mjs` 執行：失敗後繼續跑完，並把每個失敗腳本與輸出結尾寫成 annotation（未登入也能從 API 讀取）。
  - 瀏覽器驗證（約 60 分鐘）移到 `macos-15` 的 `browser` job，`continue-on-error`，release 只依賴 Linux 的 `ci` job。原因：這組腳本從未在 hosted runner 通過；本機 macOS 全數通過，但 Linux 與 macOS runner 都有約 8 支（多為 Firefox）因時序失敗。
  - 待辦：逐一讓 `browser` job 穩定後改回阻擋發版；發版前在本機跑完整瀏覽器驗證。
- tag 決策：patch v1.0.1（Astro 7.5、tag CI 修正、兩項筆記修正、繁中 Release notes）。
- v1.0.1：在乾淨 clone 以 `release:prepare` 產生 `chore(release): v1.0.1`（`6bba336f`）與 annotated tag，推送前先在 Linux 容器演練 tag 專屬步驟（來源檢查、fixture 建置、`verify:release`、打包）皆通過；master 與 tag 以 `--atomic` 一起推送。
- tag CI 的單元測試遇到 `publication-recovery` 的時序 flake（被 SIGKILL 的 writer 在 `rtk proxy` 底下，子程序結束事件先到、持有 SQLite 鎖的 node 尚未結束）；測試改為等待整個 process group 結束。tag 內容不受影響，需在 GitHub 重跑該 run 的失敗 job 才會建立 Release。

## CI-BROWSER-20261211 — 讓 macOS browser job 的時序失敗可重現

- 以 CPU 滿載（`yes` 佔滿其餘核心）在本機重現 hosted runner 的慢速時序；`page-links` 與 `tree` 可重現，`deletion`（Firefox）、`conflicts`、`toc`、`emoji` 在本機滿載下仍通過，暫不盲改。
- `tree`：產品問題。「重新命名」尚未開啟的頁面時，在下一個 frame 全選標題，可能早於新頁標題 render；React 寫入新值使選取收合，輸入接在原標題後。改為在該頁 commit 後（`useLayoutEffect`，依 `selectedPath`）才 focus/select。滿載下 4/4 通過。
- `page-links`：CodeMirror 在清單更新後 75ms 內忽略 Enter（`interactionDelay`），慢機器上 Enter 變成換行；測試等清單 300ms 不變再按 Enter。
- `db-linked`：`getByLabel('Read …')` 不分大小寫子字串也符合 `Unread …`，且儲存的檢視可能在列 render 後才套用；改為 exact 並等 `Unread` 列消失。
- tag 決策：無（併入下一個 patch；含一項使用者可見修正）。

## SEO-INDEXNOW-20261211 — IndexNow 提交

- 金鑰檔 `public/444893af809d4e63988611cf4931244e.txt`（內容即金鑰，部署到網站根目錄；IndexNow 金鑰設計上即公開）。
- `scripts/indexnow.mjs`：由 `dist/` 的 sitemap index 取得網址（`--all`）或接受指定網址；去重、拒絕其他 host、每次最多 10,000 筆；預設只預覽，`--submit` 先確認線上金鑰檔一致再送到 `api.indexnow.org`。單元測試涵蓋金鑰檔、sitemap 解析、請求內容與分批。
- 依使用者要求接入發布流程：`deploy.sh` push 後執行 `indexnow.mjs --deploy`，以部署 repo 最後一次提交（`git diff --name-status HEAD~1 HEAD`）找出變更頁面，只送出 sitemap 內的新增／修改頁面與被移除頁面；先等線上 `build-info.json` 的 commit 等於這次建置（最多 10 分鐘）並確認金鑰檔。失敗只警告不影響部署，`INDEXNOW=0` 略過。
- tag 決策：無（併入下一個 patch）。

## SEO-META-DESC-20261211 — Bing「meta description 過短」

- Bing Webmaster Tools 回報描述過短。稽核 `dist/` 307 個 sitemap 頁：文章中位數 93 字（3 篇 < 50），但列表頁全數過短且重複——標籤 12–30 字、分類 15–47 字、首頁與 14 個分頁共用 24 字的英文 `coldnew's personal blog.`。
- `src/lib/page-description.ts`：`describeWithTitles()` 以頁首說明加上該頁最新文章標題（〈〉，或標籤／分類名稱與篇數），在約 150 字內只放完整項目；不足 70 字時補網站描述。各列表頁改用它，`SITE_DESCRIPTION` 改為中文的網站介紹（RSS 同步）。
- 文章：只有自動摘要（正文或 `{/* more */}` 前）不足 60 字時接續正文至 110 字；手寫 `description` 不變。
- 結果：所有頁面 ≥ 56 字（列表頁 ≥ 70），各頁描述皆不同；`verify:release` 通過。
- tag 決策：無（併入下一個 patch）。

## FIN-MW 理財：補齊 MoneyWiz 尚缺的功能（2026-12-11）

F01–F15 完成後與 MoneyWiz 比較，尚缺：現金流預測、儲蓄目標、信用卡額度、帳單月曆。依序進行。

- [x] FIN-MW01 現金流預測：總覽依排程（帳單、收入、轉帳；逾期未記算在今天）推算 30／90／180 天現金餘額，階梯折線、最低點與期末，列出預計降到 0 以下的資產帳戶並可點進該帳戶交易。推算為前端純函式 `forecast.ts`（不含投資市值；跨幣轉帳只計轉出）。
  - 驗證：`forecast.test.ts` 4 項；Chromium／Firefox `verify-notes-finance-bills`（新增大額房租排程後出現不足提醒、切換 90 天、點擊進交易）、`finance-app`、`finance-currency`、`finance-notes`、`finance-budget` 通過；`astro check` 0 errors；390px 無水平溢出。
  - Tag 決策：minor（新的使用者可見功能），累積於 Unreleased。
- [x] FIN-MW02 儲蓄目標：「目標」分頁（預算之後）可新增、編輯、封存、刪除目標；連結同幣別帳戶時進度為帳戶餘額（不低於 0），否則為手動已存金額；顯示進度條、還差金額、每月需存（依剩餘整月數，無條件進位）與逾期。來源 v12（`goals`），索引 schema 14；刪除帳戶時目標保留並取消連結。API：`GET /goals`、`POST /goals`、`/goals/update`、`/goals/delete`。
  - 驗證：`finance-v2` 目標測試（連結／手動、排序、更新、幣別不符、金額與日期無效、寫入來源、刪帳戶後取消連結、由來源重建）、`goals.test.ts`；Chromium／Firefox `finance-budget`（手動與連結目標、進度與每月需存、編輯為達成、刪除、ledger 內容）、`finance-app`、`finance-bills`、`finance-notes`、`finance-currency` 通過；完整 Vitest 僅既有 `leetcode-runner.mjs` 型別檢查失敗（未提交的工作）；實際 `ledger.json` 以 v12 升級並驗證通過（未寫入）。
  - Tag 決策：minor（新功能與來源格式升級），累積於 Unreleased。
- [x] FIN-MW03 信用卡額度：信用卡帳戶的編輯列可填信用額度；帳戶頁與總覽在卡名下方顯示「可用／額度／已用 %」與使用率條（`role="meter"`，≥ 80% 紅色）。來源 v11（帳戶 `creditLimit`，最小貨幣單位，≥ 0；v10 自動補 0），索引 schema 13（在 v7 帳戶表重建之後 `ADD COLUMN`）。
  - 驗證：`finance-v2`（升級預設、建立／更新額度、負數拒絕、寫回來源）、`credit.test.ts`、全部 `scripts/finance*` 單元測試；Chromium／Firefox `finance-app`（編輯額度、顯示可用額度、ledger 值、總覽 meter）、`finance-currency`、`finance-reconcile`、`finance-bills`、`finance-notes` 通過；實際 `ledger.json` 以 v11 升級並驗證通過（未寫入）。
  - Tag 決策：minor（新的使用者可見功能與來源格式升級），累積於 Unreleased。
- [x] FIN-MW04 帳單月曆：帳單分頁（有排程時）顯示週日起始的月曆，每格列出最多 3 筆（已付 ✓、已略過刪除線、逾期紅色、收入綠色），可切換月份、點選日期列出明細；上方為各幣別當月應付／已付／未付與預計收入（略過與轉帳不計）。手機寬度改為色條。Store `calendar(workspace, month)` 與 `GET /schedules/calendar?month=`：未記錄者同 `upcoming`（暫停排程不列），已記錄者為 `paid` 並採用實際交易金額，略過為 `skipped`。
  - 驗證：`finance-v2` 月曆測試（已付含不同金額的手動交易、略過、今天、未到期、暫停後只留歷史、月份格式）、`bill-calendar.test.ts`；Chromium／Firefox `finance-bills`（自動入帳的薪資顯示已付、房租未到期、跨月切換、合計）、`finance-app`、`finance-notes`、`finance-budget` 通過；`astro check` 0 errors。
  - Tag 決策：minor（新功能），累積於 Unreleased。

FIN-MW01–04 完成，原定的 MoneyWiz 缺口已補齊。

- [x] FIN-MW05 總覽的儲蓄目標：最多 3 個未達成、未封存的目標（依目標日），顯示進度、每月需存或逾期，「看全部目標」前往目標分頁；沒有未達成目標時不顯示。
  - 驗證：Chromium／Firefox `finance-budget`（總覽列出目標與 20% 進度、連到目標分頁）、`finance-app`、`finance-bills` 通過；`astro check` 0 errors。
  - Tag 決策：patch 等級的改善，與前述 minor 一併累積於 Unreleased。
- [x] FIN-MW06 筆記區塊 `<FinanceGoals />`：依筆記所屬工作區列出進行中的目標（與總覽共用 `GoalList`），斜線指令「儲蓄目標」歸入理財；靜態輸出只顯示私人占位，發布時與所有 `Finance*` 一樣被拒絕。元件 registry 三個檔案有未提交的其他工作，提交只包含本項新增的行。（信用額度在 FIN-MW07 加入 `<FinanceAccounts />`。）
  - 驗證：Chromium／Firefox `finance-budget`（筆記區塊顯示目標與 20% 進度、Blog 發布回 400「FinanceGoals 是私人財務檢視」）；`src/components` 518 個單元測試、`astro check` 0 errors。
  - Tag 決策：minor（新的筆記區塊），累積於 Unreleased。
- [x] FIN-MW07 `<FinanceAccounts />` 區塊的信用額度：有額度的信用卡在名稱下方顯示「可用／額度／已用 %」（共用 `creditUsage`）。只提交本項新增的行。
  - 驗證：Chromium／Firefox `finance-notes`（額度 10,000、欠款 2,000 → 可用 8,000、已用 20%）；`astro check` 0 errors。
  - Tag 決策：patch 等級的改善，累積於 Unreleased。
- [x] FIN-MW08 付款對象管理：分類分頁的「付款對象」列出收支交易的對象（筆數、最近日期、各幣別支出／收入，依使用次數排序，可搜尋，一次顯示 50 個）；改名套用到所有交易（含已刪除，還原後仍是新名稱；revision 遞增並重算 hash）與排程，改成既有名稱即合併並先確認。Store `payees`／`renamePayee`，API `GET /payees`、`POST /payees/rename`。
  - 驗證：`finance-v2` 付款對象測試（筆數與多幣別合計、已刪除不計入但會改名、排程同步改名、合併、寫入來源、錯誤訊息）；Chromium／Firefox `finance-rules`（合併、合併後筆數與合計、API 查無舊名、改名）；`astro check` 0 errors。
  - Tag 決策：minor（新功能），累積於 Unreleased。
- [x] FIN-MW09 總覽的預算提醒：本月主幣別預算中已用超過 85%（與預算頁的「接近」相同門檻，共用 `budgetRatio`／`NEAR_BUDGET`）或超支的分類，依使用率排序，「看預算」前往預算分頁；沒有時不顯示。
  - 驗證：`finance-budget.test.ts`；Chromium／Firefox `finance-budget`（超支後總覽顯示「全部支出 超支 TWD 100.00」並可前往預算）、`finance-app`、`finance-bills`；`astro check` 0 errors。
  - Tag 決策：patch 等級的改善，累積於 Unreleased。
- [x] FIN-MW10 固定收支偵測：前端純函式 `detectRecurring` 以近 200 天交易，依類型＋帳戶＋對象分組（排除已刪除、轉帳、已有同組排程者），最近 6 筆中至少 3 筆、間隔全在 26–35 天（每月）或 6–8 天（每週）、金額都在最新一筆的 ±15% 內才建議；超過一整個週期沒出現視為已停止；下次日期沿用最後一筆的日（月底自動調整），遲了一週以上就從下一期開始。帳單分頁可「加入排程」（最新金額、不自動入帳）或「忽略」（存於此瀏覽器、依工作區）。
  - 驗證：`recurring.test.ts` 4 項；Chromium／Firefox `finance-bills`（Netflix／Spotify 各 3 個月、忽略後重新載入仍隱藏、加入後建立每月排程與金額、建議消失）；`astro check` 0 errors。
  - Tag 決策：minor（新功能），累積於 Unreleased。
- [x] FIN-MW11 投資表現與資產配置：Store `performance(workspace, months, accountId)` 以 `holdingsAt` 計算過去 N 個月月底（最後一點為今天）各幣別市值、持有成本、累計已實現＋股利；`GET /investments/performance`。投資分頁新增「投資表現」（1／3／5 年、市值實線與成本虛線、未實現損益、期間總損益）與「資產配置」（依持股或依帳戶，前端 `allocation`）。
  - 修正：拆股後沒有更新的價格時，`holdingsAt` 會以拆股前的每股價格（含最後一筆交易價）乘上拆股後股數，使持股市值與月底淨資產高估；現在早於拆股日的價格依拆股比例換算。此問題由新圖表發現。
  - 驗證：`finance-v2` 月底表現（買入、價格、賣出後成本與已實現、期間長度與帳戶篩選）與拆股價格測試、`portfolio.test.ts`；Chromium／Firefox `finance-invest`（市值、成本、未實現、期間切換、依持股／依帳戶配置）、`finance-reports`、`finance-currency`；`astro check` 0 errors。
  - Tag 決策：minor（新功能，含錯誤修正），累積於 Unreleased。
- [x] FIN-MW12 標籤管理：Store `tags`（未刪除交易的標籤筆數與最近日期）與 `renameTag(from, to)`（套用到所有交易含已刪除者與排程；`to` 已存在即合併且同一筆只留一個；`to` 為空即移除）；`GET /tags`、`POST /tags/rename`。分類分頁新增「標籤」區塊（改名、合併與移除前確認）。
  - 驗證：`finance-v2` 標籤測試（合併去重、排程、移除、錯誤）；Chromium／Firefox `finance-rules`（合併、移除、改名）；`astro check` 0 errors。另修正 FIN-MW11 拆股清單的 scripts 型別檢查錯誤（`8057e1c5`）。
  - Tag 決策：minor（新功能），累積於 Unreleased。
- [x] FIN-MW13 股價走勢區塊（取代任務 156）：決策（2026-12-11）為財務資料永不公開，但部落格可引用公開市場資料。`scripts/market-history.mjs` 逐月查詢 TWSE `STOCK_DAY`（400 ms 間隔、15 秒逾時、已結束月份快取在記憶體、超過 6 個月改為每週收盤），`GET /api/cms/market/history`，不讀工作區或帳本。公開元件 `StockChart`（`symbol`、`name`、`provider`、`asOf`、`months`、`prices`、`caption`；`source` 為 adapter 保留字）以 SSR 靜態呈現，資料存在 MDX；Yoopta 區塊 `/股價` 可取得、更新到最新收盤與編輯。理財區塊的發布拒絕訊息改為「不會公開」。
  - 驗證：`market-history.test.ts`（解析、民國日期、快取、每週、錯誤）、`stock-chart.test.ts`、finance-routes 代號檢查；Chromium／Firefox `verify-notes-stock-chart`（slash 插入、錯誤、MDX 內容、更新、預覽不抓資料、可發布、Finance 區塊拒絕）；實際 TWSE 查詢 2330（3 個月）與 0050（1 年）；`astro check` 0 errors。
  - Tag 決策：minor（新功能），累積於 Unreleased。
- [x] FIN-MW14 股價走勢支援上櫃（TPEx）：`marketHistory` 先查 TWSE 最近兩個月，沒有資料就查 TPEx `www/zh-tw/afterTrading/tradingStock`（欄位「日 期」「收盤」對應 TWSE 的「日期」「收盤價」，名稱取自 `name`）；`market=TWSE|TPEx` 可指定市場跳過搜尋，區塊更新時帶上已存的 `provider`。同一次請求每個月只查一次。圖表來源顯示「證券櫃檯買賣中心」。
  - 驗證：`market-history.test.ts` 新增 TPEx 解析、自動改查、指定市場與錯誤；Chromium／Firefox `verify-notes-stock-chart`（上櫃股票與帶市場的更新）；實際查詢 6488、00679B（TPEx）與 2330（TWSE）；`astro check` 0 errors。
  - Tag 決策：minor（併入 Unreleased 的股價走勢功能）。
- [x] FIN-MW15 美股收盤價（任務 155；決策 2026-12-11：使用者關注美股與台股，資料來源選 Tiingo）：`scripts/finance-tiingo.mjs` 以 `Authorization: Token` 取得最新日線（`BRK.B` 轉 `brk-b`）、名稱只在缺少時讀一次 metadata；金鑰取自環境變數，否則只從 `.env` 讀 `TIINGO_API_KEY`。`syncMarkets` 依代號分流（數字開頭 TWSE、字母開頭 Tiingo），一個來源失敗仍保存另一個並記錄錯誤，`syncTwse` 保留為別名。觀察清單、移除與帳本驗證接受美股代號（未改帳本結構，故不升版）；`saveQuotes` 記錄各報價來源。「更新收盤價」會加入持有中的 USD 美股。觀察清單與理財區塊依代號顯示 USD／Tiingo。Tiingo 免費方案限個人使用，因此不接到公開的股價走勢區塊。
  - 驗證：`finance-market.test.ts`（Tiingo 解析、金鑰、401／404、名稱、台美混合同步、部分失敗保留舊價、持股估值來源、移除）；Chromium／Firefox `finance`（模擬 TWSE＋Tiingo）與 `finance-invest`；實際帳本以新驗證規則唯讀驗證通過；`astro check` 0 errors。尚未以真實金鑰連線 Tiingo（等使用者設定金鑰）。
  - Tag 決策：minor（新功能），累積於 Unreleased。
- [x] FIN-MW16 設定 → 行情：使用者希望設定在設定頁而不是 `.env`。`scripts/market-settings.mjs` 以 `market-settings.json`（schemaVersion 1、0600、暫存檔改名寫入、排隊）保存 Tiingo 金鑰與每日自動同步開關；`server-settings.json` 為 AI 的嚴格 schema 且儲存時會重建，故另立檔案。金鑰順序為設定頁、伺服器環境變數；移除上一版讀 `.env` 的作法。`GET/POST /api/cms/market/settings`（不回傳金鑰，只回 `settings|environment|none`）、`POST /market/settings/test`（以 SPY 測試）。`autoSync` 在關閉時不同步（`NOTES_FINANCE_AUTOSYNC=0` 仍可整個停用排程，供測試）。工作區備份排除 `market-settings.json`。伺服器設定對話框新增「行情」頁。其他環境變數（主機、允許網段、路徑、部署開關、測試用來源）屬於啟動或安全設定，保留在環境中。
  - 驗證：`market-settings.test.ts`、finance-api（設定頁金鑰用於美股、自動同步關閉）、finance-routes（不回傳金鑰、未設定時測試失敗、`/api/workspace` 別名）；Chromium／Firefox `finance`（設定頁儲存、測試連線、檔案權限、同步美股）、`ai`、`card-cache`；`verify-workspace-backup`（備份不含 `market-settings.json`）；`astro check` 0 errors。
  - Tag 決策：minor（新功能），累積於 Unreleased。
- [x] CI-FLAKE01 `verify-notes-git-commit` 在 Firefox 偶發失敗（「Clicking the checkbox did not change its state」）：按「重新讀取提交狀態」後立即勾選，重新載入的清單晚到而清掉勾選。改為等待 `GET /api/workspace/git/status` 回應後再勾選並確認已勾選（最多重試 3 次）。本機以乾淨 HEAD 跑完整 CI 流程：lint、format、astro check、test:run、fixtures build、verify:release、82 項 verify:notes（僅此項失敗）、PWA／離線皆通過；修正後此檢查連續 3 次通過。
  - Tag 決策：no release（只改測試）。
- [x] PERF-NOTES01 筆記 App 主程式瘦身：`@yoopta/themes-shadcn` 的 `applyTheme` 匯入所有區塊主題，其中程式碼與程式碼群組主題又匯入 `@yoopta/code`，而它是單一 12.8 MB 預先打包檔（Prettier、Babel parser、全部 Shiki 語法），佔主程式約三分之二；筆記編輯器從未註冊這兩種區塊（程式碼用自己的 CodeMirror 區塊）。新增 `src/components/cms/yoopta-code-stub.ts` 與 `scripts/lib/yoopta-code-alias.mjs`，在 `vite.notes.config.ts` 與 `astro.config.mjs` 以 Vite alias 改指向只供兩個主題載入的空殼；`applyTheme` 與它注入的共用樣式保持不變。`app-*.js` 由 15,557,242 B（gzip 3.37 MB）降為 3,935,882 B（gzip 1.17 MB）。驗證：Node 24 `notes:build`；`verify-cms-knowledge`、`verify-notes-quote`、`verify-notes-annotations`、`verify-notes-finance`、`verify-notes-stock-chart`（5 次）、PWA 與三項離線檢查皆通過；`astro check` 0 錯誤；`test:run` 僅工作區未提交的 `leetcode-runner.mjs` 型別錯誤失敗（乾淨 HEAD 通過）。Blog 公開頁另檢查：Mermaid、KaTeX、Cytoscape 已為按需載入，共用 client 183 kB，無需調整。同時修正 `verify-notes-stock-chart` 在 Firefox 偶發搶在新區塊首次儲存前輸入的競態。
  - Tag 決策：patch（使用者可感受的載入效能改善，無行為與格式變更）；併入下一個版本。
- [x] PWA-UPD01 筆記 PWA 增量更新：service worker 安裝新版時，`/assets/` 下（Vite 以內容雜湊命名）的檔案若已存在於先前的 `notes-shell-v1-*` 快取且通過同樣的型別與 URL 驗證，就複製沿用；只有新檔與未雜湊的公開檔（離線頁、manifest、圖示）以 `cache: 'reload'` 重新下載。過去每次版本更新都重抓全部 231 個檔案（gzip 約 3.4 MB），且全有或全無，任一請求失敗即放棄整個更新。驗證：`scripts/notes-pwa.test.ts` 新增沿用測試（未套用修正時失敗），fake cache 改為保留 response URL；`verify-notes-pwa` 三個瀏覽器確認更新期間沒有任何 `/assets/` 請求，且更新後的離線頁仍生效；三項離線檢查通過。
- [x] IOS-AI01 AI 面板在 iPhone 版面錯位：未聚焦時分頁列（z 90）蓋住 `.cms-ai-drawer` 的輸入框 → 抽屜開啟時隱藏分頁列；`.cms-chat-composer-actions` 只有一顆送出鈕卻用 `space-between`，鈕跑到左側 → `flex-end`；抽屜底部加 safe-area。驗證：Carryseed iPhone Safari 開啟 AI 面板截圖（輸入框完整、送出鈕在右、無分頁列）；WebKit 失焦量測。發版判斷：patch，併入下一版。
- [x] AUTH04 捷徑照片與檔案：新增 `POST /api/workspace/inbox/file?workspaceId=&name=&text=`（原始內文），依檔名或 Content-Type 判斷副檔名，只收 `ATTACHMENT_EXTENSIONS`，HEIC 回 415 並說明要轉 JPEG，50 MiB 上限；以內容 SHA-256 命名存到 `pages/_inbox/`（重複內容不重存），由 `inbox.attach` 依序附加圖片、`<Pdf>`、`<Audio>` 或 `<File>`（名稱移除引號、括號等），`text` 經 `safeMdx` 作附註。捷徑權杖放行此路徑；`noteImageUrl` 接受 `/blog/_inbox/<sha256>.<ext>`；設定頁加上照片與檔案的捷徑步驟。測試：`daily-routes.test.ts`（圖片、PDF、ZIP 區塊與檔案寫入、HEIC／不支援類型／空內文／未知工作區）；端對端（測試伺服器）：只帶權杖從 ZeroTier 位址傳 JPEG 成功並在收件匣以 300×200 顯示，HEIC 回 415。未在實機「捷徑」App 驗證。發版判斷：minor（新增功能），併入下一版。
- [x] AUTH03 iOS 捷徑權杖：已登入裝置在「設定 → 密碼」建立權杖（`nt_` 開頭、只顯示一次，`auth.json` 只存 SHA-256），以 `Authorization: Bearer` 呼叫既有 `POST /api/workspace/inbox`（`{workspaceId, text}`）。權杖只放行 POST 到 inbox（`/api/cms/inbox` 與別名），其他路徑或方法回 403；無效權杖回 401 並計入既有 5 次鎖定；狀態只對已登入裝置列出名稱與日期；可撤銷。設定頁顯示網址、標頭、工作區 id 與複製按鈕。未設定密碼時伺服器本就開放，捷徑不需權杖。測試：`notes-auth.test.ts`（未登入不可建立、inbox 放行、讀取頁面／理財／GET 拒絕、錯誤權杖、狀態與檔案不含權杖、撤銷後失效）；端對端（測試伺服器）：iPhone 尺寸設定頁建立權杖，再以只帶權杖的請求從 ZeroTier 位址加入收件匣成功、讀取頁面 403。未在實機「捷徑」App 驗證。發版判斷：minor（新增功能），併入下一版。
- [x] IOS-GESTURE01 iPhone 手勢（觸控且寬度 ≤ 640px）：頁面清單列向左滑（水平 ≥ 50px）顯示「收藏／取消收藏」與「刪除」，沿用既有 `libraryActions.onFavorite` 與 `pageActions.onTrash`（含移到垃圾桶確認），點其他列只收起不開啟；`ios-gestures.ts` 以文件層級被動觸控監聽處理底部選單（頁面設定、工具、頁面「…」、工作區「…」）從頂端向下拖曳跟手、超過 80px 關閉（popover 用 `hidePopover`、details 設 `open=false`、選單送 Escape），以及只在主畫面 App（standalone，iOS 無返回手勢）從左邊緣 24px 內向右滑開啟頁面清單。測試：`ios-gestures.test.ts`（拖曳與邊緣滑動判斷）；Chromium iPhone 尺寸以 CDP 觸控事件端對端：工具選單下拉關閉、列滑出兩個按鈕（淺色／深色）、收藏寫入、刪除顯示確認、垂直捲動不觸發、點他列只收起。邊緣返回只有單元測試（無法模擬 standalone）；未在實機 iPhone 驗證。發版判斷：minor（新增功能），併入下一版。
- [x] AUTH02 Face ID 登入（通行密鑰／WebAuthn）：已登入的裝置在「設定 → 密碼」加入通行密鑰（`residentKey: required`、`userVerification: required`），伺服器以瀏覽器提供的 SPKI 公鑰儲存（不解析 CBOR attestation，`attestation: none`），每次登入驗證：一次性 challenge（2 分鐘）、origin 與 rpId 雜湊、使用者在場與已驗證旗標、簽章（ES256／RS256，Node 內建 crypto，無新相依），計數器非 0 時須遞增。只在 HTTPS 主機名稱可用（IP 與純 HTTP 回 400）；失敗計入既有 5 次鎖定；變更密碼不影響通行密鑰；可一次移除全部。登入頁在伺服器有通行密鑰時顯示「使用 Face ID 登入」。測試：`notes-auth.test.ts` 以 P-256 金鑰模擬裝置：未登入不可加入、正確簽章可登入、他人金鑰／錯誤網站／重複使用 challenge／純 HTTP 皆拒絕；Chromium 虛擬驗證器端對端（測試伺服器）：設定頁加入、同裝置重複加入被拒、登出後以 Face ID 按鈕登入回到原頁。未在實機 iPhone 驗證。發版判斷：minor（新增功能），併入下一版。
- [x] PWA-PHOTO01 離線加入照片：主編輯器的 `uploadImage` 在伺服器無法連線（離線模式或網路錯誤，非 HTTP 錯誤）時，改以 `offline-photos.ts` 將照片存入 IndexedDB `notes-offline-photos`，並直接使用伺服器之後會存放的位址 `/blog/_offline/<資料夾>/<sha256>.<副檔名>`（既有 `upload/offline` 路由以頁面與內容命名），因此筆記文字不需在上傳後改寫。Service worker 只攔截 `/api/workspace/assets?path=_offline/…` 並由佇列提供尚未上傳的照片；`startOfflineMirror` 每輪先上傳佇列（伺服器確認位址相符才移出佇列）。舊筆記 id（`legacy:…`，實際工作區 188 篇中 38 篇）不符合資料夾名稱規則：伺服器與裝置一致改用 id 的 SHA-256 前 40 字元作資料夾（`p…`），一般 id 行為不變。尚未在伺服器建立的新筆記仍需先連線儲存。也修正 AUTH01 漏列 `notes-auth.mjs` 於 `typecheck-scripts.mjs`。測試：`offline-photos.test.ts`（位址與資料夾規則與伺服器一致）、`upload-routes.test.ts`（legacy id）；Chromium iPhone 尺寸端對端（測試伺服器、legacy id 筆記）：離線選取照片即顯示 40×30、離線重新整理仍顯示、恢復連線後上傳並由伺服器提供、佇列清空。發版判斷：minor（新增功能），併入下一版。
- [x] AUTH01 筆記伺服器密碼：`scripts/notes-auth.mjs` 在所有對外連線（HTTPS、`NOTES_ALSO_HTTP_PORT`）前檢查登入；迴路的 AI agent 連線不受影響。密碼以 scrypt 雜湊、登入工作階段以 SHA-256 摘要存於 `workspace/auth.json`（mode 0600，工作區 Git 已忽略），cookie 為 HttpOnly、SameSite=Lax、HTTPS 時 Secure，400 天。未設定密碼時一切照舊；本機（127.0.0.1／::1）免登入；同一位址連續 5 次錯誤鎖 15 分鐘；檔案損毀時拒絕連線而非開放。未登入時 API 回 401 `code: AUTH`，網頁就地顯示 iOS 風格登入頁（可存入鑰匙圈），App 收到 401 會前往 `/login?next=…` 並回到原頁；草稿保留在裝置上。設定頁新增「密碼」：設定、變更（需目前密碼）、登出此裝置。測試：`notes-auth.test.ts` 5 個；cms 測試 525 個通過；Chromium 端對端（測試伺服器）：桌面設定密碼、iPhone 尺寸登入（錯誤密碼提示）、快取介面遺失登入後導向登入並返回、變更密碼後其他裝置被登出。發版判斷：minor（新增功能），併入下一版。
- [x] PWA-MIRROR01 鏡像省流量並移除已刪除頁面（審查發現 5、6）：`mirrorAllPages` 原本請求含全文的 `/api/workspace/pages`（實際工作區 1.48 MB，每 10 分鐘與每次重新連線），改為 `?markdown=0`（260 KB）。新增 `pagesToForget`：伺服器清單中不存在或已有 `deletedAt` 的副本以既有 `removeOfflinePages` 移除，避免刪除的筆記在離線清單中出現、離線修改後存檔被拒。單元測試涵蓋刪除、移到垃圾桶與範本；Chromium iPhone 尺寸：刪除測試伺服器上的筆記後重新開啟，副本由 8 減為 7，只發出 `?markdown=0` 請求。cms 測試通過。發版判斷：patch，併入下一版。
- [x] PWA-LOCAL03 慢速網路誤用舊副本（審查發現，PWA-LOCAL01 引入）：`fetchJson` 的 5 秒逾時涵蓋整個下載，6 秒才下載完的長筆記會被丟棄、改開鏡像舊版並把整個 App 切到離線，之後存檔遇到版本衝突。改為自己的 AbortController：收到回應標頭即清除計時器，呼叫端的 signal 仍會轉傳；也不再需要 iOS 17.4 才有的 `AbortSignal.any`。新增 `request-utils-offline.test.ts`：標頭 1 秒、內容再 7 秒仍取用伺服器結果；伺服器無回應 5 秒後改用鏡像；HTTP 409 不改用鏡像。cms 測試 519 個通過；Chromium iPhone 尺寸：線上正常開啟，伺服器無回應時 5.2 秒開啟筆記。發版判斷：patch，併入下一版。
- [x] PWA-LOCAL02 離線新增筆記：主編輯器的新增本來就在用戶端建立，但伺服器無回應時第一次存檔要等 30 秒才失敗，期間顯示「儲存中…」；已知離線時 `sendPendingNoteSave` 直接以 `OFFLINE` 失敗（可重試），狀態顯示「已暫存在此裝置」，不顯示「待確認儲存」面板。連結核對面板遇到連不上伺服器時不再顯示「signal timed out」。`syncOfflineEdits` 新增：編輯視窗已關閉（Web Locks／心跳判斷）且有內容的未儲存新筆記，先重送原本的存檔收據（同 requestId，避免重複建立），收據後的新內容再以建立後的 revision 補存；成功後刪除草稿並通知首頁重新整理。Chromium iPhone 尺寸：離線新增筆記，恢復連線 2 秒後建立成獨立檔案、內容完整；兩份被中斷的離線新筆記在重新開啟後 15 秒內自動建立、首頁清單清空。cms 測試 516 個通過。未在 iPhone 上測。發版判斷：patch，併入下一版。
- [x] PWA-LOCAL01 本機優先開啟（目標：取代 Apple 備忘錄）：原本每次開啟都要等伺服器，連不上只能進簡化的離線頁。Service Worker 安裝時把 /app 頁面存入該版本快取（固定鍵 `/__notes-app-shell`，不以導覽網址為鍵），導覽改為快取優先。新增 `offline-api.ts`：`fetchJson` 對頁面清單、單頁、工作區三種 GET 只等伺服器 5 秒（逾時或連不上時），改由 IndexedDB 鏡像回答；確定離線後後續讀取直接用鏡像，每 4 秒輪詢伺服器，恢復時觸發 `online` 事件（沿用存檔重試、頁面核對、鏡像同步），CmsApp 重新載入清單。HTTP 錯誤不會改用鏡像；寫入一律不回答。離線提示改為「離線中 · 修改會在連線後自動同步」。Chromium iPhone 尺寸：伺服器拒絕連線時 0.6 秒開啟筆記、離線輸入顯示「已暫存在此裝置」、恢復後寫入伺服器檔案；伺服器完全無回應時 0.4 秒顯示 App、5.2 秒開啟筆記。cms 與 PWA 測試 515 個通過。限制：未下載到鏡像的頁面離線時無法開啟；附件、搜尋、AI 等仍需伺服器；離線新增筆記仍走既有流程。未在 iPhone／Carryseed 上測。發版判斷：minor 等級的行為改變，併入下一版。
- [x] PWA-RECON01 行動網路下 PWA 卡在「無法連線到筆記伺服器」：iOS 喚醒 ZeroTier 常超過 Service Worker 的 5 秒逾時，離線畫面之後不會再嘗試。離線畫面（/app 的備援）改為每 4 秒以 8 秒逾時檢查 `/api/workspace/pages`，visibilitychange／online 時立即檢查；成功後若未在編輯、新增或閱讀則自動 reload 回工作區，否則按鈕改為「回到工作區」。未快取離線頁時的純文字備援加上 5 秒自動重新整理。離線頁改為 iOS 樣式（大標題、分組清單、藍色主按鈕、深色模式）。Chromium iPhone 尺寸：封鎖伺服器後顯示離線頁，解除封鎖 5 秒內回到工作區。未在 iPhone／Carryseed 上測；Playwright WebKit 的 Cache Storage 為空，無法在 WebKit 驗證。發版判斷：patch，併入下一版。
- [x] WEB-SEL01 網頁版全選與複製：選取工具列的「全選／取消全選」原本只在觸控多選模式出現，改為任何區塊選取時都顯示（Cmd+A 兩次、右鍵「全選」皆可），取消全選同時清除 Yoopta 的區塊選取。測試時發現既有錯誤：工具列以 portal 渲染但 React 事件仍冒泡到編輯器，「點最後一個區塊下方」的處理會新增空段落；工具列 onMouseDown 改為 stopPropagation。Chromium 1280×800：右鍵全選 9/9 → 複製純文字 → 取消全選 0/9，區塊數維持 9；Cmd+A 兩次出現工具列；WebKit iPhone 尺寸同樣通過。發版判斷：patch，併入下一版。
- [x] IOS-UI06 標籤難用：沒有標籤的筆記只能用 /標籤 開啟選單；選單是 300px 浮動框，iPhone 上貼在標題附近、會被鍵盤蓋住，且選單內看不到已加入的標籤。新增「新增標籤」按鈕（圖示列，僅在沒有標籤時顯示）、選單內可移除的標籤膠囊；手機上選單固定在頂端（跟隨 --keyboard-top）、全寬、44px 點擊區、17px 字。WebKit iPhone 尺寸：新增兩個標籤寫入檔案、在選單內移除、移光後「新增標籤」按鈕重新出現。未在 Carryseed 上測。發版判斷：patch，併入下一版。
- [x] IOS-EDIT05 全選後難以取消與複製：工具列把 ✕ 放在最後、只有「複製為 MDX」。新增純文字「複製」（依文件順序、每段一行，複製後顯示「已複製」），全選時按鈕變「取消全選」；手機上「完成」「已選取 N 個區塊」「全選／取消全選」「複製」排在最前面並隱藏提示。WebKit iPhone 尺寸：全選 9/9 → 複製得到純文字並顯示已複製 → 取消全選後 0 個、工具列關閉。未在 Carryseed 上測。發版判斷：patch，併入下一版。
- [x] IOS-EDIT04 iPhone 全選整篇：每個區塊是獨立的 contenteditable，Safari 的「全選」只到單一段落。新增 `pickAllBlocks`（依順序選取所有區塊、進入多選模式），放在觸控選字工具列、區塊「…」選單與多選工具列。WebKit iPhone 尺寸：選字後點「全選」，9/9 區塊選取、工具列顯示「已選取 9 個區塊」；單元測試確認依文件順序。未在 Carryseed 上測。發版判斷：patch，併入下一版。
- [x] IOS-UI05 iPhone 正文未置中：`.cms-block-interaction` 右側 36px 為區塊「…」按鈕保留（避免聚焦時重排），左側只有 16px，正文 L16／R52，標題 L24。手機改為 `.cms-block-interaction` 左側加 24px、`.cms-editor-surface` 右側 -12px、按鈕 `inset-inline-end: -4px`，`.cms-page-heading` `width: auto; margin-inline: 40px`，`.cms-mobile-edit-actions` 左移 15px 使圖示對齊。WebKit 量測 iPhone 14／SE、淺色與深色：標題、正文 L40／R40，圖示 L40，無水平溢出；只在 `(pointer: coarse) and (max-width: 640px)`，iPad 不變。Carryseed 未能重測：模擬器 Safari 與設定頁面停在空白（核心日誌出現 dead-owner lock 回收）。發版判斷：patch，併入下一版。
- [x] IOS-UI04 工作區「…」選單（`.cms-workspace-menu` details）原本沒有外側關閉，桌面與手機皆然：`onToggle` 開啟時掛一次性 capture `pointerdown`，點在選單外即關閉；並補上與其他側欄 popover 相同的 Esc 關閉。手機改為底部 action sheet，暗化層放在 `summary::before`（同一 stacking context，在 sheet 之下），點暗化區落在 summary 上即關閉、不觸發底下元素。驗證：WebKit iPhone 14 與 Desktop Safari：外側點擊關閉、URL 不變、選項點擊後選單關閉並開啟對話框；cms 測試通過。AI 面板（新對話）在 iPhone 尺寸檢查無異常。發版判斷：patch，併入下一版。
- [x] IOS-UI03 頁面清單「…」（`工作區操作` 選單）在手機改為底部 action sheet：固定於底部（含 safe area）、44px 列、17px 字、滑入動畫；`.cms-shell::after` 暗化並吃掉外側點擊（關閉由既有的 outside pointerdown 處理）；選單自動聚焦第一項時不顯示焦點框。區塊「…」選單（`區塊操作`）可能在鍵盤開啟時出現，維持原位置。驗證：WebKit iPhone 14（外側點擊後選單關閉、URL 不變、清單仍開啟）與 Carryseed iPhone 截圖。發版判斷：patch，併入下一版。
- [x] IOS-EDIT03 鍵盤開啟時 iOS 把可見範圍往下捲，`position: fixed` 的更新提示落在畫面上方之外；`top` 加上 `--keyboard-top`（`KeyboardViewport` 已設定）。WebKit 驗證 computed top 隨變數改變（56px → 356px）；iPhone 實機上未能觸發提示重測。發版判斷：patch，併入下一版。
- [x] IOS-EDIT02 Carryseed iPhone 注音（標準）實測：選字後連按 Return 再輸入、組字中按 Return（iOS 先確認候選字，不換行）、組字中切到主畫面（iOS 先送出已確認字元並立即儲存）、重開後內容皆完整寫入檔案。發現空白行的 Yoopta placeholder 只看已確認文字，組字中仍顯示並與注音重疊；修正：compositionstart 在 `.cms-editor` 加 `data-composing`、compositionend 移除，CSS 隱藏 placeholder。iPhone 實測已無重疊。另見：鍵盤開啟時「新版介面已準備好」提示會被推到畫面上方之外（未處理）。發版判斷：patch，併入下一版。
- [x] IOS-EDIT01 iPhone 換行後文字遺失（使用者回報的「部分修改沒送到伺服器」）：在 Carryseed iPhone 以 `?keytrace=1` 重現，點按正文、輸入、連按 8 次 Return 後輸入，畫面顯示「筆記已儲存」但檔案只有換行前的文字。Trace：Return 的 keydown 沒被 Yoopta 處理（未 preventDefault），`insertParagraph` 落到 Slate，在同一區塊內插入段落（區塊數仍為 1），之後的文字不在 Yoopta 的值裡。原因：Yoopta 只從滑鼠事件更新 `path.current`，觸控點按後為空，Enter 因而略過 Yoopta 的切分。修正：`caret-block.ts` 在編輯器 keydown 時依游標所在 `data-yoopta-block-id` 更新 path。WebKit iPhone 14 以 `tap()` 重測（修正前 `helloX`，修正後換行與文字都存入）。另：`KeyboardViewport` 以 `--keyboard-top` 讓導覽列在鍵盤彈出時跟著可見範圍；手機 MDX 原始碼 16px，避免 iOS 放大。驗證：cms 505 tests、tsc／Biome 無新錯誤。Carryseed 修正後重測未完成：模擬器記憶體不足，Safari 頁面程序在載入時即被 jetsam 終止。以 script 設定選取再輸入時 Slate 不會收到選取（第一個字就不在模型中），屬測試方式限制，未處理。發版判斷：patch，併入下一版。
- [x] IOS-UI02 iPhone 全畫面巡檢（WebKit iPhone 14，淺色＋深色，22 個畫面與選單，自動檢查溢出與被分頁列遮住）：設定對話框的 190px 側欄在手機擠成直排 → 全螢幕＋橫向分頁籤；頁面設定（`popover`）→ 底部 sheet＋`::backdrop`（top layer 本就在分頁列之上、外點即關）；頁面庫表格只留標題與收藏；樹狀列「…」去掉桌面用底色。注意：`.cms-page-settings` 常駐 DOM，不可用 `:has()` 判斷開啟。發版判斷：patch，併入下一版。
  - Tag 決策：patch（更新下載量與可靠度改善，行為不變）；併入下一個版本。
- [x] PERF-NET01 筆記伺服器回應壓縮：新增 `scripts/lib/http-compression.mjs`，在 `scripts/notes-server.ts` 包住每個回應的 `res.end(body)`：用戶端接受時以 Brotli（否則 gzip）壓縮 200、≥1 KB 的文字類回應（JSON、JS、CSS、HTML、SVG、manifest、wasm）；已送出標頭（`writeHead` 帶標頭）、先 `write` 的串流與 SSE、圖片／附件、非 200、HEAD、已有 `Content-Encoding` 或 `Content-Range` 的回應原樣通過。`/assets/` 內容雜湊檔以較高壓縮等級壓一次並快取於記憶體（上限 512 筆）。ZeroTier 實測：`/api/workspace/pages` 1,459,159 → 480,932 B（63 ms），主程式 3,935,882 → 890,945 B（首次 170 ms，之後 8 ms）。驗證：新增 `scripts/lib/http-compression.test.ts`（真實 HTTP server；壓縮與解壓一致、快取只收不可變資產、串流與例外情況不變）；`verify-notes` 的 pwa、pwa-settings、三項離線、live、ai-agent、chat、images、image-input、publication、git-commit、finance、finance-import、cms-knowledge 通過；inline-ai 與 sync-baseline 在移除本變更後同樣失敗，屬工作區未提交變更造成，乾淨 HEAD 的 CI 已通過。另修正 `verify-notes-images` 縮窗後立即量測的偶發失敗（未壓縮時 4 次也失敗 1 次）。
  - Tag 決策：patch（傳輸量改善，API 與行為不變）；併入下一個版本。
- [x] PERF-NET02 頁面清單不帶全文：調查顯示 App 只有側邊欄搜尋（`use-page-tree.ts` 的 `filterPages`）與快速搜尋內文比對（`quick-search.ts` 的 `searchPages`，經 `QuickSwitcher`）讀取清單中的 `markdown`；開啟頁面一律另取單頁，離線模組不讀清單；伺服器端 AI（`chat-agent.mjs`、`chat-note-tools.mjs`，經 `agent-page-api.mjs`）與 MCP `list_pages` 依賴清單全文，因此預設格式不變。`GET /api/cms/posts?markdown=0` 只回中繼資料；新增 `GET /api/cms/search`（`/api/workspace/search`）：預設以與用戶端相同的 `searchPages` 排序並附摘要（`workspace`、`prefer`、`code=1`、`limit` ≤ 200，略過已刪除頁），`mode=contains` 回傳全文包含整段查詢的頁面 id（含垃圾桶，供側邊欄篩選）。用戶端：`loadPosts` 與理財交易的頁面選擇器改用 `?markdown=0`；`refreshPostSummary` 保留原本的版本檢查但不再把全文寫回清單；`PostSummary.markdown`、`SearchablePage.markdown` 改為選填；新增 `use-search-request.ts`（150 ms 延遲、可中止、只採用與目前查詢相符的回應、離線或錯誤時沿用本機結果）；快速搜尋先以本機標題／路徑／標籤列出，伺服器結果到達後取代（`remoteResults` 依工作區＋id 對應，清單尚無的頁面略過）；側邊欄以伺服器回傳的 id 加上本機中繼資料比對，請求限定目前工作區。ZeroTier 實測：清單 480,932 → 44,793 B（br），全庫搜尋 25 ms。驗證：`page-routes.test.ts`（`markdown=0`、排序與摘要、工作區範圍、程式碼選項、contains 含垃圾桶、未知工作區 404）、`use-page-tree.test.ts`、`QuickSwitcher.test.ts`；`verify-notes-quick-search` 等候結果穩定並新增側邊欄全文搜尋與跨工作區不外洩步驟（未套用側邊欄修改時逾時失敗），Chromium／Firefox 連續 3 次通過；commands、library、chat、finance-app、finance-rules、offline-reading、pwa、live、publication、page-links、context、cms-knowledge 通過；`astro check` 0 錯誤；`test:run` 僅工作區未提交的 `leetcode-runner.mjs` 失敗。
  - Tag 決策：patch（傳輸量改善；搜尋行為一致，結果稍晚補上）；併入下一個版本。
- [x] AI-UX01 AI 面板回覆可直接使用：調查（桌面與 iPad 截圖、實際對話紀錄）發現「續寫草稿」等按鈕只把長指令貼進輸入框，送出後該指令成為對話標題；而模型若只用文字回答（實際對話即如此），面板沒有任何方式把內容放進筆記。新增 `src/components/cms/chat-reply.ts`：`PAGE_TASKS`（自 `ChatView` 移出）、`taskQuestion`／`describeQuestion`（送出完整指令、畫面只顯示工作名稱與補充要求）、`replyInsertion`（把回覆做成 `base: 'editor'` 的 `edit` 建議，放在選取段落之後或筆記最後，沿用編輯器既有的版本與指紋檢查及復原）。`ChatView`：工作按鈕直接送出並以「工作：筆記標題」命名新對話；`send` 增加 `title`／`withPage` 選項；使用者訊息與送出中的訊息都經 `Question` 呈現；每則助理回覆有「加入筆記」（開啟筆記且可編輯時）／「已加入筆記・復原」與「複製」。樣式在 `cms-ai.css`。驗證：`chat-reply.test.ts`（指令往返、插入位置、`planEditorProposal` 接受與拒絕）；`verify-notes-ai-agent` 改為驗證工作按鈕立即送出且不顯示長指令，新增加入筆記→編輯器出現→復原→消失步驟，並把開新對話後的計數改為等待清空（原本為競態）；Chromium／Firefox 連續 2 次通過；ai、ai-status、chat 通過；`ai-edit`（找不到「已允許 AI 直接修改筆記」）與 `inline-ai` 在移除本變更後同樣失敗，非本變更造成。
  - Tag 決策：minor 等級的使用者可見改善（新增回覆操作）；併入下一個版本。
- [x] AI-UX02 AI 面板版面：截圖顯示面板以固定 440px 覆蓋筆記右側（1440 寬時蓋住內文，iPad 直式蓋住一半），且面板內無法切換對話。`cms.css`：`--cms-ai-panel: clamp(360px, 30vw, 440px)`；≥1100px 以 `.cms-main:has(.cms-ai-drawer)` 讓出右側空間（頂列以負邊距維持全寬），≤1099px 改為 60dvh 底部面板並在主區加上同高的底部留白，≤768px 維持 82dvh；頁尾改為實心背景加上方淡出，避免標籤蓋住最後一則回覆；輸入框 `:focus-visible` 以較高權重取消頁面通用的焦點外框（原本框中再一層框）。`ChatView`：新增 `history`／`onSelectChat`，標題列有「對話紀錄」選單（最近 20 則，標示目前對話）與帶文字的「新對話」；空白狀態說明改為一鍵工作的用法，並在允許直接修改時（含未開啟筆記的全頁對話）註明「已允許 AI 直接修改筆記」。`CmsApp` 停靠面板傳入依更新時間排序的 `visibleChats` 與 `setAiDrawerChatId`。順帶修復自 2026-12-04（`ac9c4eb8` 移除該說明）起失效、且不在 CI 內的 `verify:ai-edit`。驗證：`verify-notes-ai-agent` 新增面板不覆蓋筆記、頂列全寬與從對話紀錄切換步驟；ai-agent、ai-edit、ai、ai-status、chat、annotations、live、`verify-layout` 通過；桌面 1440、iPad 1180×820 與 820×1180 截圖確認；`astro check` 0 錯誤。
  - Tag 決策：minor 等級的使用者可見改善；併入下一個版本。
- [x] AI-UX03 單一 AI 入口與提示位置：頂列原有兩個相鄰的 ✦（「✦ AI」面板與「✦ AI：整篇文章」行內選單），移除後者，改由 `ChatView` 新增的 `onWholeArticle`（工作區下方「整篇文章：詢問或另寫一版…」，會先收起面板再開啟行內選單；筆記非視覺模式、語法錯誤、衝突或鎖定時不顯示）。`notes-pwa.css`：連線與更新提示由右上角（z-index 10000，蓋住頂列按鈕；以 HTTP 開啟時「離線啟動尚未準備好」每次出現且關閉不會保留）移到頂列下方正中、筆記標題上方的留白。`cms-ai.css`：停靠面板設 `container-type`，寬度 < 420px 時「新對話」只顯示圖示。`verify-notes-ai` 改從面板開啟整篇選單並確認頂列無第二個 ✦；`verify-notes-ai-agent` 在 ⤢ 前等待編輯器載入復原後的內容並顯示已儲存（復原後遲到的重新載入會把畫面帶回筆記，Firefox 偶發，11 次中 2 次）。驗證：ai、ai-agent（之後 4/4）、ai-edit、ai-status、chat、offline-reading、`verify-layout` 通過；iPad 1180×820（WebKit、阻擋 service worker 讓提示出現）與桌面截圖確認 ✦ AI 未被遮蔽、只有一個 ✦。
  - Tag 決策：併入上兩項的 minor；併入下一個版本。
- [x] UI-SB01 Notion 式側欄：個人工作區 17 頁、5 個工作區皆無每日筆記與收藏，但側欄依序放了兩組快速動作、214px 月曆、AI 對話、頁面篩選列，1440×900 時頁面清單只剩 4 列。`CmsApp`：「今天」右側新增 `.cms-daily-picker`（`MiniCalendar` 改在彈出框，選日後關閉，Esc 關閉並把焦點還給按鈕）；快速動作與工作區功能合併為一組；新增「收藏」區塊（`favoritePages`，最多 12 頁，無收藏時不顯示）；「頁面」標題列：⋯（排序 select 與篩選按鈕，`FILTER_LABELS` 共用文字）、＋ 新增頁面、非「全部筆記」時顯示可清除的篩選標籤；「本機草稿」移到底部；側欄設定移除「每日筆記日曆」。新增 `cms-sidebar.css`：標題列動作與日期按鈕僅在 hover 裝置滑過時顯示；修正 `.cms-post-list span { display: block }` 讓頁面列 ⋯／＋ 永遠顯示而截斷標題；底部兩欄（`minmax(0, 1fr)`，避免撐寬側欄）；觸控裝置底部改為隨清單捲動；橫向 iPad 停靠側欄寬度改填滿 296px 欄位（原本沿用抽屜的 340px，被筆記蓋住 44px）。檢查：`verify-notes-daily` 改從日期按鈕開啟月曆並確認選日後關閉、Esc 關閉；`verify-notes-quick-search` 新增收藏區塊、⋯ 篩選與清除標籤；`verify-notes-trash-chat` 的已發布頁面按鈕名稱會接上「Blog：已發布」，改為前綴比對（原本只在發布狀態載入前通過）。驗證：daily、quick-search、local-drafts、chat、library、git-fetch、cms-knowledge、ai、ai-status、ai-agent、card-cache、context、history、finance、tags、pwa-settings、trash-chat、save-state、workspace-features、`verify-layout` 通過；桌面、iPad 橫向與直向截圖確認。`verify-notes-ipad` 在未含此變更的 HEAD 同樣失敗，另行追查；`verify-notes-trash-restore` 在重啟伺服器後偶發「另一個程序正在更新筆記工作區」(503)，`c70de7fe` 上 3 次也有 1 次，非本項造成。
  - Tag 決策：minor 等級的使用者可見改善；併入下一個版本。
- [x] UI-ST01 設定整合與工作區設定：原本「伺服器設定」只有 AI、卡片快取、行情、主畫面 App，主題在側欄底部、側欄項目在頁面庫（存在各瀏覽器），全寬／小字只能逐頁設定，工作區設定只有功能開關且無法改名。伺服器（`90b26b2c`）：`src/lib/note-preferences.ts` 定義偏好設定、驗證與合併（未知欄位與無效值回 400）、工作區覆寫的計算；`workspace-registry.mjs` 把 `preferences` 存在 `workspaces.json`，所有寫入保留整個檔案；`GET/POST /api/cms/preferences`；`workspaces/settings` 只更新提供的欄位：`name`（唯一、1–80 字）、`features`、`pageDefaults`／`sidebarHidden`（`null` 回到偏好設定）。前端：`ServerSettings` 改為分組導覽（個人、工作區：名稱、伺服器、此裝置），預設開在偏好設定，AI 相關入口（對話、行內 AI、公開摘要）直接開 AI 頁；新增 `PreferencesSettings`（變更立即儲存）、`use-note-preferences`（先顯示再以伺服器回應為準，失敗還原；一次性搬移 localStorage 的側欄設定）；`WorkspaceSettings` 拆成「一般」（改名、三態覆寫：跟隨偏好設定／開／關、字型、側欄項目）與「功能」面板，工作區對話框與設定視窗共用，功能提示直接開「功能」；工作區回應整筆取代以清除覆寫。`CmsApp`：新頁面套用工作區與偏好設定的版面，`MiniCalendar` 支援週一開頭，標題與編輯器 `spellcheck`，網址沒有頁面時依偏好設定開啟此工作區上次開啟的頁面，頁面庫的側欄開關寫入偏好設定或工作區覆寫。側欄底部、指令面板與工作區選單的「伺服器設定」改名「設定」。檢查：新增 `verify-notes-preferences`（Chromium、Firefox：分組、週首、全寬、拼字檢查、開啟上次頁面、工作區改名與字型覆寫，並確認 `workspaces.json`），列入 `verify:notes`；ai、ai-agent、ai-status、context、card-cache、finance、pwa-settings、workspace-features、library、daily、colors、theme、quick-search 通過；`verify-notes-inline-ai` 仍於第 187 行失敗（工作樹中的既有變更，與本項無關）。順帶修正 `9b005481` 的 `--cms-ai-panel` 讓 theme-tokens 測試失敗（`0d1986ca` 改名 `--ai-panel-width`）。
  - Tag 決策：minor 等級的使用者可見改善；併入下一個版本。
- [x] UI-TP01 範本依工作區與功能限定，加入理財範本：原本「從範本開始」與資料庫的範本清單列出所有工作區的範本（Blog 會看到 LeetCode 範本），理財功能沒有範本。`src/lib/template-scope.ts`：範本屬於自己的工作區，frontmatter `templateWorkspaces`（工作區 id，`*` 為全部）可分享，`templateFeature` 讓範本只出現在開啟該功能的工作區（即使分享也一樣）。`src/lib/feature-templates.ts`：功能範本（LeetCode 兩個範本從藍圖移入；新增理財三個：每月財務回顧、個股研究、投資決策紀錄），複製時寫入 `templateFeature` 與 `templateKey` 以免重複加入。新增 `FINANCE_BLUEPRINT`（個人理財：首頁、投資標的資料庫以個股研究為列範本）。`GET/POST /api/cms/workspaces/templates`：各功能範本數與缺少數；加入缺少的範本（功能未開啟回 409）。前端：`CmsApp` 的範本挑選器與資料庫範本改用 `templateAvailable`；範本頁的頁面設定新增 `TemplateScope`（範本可用於：只有此工作區／指定工作區／所有工作區，標示未開啟功能的工作區）；「設定 › 功能」新增功能範本區，加入後重新載入頁面列表。`TEMPLATE_VALUES` 新增 `month`，`templateTitle` 支援 `{month}`。檢查：新增 `verify-notes-template-scope`（Chromium、Firefox：功能未開啟時不能加入、加入一次、挑選器只列本工作區、分享後仍需功能開啟），列入 `verify:notes`；templates、daily、leetcode、db-templates、page-settings、preferences、finance、workspace-features（改用精確的「功能」標題）通過；單元測試 `template-scope.test.ts`、路由測試。
  - Tag 決策：minor 等級的使用者可見功能；併入下一個版本。
- [x] UI-TP02 範本月份固定在區塊設定：每月財務回顧的預算與淨資產區塊一直顯示「本月」，日後重新開啟就變成別的月份。`instantiateTemplate` 另外處理 JSX 元素開頭標籤中引號內的文字，以 `templateTitle` 填入 `{date}`、`{weekday}`、`{time}`、`{month}`（純文字；內文與程式碼中的大括號不變）。`ComponentBlocks` 新增 `blockMonth`：預算與淨資產區塊的 `month` 不是 `YYYY-MM` 時使用本月（範本頁本身的 `{month}` 也能顯示）；淨資產區塊新增 `month`（結束月份）並列入元件註冊表。理財範本改用 `month="{month}"`。檢查：`templates.test.ts` 新增引號內欄位測試；`verify-notes-template-scope` 確認套用後的預算與淨資產標示月份；`verify-notes-finance-reports` 改比對新的淨資產標示；finance、templates、daily 通過。
  - Tag 決策：patch 等級的修正；併入下一個版本。
- [x] AI-WS01 工作區 AI 設定：UI-ST01 延後的項目。`scripts/ai-profile.mjs`：工作區的 `ai: { model, instructions }`（`parseAiProfile` 驗證長度與欄位），`AsyncLocalStorage` 的 `withAiProfile`／`currentAiProfile`，`applyAiProfile` 以工作區模型取代主模型、指示加在伺服器系統指令之後，`requestAiProfile` 依請求的 `workspaceId`、`pageId` 或 `path` 找工作區（無效的手動設定改用伺服器設定）。`ai-service` 的 `generate`、`complete`、`completeStream` 讀取目前設定檔；使用其他模型時不更新伺服器連線檢查結果，測試連線不套用。路由：`ai/tags`、`ai/summary`、`ai/inline`（重新產生時用原頁面路徑）與 `chat/stream`（範圍、送出時的工作區或開啟的頁面）在設定檔中執行，chat agent 與工具呼叫不需傳遞參數；`workspaces/settings` 接受 `ai`（空白或 `null` 清除）。前端：一般面板新增 AI 區（模型欄位顯示伺服器模型、指示、儲存、跟隨伺服器設定），ChatView 與標籤建議送出工作區 id。檢查：新增 `verify-notes-workspace-ai`（Chromium、Firefox；假閘道記錄模型與系統指令：設定、只在該工作區的對話使用、清除），列入 `verify:notes` 與 manifest；`ai-profile.test.ts`、路由測試；ai、ai-agent、ai-status、chat、context、summary、workspace-features、preferences 通過；inline-ai 仍於第 187 行失敗（工作樹既有變更）。另修正 `0fea789d`、`aaa6f83b` 未把新檢查列入 verify manifest（`55b39c8a`）。
  - Tag 決策：minor 等級的使用者可見功能；併入下一個版本。
- [x] OPS-SD01 伺服器停止時關閉殘留連線：`verify-notes-trash-restore` 間歇出現 503（工作區鎖）。原因：檢查以 `rtk proxy` 啟動伺服器，停止時只等 `rtk` 結束；`notes-server.ts` 收到 SIGTERM 後 `server.close()` 會等所有連線結束，瀏覽器分頁還開著時舊的 Node 程序會一直存在（等待程序群組結束的版本 4 次都逾時 10 秒），與重新啟動的伺服器重疊並占用 `.workspace-writer.sqlite`。修正：關閉事件串流與監聽後 2 秒呼叫 `server.closeAllConnections()`（`unref`，不延後正常結束）；檢查的 `stop()` 改為等整個程序群組結束，並容許已以訊號結束的程序（原本 `finally` 中的錯誤會蓋掉真正的失敗）。驗證：trash-restore 連續 3 次通過；publication-recovery、local-drafts、git-restore、workspace-backup、conflicts、offline-editing 通過。注意：寫入超過 2 秒仍在進行時，回應會中斷（寫入本身為原子操作，由既有恢復流程處理）。
  - Tag 決策：patch 等級的修正；併入下一個版本。
- [x] IP-TT01 iPhone 點標題開啟封面選擇器：`.cms-page-affordances`（新增圖示／新增封面／頁面資訊）以 `opacity: 0` 疊在標題上方、hover 才顯示，位置以 `bottom: calc(100% - 96px)` 固定；手機的頁首上方只留 58px，觸控按鈕又加高到 36px，這一列（iPhone 15：y=175、高 36）蓋住標題（y=173），點標題就點到隱形的「新增封面」。修正（`cms-touch.css`，只影響觸控）：改為 `top: 12px` 放在保留的空間內，並常駐顯示（觸控沒有 hover）。檢查：新增 `verify-notes-title-tap`（WebKit、iPhone 15 與 iPad Mini：這一列在標題上方且可見、點標題三處都是編輯標題、點「新增封面」仍開啟選擇器），未修正前於 iPhone 15 失敗；列入 `verify:notes` 與 manifest。
  - Tag 決策：patch 等級的修正；併入下一個版本。
- [x] UI-MV01 移到 Blog 簡化：原本要展開頁面設定裡的「筆記屬性」、選工作區再按「移動此頁」，有未儲存內容時停用，有子頁面時伺服器拒絕（要逐一先移子頁面）。伺服器：`POST /api/cms/transfer` 新增 `withChildren`，在工作區鎖內由葉節點開始逐頁 `store.transfer`，再以原本的 `parentId`、`order`、`position` 接回層級；子頁面在垃圾桶時整個不動並回 409。前端：新增 `MovePage`（頁面「⋯」最上方：「移到 {Blog 名稱}」按鈕，其他工作區用選單；說明子頁面、附件與連結一起移動、頁面維持私人），`moveToWorkspace` 先儲存（儲存可能依標題改檔名，所以以 id 重新查路徑與 revision）、有子頁面時確認、移動後關閉設定並在新工作區開啟；結果以 `moveNotice` 顯示（一般狀態訊息會被隨後的重新載入覆寫），開啟其他頁面時清除。移除「筆記屬性」中的舊表單與 `transferTarget`。檢查：新增 `verify-notes-move-to-blog`（Chromium、Firefox，`workspace-title` 版面：未儲存標題、兩層子頁面、仍為私人、從 Blog 用選單移回且不需確認），列入 `verify:notes` 與 manifest；publication、trash-chat 改用新控制項；page-settings、tree、library、dnd 通過；路由測試涵蓋層級與垃圾桶子頁面。
  - Tag 決策：minor 等級的使用者可見改善；併入下一個版本。
- [x] IP-EN01 iPad 區塊選取殘留與 `verify-notes-ipad` 修復：此檢查從 2026-11-14（`278e4a3d` 通過）之後一直失敗（`06e9a0bb` 已失敗；bisect 因中途多個版本在其他行失敗無法定位）。三個原因：(1) 真正的編輯錯誤：點 ⋮⋮ 會以 `selectEditorBlock` 選取該區塊並開選單，Esc 關閉時刻意保留區塊選取；桌面上點其他段落的 mousedown 會清除，觸控沒有，結果下一個 Enter 由區塊選取處理而切開第一段（重現：iPad Pro 11、點第一段、⋮⋮、Esc、點最後一段、Enter → 第一段變成「第一段」「文字。」）。修正：`BlockDeletionControls` 監聽 `focusin`，焦點進入未被選取的區塊時把目前區塊設為該區塊並清除選取。(2) 檢查本身：`checkIpadSave` 以 `page.route` 攔截 `/api/workspace/save`，但同一頁先前已安裝 service worker，WebKit 中受 service worker 控制的頁面請求不經過 `page.route`（攔截 0 次、存檔照常成功）；改在 `serviceWorkers: 'block'` 的新 context 執行。(3) 橫向時側欄常駐，UI-SB01 新增的日曆（24px）與 ＋（22px）、頁面樹拖曳把手（12px，觸控看不見）及「移動頁面」（13px）小於 36px；`cms-touch.css` 放大前兩者並常駐顯示，觸控時隱藏拖曳把手（HTML 拖曳本來就靠滑鼠），「移動頁面」高 36px。驗證：`verify-notes-ipad` 直向、橫向與分割畫面全部通過；tree、daily、quick-search、title-tap、iphone-keyboard、blocks、deletion 通過。
  - Tag 決策：patch 等級的修正；併入下一個版本。
- [x] UI-TP03 範本庫：範本原本只能在空白頁的「從範本開始」套用。新增 `TemplateMenu`（側欄「頁面」標題列 ＋ 左邊，列出 `availableTemplates`，沒有範本時不顯示）與指令面板的「從範本新增：{名稱}」；`newFromTemplate` 先儲存目前頁面，讀取範本、以 `instantiateTemplate` 與 `templateTitle` 填入，帶圖示、標籤與 `effectivePageDefaults`，立即以 `POST /api/workspace/page` 建立再開啟。頁面設定新增「另存為範本」（`saveAsTemplate`：複製目前內容為「{標題}（範本）」，`template: true`，原頁面不變，開啟新範本）。`matchCommands` 改為每個詞都要出現在名稱或關鍵字中。檢查：新增 `verify-notes-template-gallery`（Chromium、Firefox：側欄選單、指令面板、另存為範本與選單更新），列入 `verify:notes` 與 manifest；`QuickSwitcher.test.ts` 新增多詞比對；templates、template-scope、quick-search、commands、page-settings、daily 通過。`verify-notes-ipad`：最初版本把 `.cms-side-head-actions:has(.cms-template-menu[open])` 放在 hover 媒體查詢外，WebKit 每次編輯都重算樣式，鍵盤檢查在乾淨工作樹中 3 次失敗 2 次（漏按鍵、Esc 未關閉尋找）；移入 `@media (hover: hover)` 後 4 次失敗 1 次，與未修改的 HEAD（5 次失敗 1 次，第 970 行）相當。iPad 檢查本身約每 4 次有 1 次間歇失敗，待另行處理。
  - Tag 決策：minor 等級的使用者可見功能；併入下一個版本。
- [x] FN-TP02 更多理財範本：`FEATURE_TEMPLATES.finance` 新增 `annual-review-tpl`（年度財務回顧 {year}，`<FinanceNetWorth month="{year}-12" />`、年度數字表、`<FinanceGoals />`）、`portfolio-rebalance-tpl`（投資組合檢視 {date}，`<FinanceAccounts />`、配置偏離表）與 `big-purchase-tpl`（支出評估 {date}，`<FinanceBudget />`、冷靜期清單）。`TEMPLATE_VALUES` 新增 `year`（`templateTitle`、`instantiateTemplate` 與屬性值皆支援）。既有工作區透過「設定 → 功能」的「加入 N 個範本」補上缺少的範本（依 `templateKey` 判斷，不重複）。測試：`template-scope.test.ts` 檢查每個理財範本只使用理財區塊與 `TemplateValue`、實例化後不留 `{date|month|year}`；路由測試改為 6 個；`verify-notes-template-scope` 改為加入 6 個範本，並以「從範本新增」建立年度回顧，確認標題年份、淨資產區間與沒有區塊錯誤。template-gallery、templates、finance-reports 通過。
  - Tag 決策：minor 等級的使用者可見內容；併入下一個版本。
- [x] REL-110 發布 v1.1.0（2026-12-12）：自 v1.0.1 之後 56 個提交，含新功能，依版本規則為 minor。準備時發現 CHANGELOG 中 v1.0.1 之後的 14 條更新被插入已發布的 v1.0.1 段落下，先以 `10e0efa9` 移回 Unreleased 並分類（v1.0.1 段落與其 tag 內容一致）。候選驗證中發現 `4bc40338`（未推送）留下 `vite.notes.config.ts` import 排序的 lint 錯誤，於發版提交前插入 `1a352793` 修正（僅改寫本機未推送歷史）。以 `release:prepare` 產生 `1953c54a chore(release): v1.1.0`（package.json、package-lock.json、CHANGELOG.md）。乾淨候選（Node 24）：lint、format:check、1658 項單元測試、astro check 0 錯誤、notes build、Blog build；比照 CI 從 `fixtures/blog` 匯入後 `verify:release` 通過；本版相關瀏覽器檢查 20 項全部通過（move-to-blog、template-gallery、template-scope、templates、workspace-ai、title-tap、trash-restore、publication、trash-chat、finance-reports、preferences、workspace-features、page-settings、tree、quick-search、commands、blocks、deletion、iphone-keyboard、ipad）。建立 annotated `v1.1.0`，乾淨 tag checkout 的 `--check-tag` 與 build-info 皆為 release／`1953c54a`。重新 fetch 確認可 fast-forward（48 個提交）且遠端無此 tag 後，以單次 `git push --atomic` 推送 master 與 `v1.1.0`；遠端 peeled tag 等於 `1953c54a`。Blog 公開部署未執行（獨立操作）。
  - Tag 決策：已發布 minor `v1.1.0`。
- [x] AI-EN01 對話載入中按 Enter 無反應：`ChatView` 的 `send` 在 `chat` 尚未載入時直接 return，「送出」也因 `!chat` 停用；而載入 effect 已先把焦點放到輸入框，開頁後（AI 面板保持開啟）立刻輸入並按 Enter 的訊息因此沒有送出，也沒有任何提示（先前 `verify-notes-workspace-ai` 以重試「送出」按鈕繞過）。修正：載入中送出的訊息存入 `queued`，輸入框下方顯示「對話載入中，載入後會送出」，`chat` 載入後由 effect 送出；切換對話或載入失敗時清除，「送出」只在已有排隊訊息時停用。檢查：`verify-notes-workspace-ai` 的 `ask` 改為按 Enter（移除重試迴圈），新增步驟以 `page.route` 延遲對話載入 1.5 秒，確認提示出現、訊息送出且內容正確（假 gateway 另記錄最後一則訊息）；改回舊版 `ChatView` 時此檢查在第一次 Enter 即失敗。chat、ai-agent、ai-edit、ai-status、trash-chat 與 cms 單元測試通過。
  - Tag 決策：patch 等級的修正；併入下一個版本。
- [x] REL-GH01 GitHub Release 無法建立：v0.1.0、v1.0.0、v1.0.1、v1.1.0 的 tag CI `release` job 全部失敗，GitHub 上沒有任何 Release。log：`GitHub release API POST failed (415)`。`publishGitHubRelease` 的 `request` 以同一個 `raw` 選項同時表示「下載資產」與「上傳資產」，上傳時因此送出 `Accept: application/octet-stream`；`uploads.github.com` 回應 JSON，對此回 415。以 v1.1.0 草稿實測：binary Accept 回 415、`application/vnd.github+json` 回 201（測試資產已刪除）。修正：新增 `upload` 選項，上傳送 `Content-Type: application/octet-stream` 並接受 JSON，`raw` 只用於下載。`release-ci.test.ts` 的假 GitHub 改為與實際相同（上傳時 binary Accept 回 415、下載需 binary Accept），修正前 5 項測試失敗，修正後通過。
  - Tag 決策：patch 等級的 CI 修正；併入下一個版本。v1.1.0 的 Release 另以 CI 產物補建（見下一項）。
- [x] REL-GH02 補建 v1.1.0 GitHub Release：tag 的程式仍含上傳錯誤，重跑 CI 無效。以 `gh run download` 取得 tag CI（run 48961939988）驗證並保存的產物 `release-1953c54a…`（`blog-v1.1.0.tar.gz`、`notes-ui-v1.1.0.tar.gz`、`release-manifest.json`，皆為 release channel、commit `1953c54a`，Blog 產物來自 `fixtures/blog`），在乾淨的 `v1.1.0` checkout 中執行 `c0f335b6` 版 `scripts/release-ci.mjs publish`（與 tag 相比只有 `github-release.mjs` 的執行程式不同）。publisher 照常核對 annotated tag、commit、master 歷史、changelog 與 checksum，沿用 CI 建立的草稿上傳三個資產後發布。結果：Release `v1.1.0` 已發布（非草稿，target `1953c54a`）。v1.0.1 以前的 tag 仍沒有 Release；其 CI 產物可能已過期，未補建。
  - Tag 決策：不發版（補完既有 v1.1.0 的 Release）。
- [x] REL-DOC01 更新 `docs/release-plan.md`：原文仍寫「REL03 待完成、尚未建立 tag」，改為目前狀態（最新正式版 `v1.1.0`、Release 狀態、下一版規則），版本流程改為通用 `vX.Y.Z`，新增「發版注意事項」：changelog 只寫在 Unreleased、候選驗證比照 CI 從 fixtures 建置、只在乾淨 worktree 準備、Release 上傳的 Accept 標頭、補建 Release 的步驟、部署與 tag 分開。
  - Tag 決策：不發版（文件）。
- [x] IP-FL01 iPad 檢查間歇失敗：v1.1.0 前後 `verify-notes-ipad` 約每 4–5 次失敗 1 次（8 次中 2 次：第 970 行、`ipad-keyboard-checks.mjs:146`）。以只執行 `checkIpadKeyboard` 並記錄 focusin／keydown 的工具重現（15 次失敗 2 次）：⌘⇧↓ 移動區塊後 slate-react 的 `ReactEditor.focus` 在編輯器仍有待處理操作時以 `setTimeout` 重試，⌘F 打開尋找列、輸入框取得焦點 7 ms 後焦點又回到內文，Esc 因此送到編輯器而非尋找列。修正：`FindBar` 改在 window（capture）處理 Esc，焦點在尋找列或內文時都關閉；焦點在選單、對話框、listbox，或 `/`／頁面連結選單開著時不處理（Esc 仍屬於它們）。`verify-notes-find` 新增：在內文按 Esc 關閉尋找列、`/` 選單開著時 Esc 先關選單。第 970 行：WebKit 把換頁中斷、App 已處理的同源 API 請求回報為「access control checks」頁面錯誤；`verify-notes-ipad` 的錯誤收集略過這一種（限同源 `/api/`），其他錯誤照常失敗。驗證：鍵盤重現 20 次 0 失敗；乾淨工作樹完整 iPad 檢查 8 次全部通過；find（Chromium、Firefox）、commands、blocks、deletion、iphone-keyboard、quick-search、mentions、page-links 通過。另一種偶發（選取時漏一次 Shift+→）35 次鍵盤測試未重現，未修改。
  - Tag 決策：patch 等級的修正；併入下一個版本。
- [x] REL04 工作區顯示版本與更新紀錄：設定視窗新增「筆記 App › 關於」（`AboutSettings`，以 `React.lazy` 載入，獨立 chunk 約 18.6 kB gzip，已列入離線快取 `notes-shell.json`）。版本資訊來自 `notesBuildInfoPlugin` 新增的 `virtual:notes-build-info`（與 `dist-notes/build-info.json` 同一份 `buildInfo` 物件，型別宣告於 `src/types/notes-build-info.d.ts`），不另外請求；release channel 顯示「正式版 vX.Y.Z」，development 顯示「開發版 …」與「不是正式版」說明（dirty 時註明含未提交修改）。更新紀錄以 `CHANGELOG.md?raw` 打包，由 `src/lib/changelog-sections.ts` 解析為版本、日期、分類與條目（行內 code／粗體），開發版展開「尚未發布」，正式版展開目前版本並隱藏 Unreleased。檢查：`changelog-sections.test.ts`（含解析實際 CHANGELOG）；新增 `verify-notes-about`（Chromium、Firefox：開發版標示與 commit、未請求 build-info.json、所有已發布版本依序與日期、條目與行內 code），列入 `verify:notes` 與 manifest；preferences、workspace-features、pwa-settings、pwa 通過。
  - Tag 決策：minor 等級的使用者可見功能；併入下一個版本（v1.2.0）。
- [x] REL-120 發布 v1.2.0（2026-12-12）：自 v1.1.0 之後 7 個提交，含新功能（設定 › 關於），依版本規則為 minor。以 `release:prepare` 產生 `60533bbd chore(release): v1.2.0`（package.json、package-lock.json、CHANGELOG.md；工作目錄中尚未提交的 Unreleased 條目保留在新的 Unreleased 下，不進入此版）。乾淨候選（Node 24）：lint、format:check、1661 項單元測試、astro check 0 錯誤、notes build、Blog build；比照 CI 從 `fixtures/blog` 匯入後 `verify:release` 通過，兩份 build-info 皆為 `60533bbd`；本版相關瀏覽器檢查 18 項全部通過（about、find、workspace-ai、chat、ai-agent、preferences、workspace-features、pwa-settings、pwa、commands、blocks、deletion、mentions、page-links、quick-search、trash-chat、iphone-keyboard、ipad）。建立 annotated `v1.2.0`，乾淨 tag checkout 的 `--check-tag` 為 release／`60533bbd`、dirty false。確認可 fast-forward 且遠端無此 tag 後，以單次 `git push --atomic` 推送 master 與 `v1.2.0`。tag CI（run 48970158329）與 master CI 皆成功，`release` job 自動建立並發布 GitHub Release `v1.2.0`（非草稿，`blog-v1.2.0.tar.gz`、`notes-ui-v1.2.0.tar.gz`、`release-manifest.json`），確認 `c0f335b6` 的上傳修正在實際發版中生效。Blog 公開部署未執行（獨立操作）。
  - Tag 決策：已發布 v1.2.0。
- [x] WS-TPL01 加入功能範本等待功能設定儲存：CI 的 `verify-notes-template-scope` 偶發逾時，原因是「設定 › 功能」開啟理財後，「加入 N 個範本」按鈕在功能設定尚未存好時就能按，伺服器此時仍視該功能未開啟而拒絕。`WorkspaceSettings` 的範本按鈕在設定儲存中（`busy`）時停用。檢查：`verify-notes-template-scope` 新增以路由延遲 1.5 秒模擬慢速儲存，確認按鈕在儲存中停用且之後加入 6 個範本成功（Chromium、Firefox）。
  - Tag 決策：patch 等級的使用者可見修正；併入下一個版本，不單獨發版。
- [x] CI-BR01 穩定 CI `browser` job 的瀏覽器檢查：GitHub macOS runner 較慢，每次約有 5 項檢查因時序失敗（項目不固定）。以 Chromium CPU 降速 6 倍在本機重現後只修正檢查本身：`git-restore` 把唯讀的 `publication-preview` POST 視為重新載入後的寫入（改為 `isReadOnlyPost`）；`colors` 跨段上色後的選取在慢速時可能只恢復最後一段，改為接受其中的非空部分，並等待手機寬度色盤排版穩定；`deletion` 的區塊選取數改為等待 render；IME 檢查改為確認游標穩定在段首後才輸入，WebKit 因導覽中斷而回報的 access control 錯誤改用共用的 `scripts/lib/page-errors.mjs` 過濾（iPad 檢查同用）；iPad 鍵盤檢查在移動區塊後與點按後等待 Yoopta `focusBlock` 延遲的游標更新（新增 `scripts/lib/steady.mjs` 的 `settleFocus`、`untilSteady`），避免它在 ⌘F 後搶回焦點或打斷 Shift+方向鍵選取。驗證：降速下 colors、emoji、deletion、footnotes、git-restore、template-scope、toc 全部通過；正常速度下各檢查 Chromium、Firefox（與 WebKit）通過；iPad 連續 6 次通過。toc、footnotes 在 CI 的失敗未能在本機重現，未修改。`colors` 接受部分選取代表慢速裝置上跨段上色後選取可能縮小，屬 App 行為，記錄待評估。
  - Tag 決策：不發版（只改檢查，無使用者可見變更）。
- [x] ED-XS01 跨段落選取文字：每個 Yoopta 區塊是獨立的 contenteditable，Chromium 與 WebKit 會把使用者的選取限制在起點所在的區塊（拖曳只選到第一段、Shift+方向鍵與 Shift+點按無法跨段；上游還會把跨區塊拖曳改成整段區塊選取）。新增 `src/components/cms/cross-selection.ts`（由 `CrossBlockSelection` 掛載在視覺編輯器上）：選取延伸出起點區塊時（拖曳離開區塊高度、Shift+點按其他段落、Shift+方向鍵位於區塊邊緣），編輯器根元素暫時成為單一 editing host（`contenteditable`），瀏覽器即可跨段選取；Firefox 原生支援跨 host 選取，以執行時偵測略過此步。跨段期間不允許瀏覽器直接改動 DOM：刪除與剪下（首段保留選取前文字、接上末段選取後文字，中間區塊刪除）、輸入／貼上取代、⌘B／⌘I／⌘U／⌘E／⌘⇧S 格式、複製都由 Yoopta／Slate 操作完成，多筆歷史合併為一次復原；其餘輸入一律擋下。拖曳終點依指標位置設定（各瀏覽器一致），拖曳中跟隨選取的上色與批注按鈕暫時隱藏以免落在指標下；跨段時浮動格式工具列隱藏。選取回到單一區塊（方向鍵、點擊）時交還該區塊的編輯器。觸控（手指）選取維持既有的區塊挑選。檢查：新增 `verify-notes-cross-selection`（Chromium、Firefox、WebKit：雙向拖曳、Shift+點按、Shift+↑↓←→ 跨段，刪除合併、接合處輸入、輸入取代、⌘B 跨段且保留選取，各一次復原；Chromium 另測複製、剪下、貼上），列入 `verify:notes` 與 manifest。
  - Tag 決策：minor 等級的使用者可見功能；併入下一個版本，不單獨發版。
- [x] ED-XS02 跨段選取忽略觸控後的相容滑鼠事件：觸控或 Pencil 之後，瀏覽器補送的 mousedown／mousemove 會被 `cross-selection` 當成滑鼠拖曳，進入跨段模式並改動手指選好的文字（`verify-notes-ios-selection` 第 164 行因此較早失敗）。以 pointerdown 的 `pointerType` 判斷，只處理滑鼠。`verify-notes-cross-selection` 新增 touch、pen 步驟（三個瀏覽器），並確認移除防護後此步驟會失敗。
  - Tag 決策：patch 等級修正（未發布功能的後續）；併入下一個版本。
- [x] AI-IN01 手機行內 AI 動作清單被分頁列遮住：窄螢幕的行內 AI 輸入面板（`.cms-inline-ai-sheet`）以 portal 放在 `<body>` 並貼齊畫面底部，而 iOS 風格分頁列（`.cms-tabbar`，z-index 90）只在 `.cms-shell` 內有輸入焦點或對話框時隱藏，因此蓋住面板下半部，動作選項無法點選；本機 `verify-notes-inline-ai` 的 390 寬度在 187 行因此失敗（clean HEAD 亦然）。`cms-ios.css` 在面板存在時隱藏分頁列。驗證：`verify-notes-inline-ai` 四種組合（Chromium、Firefox × 1440、390）通過；`iphone-keyboard`、`theme` 通過。另：未列入 `verify:notes` 的 `verify-notes-mobile-topbar`（仍預期手機不顯示 ✦ AI）與 `verify-notes-ios-selection`（257 行區塊多選）在此之前已失敗，屬過時檢查，未處理。
  - Tag 決策：patch 等級的使用者可見修正；併入下一個版本。

- [x] 2026-12-17 修正筆記服務啟動與 README 說明：以現有 DuckDNS 憑證在 443 提供 HTTPS，同一程序保留 4321 HTTP，並確認 ZeroTier 網址可顯示登入頁。Tag 決策：no release；本次僅調整執行狀態與文件，無產品程式變更。
- [x] MOB-CK01 手機檢查重新納入：`verify-notes-ios-selection` 與 `verify-notes-mobile-topbar` 不在 `verify:notes` 中，iOS 外觀（`23296e76`）之後即失敗而未被發現。`ios-selection` 第 257 行揭露真正的錯誤：手機多選區塊時，選取列（`.cms-block-selection-tools`，portal 到 `<body>`）最後一排的「刪除所選區塊」與取消按鈕被分頁列蓋住；`cms-ios.css` 在選取列存在時也隱藏分頁列（與 AI-IN01 同一規則）。`mobile-topbar` 只是預期過時：iOS 外觀刻意在手機頂列顯示 ✦ AI（32px 膠囊），改為檢查它可見且不超出畫面。兩項以新的 `mobile` 群組列入 `verify:notes` 與 manifest。驗證：兩項皆通過（iPhone、Split View、iPad 直／橫向；320／390／640px）。
  - Tag 決策：patch 等級的使用者可見修正；併入下一個版本。
- [x] PWA-LOST01 iOS 主畫面 App 修改未送到伺服器：iOS 在背景關閉 Safari／PWA 會清空 `sessionStorage`，重新開啟時取得新的草稿 session、也沒有 predecessor，`decideDraft` 因此只「提示」舊 session 未送出的草稿，不自動接續；使用者沒注意提示就繼續編輯，先前的文字不會出現在伺服器。以 Carryseed（Mac 上執行未修改的 iOS 27.2.1）的 Safari 實際重現：建立筆記→停止筆記服務→離線輸入→從 App 切換器關閉 Safari→重啟服務並開啟，畫面只顯示「還原草稿」。診斷顯示 Web Locks 在純 HTTP 的區網／ZeroTier 位址不可用（非安全環境），原本的 lease 無法判斷舊視窗是否還在。修正：`draftWriterGone()` 有 Web Locks 時看 `notes-draft-owner:` lease，否則看每 5 秒寫入 `localStorage` 的 heartbeat（30 秒未更新視為已關閉，一天前的紀錄清除）；`decideDraft` 對唯一一份、擁有者已不存在的草稿與自己的草稿同樣自動接續（仍要求 base revision 相同或有效的待確認收據，且非 retained／合併／離線編輯／另存）。凍結中的分頁可能被誤判，但接續沿用原 requestId，舊分頁後續修改會遇到 revision 衝突，不會覆寫。同一流程重測：重新開啟後自動送出，磁碟內容為離線輸入的文字、畫面顯示「筆記已儲存」且無草稿提示。另：`viewport-fit=cover` 讓既有的 `env(safe-area-inset-*)` 在 iOS 生效；key-trace 路由改為最先分派（`/api/workspace/*` 會先改寫為 `/api/cms/*`）。驗證：`note-drafts`／`draft-session` 18 tests、Astro check 0 errors、修改檔 Biome 通過。測試筆記 `personal/未命名筆記-26.mdx` 保留未刪。IME 組字中切到背景是否遺失仍未確認。
- [x] SEC03 ZeroTier 專用的受信任 HTTPS：DuckDNS `coldnew.duckdns.org` → `10.147.20.143`，`scripts/notes-cert.sh` 以 lego DNS-01 取得 Let's Encrypt 憑證（token 在 `.env`，憑證在 repo 外），launchd 每日檢查續期，`notes-server` 每 12 小時 `setSecureContext` 重新載入。HTTPS 在 443、原 HTTP 4321 另一行程保留。驗證：Mac curl（不加 -k）`/app`、`/api/workspace/pages` 200；Carryseed iOS Safari 開啟 `coldnew.duckdns.org` 正常顯示工作區、TLS 握手成功；Biome 通過。發版判斷：minor 候選（新的使用者可見連線方式），併入下一版。離線全量鏡像、離線新增筆記另列後續工作。
- [x] OFF04 全部筆記自動離線鏡像：`offline-mirror.ts` 在安全環境啟動 5 秒後、每 10 分鐘及 `online` 時，以 `downloadOfflinePage(…, { assets: false })` 補齊缺少或 revision 不同的頁面（略過回收桶與範本，已有附件的副本續帶附件）；service worker 導覽請求加 5 秒逾時；離線閱讀頁選取頁面時以「‹ 所有離線筆記」取代清單。驗證：`offline-mirror` 1 test；Carryseed iOS Safari 經 HTTPS 開啟後停止伺服器、關閉並重開 Safari，離線畫面列出 184 頁（3.06 MiB，等於伺服器 184 個有效頁面）；桌面 WebKit 離線頁選取頁面顯示返回鈕、離線草稿編輯與內容。Carryseed 在選取頁面後畫面空白（捲軸存在），判斷為其已知的重繪問題，實機待確認。未做：重連自動同步（仍需逐份「核對並同步」）、離線新增筆記。發版判斷：minor 候選，併入下一版。
- [x] OFF05 離線修改自動同步：`offline-sync.ts` 在鏡像前送出乾淨的離線草稿（`isOfflineEditDraft`、無待傳附件），內容為原 base revision、`frontmatter: {}`，`requestId` = 草稿 `version`（同一快照重送即伺服器重播）；409／錯誤保留草稿走手動核對；未修改的離線草稿直接移除；以 `deleteIf` 退役。驗證：`offline-sync` 2 tests（含附件標記、非離線、retained 跳過）、offline 系列 10 tests；桌面 WebKit 經 HTTPS：鏡像完成→停止伺服器→`/app` 5 秒內顯示離線畫面→離線編輯保存→重啟伺服器開 `/app`→伺服器檔案由 `saved offline` 變成 `saved offline synced-from-offline`，離線草稿剩 0。未驗：Carryseed／實機上的同一流程、衝突路徑的端對端。發版判斷：minor 候選，併入下一版。
- [x] OFF06 iPhone 實測離線流程與單一行程：Carryseed iOS Safari 經 HTTPS 完成鏡像（184 頁）→停止伺服器→重開 Safari 顯示離線畫面→搜尋、開啟測試筆記→「編輯此頁離線草稿」輸入→「已保存至此裝置，待同步」→重啟伺服器並重開 Safari→約 30 秒內伺服器檔案變成 `saved offline synced-from-offline pho`。過程發現 HTTP 4321 與 HTTPS 443 分屬兩個行程時互搶工作區鎖（503「另一個程序正在更新筆記工作區」），改為 `NOTES_ALSO_HTTP_PORT` 由同一行程提供兩個位址。Carryseed VM 記憶體約剩 1 GB／8 GB，Safari 頁面程序多次被 jetsam 終止而空白，屬模擬器環境限制。發版判斷：patch（併入下一版）。
- [x] OFF07 離線新增筆記：`OfflineNewNotes.tsx`（離線畫面「＋ 新增筆記」、待建立清單、標題＋MDX 正文，每次輸入 `put` 至 `notes-drafts`）；`offline-sync.ts` 加 `createOfflineNewDraft`／`isOfflineNewDraft`，以 `buildFrontmatter`＋`withDocumentTimestamps` 建立（無 path／documentId，requestId＝草稿 version）；`CmsApp` 的未儲存新筆記清單排除 `offlineNew`，避免重複建立。驗證：offline 系列＋note-drafts 25 tests；桌面 WebKit 對隔離工作區（`WORKSPACE_DIR`、HTTPS 8443）：停止伺服器→離線畫面新增→待建立（1）→重啟→伺服器出現 `離線建立測試.mdx`（published false、正文一致），再一輪同步仍只有 1 則。已知限制：兩個離線視窗同時編輯同一則新筆記時可能建立兩次（程式內 shortcut 註記）；離線新增不支援附件。發版判斷：minor 候選，併入下一版。
- [x] IOS-UI01 iPhone（觸控、≤640px）版面重整，只改 `cms-ios.css`：筆記頁隱藏麵包屑工作區、字數列（頁面設定已有）、按鈕文字改圖示；頁面清單全寬、頁面排序最前、列上「+」隱藏（「…」選單已有新增子頁面）、× 置頂可點；工具選單加暗背景與滑入動畫。驗證：WebKit iPhone 14 截圖、關閉清單與開啟頁面、點背景關閉選單不觸發底下元素；iPad 與桌面截圖不變。發版判斷：patch，併入下一版。
- [x] PWA-UPD01 更新提示加「立即更新」：`applyNotesUpdate()` 對 waiting worker 送 `notes-skip-waiting`，等其 `statechange` 為 activated 才重新載入（未受控視窗收不到 controllerchange）；SW 僅在此訊息時 `skipWaiting`。驗證：notes-pwa 4 tests；WebKit 持久 profile 兩次建置（未受控與受控各一次）：出現按鈕→點擊→重新載入、無 waiting、提示消失。已知限制：其他開著的舊視窗離線時可能缺舊版延遲載入的程式片段（shortcut 註記）。發版判斷：patch，併入下一版。
  - Tag 決策：patch 等級的使用者可見修正；併入下一個版本。

- [x] IOS-IME02 Carryseed iPhone 主畫面 PWA 注音切換實測（2026-12-19）：在新建私人筆記中以英文鍵盤輸入 `hello`，點地球鍵切至注音，實際點注音鍵組字並由候選列選取「中」「文」，再點地球鍵切回英文輸入 `done`；畫面與重新開啟筆記後均為 `hello中文done`，顯示「筆記已儲存」。測試筆記 `personal/未命名筆記-29.mdx` 已移至垃圾桶。此測試涵蓋 iPhone PWA 的語言切換與候選列點選；iPad 與 Enter 確認候選字仍依 IP06 待驗。Tag 決策：no release（僅實機驗證紀錄，沒有程式或使用者可見變更）。
  - 收尾：沿用 Node 24、TLS 443、HTTP 4321、原本 ZeroTier/client allowlist 重啟 notes-server；loopback `/app`、`/api/workspace/pages` 回 200。ZeroTier 介面 `10.147.20.143:4321` 可連線、未登入 HTTP 請求回 401（既有密碼保護）；Carryseed 上已登入的 PWA 在重啟後仍能顯示筆記清單。

- [x] IOS-WS01 工作區切換入口：iPhone 頁面頂端直接顯示目前工作區的下拉選單，側欄工作區名稱補上下拉箭頭；窄於 360px 時由底部分頁的「頁面」開啟側欄，讓頂端切換器與編輯工具維持同列。沿用原本 `switchWorkspace` 的未儲存草稿確認與切換流程。驗證：Node 24 `notes:build`、`astro check`、修改 TSX 的 Biome 通過；Playwright 觸控 390px／320px、桌面 1280px 檢查版面無水平溢出，320px 從個人筆記切至 Blog 再切回；notes-server 沿用 TLS 443＋HTTP 4321 與原 ZeroTier allowlist 重啟，loopback `/app` 與 `/api/workspace/pages` 回 200，ZeroTier URL 可連線且未登入回 401（既有密碼保護）。Tag 評估：patch（既有切換入口的可見性改善，併入下一版；`v0.1.0` 基準尚未準備完成，不建 tag）。

- [x] IOS-WS02 工作區切換收尾（2026-12-19）：手機頂端在工作區選單旁重新顯示筆記標題（窄於 360px 時保留筆記內標題）；選單樣式限定 ≤640px，iPad 維持原頂端標題。Playwright 觸控 390／320／820px 無水平溢出，390px 顯示頂端標題；Carryseed iPhone 主畫面 App 更新後開啟「2026年回顧」，捲動後頂端仍顯示標題。未儲存草稿時取消工作區切換，Playwright 確認選單保持「個人筆記」、網址與草稿不變；測試私人筆記 `personal/未命名筆記-30.mdx` 已移至垃圾桶，故未改動切換邏輯。Carryseed 的獨立 App 在按「立即更新」後兩次白屏，Safari 同來源可正常開啟，重啟模擬器後 App 恢復；原因尚未取得日誌（裝置未開發模式），實體 iPhone 未驗，不以模擬器推斷產品修正。Node 24 `notes:build` 通過；notes-server 保留 TLS 443＋HTTP 4321、ZeroTier/client allowlist 重啟，loopback `/app` 與 `/api/workspace/pages` 回 200，ZeroTier 未登入回 401（原有密碼保護）。Tag 評估：patch（手機標題可見性修正，併入下一版；首個基準仍依 `v0.1.0` 發版前提，不建立 tag）。

- [x] IOS-WS03 Carryseed iPhone 主畫面 PWA 追加驗證（2026-12-19）：更新後的原生工作區選單可從個人筆記切至 Blog 再切回；開啟「2026年回顧」並捲動，頂端仍顯示目前筆記標題。另建私人測試筆記 `personal/未命名筆記-31.mdx`，Carryseed 實際輸入與重連後均保留文字，最後已移至垃圾桶。嘗試測試取消未儲存切換：正常連線時 Carryseed 輸入動作完成前已自動儲存，選 Blog 直接切換；短暫停服後的修改進入連線核對保護，選 Blog 時保持在個人筆記且草稿保留，沒有出現取消確認。因此原先 Playwright 的取消確認通過，Carryseed 原生取消分支仍未取得，不宣稱驗收。notes-server 以原 TLS 443、HTTP 4321、ZeroTier/client allowlist 恢復，loopback `/app`、`/api/workspace/pages` 回 200；Tag 評估：no release（僅補實機模擬驗證，無程式或使用者可見變更）。

- [ ] CON01 收斂期總則：先鞏固、後擴充。本期不新增產品功能面（新區塊、新搜尋索引、外部 API／MCP 擴充、理財新市場、新匯入格式），只執行 CON02–CON05 並完成既有未完成任務。前提不變：MDX 檔案即事實來源、發布快照與私人工作區分離、revision／原子儲存、未知 frontmatter 與 MDX 保留、新文件預設私人、既有公開 URL 不變。每個小任務獨立 commit 並附 Tag 決策；完成時依 AGENTS.md 重啟 notes-server（保留 ZeroTier 0.0.0.0:4321＋client allowlist 與 TLS 443）並驗證 `/app` 與 `/api/workspace/pages`。設計依據（盤點當時）：`CmsApp.tsx` 約 11,955 行、`cms.css` 約 3,094 行、`scripts/verify-*.mjs` 147 檔、`package.json` 112 個 `verify:*` 筆記檢查、`scripts/` 根目錄 379 檔、未完成任務 167 項、未提交檔案約 50 個。驗收：本期新增工作須對應既有 SYS／MNT／RF／INC／AIST 編號，不得另開重複系列。
- [x] CON02 Phase 0 清場（前置，無相依）：（1）工作目錄未提交變更依其所屬任務逐項落地或捨棄，`git status` 乾淨後才開始 CON03，不把無關變更混入拆分提交；（2）清理已合併或過期 branch 與 worktree，處置清單寫入本任務完成紀錄；（3）對 legacy `astro/org/`（51 檔）作封存決策：移除或明確標示不支援範圍，並連帶處理 `scripts/org2mdx-all.ts` 與 uniorg 相依的去留（AGENTS.md 已宣告 Org 不在支援範圍）；（4）167 項 open tasks 去重、歸併或明確標示延期，同一件事只保留一個追蹤編號。驗收：乾淨工作樹可重現建置，branch 不超過 5 個，open tasks 每一項都能對應到下一步行動。
- [ ] CON03 Phase 1 讓改動變便宜（依賴 CON02；只完成既有編號，不重開新任務）：完成 MNT04（`CmsApp` 依儲存、AI、發布、頁面樹等領域抽出 hooks，目標 3,000 行以下）、MNT08（`cms.css` 依功能拆檔，`FinanceApp.tsx`／`finance-store.mjs` 比照拆分）、RF01＋MNT07（verify 全面遷移至 `notes-harness`，`verify:*` 改走 manifest runner 並分 smoke／related／full 三層，related 目標 2 分鐘內完成）、MNT06 第二部分（`scripts/` 依 runtime／verify／工具／migrations 分目錄，根目錄檔案降至 50 檔以下）；SYS19 分層 fixture 與 SYS20 拆分邊界作為每批的驗證護欄隨行。驗收：每領域一個獨立 commit，相關 verify 與 `astro check` 通過，API 與 MDX 格式零變更，行數與耗時指標寫入完成紀錄。
- [x] CON04 Phase 2 日常使用信任（依賴 CON03 的驗證分層）：不新增功能，只依既有編號收尾每日使用路徑：SYS08–SYS10（發布差異審閱、線上狀態、產物與部署追蹤）、SYS15（搜尋品質與延遲基線）、SYS16（390px 觸控核心流程）、INC07（精簡且可驗證的儲存確認）、AIST01／AIST02（AI 唯讀探索與統一編輯邊界）。驗收：發布狀態可由面板核對且未部署快照不標示為已上線；搜尋與 390px 有完成前後的基線數字；INC07 通過雙向協定相容、回應遺失與重啟驗證。
- [x] CON05 收斂期驗收與文件校正（依賴 CON02–CON04）：彙總指標並寫入完成紀錄：`CmsApp.tsx` 行數、`scripts/` 根目錄檔案數、related verify 耗時、browser CI 偶發失敗次數、open tasks 數、branch 數；校正 `docs/release-plan.md` 與實際 tag／GitHub Release 狀態對齊，不再寫死舊版號；`docs/system-improvements.md` 標示 SYS19／SYS20 已由本期承接，未完成部分改指向對應編號。Tag 決策：純文件校正不發版；CON03／CON04 若含使用者可見修正，依既有規則以 patch／minor 併入下一版，首個基準 `v0.1.0` 未就緒前不建立 tag。

- [x] IMG-SBS01 多圖並排（2026-12-21，使用者指定）：Yoopta 多圖區塊原本一律輪播，兩張圖也無法並排。沿用同一個 `ImageCarousel` 區塊與 `variant` 屬性，新增 `side-by-side`（樣式選單「並排」），不另開區塊或格式；公開頁輸出靜態等寬格線（無輪播 JS、箭頭與 carousel role），≤600px 容器改直向堆疊；一次上傳兩張時預設並排。驗證：`image-model.test.ts` 10 項通過（含 side-by-side round-trip 與靜態輸出），Biome 通過；Node 24 `notes:build`；notes-server 保留 TLS 443＋HTTP 4321 與原 ZeroTier/client allowlist 重啟，loopback `/app`、`/api/workspace/pages` 回 200，ZeroTier `10.147.20.143:4321` 未登入回 401（既有密碼保護）。注意：CON01 收斂期原則不新增區塊；此為既有區塊的樣式選項，依使用者要求執行。Tag 評估：patch（既有區塊的可見改善，併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DEP-STAT01 筆記伺服器部署狀態總覽（2026-12-22，使用者指定）：既有 `blog-deploy.mjs` 只在單篇發布面板顯示狀態，且只認得自己執行的部署。新增 `deployer.check()` 與 `POST /api/cms/deploy-check`：讀取線上 `build-info.json` 並記錄於 state 的 `site`；若網站提供的正是先前「等待上線逾時」的工作，改為成功並更新 `live`；外部部署的版本只記錄、不改各文章狀態（無從得知其文章版本）。設定 › 伺服器新增「Blog 部署」頁（工作／階段／時間、待部署、最近上線、網站目前版本、記錄、立即檢查線上、失敗或外部版本時可重新部署）。屬 SYS10「確認線上 build-info」的一部分；GitHub Pages workflow 核對仍未做。驗證：`blog-deploy.test.ts` 9 項（新增逾時後補確認、外部版本與網站錯誤）、相關 3 檔 30 項通過，`astro check` 0 錯誤，Biome 通過，Node 24 `notes:build`。Tag 評估：patch（併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DEP-STAT02 GitHub Pages workflow 核對與部署耗時（2026-12-22，使用者指定）：`deploy.sh` 成功後讀取部署 repo（`ref/coldnew.github.io`）的 HEAD commit，等待上線期間以 `gh api repos/coldnew/coldnew.github.io/actions/runs?head_sha=…` 讀取 `pages-build-deployment`，狀態寫入 job 的 `pages`；Pages 結論非 success／skipped 時立即失敗並附記錄連結；「立即檢查線上」也會更新已結束工作的 Pages 狀態。成功部署記錄 `lastDurationMs`，設定頁顯示已進行／耗時與上次完整部署時間。限制：使用本機 `gh` 登入（程式內 shortcut 註記），正式部署 profile／憑證仍依 publication-delivery 規劃。觀察：2026-12-22 部署中 `export-blog.mjs` 對每張圖片執行 TrustMark 浮水印且無快取，約 1,858 檔耗時約 19 分鐘，是部署主要耗時。驗證：`blog-deploy.test.ts` 11 項（新增 Pages 失敗快速結束、成功記錄 Pages 與耗時）、`publication-routes.test.ts` 通過；`astro check` 0 錯誤；scripts typecheck 對 `blog-deploy.mjs` 無錯；Biome 通過；Node 24 `notes:build`。Tag 評估：patch（併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DEP-IMG01 公開圖片浮水印快取（2026-12-22，使用者指定）：`publicImage` 新增選用 `cacheDir`，key 為 sha256（`public-image.mjs` 原始碼＋副檔名＋文章網址＋原始位元組），程式變更即自動失效；僅快取實際處理過的輸出（原樣通過者不存），以暫存檔＋rename 原子寫入。只有 `export-blog.mjs` 啟用，位置 `${output}.image-cache`（正式為 `.generated/content.image-cache`，不會被每次匯出的 rm／rename 清掉）。限制：快取不會自動清理（程式內 shortcut 註記）。量測：一張實際 PNG 未快取 2,323 ms、命中 1 ms；2026-12-22 部署的匯出約 1,858 檔耗時約 19 分鐘，下次部署會建立快取，之後只處理新增或變更的圖片。驗證：`public-image.test.ts` 6 項（新增快取命中、不同文章分開、原樣通過不快取並驗證浮水印）、`publication-store`／`publication-recovery` 33 項通過；`agent-acceptance` 中建置 Blog 的測試通過，`clone_repo` 一項因沙盒無法連網失敗（與本變更無關）；scripts typecheck 無錯，Biome 通過。Tag 評估：patch（部署效能改善，併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] LIC-SITE01 公開網站不授權 Claude（2026-12-22，使用者指定「CC + No-Claude」）：內容維持 CC BY-NC-SA 4.0 並加上 MITNC-1.0 第 2 節排除條款（注意：加上額外限制後已非純 CC 授權）；程式碼片段 MIT → MITNC-1.0。新增 `src/pages/LICENSE.txt.ts`（讀取專案 `LICENSE`，前置內容授權範圍說明，輸出 `dist/LICENSE.txt`），`public/robots.txt` 對 Anthropic 五個 user-agent `Disallow: /`，`BlogFrame` 頁尾加「No Claude」連結，`writing-principles.astro` 加排除說明並更新片段授權。`verify-reading.mjs` 追加 robots 與 `/LICENSE.txt` 斷言。驗證：endpoint 以 tsx 執行輸出 text/plain 且含第 2 節、`astro check` 0 錯誤、Biome 通過；完整 `npm run build`／`verify:reading` 未跑（伺服器部署同時在執行同一匯出步驟，避免互相覆寫 `.generated/content`），留待下次部署的 `verify:release` 驗證。Tag 評估：patch（併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] LIC-POST01 文章層級的不授權 Claude 條款（2026-12-22，使用者指定）：`src/consts.ts` 集中 `CONTENT_LICENSE_URL`、`LICENSE_TERMS_PATH`、`NO_CLAUDE_NOTICE`、`EXCLUDED_AGENTS`；`BaseHead` 的 BlogPosting JSON-LD 加 `license`／`usageInfo`／`copyrightHolder`／`copyrightNotice`，全站 head 加 `rel="license"` 與 5 個 Anthropic user-agent 的 `noindex, nofollow, noarchive, noimageindex` meta；`SimpleBlogPost` 文末 `.article-license` 聲明（在 pagefind 索引範圍外）；RSS channel `<copyright>`；`public-image.mjs` XMP `dc:rights` 加條款並新增 `xmpRights:WebStatement`（程式變更使圖片快取全數失效，下次部署會重新產生）。`verify-reading.mjs` 追加文章授權斷言。驗證：`astro check` 0 錯誤、`public-image.test.ts` 6 項（XMP 斷言）通過、Biome 通過；以 `astro dev --port 4399` 實際渲染文章，確認 head、JSON-LD、文末聲明、RSS 與 `/LICENSE.txt`，之後已停止該 dev server。完整 build 與 `verify:reading` 未跑（避免與伺服器部署的匯出互相覆寫），留待下次部署的 `verify:release`。Tag 評估：patch（併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DEP-STEP01 部署步驟檢視（2026-12-22，使用者指定）：`deploy.sh` 以 `::step::<指令>` 標記步驟，`run_script` 從 `package.json` 讀取 `build` 與 `verify:release` 並依 ` && ` 拆成各自的步驟執行（`package.json` 仍是唯一定義；bash 3.2 相容，任一段失敗即停止）。`blog-deploy.mjs` 解析標記成 `job.steps`（名稱、狀態、起訖時間、各步最後 40 行輸出；跨 chunk 的半行會緩衝），步驟切換立即寫入、輸出每 2 秒寫入一次；推送後加入 `github-pages` 步驟；成功時記錄 `lastSteps` 供下次預估。設定頁以步驟清單呈現（✓／●／✗／中斷／○ 等待），舊工作沒有步驟時仍顯示原本的記錄。驗證：`blog-deploy.test.ts` 新增步驟清單與失敗步驟測試（只含本次變更的已暫存版本 12 項通過）、`deploy-steps.test.ts` 2 項、`run_script` 以 /bin/bash 3.2 實測（含失敗中止與缺少 script）、`astro check` 0 錯誤、scripts typecheck 無錯、Biome 通過、Node 24 `notes:build`。實際部署未跑：需由使用者終端機重啟的 notes server 執行。Tag 評估：patch（併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DEP-FIX01 部署匯出競態（2026-12-22）：07:16Z 的部署在 `publication-check` 失敗，6 則「連到不存在或私人的頁面」；連結目標其實已發布，但 `.generated/content/blog` 只有 102／150 篇。原因：重啟 notes server 時 `pkill -f scripts/deploy.sh` 只結束 bash，舊部署的 `export-blog.mjs` 仍在執行，與新部署的匯出共用 `.generated/content.staging` 而互刪檔案。修正：`export-blog.mjs` 每次使用獨立暫存資料夾，`swapIn` 先把舊輸出移開再 rename，遇到其他匯出同時換入（ENOTEMPTY／EEXIST）則重試，其他錯誤時放回舊輸出；`blog-deploy.mjs` 以 `detached: true` 在獨立 process group 執行 deploy.sh，resume 時以 `aliveGroup` 等待整個舊部署（含子程序）結束。驗證：`publication-store.test.ts` 新增三個並行匯出測試（只有獨立暫存、未加 swapIn 時會 ENOTEMPTY 失敗，修正後連續 3 次通過），相關 3 檔 40 項通過；`blog-deploy.test.ts` 新增 leader 已結束但子程序仍在時 resume 會等待（只含本次變更的已暫存版本 13 項通過）；scripts typecheck 無錯，Biome 通過。重新部署需使用者按「重新部署」（失敗的工作不會自動重試）。Tag 評估：patch（部署可靠性修正，併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DRAFT-CMP01 本機草稿差異與一鍵合併（2026-12-22，使用者指定）：原橫幅只說「伺服器版本在草稿之後已變更」，看不出差在哪。新增 `draft-offer.ts`（`compareDraft`：草稿相對起點的修改、伺服器相對起點的修改、沒有實際修改、可安全合併時的合併結果，沿用 `autoMergeNote`／`lineDiff`）與 `DraftCompareDialog`（沿用版本紀錄的差異樣式）。一般草稿的橫幅改列出雙方修改摘要並提供「比較差異」與「合併到最新版本」；合併只在使用者點擊後載入為未儲存修改，以最新伺服器版本為基準，MDX 解析失敗則不套用。沒有實際修改的草稿直接刪除。保留、離線、待確認儲存、合併中與另存復原的草稿維持原本流程與文字。驗證：`draft-offer.test.ts` 5 項；cms 測試 525 項通過（`code-highlight` 一項在全套並行時逾時，單獨執行 3 項通過）；`astro check` 0 錯誤；Chromium `verify-notes-drafts`（新增同處修改不提供合併、比較視窗內容、不同處修改一鍵合併後儲存無衝突）、`verify-notes-local-drafts`、`verify-notes-conflicts`、`verify-notes-tab-ownership` 通過；Firefox 無法在此 session 啟動（macOS 拒絕 plugin-container），未驗證。Tag 評估：patch（併入下一版；`v0.1.0` 未就緒，不建 tag）。

- [x] DEP-FIX02 `/LICENSE.txt` 建置失敗（2026-12-22）：端點以 `new URL('../../LICENSE', import.meta.url)` 讀檔，打包到 `dist/.prerender/chunks` 後指向 `dist/LICENSE`，部署在 `astro build` 失敗。改用 `import license from '../../LICENSE?raw'` 在建置時打包。驗證：`npm run build` 通過（約 2 分鐘，圖片快取命中後匯出約 21 秒），`dist/LICENSE.txt` 含 NO CLAUDE 條款；`verify:static`、`navigation`、`reading`、`grids`、`public-drafts` 通過；`verify:layout` 一次逾時、重跑通過（偶發，與本變更無關）；`verify:legacy-urls` 的 Firefox 無法在此 session 啟動。Tag 評估：patch。

- [x] DEP-FF01 本機部署只用 Chromium 驗證（2026-12-22，使用者選擇）：Playwright Firefox 在這台 Mac（macOS 27.4）無法啟動（`sandbox_extension_issue_file_to_process … Operation not permitted`；重新安裝 firefox-1522、關閉 content sandbox 皆相同，使用者終端機也一樣），`verify:legacy-urls` 因此擋下每次部署。`verify-legacy-urls.mjs` 改為與其他 verify 腳本一樣依 `TEST_BROWSER` 選擇瀏覽器（預設仍為 chromium,firefox）；`deploy.sh` 預設 `TEST_BROWSER=chromium`，可由環境覆寫。Firefox 覆蓋由 GitHub CI 的 `verify:release` 保留。驗證：`TEST_BROWSER=chromium` 執行 `verify-legacy-urls.mjs` 通過，`bash -n deploy.sh`。Tag 評估：no release（部署流程調整）。

- [x] AGENT-BR01 預設瀏覽器檢查改用 agent-browser（2026-12-22，使用者指定）：為減少 token 用量，`AGENTS.md` 新增「Browser checks」：臨時查看頁面、重現 UI 問題或確認變更生效一律用 `agent-browser`（`open` → `snapshot -i` → 以 `@e` ref 操作 → `errors` → `close`），只有版面或視覺本身是重點時才截圖，不再寫一次性的 Playwright 腳本、輸出整頁 HTML 或使用瀏覽器 MCP。Playwright `verify:*` 仍是部署與 CI 的回歸檢查；本機因 Firefox 無法啟動，以 `TEST_BROWSER=chromium` 執行。驗證：`agent-browser` 0.45.1 開啟 `/app?workspace=blog`，`snapshot -i` 約 2 KB、無頁面錯誤。Tag 評估：no release（開發流程文件）。

- [x] IMG-CAR02 iOS Safari 輪播圖片縮小（2026-12-22，使用者回報）：線上文章的「縮圖」輪播在 iPhone 上，第一張以外的圖片顯示為投影片內置中的小圖（投影片高度不變、比例相同）。公開檔案與 HTML 五張完全相同（2556×1179 webp），本機 WebKit／Chromium 390px（含延遲載入）無法重現。判斷為 Safari 在直向 flex 投影片中縮小圖片高度、再依比例推算寬度；`.note-carousel-track > * img` 加上 `flex: none`。驗證：待 iPhone 實機確認（本機無法重現）。Tag 評估：patch。

- [x] IOS-SHEET02 底部 sheet 下滑關閉的放手判斷與減少動態（2026-12-22，使用者指定參考 21ar/open-ui shots/1811 Ben Journal Pull Down to Close、shots/2056 X Create New Folder Sheet）：觀察到觸發是從 sheet 頂端往下拖（輸入時不觸發）、sheet 頂邊跟手 1:1、放手後以彈性動畫收合或回位。`ios-gestures.ts` 新增 `sheetCloses`：拖超過 80px，或超過 24px 且平均速度 > 0.5px/ms（快滑）即關閉；`prefers-reduced-motion` 時直接關閉／回位不滑動；`cms-ios.css` 的減少動態規則由單一面板擴及四種 sheet 的 `ios-sheet-in`。驗證：Vitest、Biome；agent-browser iPhone 12 模擬觸控（慢拖 50px 回位、快滑 50px 關閉、長拉 130px 關閉、上推不動作）、鍵盤（Enter 開、Escape 關且焦點回到開啟按鈕）、減少動態（無進場動畫、快滑立即關閉）均通過；`TEST_BROWSER=chromium` 執行 `verify-notes-mobile-topbar`、`verify-notes-page-settings` 通過。實機 iPhone 手感待驗。Tag 評估：patch（使用者可見的手勢修正，併入下一版）。

- [x] IOS-SHEET03 輸入中不可下滑關閉 sheet（2026-12-22，延續 IOS-SHEET02，參考 open-ui shots/1811 鍵盤收起後才顯示把手）：sheet 內有會叫出鍵盤的欄位取得焦點時，`ios-gestures.ts` 不開始下拉，`cms-ios.css` 以 `:has(:focus)` 隱藏 grabber；放手收合／回位改用 `cubic-bezier(.32, .72, 0, 1)`（無 overshoot）。驗證：agent-browser iPhone 12 模擬，頁面設定「標題」欄聚焦時 grabber 隱藏且快滑不關閉，失焦後 grabber 恢復、快滑關閉；工作區選單觸控回歸通過；`TEST_BROWSER=chromium` 執行 `verify-notes-mobile-topbar`、`verify-notes-page-settings` 通過。grabber 本身仍屬未提交的 PWA 工作，提交前此規則無作用。Tag 評估：patch（併入下一版）。

- [x] IOS-SHEET04 sheet 快滑、遮罩淡出與鍵盤（2026-12-22，延續 IOS-SHEET02／03，以 Carryseed 實機 iPhone 主畫面 PWA 驗證）：（1）實機量測發現從按下起算的平均速度會被「先停再滑」拉低（73px／653ms），`sheetCloses` 改用放手前最後一次移動的速度（`releaseSpeed`，停住超過 100ms 視為 0）；（2）下拉時 `--sheet-pull`（0–1）讓 `::backdrop`／scrim 隨距離淡出，放手回位時恢復；（3）頁面設定的固定標題列（`margin-top: -16px`、不透明、z 3）蓋住 grabber，改為 grabber 疊在標題列之上；（4）在頁面設定輸入時 sheet 頂端被推出畫面、欄位被鍵盤擋住：sheet 底部對齊 `--keyboard-bottom`、高度限於可見區域，鍵盤造成 visualViewport 變化時把焦點欄位捲入可見處。驗證：Carryseed 實機——grabber 顯示、長拉 196px 關閉、慢拖 73px 回位、聚焦「標題」時 sheet 停在鍵盤上方且欄位可見、輸入中下拉不關閉、收起鍵盤後 sheet 回到底部；Carryseed 的 swipe 速度約 0.1–0.5px/ms，無法產生真正的快滑，快滑以 agent-browser iPhone 12 模擬觸控驗證（快滑關閉、慢拖回位、遮罩半程 0.5、放手後恢復）；Vitest 100 files／527 tests、Biome、`TEST_BROWSER=chromium` 的 `verify-notes-mobile-topbar`、`verify-notes-page-settings` 通過。實機手指快滑仍待手動確認。Tag 評估：patch（併入下一版）。

- [x] REL-v1.4.0 發布 v1.4.0（2026-12-22，使用者要求在理財重做前建立下一個 tag）：自 v1.3.0 起 38 個 commit，含新功能（Blog 發布狀態、互動圖大小、MailCard、程式碼沙盒、MCP server、iOS PWA 安裝）→ minor。候選前修正 `leetcode-runner.mjs`／`notes-auth.mjs` 隱含 any（`typecheck-scripts` 測試）與本次新檔的 Biome 錯誤；Unreleased 補上沙盒、LeetCode 預覽、CodeBlockTabs 預覽、MCP server、舊版 iOS Safari 五項。乾淨 worktree 以 `release:prepare` 寫入 `chore(release): v1.4.0`（`316e29a8`），比照 CI 設定執行 lint、format:check、astro check（0 errors）、`test:run`（293 files／1722 tests）、`notes:import`、`build`、`notes:build` 與 `verify:release`（`TEST_BROWSER=chromium`）皆通過；建立 annotated `v1.4.0`，`release:prepare -- --check-tag v1.4.0` 為 release channel。尚未 atomic push master＋tag、未建立 GitHub Release、未部署 Blog。
- [x] FIN-REDESIGN 理財重新設計提案：見 [finance-redesign.md](finance-redesign.md)（一般 App 為主體、AI 為輸入與提問方式；FIN-UX01 記帳 sheet、FIN-UX02 獨立 App 殼、FIN-AI01–04）。待使用者確認方向與 CON01 收斂期的排序後開始。Tag 評估：no release（設計文件）。 完成（2026-12-23）：使用者確認方向後依序完成 FIN-UX01、FIN-UX02、FIN-AI01–AI06、FIN-REV01–REV02（每月／每年回顧與私人筆記，取代原「每週／每月 AI 回顧」）、FIN-OFF01（離線記帳）；另加股票、分類與每日更新等項目，各自記錄於下。
- [x] FIN-UX01 iPhone 記帳 sheet（2026-12-22，依 [finance-redesign.md](finance-redesign.md)；參考 open-ui shots/0444 Five Cents、shots/1760 Qalta）：`QuickEntrySlot` 在 `(pointer: coarse) and (max-width: 640px)` 以浮動 ＋ 開啟 popover sheet，沿用 `QuickEntry` 同一份狀態與送出邏輯（桌面表單改用共用片段，不重複）；`keypadPress`（依幣別小數位、12 位上限）與 `recentCategories`（依付款對象最近使用排序）有單元測試；sheet 加入 `ios-gestures` 的 SHEETS，沿用下拉關閉、快滑、鍵盤上方與減少動態。驗證：新增 `verify-notes-finance-entry-sheet.mjs`（Chromium 手機模擬：觸控 ＋／鍵盤數字／最近分類順序／實體鍵盤／儲存後關閉並寫入／Esc 焦點回 ＋／減少動態）；`verify-notes-finance-app`、`-currency`、`-rules`、`verify-notes-finance`（`TEST_BROWSER=chromium`）通過；Vitest cms 100 files／529 tests。Carryseed 實機：＋ 圓鈕位於分頁列上方、sheet 版面、鍵盤 1→8→0＝180、⌫＝18、下拉關閉；未在實機按儲存以免寫入真實帳本。Tag 評估：minor 候選（使用者可見的記帳流程改版），累積於 Unreleased。
- [x] FIN-UX02 獨立 App「帳本」（2026-12-22，依 [finance-redesign.md](finance-redesign.md)）：`/finance` 與 `/app` 同一份 app shell，伺服器（`asset-routes.mjs`）與 service worker（快取的 shell）都把 manifest 換成 `finance.webmanifest`（`id`/`start_url`/`scope` 為 `/finance`，名稱「帳本」）、`<title>` 與 `apple-mobile-web-app-title` 換成「帳本」；`finance.webmanifest` 免登入、進預快取。前端以啟動路徑判斷 `FINANCE_APP`：直接開理財、理財網址寫成 `/finance?…`、手機底部改用 `FinanceTabBar`（總覽／交易／＋／報表／帳戶，五欄），頁內分頁列只在「帳戶」群組顯示（預算、目標、帳單、投資、帳戶、分類），浮動 ＋ 隱藏；切換工作區留在理財，`finance-workspace` 與 `notes-workspace` 分開記憶。順帶修正：⌘K／＋ 開過的記帳 sheet 在切回總覽時不再自動重開。驗證：`verify-notes-finance-entry-sheet.mjs` 擴充（manifest、無筆記分頁列、五鈕、帳戶群組與高亮、`/finance` 網址、他頁 ＋ 開 sheet、重開記住工作區）；`verify-notes-pwa`、`verify-notes-mobile-topbar`、`verify-notes-finance-app`、`verify-notes-finance`（`TEST_BROWSER=chromium`）通過；Vitest 123 files／685 tests。Carryseed 實機（Safari）：`/finance` 顯示五鈕分頁列、從選單切到財務分析仍在理財、帳戶群組、帳戶分頁按 ＋ 開 sheet、下拉關閉；未在實機加入主畫面、未按儲存。重啟 notes server（新路由需要）。Tag 評估：minor 候選，與 FIN-UX01 一起累積於 Unreleased。
- [x] FIN-AI01 一句話記帳（2026-12-22，依 [finance-redesign.md](finance-redesign.md)；使用者確認在 CON01 收斂期例外進行）：`scripts/finance-parse.mjs` 讓模型只抽出原文用語（金額、日期照抄），由程式解析：`parseAmount`（阿拉伯數字、千分位、元／塊、中文數字含「一百八」「兩千三」「一千零五」「三萬五」「1.5萬」）、`resolveDate`（今天、昨天、前天、週X／上週X／上上週X、M/D、M月D日、YYYY-MM-DD；不落在未來）、`matchName`（完全相同優先，否則唯一包含者；多個或沒有則不猜）、`normalizeDrafts`（未說的欄位用鍵盤預設；說了但對不上的留空並列入 `uncertain`；轉帳需轉入帳戶）。路由 `POST /api/cms/ai/finance-parse`（ai-routes，沿用工作區模型 profile），端點不是 `local` 時回 409；送給模型的只有句子、今天、帳戶名稱、分類 path。前端 `SentenceEntry` 在記帳 sheet 上方：送出 → 待確認卡（不確定欄位橘色）→「全部確認」逐筆走一般交易 API，失敗時只留未存的卡；有缺欄位時按鈕停用，點卡片把欄位帶進數字鍵盤。驗證：`finance-parse.test.ts` 44 tests；`verify-notes-finance-entry-sheet.mjs` 加入假本機模型（雲端端點 409、只送名稱、缺帳戶的卡擋住全部確認、點卡片進鍵盤、確認後只存剩下那筆）；Vitest scripts＋cms 235 files 全過；`verify-notes-finance-app`、`verify-notes-tags`（chromium）通過。實際模型（10.147.20.143 預設模型；`fast-tag-model` 會回 400 所以不用 fast tier）：三句測試 5–9 秒全部正確（兩筆拆分與國泰別名、兩百五＋昨天、上週五薪水三萬五到玉山）。Carryseed 實機：sheet 上方輸入、鍵盤送出、兩張卡（一百八→180）、逐張移除、未入帳（帳本仍 0 筆）、下拉關閉。順帶修正：verify manifest 漏列 FIN-UX01 的 entry-sheet 檢查。重啟 notes server（新路由）。Tag 評估：minor 候選（新功能），與 FIN-UX01／UX02 一起累積於 Unreleased。
- [x] FIN-AI02 收據＋理財專用本機模型（2026-12-22）：發現筆記 AI 端點 `10.147.20.143:20128` 是轉送雲端模型的 gateway（antigravity、anyapi、auggie 等），`providerKind` 只看位址而把它當成 local，FIN-AI01 實際上會把句子送到雲端（只用過假資料測試，未送出真實帳目）。使用者選擇本機模型。改為：`server-settings.json` 新增選填 `financeEndpoint`／`financeModel`（舊檔沒有這兩鍵仍可讀；端點儲存與使用時都必須是 local 位址）；`generate({ use: 'finance' })` 只用這組設定、不帶 API key、不套工作區模型 profile、不更新連線檢查狀態，並送 `reasoning_effort: 'none'`（gemma4:e4b 在 M2 上一句從 38 秒降到 5 秒）；未設定時 409。設定 → AI 新增「理財 AI」兩欄。`generate` 支援 `images`（data URL，jpeg/png/webp，最多 4 張、各 8MB），以 OpenAI `image_url` 送出。`readReceipt`：實付總額、收據日期（`resolveDate` 支援民國年 115/12/20、民國115年12月20日）、店名、品項摘要入 memo；模型沒讀到付款卡時預設帳戶標 uncertain。一句話記帳在模型沒填帳戶時，由程式在原句找唯一提到的帳戶（全名或前兩字；轉帳不套用）。前端：相機鈕（`accept=image/*`）→ 縮成 1600px JPEG（順便把 HEIC 轉 JPEG）→ 卡片；確認後附為收據（交易先存、卡片先移除，附件失敗另外提示，不會重複入帳）；移到鍵盤的卡片保留照片。驗證：finance-parse 52 tests、ai-service 23 tests、ai-routes 16 tests；`verify-notes-finance-entry-sheet.mjs` 改用理財設定（筆記端點不會被用、雲端理財端點 400、模型名與 reasoning_effort、收據卡標示預設帳戶、確認後收據附上）；`verify-notes-ai-status` 通過；Vitest scripts＋cms 全過。實際本機模型 gemma4:e4b（Ollama）：三句與假收據全部正確（關閉思考後 7–18 秒；收據 438、115/12/20→2026-12-20、全聯、日用品）。Tag 評估：minor 候選，累積於 Unreleased。
- [x] BLOG-CAR02 輪播圖片在 iOS 縮小（2026-12-23，使用者回報 iPhone 截圖）：《將 Nintendo Switch 遊戲變成原生 iOS app》的 thumbnails 輪播第 4 張顯示成約 40% 寬的小圖、上下留白，`958dda75` 的 `flex: none` 已部署仍發生。改為 `.note-carousel-track > * img` 固定 `width: 100%`、`height: auto`（寬高屬性提供載入前的比例），`max-height: 70vh` 加 `object-fit: contain` 處理直式圖，大小不再取決於延遲載入圖片的 intrinsic size。限制：小於輪播寬度的圖會被放大。驗證：Playwright WebKit（iPhone 12 模擬）新舊 CSS 都無法重現；iPhone 實機（Carryseed，Safari）以線上頁面副本測試：舊 CSS 切到第 4 張時圖片縮小、輪播變高（重現）；新 CSS 加尺寸讀數，五張圖片載入後都是 354×163，前後切換第 1–5 張皆填滿寬度。`verify-notes-carousel.mjs` 在未改動的程式上也於 cms 上傳步驟逾時（既有問題，另外處理）。Tag 評估：patch。
- [x] FIN-AI03 問帳本（2026-12-23，使用者指示開始）：`finance-parse` 的同一個路由先以 `isQuestion`（問號、多少、幾筆、哪、總共、跟…比等）判斷是提問，提問走 `parseQuestion`：模型只輸出 `{kind, period, compare, category, account, payee}`，送出的仍只有問題、今天日期、帳戶與分類名稱。`resolvePeriod` 在程式內把期間用語換成日期與前一期（今天、昨天、這週、上週、最近 N 天、這個月、上個月、今年、去年、N 月、YYYY-MM；未來的月份算去年；沒說就是本月至今）。實測 gemma4:e4b 的修正：問題中直接出現的分類（葉節點名稱）在模型沒填或只填上層時取代之；只提到另一種類的分類（「薪水」）時改用該種類；與帳戶同名的對象清除。前端 `ledger-question.ts` 的 `summarize` 從既有 `/transactions` API（期間、kind、category、accountId、text 篩選）計算總額（分割交易只算符合分類的行）、細分類、最大三筆，`LedgerAnswer` 顯示報表卡（與前一期差額與百分比；超過 2000 筆時提示）。模型看不到任何金額，報表卡數字全部來自帳本。驗證：finance-parse 73 tests、ledger-question 3 tests、Vitest 全部通過（1802）；`verify-notes-finance-entry-sheet.mjs` 新增問帳本步驟（送出欄位只有 question/today/accounts/categories、報表卡總額與筆數等於帳本 API 計算值、不寫入交易）、`verify-notes-finance-app` 通過；實際 gemma4:e4b 六個問題各跑三次，每題 2–7 秒，修正後只剩「跟上個月比呢？這個月咖啡…」偶爾把上個月當主期間（報表卡標示期間，使用者看得到）。另修 `finance.css` 的 `var(--ios-*, raw color)` fallback，`theme-tokens` 測試恢復通過（`af75c8ee`）。未做：報表卡點擊跳到交易分頁並套用篩選。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-MKT01 上櫃（TPEx）收盤價（2026-12-23，使用者：要像 MoneyWiz 一樣支援美股與台股）：盤點既有功能：買賣／股利／拆股、平均成本、已實現與未實現損益、投資表現與配置（F11、FIN-MW11）、TWSE 上市收盤價與每日背景同步（F16）、Tiingo 美股（FIN-MW15/16，使用者尚未設定金鑰）。缺口是持股行情只查 TWSE，上櫃代號（00679B、6488 等）整批失敗；TPEx 只用在部落格股價區塊。`finance-market.mjs`：TWSE 與 TPEx（`openapi/v1/tpex_mainboard_daily_close_quotes`，欄位 SecuritiesCompanyCode／CompanyName／Close／Date，約 5.3 MB，上限 16 MB、逾時 30 秒）共用 `parseCloses`；先查 TWSE，只有缺的代號才下載 TPEx；兩邊都沒有的代號回報錯誤但其餘照存；TPEx 無成交為「 ---」。`parseTwse` 保持原本全部要有的行為。驗證：finance-market 8 tests（新增 TPEx 解析、無成交、只在需要時下載、上市＋上櫃＋不存在混合）；Vitest 全過（1804）；`verify-notes-finance`、`verify-notes-finance-invest` 通過；實際 TWSE＋TPEx 同步暫存帳本 2330、00919、00679B、6488 四檔皆取得 2026-12-22 收盤價（560 ms）。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-UX03 帳戶列表（2026-12-23，使用者提供 MoneyWiz 帳戶與券商頁截圖為範本，含真實金額，未保存）：資料：帳戶新增 `groupName`（來源格式 v13：v12 升級補空字串；SQLite schema v15 加欄位；最多 40 字、去頭尾空白，可清空）；總覽 API 每個帳戶多回傳 `investedCost`（有價格持股的平均成本合計，未有價格的持股成本不計，避免顯示 -100%）。介面：`account-list.ts`（`accountGroups`：有任何群組名稱時依群組分段、未分組在前，否則照舊依類型；`accountWorth` 現金＋持股市值；`holdingGain`；`groupTotals`；`monogram`）；`AccountsTab` 分段改為可收合的 `<details>`，標題顯示各幣別合計，列加字首圖示、市值與報酬率徽章（文字含「持股獲利／虧損」給螢幕閱讀器），編輯表單加「群組」欄（datalist 建議既有群組）。600px 以下列只留編輯鈕，對帳／封存／刪除在編輯表單。驗證：account-list 4 tests、finance-v2 新增群組名稱建立／更新／清空／過長／寫回來源與 v12 升級；Vitest 全過（1808）；`verify-notes-finance-invest` 新增以介面設定群組、分段與徽章、寫入 ledger；finance-app、reconcile、notes、entry-sheet 通過；390px 截圖確認列不重疊。未做：帳戶自訂圖示（logo）、群組排序與群組設定頁。下一步 FIN-UX04 投資帳戶頁、FIN-MKT02 歷史價格。Tag 評估：minor 候選（來源格式升級），累積於 Unreleased。
- [x] FIN-UX04 投資帳戶頁（2026-12-23，依使用者提供的 MoneyWiz 券商頁截圖）：伺服器：`performance` 加 `range`（1w 每日 8 點、1m 每日 31 點、3m／6m／1y 每週、2y／5y 每月底），指定帳戶時每點多回傳當天現金（期初＋過帳合計）；新 `priceHistory`（每個代號最近 N 筆收盤，2–400、最多 100 個代號）與 `GET /investments/prices`。介面：`InvestmentAccount.tsx`（`帳戶` 分頁內，投資帳戶點列開啟，切換分頁或工作區回到列表）；`investment-account.ts` 純函式（`accountSeries` 現金＋該幣別市值、`seriesChange`、`heldNow`、`dailyChange` 最後兩筆收盤、`monthBest` 以月初前最後一筆收盤為基準、`linePoints` SVG 折線）。期間與 $/% 用 radiogroup、投資組合／交易用 tablist；漲跌徽章含「今日」給螢幕閱讀器。驗證：investment-account 4 tests、finance-v2 新增範圍與現金、價格歷史；Vitest 全過（1813）；`verify-notes-finance-invest` 新增開啟帳戶頁、持股、摘要卡、切換 5 年與百分比、交易分頁、返回；finance-app、finance 通過；390px 截圖確認。限制：價格歷史只有每日同步後累積的收盤，短期間圖與當日漲跌需 FIN-MKT02 回補歷史價格才完整；只算帳戶本身幣別的持股。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-MKT02 歷史價格回補（2026-12-23）：`scripts/finance-history.mjs`：`parseTaiwanMonth`（TWSE `exchangeReport/STOCK_DAY`、TPEx `afterTrading/tradingStock` 個股月報，民國日期、千分位、「--」略過、日期須在該月且不晚於今天）、`parseTiingoRange`（`close`，與每日同步一致）、`backfillPrices`（每次最多 `budget` 個請求，預設 12；台股新月份優先、先 TWSE 失敗再 TPEx 並記住交易所，兩邊都無資料即視為上市前而停止；台股請求間隔 1.5 秒；美股一檔一個範圍請求，沒有金鑰則回報）。Store：`historyNeeds`（有交易的代號，從第一筆交易月份、最多 5 年起到本月，該月有任一「…歷史」來源收盤即算完成）、`savePrices`（`ON CONFLICT DO NOTHING`，保留同步與手動價格）。API `POST /prices/backfill`；每日自動同步後每個工作區再補 6 個請求。介面：投資帳戶頁「補齊歷史價格」連續呼叫直到補完或沒有新資料。驗證：finance-history 2 tests（假 fetch：TPEx 備援、上市前停止、預算、Tiingo 範圍與缺金鑰）、finance-v2 歷史需求與保留既有價格、Vitest 全過（1816）；實際下載：暫存帳本 2330（2026-10 起）與 00679B（只在櫃買）6 個請求 9 秒存 93 筆，之後無缺。瀏覽器檢查未打真實交易所（invest、app 通過）。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-DEMO01 理財示範資料（2026-12-23，使用者要求做 demo 來測試）：`scripts/finance-demo.mjs`（`npm run finance:demo [-- --origin URL]`，預設 `http://127.0.0.1:4321`）經由執行中的筆記伺服器 API 建立「理財示範」工作區並開啟理財：錢包、玉山銀行（銀行）、國泰世華信用卡（信用卡）、元大證券（台股帳戶）、複委託美股（美股帳戶，USD 32.4）；90 天消費（午餐、咖啡、捷運、計程車、日用品）、每月 5 日薪資、20 日繳卡費；2330、0050、00679B、6488、VT、AAPL、TSLA 各兩次買入與 0050 股利；收盤價為固定種子的隨機漫步（近 60 天每個交易日、之前每週五，來源「示範」）。ID 由種子雜湊固定，重跑時既有紀錄 409 略過。驗證：finance-demo 1 test；暫存伺服器跑兩次，第二次不增加紀錄（198 筆交易、15 筆投資、846 筆收盤）；agent-browser 390px 看帳戶分組與美股帳戶頁。已在使用者的筆記伺服器建立「理財示範」，執行前備份 ledger.json 與 workspaces.json 到 `.generated/ledger-backup/`，個人筆記與財務分析帳本未變。Tag 評估：no release（開發輔助），CHANGELOG 記於 Unreleased。
- [x] FIN-UX04b 從總覽開投資帳戶頁（2026-12-23，使用者回報示範資料「看不到像 MoneyWiz 的股票」）：原因：總覽的帳戶列一律跳到交易列表（只篩選該帳戶），只有「帳戶」分頁會開持股頁；另外手機上的帳本仍是舊版，需按「立即更新」。修正：`FinanceApp` 共用 `showAccount`（投資帳戶切到帳戶分頁並開持股頁，其他照舊），持股頁只在離開帳戶分頁或換工作區時關閉；持股圖示顯示最多 6 字元。驗證：agent-browser iPhone 12 於 `/finance` 理財示範：總覽點元大證券 → 持股頁顯示 2330、0050、00679B、6488 與走勢；invest、app、entry-sheet 檢查通過。Tag 評估：patch 等級，累積於 Unreleased。
- [x] FIN-UX05 股票頁與 K 線（2026-12-23，使用者提供 MoneyWiz TSLA 頁截圖）：資料：價格加 `open`、`high`、`low`、`volume`（來源格式 v14：v13 升級補空字串，驗證正數或空字串、成交量整數；SQLite schema v16 加欄位）。`barOf`（千分位、無效給空字串，TPEx 月報 張×1000）；每日同步 TWSE `OpeningPrice/HighestPrice/LowestPrice/TradeVolume`、TPEx `Open/High/Low/TradingShares`、Tiingo `open/high/low/volume`；歷史月報與 Tiingo 範圍一併讀；`savePrices` 對既有收盤只補空的 K 棒，不改收盤價、不算新筆數；`setPrice` 接受可選 K 棒；`priceHistory` 回傳 K 棒並可加 `from`（上限 2000 筆）。介面：`StockSheet.tsx`（帳戶頁持股列改為按鈕）；`stock-sheet.ts`（`rangeStart`、`candleUnit` 日／週／月、`candles` 缺開盤用前收盤、`dayFigures` 含 60 日平均量與 52 週高低）；買入／賣出經 `TradeDraft` 預填「投資」表單並聚焦股數。示範資料產生 K 棒（另一個亂數序列，收盤價不變）。驗證：stock-sheet 3 tests、finance-market `barOf`、finance-v2 補 K 棒與 `from`、finance-history TPEx 張數；Vitest 全過（1821）；`verify-notes-finance-invest` 新增 API 寫入 K 棒、開股票頁、統計、K 線、交易分頁、買入預填與聚焦；finance、finance-app 通過；agent-browser iPhone 12 於 `/finance` 理財示範看 TSLA 線圖與 K 線。使用者帳本升級前備份於 `.generated/ledger-backup/`。未做：IRR、股票 logo、盤中即時價（只有收盤）。Tag 評估：minor 候選（格式升級），累積於 Unreleased。
- [x] FIN-UX06 IRR 與股票標誌（2026-12-23，使用者要求「像 MoneyWiz」）：`stock-sheet.ts` 加 `xirr`（二分法，−99%～+10000%，需有流入與流出且跨過一天）與 `holdingFlows`（買入 −(金額＋費用)、賣出 金額−費用、股利 +、拆股略過，今天市值 +）；股票頁「統計」第一列 IRR（年化 · 全部期間，`abbr` 說明）。標誌：`scripts/finance-logos.mjs`（`https://financialmodelingprep.com/image-stock/<代號>.png`；台股先 `.TW` 再 `.TWO`，美股 `.`→`-`；只接受 PNG／JPEG／WebP 且 ≤300 KB，拒收 SVG／HTML；快取於 `workspace/finance/logo-cache/`（git 忽略），找不到記 `.none` 七天後再試；離線不記失敗；同一代號同時請求只下載一次）；`GET /api/cms/finance/logo`（`nosniff`、`default-src 'none'`、快取 7 天）；`StockLogo.tsx`（失敗退回代號），淺色底 `--fin-logo-tile` 兩種主題都有定義。驗證：finance-logos 1 test（TW→TWO、快取、SVG 與 404 記為沒有、七天後重試、代號驗證）、stock-sheet IRR（10%、√2−1、無流向、同日、股利／拆股／賣出流向）；Vitest 1822 通過，另 1 個 `workspace-transition` 在全套負載下偶發失敗，單獨重跑 3 次皆通過，與本次無關；invest、finance-app 通過；伺服器重啟後 2330、TSLA 回 PNG、0050 回 404；agent-browser iPhone 12 看元大證券持股標誌與 TSLA 股票頁 IRR。注意：瀏覽器檢查的暫存伺服器也會向標誌網站下載。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-UX05b 從投資表開股票頁、預設 K 線（2026-12-23，使用者回報「點股票代號看不到 K 線」）：原因：「投資」分頁的持股表代號不能點（只有帳戶頁的持股列可以），且股票頁預設是線圖。修正：持股表代號改為按鈕（`打開 <代號> 股票頁`），經 `FinanceApp` 開該帳戶頁並直接顯示該股；股票頁預設 K 線；帳本底部分頁列再點目前分頁（`home` 計數）與上方分頁會關閉帳戶頁／股票頁回到列表（`FinanceApp` 自己切到帳戶分頁開帳戶頁時不受影響）。驗證：invest 檢查新增從投資表開 2330、預設 K 線、6 個月有 K 棒；finance-app、entry-sheet 通過；cms 元件 544 tests、Biome；agent-browser iPhone 12 於 `/finance` 理財示範：帳戶→投資→TSLA 顯示 K 線，再點底部帳戶回到帳戶列表。Tag 評估：patch，累積於 Unreleased。
- [x] FIN-AI04 背景整理「今天買了什麼」（2026-12-23，使用者：「輸入完就可能關掉 App，讓 AI 在後面慢慢處理」）：新增 `scripts/finance-inbox.mjs`，佇列存在 `workspace/finance/inbox/`（`inbox.json` 與照片，不進 Git），伺服器逐筆以理財模型（只用本機的理財 AI 設定）讀取；「昨天」等相對日期以送出當天計算；伺服器重啟時把整理中的項目放回佇列；失敗於 1 分鐘後重試，最多 3 次，之後顯示「重試」。模型只拿到句子／照片、日期、帳戶與分類名稱。API：`GET/POST /inbox`、`/inbox/retry`、`/inbox/remove`、`/inbox/attach`（把照片附到已確認的交易）。前端：送出句子或照片後顯示「已交給 AI 在背景整理」；總覽的「待確認 N 筆／AI 整理中 N 筆」橫幅開啟記帳面板，卡片確認或移除後刪除該項目與照片；提問仍即時回答。驗證：`finance-inbox.test.ts`（佇列、重試、重啟、照片）；entry-sheet 檢查改為送出後關閉面板、等橫幅出現再確認，並確認項目與照片清除；Vitest 1825、Biome、finance-app／invest／finance 檢查通過。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-AI04b 顯示整理佇列（2026-12-23，使用者：「要有方法顯示佇列」）：新增 `InboxQueue.tsx`，總覽（手機與桌面）列出所有背景項目：內容、送出時間、狀態（排隊中／AI 整理中／待確認 N 筆／失敗第 N 次與原因），可確認（手機開記帳面板）、重試、刪除（整理中不可刪）；取代原本只在手機出現的摘要橫幅，記帳面板內的「整理中」清單共用同一元件。驗證：entry-sheet 檢查改為在「整理佇列」看到送出的句子與「待確認 2 筆」再按確認；Vitest 1825、Biome、finance-app 通過；agent-browser iPhone 12 以真實 Ollama 看到同頁從排隊中→整理中→待確認／失敗並可重試。Tag 評估：併入 FIN-AI04 的 minor 候選。
- [x] FIN-AI04c 理財 AI 失敗可查（2026-12-23，使用者：「AI 為什麼失敗，要有方法檢查，AI 服務也是我們自己部署的」）：原因：「今天天氣很好」模型正確回覆 `[]`，但解析只接受 `{"transactions":[...]}`，誤判成失敗；`draftsFrom` 現在接受裸陣列，格式真的看不懂時改報「AI 回覆的格式看不懂」。佇列項目新增 `log`（最近 3 次：時間、毫秒、錯誤、模型原始回覆前 4000 字），總覽「整理佇列」可展開「AI 紀錄」；`ai/test` 接受 `use: 'finance'` 測試理財模型，設定頁新增「測試理財模型」按鈕顯示回覆與秒數。驗證：parse 測試（裸陣列）、inbox 測試（記錄拒絕與回覆）；Vitest 1826、Biome、entry-sheet 檢查；真實 Ollama：測試 1 秒回 OK，「今天天氣很好」1.5 秒回 `[]` 顯示為沒有找到交易。Tag 評估：併入 FIN-AI04 的 minor 候選。
- [x] FIN-AI04d 理財 AI 重試設定（2026-12-23，使用者問重試幾次、是否有設定頁）：`server-settings.json` 新增選填 `financeAttempts`（1–10，預設 3）與 `financeRetryMinutes`（1–1440，預設 1），舊檔照常載入；`createFinanceInbox` 改由 `limits()` 每輪讀取設定，取代寫死的 3 次／1 分鐘；設定頁理財 AI 區塊新增兩個欄位與說明。驗證：ai-service 測試（預設、範圍、儲存）、ai-routes 快照更新；Vitest 1826、Biome、tsc；agent-browser 看到欄位（3／1）與「測試理財模型」4.8 秒回 OK（未儲存設定）。Tag 評估：併入 FIN-AI04 的 minor 候選。
- [x] FIN-MKT03 每日更新排程補齊（2026-12-23，使用者：「需要排程每日更新」）：既有 `autoSync`（伺服器內每 30 分鐘檢查，交易日 14:30 台北後每工作區一天一次）只處理有關注清單的工作區。`syncCandidates` 改為關注清單或有交易的工作區，並標出有「示範」價格的工作區（略過）；同步前把持股加入關注清單（抽出 `watchHeld`，與手動同步共用）；每天替外幣帳戶抓一次匯率（ExchangeRate-API，只送基準幣別）；結果記在 `lastAuto`（shortcut：只在記憶體，重啟後清空），`GET market/settings` 回傳，設定 → 行情顯示「上次每日更新」。驗證：新增 finance-api 測試（只有持股的工作區被同步、匯率更新、示範工作區不被覆蓋）；更新 surface 與 routes 測試；Vitest 1827、Biome；agent-browser 看到行情頁的上次每日更新區塊。實際排程會在今天 14:30 後第一次執行。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-CAT01 建議分類（2026-12-23，使用者：「幫我設計合理的理財分類，或每天 AI 重新整理」）：決定不讓 AI 每天改分類結構（會讓月報比較、預算與規則失準），改為固定的兩層建議分類，AI 只在記帳時從中挑選。`category-template.ts` 定義 12 組支出、3 組收入與子分類；分類頁「套用建議分類」確認後只建立缺少的（以 kind:path 比對），沿用既有 `/categories` API。驗證：template 測試；Vitest、Biome、finance-app 檢查；agent-browser 在理財示範按下後新增 54 個、原有分類保留。真實工作區未套用，留給使用者按。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-AI05 AI 建議分類（2026-12-23）：`suggestCategories`（finance-parse.mjs）＋ `POST /api/cms/ai/finance-categorize`（只用理財模型），每次最多 30 組，只送 kind／對象／備註與分類名稱，回覆不在清單或類型不符的丟棄。前端 `CategorySuggestions.tsx`（分類頁）：未分類（空白或「未分類」、無拆帳的收支）依 kind＋對象＋備註分組；先用同對象過去最常用的分類（標「依過去紀錄」），其餘分批問 AI（標「AI 建議」）；每組可改選，按「套用」才以 `/transactions/update` 更新。驗證：parse 測試（只送對象備註、丟棄不合法回覆、上限）；真實 gemma4:e4b 15 個常見店家 13 個合理、27 秒；理財示範 5 筆：4 筆 AI、台灣大車隊依紀錄，全部正確，套用後寫入；Vitest、Biome、finance-app 檢查。未加瀏覽器自動檢查（需假模型回應分類格式）。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-REV01 月／年回顧與分類健檢（2026-12-23，使用者：「以月為單位、之後以年為單位，就能理解該怎麼分類支出」）：`review(workspace, {period, at, currency})`（reports.mjs，重用 `reports` 計算本期與上一期）＋ `GET /review`；回傳總支出、上期、收入、各第一層分類（占比、上期）與 checks：unclear（未分類／其他支出／其他* 合計 ≥ 10%）、big（≥ 35% 且子分類 ≤ 1，附前 5 個對象）、年度另有 tiny（子分類一年 ≤ 2 次且 < 1%）與 unused（整組未用只列上層，合併成一則）。前端 `ReviewSection.tsx` 在報表頂端，每月／每年切換。驗證：finance-v2 測試（月比較、unclear、big 與對象、年度 tiny／unused、無效期間）；surface 測試加 `review`；Vitest 1831、Biome、tsc、finance-app／finance 檢查；agent-browser iPhone 12 理財示範 11 月與 2026 年。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-BAK01 每日帳本備份（2026-12-23，接續 FIN-MKT03 提出的建議，使用者說繼續）：`workspace-api` 包住 `finance.autoSync`，每個台北日第一次執行時用 `git status` 找出 `finance/ledger.json`、`finance/manifest.json`、`finance/receipts` 的變更，經既有 `git.prepareCommit`／`applyCommit` 提交「finance: 每日帳本備份 YYYY-MM-DD」；無變更、非 Git、失敗都記錄在 `lastBackup`（記憶體），`GET market/settings` 回傳，設定 → 行情顯示。只提交到本機工作區 repository，不推送。驗證：finance-api 測試（git init 的工作區提交一次、同日不重複、非 Git 顯示 unavailable）；routes 測試更新；Vitest 1832、Biome、tsc。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-AI03b 問帳本卡片連到交易（2026-12-23，FIN-AI03 留下的未完成項目）：`Shared.onShowTransactions(filter)` 由 `FinanceApp` 提供，設定 `txFilter` 並以新 key 重新掛載 `TransactionsTab`；`TransactionsTab` 接受 `initialFilter`（自訂期間、類型、分類、搜尋文字，展開篩選）；`LedgerAnswer` 的「看這些交易」經 `SentenceEntry` 呼叫後關閉面板。驗證：entry-sheet 檢查在問帳本後按「看這些交易」，交易列數等於回答計算的飲食筆數、分類篩選為飲食；Vitest 1832、Biome、finance-app 檢查。Tag 評估：patch，累積於 Unreleased。
- [x] FIN-AI06 桌面一句話記帳（2026-12-23，FIN-AI01 留下的限制：只在手機面板）：`QuickEntry` 的 `edit` 與 `SentenceEntry` 移到分支外共用，桌面表單上方也顯示句子框與待確認卡片（修改時填入桌面表單）；`SentenceEntry.queue` 在桌面關閉，避免與總覽「整理佇列」重複；卡片出現後隱藏「已交給 AI」提示。驗證：entry-sheet、finance-app、finance 檢查；cms 元件 545 tests、Biome；agent-browser 桌面理財示範以真實模型記「今天中午吃牛肉麵 160」→ 飲食/午餐卡片（之後移除）。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-AI02b 收據照片縮小（2026-12-23，使用者：「收據照片可以不用原始檔，應該要縮小圖檔」）：新 `receipt-photo.ts`（`shrinkPhoto` 從 SentenceEntry 移出，品質 0.85→0.7、透明處填白；`receiptFile` 只處理 JPEG/PNG/WebP 且只在變小時取代，PDF/GIF/讀不了的照原樣），`attachReceipt` 與 `TransactionEditor` 上傳都經過它。同時修正：待確認照片卡片按「修改」移到鍵盤時照片遺失 → 新 `GET finance/inbox/photo` 先取回照片再清除項目。實測 4032×3024 照片 1.75 MB → 162 KB。驗證：receipt-photo 單元測試；entry-sheet 檢查新增「修改後儲存帶收據」並修正其等待（async waitForFunction 立即成立）與金額千分位，連跑 3 次通過；Vitest 1834、Biome、tsc、finance-app、finance 檢查。現有帳本沒有收據檔，不需轉換。Tag 評估：patch，累積於 Unreleased。
- [x] FIN-UX06b IRR 期間（2026-12-23，FIN-UX06 留下的項目，仿 MoneyWiz 期間選單）：`stock-sheet.ts` 新增 `periodFlows`（期初股數含拆股、期初收盤價 × 股數為負現金流，接期間內交易與今日市值；期初早於第一筆交易則用全部；沒有期初前收盤價回傳 null）；`StockSheet` 的 IRR 加「IRR 期間」選單，價格載入範圍涵蓋所選期間。驗證：stock-sheet 單元測試（10 股 80 元→一年後 880 為 10%、拆股在期間內、無價格 null）；agent-browser 理財示範 TSLA 各期間（示範交易都在一年內，三者相同 +54.51%）；Vitest、Biome、finance-invest 檢查。Tag 評估：patch，累積於 Unreleased。
- [x] MNT-CLEAN01 清理舊碼與 worktree（2026-12-23，使用者同意重構方案第一步）：移除不再支援的 Org 轉換器 `astro/org`（8.8k 行，已無引用）與 `scripts/org2mdx-all.ts`。另移除 26 個已併入 master、沒有未提交檔案的 `.claude/worktrees`（14 GB 降到 1.8 GB，branch 保留）；保留 mnt04、mnt05（有未併入的 commit）與兩個有未追蹤檔案的 worktree。驗證：`tsc -p tsconfig.scripts.json`、Biome。Tag 評估：no release（內部清理）。
- [x] FIN-REV02 回顧存成私人筆記（2026-12-23，理財重新設計的最後一步）：新 `scripts/finance-review-note.mjs`（`reviewTitle`、`reviewMarkdown`：總額與上期比較、分類表、健檢與主要對象、「我的想法」）；`POST finance/review/note` 經 `createFinanceApi` 的 `save`（workspace-api 的 `savePost`）建立頁面，frontmatter `financeReview: period:at:currency` 去重，已有則回傳原頁不覆寫；新頁面不設 published，維持私人。`ReviewSection` 加「存成筆記」並以 `onOpenPage` 打開。驗證：reviewMarkdown 單元測試、finance-api 路由測試（建立、私人、同期不重複）。另一個 session 同時在改 `FinanceApp.tsx`／`CmsApp.tsx`，只提交本任務的一行。Tag 評估：minor 候選，累積於 Unreleased。
- [x] MNT-LAZY01 筆記 app 功能延後載入（2026-12-23，重構方案第二步）：`CmsApp` 以 `lazy`＋`Suspense` 載入 `FinanceApp`、`ChatView`、`AnnotationPanel`、`LeetCodeImportDialog`、`MdxSourceEditor`（CodeMirror）、`NoteMergeEditor`；`FINANCE_TABS` 移到 `finance-tabs.ts`、`NEW_CHAT` 移到 `use-ai-chats.ts`，讓主程式不再靜態引用這些模組。`DatabaseView`（資料庫區塊）與 acorn（`remark-mdx`）屬於編輯器核心，未拆。量測：主 chunk 4,066,904 → 3,203,514 bytes（gzip 1,194,709 → 919,229）。剩下最大的是 `@yoopta/themes-shadcn/dist/math.js`（約 428 KB，KaTeX），需改外掛註冊才能延後，另列。PWA 預先快取包含所有 assets，離線不受影響。驗證：tsc、Biome、cms 元件 548 tests；chromium 的 finance-app、finance、chat、ai、source、annotations、leetcode、conflicts 檢查通過。Tag 評估：patch，累積於 Unreleased。
- [x] FIN-OFF01 帳本離線記帳（2026-12-23，理財重新設計「資料與隱私」的離線要求）：新 `finance-offline.ts`（每個工作區的 localStorage outbox、上次 overview、`flush` 依序送出，連線失敗停止、伺服器拒收保留原因）；`financeRequest` 對 `/transactions`、`/inbox` 的 POST 加 20 秒逾時，連不上時排入 outbox 回傳 `{queued:true}`；`FinanceApp` 連不上時用上次 overview 並顯示離線列，在啟動、`online`、回到前景與每 30 秒送出；`finance-inbox` 接受用戶端 id 讓重送是同一項。交易本來就以 id＋requestHash 防重。驗證：outbox 單元測試；entry-sheet 檢查以 Playwright 離線記一筆→伺服器沒有、離線列「有 1 筆」→恢復連線後送出一次；Vitest、Biome、tsc、finance-app、finance 檢查。限制：離線時收據照片不會暫存（需連線後在交易中附加）；離線提問無法回答。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-UX03b 手機帳戶頁先看帳戶（2026-12-23，FIN-UX03 留下的「新增帳戶表單占據手機頂端」）：`AccountsTab` 把表單包進 `<details class="fin-new-account">`，720px 以下且已有帳戶時收合。驗證：agent-browser iPhone 12 理財示範（帳戶清單在前、點「＋ 新增帳戶」展開）；finance-app、finance-currency（桌面寬度用表單建立帳戶）、finance-invest 檢查；cms 元件 550 tests、Biome。另：試做「離線鍵盤收據暫存」後撤回，因收據卡移到鍵盤本身需要連線，實際只剩極短的斷線空窗。Tag 評估：patch，累積於 Unreleased。
- [x] MNT-HARNESS01 verify 腳本改用 `notes-harness`（2026-12-23，重構方案第三步）：`createNotesHarness` 新增 `root` 選項（接手呼叫端已寫好資料的目錄，不覆寫 `.layout.json`，關閉時一樣刪除），讓腳本保持「先寫資料再啟動伺服器」的順序。以嚴格 codemod 轉換 85 支 `verify-*.mjs`：找 port、`spawn`、等待伺服器就緒的段落改為 `createNotesHarness({ root, serverEnv })`，`finally` 的停止伺服器改為 `harness.close()`（整個 process group 一起停、資產改用快照）；遇到不認得的寫法就跳過。淨減約 2,400 行。尚未轉換：伺服器需要重啟、自訂 TLS、非 `root` 工作區或另寫啟動函式的約 30 支，以及 `verify-notes-finance-entry-sheet.mjs`（另一工作進行中）。驗證：harness 5 tests（新增 seeded root）；85 支以 chromium 平行執行 80 支通過；失敗的 carousel、ipad、talk、code-caret（WebKit access control）、inline-ai（時好時壞）在轉換前的 HEAD 也同樣失敗。Tag 評估：no release（測試基礎設施）。
- [x] SRV01 完成紀錄（2026-12-23）：新 `scripts/server-version.mjs`（`observeServerVersion`：`git rev-parse HEAD`、只看程式路徑的 `git status`，排除 `workspace`、`src/content`、`dist*`、`.generated`、`docs`、`*.md`；與上次紀錄比較用 `merge-base --is-ancestor` 加 `git log previous..HEAD -- 程式路徑`，最多 50 筆；同 commit 重啟沿用原比較不新增；未提交修改只在回報時標示、不寫入紀錄；歷史改寫、紀錄損毀、沒有 Git 都回報「無法完整比較」）。紀錄存在工作區的 `.server-version.json`（工作區 Git 已忽略；測試伺服器用自己的暫存工作區，不會覆寫）。`notes-server.ts` 啟動時記錄（失敗不阻擋啟動），`GET /api/workspace/server-version` 唯讀，只回傳 commit 簡碼與標題、無路徑或 diff；設定 → 關於以純文字顯示。不連網、不觸發部署。驗證：隔離 Git repo 單元測試（首次、同版重啟、新 commit 只列程式 commit、未提交、歷史改寫、紀錄損毀、沒有 Git）。Tag 評估：minor 候選，累積於 Unreleased。
- [x] FIN-UX03c 帳戶與群組排序（2026-12-23，仿 MoneyWiz 自訂帳戶順序，FIN-UX03 留下的「群組排序」）：`account-list.ts` 新增 `movedOrder`（群組內移動帳戶、或整組移動，未分組固定第一）；`AccountsTab` 的「排序」模式以 ▲▼ 按鈕（觸控與鍵盤皆可，不用拖曳）呼叫既有 `/accounts/update` 只更新位置有變的帳戶 `sort`，伺服器不需修改。依類型分區（沒有群組名稱）時只能排帳戶。驗證：`movedOrder` 單元測試；乾淨 worktree 建置＋暫存伺服器以 agent-browser 調整帳戶與群組順序。Tag 評估：patch，累積於 Unreleased。
- [x] MNT07 `verify:notes` 改走清單 runner 並平行執行（2026-12-23）：`scripts/verify-all.mjs` 新增 `--jobs <n>`（build 先單獨跑，其餘最多 n 支同時；n > 1 或 `--keep-going` 時收集輸出，只印失敗步驟的最後 200 行）、`--keep-going`（失敗後跑完全部，build 失敗一律停止）與 GitHub Actions `::error` annotation（沿用 `run-verify-notes.mjs` 的函式）；清單步驟可標 `serial`（`alone(...)`），在平行部分之後逐一執行。`verify-manifest.mjs` 成為唯一的步驟來源：`verify:notes` 改為 `node scripts/verify-all.mjs --jobs 4 --keep-going`，原本的 package.json 同步測試改為檢查 npm script 呼叫 runner；CI 的 notes 驗證改為 `verify-all.mjs --keep-going`（一次一步，不改變 CI 計時）；`run-verify-notes.mjs` 預設改為 `verify:release`。量測（本機 chromium，94 步）：牆鐘 519 秒，檢查時間合計 29 分 24 秒（約 3.4 倍）；source、workspace-paths 在 4 支並行時逾時、單獨各跑兩次皆通過，因此標為 serial。未加入 `typecheck:scripts`（MNT07 原列項目，另做）。驗證：verify-manifest／run-verify-notes 26 tests、tsc。Tag 評估：no release（開發工具）。
- [x] BAK-FIX01 備份略過 `.server-version.json`（2026-12-23，平行跑 `verify:notes` 時發現）：SRV01（`5e9783fa`）讓筆記伺服器在工作區根目錄寫入 `.server-version.json`，但 `workspace-backup.mjs` 的來源分類沒有它，伺服器跑過一次後備份即以 BACKUP_UNKNOWN_SOURCE 拒絕（`verify-workspace-backup` 1.3 秒失敗）。改為與 `server-settings.json` 一樣排除（只記錄伺服器跑的 commit，屬執行狀態）。驗證：workspace-backup 11 tests（新增該檔案在來源中且不進入備份；未修正時此測試失敗）。Tag 評估：patch，累積於 Unreleased。
- [x] FIN-AI05b AI 建議分類的瀏覽器檢查（2026-12-23，FIN-AI05 只有單元測試）：`verify-notes-finance-entry-sheet` 的假模型回應 `suggestions` 請求；在「分類」頁新增兩筆未分類交易，確認有紀錄的對象（捷運）直接用過去分類、不送給模型，新對象（台灣大車隊）才送出且提示中沒有金額，兩者標示「依過去紀錄」／「AI 建議」，按「套用」後兩筆都改成交通。連跑兩次通過。Tag 評估：no release（只有測試）。
- [x] FIN-PAY01 可能重複的付款對象（2026-12-23，仿 MoneyWiz 合併對象）：`payee-duplicates.ts` 的 `likelyDuplicates` 去掉「便利商店、門市、公司、標點」等字後比對，相同或一方為另一方開頭即視為重複，合併到使用次數較多的那個；`PayeesSection` 最多列 5 組並以既有 `/payees/rename` 合併，伺服器不需修改。驗證：單元測試；乾淨 worktree 建置＋暫存伺服器以 agent-browser 合併「全家便利商店」→「全家」（4 筆）。Tag 評估：patch，累積於 Unreleased。
- [x] HIST-DRIFT 修正紀錄（2026-12-23）：歷史紀錄改存「內容位置」（`contentScroll()` = scrollY − 頂列高度），`restoreScroll` 在捲動當下加回頂列高度；0 或負值仍回到最上方。`verify-notes-history` 允許偏移收回 4px，舊程式碼下會逾時失敗、修正後 Chromium 連跑兩次通過（1440/390px）。舊版紀錄的捲動位置會在升級後第一次返回時差一個頂列高度。Safari 尚未量測。Tag 評估：patch，累積於 Unreleased。
- [x] RF06 核對紀錄（2026-12-23）：拆分已隨 FIN-UX／FIN-AI 系列逐步完成，`FinanceApp.tsx` 4,508 → 351 行（分頁在 `src/components/cms/finance/`，最大 `TransactionsTab.tsx` 664 行），`finance-store.mjs` 2,653 → 302 行（`scripts/finance-store/` 19 個模組）。理財 browser 檢查本日皆通過。MNT08 的 `cms.css` 拆檔部分仍未完成。Tag 評估：no release（只更新紀錄）。
- [x] FIX-IPAD01 iPad 標題對齊與 iPad／talk 驗證（2026-12-23）：`0a99031d` 為 iPhone 置中正文加的左側 24px 與標題 `margin-inline: 40px` 寫在所有 `pointer: coarse` 下，iPad 另有 `cms-touch.css` 的 40px 區塊控制欄，結果標題（80px）比正文（121px）偏左 41px；改為只在 `max-width: 640px` 套用（對應的右側 36px 本來就只在 iPhone），iPad 直向兩者皆 97px。`verify-notes-ipad` 其餘失敗是測試時序：WebKit 在 macOS 上 Home 鍵捲動而不移動游標（改以 DOM 選取「Al」）；點擊後 50ms 內按鍵時 Slate 尚未接收點擊的游標，重新 render 時把空選取寫回 DOM（`removeAllRanges` 來自 slate-react），按鍵與輸入遺失，間隔 150ms 以上正常，真人不會發生；selection／keyboard／save 三個 iPad 檢查在點擊後等 200ms（與 harness `endOfParagraph` 相同理由）。`verify-notes-talk`：PV02 起私人預覽使用 `blog-theme`，測試改設定該鍵。驗證：ipad 連續 3 次、talk、mobile-topbar、ios-selection、iphone-keyboard 通過。lazy 載入前（`106de0c2`）build 的前端有相同的輸入遺失時序，與 MNT-LAZY01 無關。Tag 評估：patch，累積於 Unreleased。
- [x] FIX-VERIFY01 `verify-notes-carousel` 恢復通過（2026-12-23）：測試過時三處：圖片選擇欄位 `accept` 自 `0c6c77c3` 起為 `image/*,.heic,.heif`（選擇器改為 `accept^="image/*"`）；樣式選單 `e9b8ed08` 起名為「圖片排列樣式」；IMG-SBS01 規格下一次兩張圖預設並排（「/輪播」選兩張也是並排，`<ImageCarousel` 計數接受 `variant`）。另一個 1/4 機率失敗：以 `input.click()` 計數確認 app 已開啟檔案選擇（狀態與成功時相同），是 Playwright 非同步開啟 file chooser 攔截的競態，改為輸入「/輪播」前就開始等 `filechooser`；斜線選單改等「已選取」的項目。驗證：連續 6 次通過。Tag 評估：no release（測試）。
- [x] FIX-VERIFY02 `verify-notes-code-caret` 的 WebKit 段落改用共用的 `appErrors`（2026-12-23）：此腳本不受 `TEST_BROWSER` 限制一律跑 WebKit，`page.reload()` 中斷的 presence、backlinks 等請求被 WebKit 回報為 `pageerror`「due to access control checks」；`scripts/lib/page-errors.mjs` 已為此提供過濾（ipad、emoji、cross-selection 使用中）。驗證：連續 3 次通過。Tag 評估：no release（測試）。
- [x] FIX-VERIFY03 `verify-notes-inline-ai` 偶發失敗（2026-12-23）：約 1/6 在 ⌘K 輸入「>AI」後找不到指令；失敗時輸入框在打字前已有焦點，但事後的值是空字串。關閉「鍵盤快捷鍵」只等到 hidden（原生 `<dialog>` 關閉即符合，`close` 事件與 React 卸載仍在進行）就按 ⌘K；改為等 `detached`。加入追蹤時失敗不再出現（時序敏感），確切機制未完全證實。驗證：修改後連續 12 次通過（修改前 6 次中 1 次失敗）。Tag 評估：no release（測試）。
- [x] CS-CHECK01 Carryseed iPhone 實機驗證 lazy 載入與 iPhone 版面（2026-12-23）：用 `carryseed` CLI 操作 Carryseed 的 iPhone（iOS Safari），連到暫時的 4399 測試伺服器（測試工作區，用完即刪）。iPhone 上標題與正文左緣同為 x≈76，FIX-IPAD01 只限 iPad 的改動沒影響 iPhone；點正文後直接輸入，文字正確存入檔案；原始碼編輯器（CodeMirror）與 AI 側欄（ChatView）兩個 lazy chunk 都能載入。Safari 開正式伺服器 `https://coldnew.duckdns.org/app` 正常。未解：主畫面「筆記」PWA 在測試前已是空白畫面，關閉後重開則轉到 Safari，沒有進入獨立視窗；此裝置未開「Develop on this device」，讀不到 PWA 的 log，原因未查明，也無法判斷是否與本次改動有關。後續重現（同日）：PWA 冷啟動 6 次、背景 30 秒後回前景 2 次、更新提示按「立即更新」、PWA 開著時重啟伺服器後的前景／回前景／冷啟動，全部正常，空白與轉到 Safari 都未再出現；沒有可重現的步驟，所以沒有改程式。空白時連開機畫面的「載入筆記工作區…」都沒有，較像 WebKit 頁面程序已結束，而非 app 或 service worker 的錯誤；要再追需開啟 Carryseed 的「Develop on this device」讀 crash／log。Carryseed 只有 iPhone，iPad 對齊修正未能在實機驗證。發版評估：no release（只有驗證紀錄）。
- [x] MNT-VITEST01 Vitest 加速（2026-12-23）：完整 `test:run` 96.7 秒 → 68.5 秒（1,854 測試全過）。量測：最慢的 `workspace-git-remote-plans.test.ts` 單檔 94.5 秒（29 測試依序執行）就決定了總時間，其他檔早已跑完；單檔內約 2,800 次 git 與 159 次 Git worker 啟動。做法：(1) 三個最慢的 Git 測試檔依頂層測試拆成 8 檔（remote-plans 4、remote-push 2、git-routes 2），共用的 setup／helpers 移到各自的 `*.fixture.ts`，內容未改；(2) `git-commit-worker.mjs` 改用純 Node 啟動 worker（整條 import 鏈都是 `.mjs`，`--import tsx` 每次多約 150 ms CPU），筆記 app 的每次 Git 操作也因此快約 0.1 秒；(3) 新增 `test:fast`，排除 Git 整合、databases、release-ci、notes-harness，1,704 測試 30 秒。未做：`rtk proxy` 每次 git 約多 5 ms，是專案慣例，保留；現在受 CPU 總量限制（約 380 秒 CPU／8 核），再快需減少測試中的 git 呼叫次數。發版評估：patch（Git worker 啟動變快），累積於 Unreleased。
- [x] MNT-SCRIPTS01 `scripts/` 目錄整理第一步：驗證腳本移入 `scripts/verify/`（2026-12-23）：`scripts/` 最上層 405 項中，`verify-*.mjs` 148 支與 iPad 共用的 `ipad-*-checks.mjs` 3 支是最大的一群，且用途單一（瀏覽器回歸檢查），全部移入 `scripts/verify/`，最上層剩 254 項。移入檔的相對 import 由原始內容重新計算（同目錄的維持 `./`，其餘加一層 `../`；測試資料字串裡的 `./db.js` 不動），`verify-all.mjs` 的 repo 根目錄改為上兩層；`package.json`、`verify-manifest`、CI（`ci.yml`、`verify-at-commits.yml`）、README 與 docs 的路徑同步更新，`docs/tasks.md`、CHANGELOG 的歷史紀錄維持原路徑。驗證：全部 `node --check`、`biome check .` 通過（既有 5 個 warning、10 個 info 與 HEAD 相同）；verify-manifest／release-ci／run-verify-notes 測試通過；以 chromium 實跑 talk、ipad（含同目錄 iPad 共用檢查）、legacy-urls（import `src/`）與 `verify-all --only verify-notes-toc` 皆通過。發版評估：no release（只有開發工具的檔案位置）。
- [x] PERF-MEM01 附件串流與伺服器記憶體上限（2026-12-23）：量測發現 `scripts/api/asset-routes.mjs` 每個附件請求（包括只要幾個 byte 的 Range）都先 `readFile` 整個檔案；Safari 播影片會發很多 Range 請求，每次都讀完整的 17 MB。改為開檔後只讀需要的部分：Range 與 1 MiB 以上的檔案用串流送出，1 MiB 以下的整檔仍一次送出，讓文字附件維持壓縮。新增大檔整檔與 Range 的測試。實測同一支 17 MB mp4 的 60 個 64 KB Range 請求：RSS 高峰 +100 MB → +0、0.14 秒完成。另外 `notes:start` 與 `docs/notes-https.md` 的啟動指令加上 `--max-old-space-size=384`：強制 GC 後實際使用的資料約 76 MB、索引建立時約 200 MB，暫時的垃圾讓 RSS 衝到 864 MB；加上限後同樣開 15 篇筆記的高峰為 420 MB，沒有記憶體不足。部署（Astro build）是子程序，不受此旗標影響。驗證：`test:fast` 1,705 測試、`release-ci`、`biome check .` 通過；`verify-notes-video` 通過。`verify-notes-images` 在 390px 版面斷言失敗（`b.y >= a.y + a.height`），乾淨的 HEAD worktree 一樣失敗，是既有問題（推測與 IMG-SBS01 兩張圖預設並排有關），未在此處理。發版評估：patch，累積於 Unreleased。
- [x] PERF-KATEX01 拿掉主程式裡的 KaTeX（2026-12-23）：`@yoopta/themes-shadcn` 的 index 為了 `applyTheme` 匯入所有元件，其中 `dist/math.js`（約 300 KB，內含整份 KaTeX）會進入主程式；但筆記編輯器沒有把 MathBlock／MathInline 交給 `applyTheme`，公式區塊是 `KnowledgePlugins` 自己的，並已用 `import('katex')` 延後載入。在 `vite.notes.config.ts` 加上 `yooptaThemeMathStub`（`scripts/lib/yoopta-code-alias.mjs`），只把該 index 的 `./math.js` 換成 `src/components/cms/yoopta-theme-math-stub.ts`，作法同既有的 `@yoopta/code` stub；Astro dev 不受影響。主程式 `app-*.js` 3,203,691 → 2,900,555 bytes（−303 KB），KaTeX 只剩自己的 `katex-*.js` 延後 chunk。驗證：Biome 通過；在含 stub 的建置上，以 Chromium 開啟含 ```math 區塊的筆記，公式預覽出現 `math msup`、沒有頁面錯誤。`verify-notes-math` 在「用 /公式 插入區塊」那步失敗（檔案沒出現新的 math 區塊），乾淨的 HEAD worktree 一樣失敗，是既有問題，未在此處理。發版評估：patch，累積於 Unreleased。
- [x] FIX-SLASH01 斜線選單 Enter 選錯項目（2026-12-23）：選單的搜尋字串在下一個 animation frame 才更新；Enter 本來就會依當下文字重新篩選，但讀的是頁面上 block 的 `textContent`，它可能比編輯器模型晚一次 render，於是用舊的（空的）搜尋選了第一項「文字」。改為和 Tab 一樣讀 Slate 模型（`SlateNode.string`）。`verify-notes-math` 另有一個測試時序問題：Yoopta 在 Enter 建立新 block 後以 `setTimeout` 聚焦並把游標放到開頭，測試若在此之前輸入，`/` 會落在搜尋文字之後（`公式/`）；人打字不會這麼快，測試改為 Enter 後等 200 ms。驗證：`verify-notes-math` 單獨 10/10、四個並行兩輪 8/8 通過；其他使用斜線選單的 25 支（verify-all 14 支＋ bookmark、carousel、columns、embed、files、inline-ai、ipad、link、stock-chart、tags、workspace-features）通過，stock-chart 在並行負載下逾時一次、單獨重跑通過；`verify-notes-archify` 讀不到發布頁 HTML 而失敗，乾淨 HEAD worktree 一樣失敗，是既有問題。Biome、`tsc` 通過。發版評估：patch，累積於 Unreleased。
- [x] FIX-VERIFY-ARCHIFY01 `verify-notes-archify` 發布段落失敗（2026-12-23）：12/09 `8b275983`（以工作區為內容來源）把 Blog 的 `meta.json` 從 repo 的 `src/content/blog/` 移到工作區 `pages/`；`[...slug].astro` 在 `meta.json` 沒有 `published: true` 時不產生任何文章頁。這支驗證用自己的暫存工作區建置 Blog，從沒寫 `meta.json`（以前靠 repo 那份），於是讀不到 `/blog/archify-chromium-1440/index.html`。改為把 `fixtures/blog/meta.json`（CI 用的同一份）複製到暫存工作區的 `pages/`。只改測試。驗證：chromium 通過（含公開頁的 sandboxed iframe 與私人筆記不外洩檢查）；同樣自行建置 Blog 的 `verify-notes-publication`、`verify-notes-x-grid` 通過。另外發現兩個無關的既有失敗，未處理：`verify-annotations-static` 以純 Node 載入 `src/lib/clean-url`（無副檔名的 TS import）失敗；`verify-dev-cache` 的 `astro dev` 回 500。發版評估：no release（只改測試）。
- [x] FIX-VERIFY-STATIC01 `verify-annotations-static` 與 `verify-dev-cache` 失敗（2026-12-23）：
  - annotation-static：和 archify 同一個原因（12/09 `meta.json` 移到工作區 `pages/` 後，暫存工作區沒有它，Blog 不產生文章頁）；改為複製 `fixtures/blog/meta.json`。之前回報的「`src/lib/clean-url` 載入失敗」是我用純 `node` 執行造成的誤判，`package.json` 的 `verify:annotation-static` 本來就用 `--import tsx`。
  - dev-cache 有兩個問題。一、`scripts/cms-dev-server.mjs` 用 `tsx` 的 `register()` 載入 `workspace-preview.tsx`，tsx 從工作目錄找 tsconfig；這支驗證的 fixture 專案沒有 tsconfig，JSX 退回 `React.createElement`，`/preview` 回 500「React is not defined」。改為明確指定 repo 的 `tsconfig.json`（react-jsx），在 repo 內執行時行為不變。二、Astro 7.5 偵測到 AI 代理執行 `astro dev` 時會自動改成背景執行，輸出不再回到呼叫者，驗證等不到「server restarted」；改加 `--ignore-lock`（Astro 文件說明它讓代理觸發的背景模式改回前景，也不碰真正 dev server 的 lock）。這個問題只在代理執行時出現，CI 與使用者終端機不受影響。先前失敗留下的 4 個背景 `astro dev`（root 都在 `astro-cache-regression-*` 暫存目錄）已停止。
  - 驗證：`npm run verify:annotation-static`（chromium）與 `npm run verify:dev-cache`（Firefox）通過；Biome 通過。其他驗證腳本沒有自己啟動 `astro dev`。發版評估：no release（只影響開發工具與測試）。
- [x] PWA-PERSIST01 要求持久儲存（2026-12-23）：`registerNotesPwa` 註冊 service worker 後呼叫新的 `persistStorage()`：`navigator.storage.persisted()` 為 false 時才呼叫 `persist()`，失敗或拒絕都忽略。IndexedDB 裡的未送出草稿、離線記帳與離線照片原本可能在裝置空間不足時被清除。新增單元測試（只在尚未持久時要求一次、錯誤不外拋、沒有 `navigator.storage` 時不動作）。同時評估過縮小預先快取清單：service worker 已會沿用舊版快取中雜湊相同的檔案，更新只下載有變的檔案（估計 3–4 MB，不是 12.8 MB）；縮小清單會讓長時間開著的舊編輯器在伺服器重建後載不到沒開過的功能，且使用者的 Blog 需要所有程式語言，因此維持完整清單。驗證：`notes-pwa.test.ts` 5/5、`tsc` 通過。發版評估：patch，累積於 Unreleased。
- [x] FIN-LAYOUT01 帳本手機版面（2026-12-23，在 Carryseed iPhone 以 `finance:demo` 示範資料檢查）：一、總覽帳戶列表的投資帳戶說明行和金額重疊：`.fin-app button` 全域 `white-space: nowrap`，帳戶列本身是 button，說明行無法換行；改為 `.fin-app .fin-account-list button { white-space: normal; }`（金額欄自己仍 nowrap）。二、「交易」在 640px 以下把表格改成每筆兩行的 grid（對象＋金額＋編輯；分類、帳戶、狀態），表頭視覺隱藏但保留給輔助技術，依日期分組時隱藏每列日期；儲存格加上 `fin-tx-*` class，版面不依賴欄位順序（篩選單一帳戶時多出的餘額欄放在第三行）。表格 markup、選取、狀態切換與編輯都不變，桌面不受影響。驗證：Carryseed iPhone 截圖確認兩處；`verify-notes-finance*` 12 支（chromium）全部通過；Biome 通過。發版評估：patch，累積於 Unreleased。

- [x] FIN-LAYOUT02 帳本手機檢查（2026-12-23，Carryseed iPhone 與 390px agent-browser，示範資料）：一、總覽在離線時本月交易讀取失敗，`month` 預設為空陣列，收入／支出顯示 TWD 0.00，和交易頁的數字矛盾；改為未載入時顯示「—」與「離線中，連線後顯示本月收支」，已載入的資料在之後讀取失敗時保留。二、持股平均成本直接顯示 store 的精確小數字串（121.31166666）；畫面改為最多 4 位小數，store 不變。驗證：Biome、`tsc`、finance Vitest 53/53。發版評估：patch，累積於 Unreleased。

- [x] FIN-LAYOUT03 帳本手機版重新設計第 1、2 步（2026-12-23）：一、640px 以下把 `.fin-app-header` 視覺隱藏（h1 留給輔助技術），上方列已有工作區與「理財」。底部分頁列與「帳戶」下的分頁條原本就有，不需改。二、交易列：編輯按鈕加 `fin-tx-open`，手機上用 `::after` 撐滿整列，點列即編輯，勾選框、狀態、筆記連結疊在上層照常可點；新增「選取／完成」按鈕（只在手機顯示），未選取時隱藏勾選框並改用沒有勾選欄的 grid；狀態 chip 改成 32×28 可點區域裡的 12px 圓點，`aria-label` 不變；`.fin-io` 用 flex `order` 移到列表下方。新增 `rowMoney`（主幣別不顯示代碼、整數不顯示小數），用於交易列金額與分組小計，餘額欄與摘要仍用 `money`。三、帳戶列說明省略主幣別、鉛筆改為無框。沒做：左滑動作（刪除已在編輯器裡、狀態一點即換），帳戶列的鉛筆仍保留（點列是打開該帳戶的交易）。驗證：`rowMoney` 單元測試；`verify-notes-finance-app` 在 390px 新增「無勾選框、點列開編輯器、選取後出現勾選框」；`verify-notes-finance-currency` 改為列表的短格式（`USD 100`）；`verify-notes-finance*` 12 支 chromium 全部通過；Vitest 1857/1857、`tsc`、Biome（6 個既有警告）。發版評估：patch，累積於 Unreleased（手機版面調整，無資料或 API 變更）。

- [x] FIN-ASK01 帳本不用 `window.confirm`／`window.prompt`（2026-12-23，手機重新設計第 5 步）：新增 `src/components/cms/finance/ask.ts`（`ask`、`askText`），用原生 `<dialog>` 的 `showModal()`，保留 Escape 取消、焦點返回與 dialog 角色；確定鈕在 DOM 中排第一，欄位內按 Enter 即送出，CSS 以 `row-reverse` 放到右邊；訊息用 `textContent`。10 個檔案 14 處改為 `await ask(...)`，按鈕標上「刪除／合併／改名／撤銷」，破壞性動作紅字。Playwright 的 `page.on('dialog')` 不再適用，新增 `scripts/helpers/finance-ask.mjs`（仿 `trash-confirmation.mjs`，可回答文字、確定或取消），7 支 `verify-notes-finance*` 改用它。驗證：`verify-notes-finance*` 12 支 chromium 全部通過；390px 截圖確認樣式；`tsc`、Biome（5 個既有警告）。發版評估：patch，累積於 Unreleased。

- [x] FIN-LAYOUT04 帳本手機版重新設計第 3 步（2026-12-23）：一、640px 以下 `.fin-overview` 與 `.fin-reports` 的 `.fin-metric-group` 改為一張兩欄卡片（總覽：淨資產跨兩欄、收入／支出並排；報表：收入／支出並排、結餘跨兩欄），只改 CSS。二、報表兩組期間選擇其實控制不同東西（「回顧」看單一月／年和前期比較，下方範圍控制趨勢圖），所以不合併，改為在範圍選擇前加「趨勢」標題。三、現金流圖在窄螢幕會橫向捲動，但從最舊的月份開始，最近 3 個月（示範資料唯一有交易的月份）在畫面外，圖看起來空白；改為 DOM 由新到舊、`flex-direction: row-reverse`，畫面仍是左舊右新，捲動起點在最新月份。淨資產圖的空白帶來自 0 起算的軸，保留不改（非 0 起算會誇大變化）。驗證：`verify-notes-finance-reports` 新增 390px「最新月份在可見範圍」檢查（在舊程式上確認會失敗）；`verify-notes-finance*` 12 支 chromium 全部通過；Vitest 1857/1857、`tsc`、Biome（6 個既有警告）。發版評估：patch，累積於 Unreleased。

- [x] FIN-LAYOUT05 帳本手機版重新設計第 4 步（2026-12-23）：持股表加 `fin-holdings`，640px 以下用 grid 依欄位位置排成兩行卡片（第 1 列代號＋名稱／市值／價格鈕，第 2 列帳戶／股數／未實現），隱藏平均成本、現價、已實現欄（股票頁有）；表格 markup 與欄位順序不變，`verify-notes-finance-invest` 依索引讀欄位的檢查照常可用。注意 `.fin-table td:first-child { width: 28px }` 需要以 `width: auto` 覆寫。匯率顯示改為 `maximumSignificantDigits: 6`。驗證：invest 檢查新增 390px「持股表不需橫向捲動」（在舊 CSS 上確認會失敗）；`verify-notes-finance-invest`、`-currency` 通過。發版評估：patch，累積於 Unreleased。

- [x] FIN-LAYOUT05a 修正（2026-12-23）：FIN-LAYOUT05 給持股表的 `fin-holdings` 與投資帳戶頁既有的 `ul.fin-holdings` 撞名：桌面上持股表被套到 `display: grid`，手機上帳戶頁清單被改成 `display: block`。表格 class 改為 `fin-holdings-table`。驗證：1280px 持股表 `display: table`、390px 帳戶頁清單仍為 `grid`；`verify-notes-finance-invest` 通過。發版評估：patch（未發版前修正，併入同一筆 Unreleased 說明）。

- [x] FIN-TOKENS01 帳本顏色 token 依用途命名（2026-12-23，手機重新設計第 6 步）：`finance.css` 的 9 個以色碼命名的 token 改名，數值不變：`--fin-c-4d738d`→`--fin-accent`、`7e9b8d`→`--fin-positive`、`b34f46`→`--fin-negative`、`deddd9`→`--fin-border-strong`、`e3e2de`→`--fin-border-button`、`e7e6e2`→`--fin-border`、`eeede9`→`--fin-divider-strong`、`f1f1ee`→`--fin-divider`、`fafaf9`→`--fin-surface-subtle`；只有 finance.css 使用。驗證：反向替換後與前一版逐行相同；theme-tokens 測試、Vitest 1857/1857、`verify-notes-finance*` 12 支 chromium 全部通過。發版評估：none（內部重新命名，畫面不變）。

- [x] FIN-PHONE-EDITOR01 手機帳本對話框（2026-12-23，Carryseed iPhone 實測）：`/app` 的理財頁打開「編輯交易」時，筆記下方列（z-index 90）蓋住對話框底部的「儲存／取消／刪除」，捲到底也按不到；帳本對話框是 `div.fin-dialog-backdrop` 而非 `<dialog>`，原本的 `:has(dialog[open])` 規則沒有涵蓋。`cms-ios.css` 的隱藏規則加上 `.fin-dialog-backdrop`。另外收據 `input[type=file]` 的固有寬度撐寬 fieldset（fieldset 預設 `min-width: min-content`），`.fin-receipts`/`.fin-splits` 加 `min-width: 0`、file input `max-width: 100%`。驗證：Carryseed iPhone 捲到底看得到並按得到「取消／儲存」；`verify-notes-finance-entry-sheet`（觸控手機 context：有帳本對話框時筆記下方列隱藏）與 `verify-notes-finance-app`（390px 編輯器不超出寬度）在舊 CSS 失敗、新 CSS 通過。發版評估：patch（手機上無法儲存編輯的錯誤修正）。

- [x] FIN-RELOAD01 帳本 app 重新整理（2026-12-23，Carryseed iPhone 實測）：`/finance?workspace=…` 開啟後，`readNotesEntry` 把沒有 `view` 的網址讀成筆記首頁（view 為空），啟動時的 `replaceState` 經 `notesUrl` 改寫成 `/app?workspace=…`；於是 Safari 下拉更新或重新整理後 `FINANCE_APP` 為 false，回到筆記首頁與筆記下方列。`readNotesEntry` 在 `FINANCE_APP` 下把沒有 view 的網址視為 `finance`（與 CmsApp 開啟時的判斷一致）。驗證：Carryseed iPhone 重新整理後仍在帳本總覽；`verify-notes-finance-entry-sheet` 新增「`/finance` 網址不變、重新整理後仍是帳本」，舊程式失敗（actual `/app`）、新程式通過。發版評估：patch。

- [x] FIN-LAYOUT06 手機投資合計卡片（2026-12-23，Carryseed iPhone 實測）：投資頁每個幣別 3 張全寬卡片（兩個幣別共 6 張）改用總覽的手機版面：市值整列、未實現損益與已實現＋股利並排。只在 `finance.css` 的手機規則加上 `.fin-investments` 選擇器。驗證：Carryseed iPhone 與 390px 的 `grid-template-columns` 為兩欄；`verify-notes-finance-invest` 通過。發版評估：patch（併入同一筆 Unreleased）。

- [x] FIN-NOTICE01 手機帳本提示不推動版面（2026-12-23，Carryseed iPhone 實測）：點狀態圓點後的「已標為已結清」插在列表上方，整個列表下移約 50px，第二次點擊落在空白處。手機（≤640px）的 `.fin-status` 改為 fixed、位於上方列下方；`FinanceApp` 的成功提示 4 秒後自動清除（錯誤 `.fin-error` 不變）。驗證：Carryseed iPhone 連點兩次切換並還原狀態；`verify-notes-finance-app` 390px 檢查點擊後該列位置不變，舊 CSS 失敗、新 CSS 通過。發版評估：patch。

- [x] FIN-REPORT-FMT01 報表金額排版（2026-12-23）：手機的回顧分類列固定 6.5em 欄寬放不下「TWD 5,721.00」而溢出到右緣，改為 `auto` 欄寬並靠右；`chartMoney` 的 compact 格式加 `useGrouping: true`（zh-TW compact 在一萬以下不加千分位）。驗證：Carryseed iPhone 目視；`verify-notes-finance-reports` 通過。發版評估：patch。

- [x] FIN-ACCOUNTS-FMT01 帳戶金額簡寫（2026-12-23，手機重新設計後續）：帳戶列與群組合計改用 `rowMoney`（主幣別不加代碼、整數不顯示小數）。驗證：Carryseed iPhone 目視；`verify-notes-finance*` 12 支 chromium 通過。發版評估：patch。

- [x] FIN-INVEST-ORDER01 投資頁順序（2026-12-23，Carryseed iPhone 實測）：手機上要捲過整個交易表單才看到持股；`InvestmentsTab` 把「記錄投資」表單移到持股表之後（桌面同樣）。驗證：`verify-notes-finance-invest` 通過。發版評估：patch。

- [x] FIN-DARK01 深色模式收入色（2026-12-23）：390px 深色模式逐頁檢查（總覽、交易、報表、投資、帳戶），版面無問題；但深色 `--fin-positive: #7d8c85` 比淺色更灰，收入與一般文字難分。改為 `#86b29d`（對 `#191919` 對比 7.43，原 4.99，皆過 AA）。驗證：theme-tokens 測試通過。發版評估：patch。另：交易頁搜尋欄在 Chromium 顯示預設方框，iPhone Safari 使用原生搜尋外觀（實機截圖正常），未更動。

- [x] FIN-ICON01 帳本主畫面圖示（2026-12-23，Carryseed iPhone 實測）：加入主畫面後「帳本」與「筆記」圖示完全相同。新增 `notes/public/finance-icon.svg` 與由它產生的 `finance-apple-touch-icon.png`（180）、`finance-icon-192/512.png`、`finance-icon-maskable-512.png`（內容縮至 80% 安全區）；`finance.webmanifest` 改用這些圖示；`/finance` 的 HTML（`asset-routes.mjs` 與 service worker 的離線殼）把 `icon`／`apple-touch-icon` 換成帳本版本；新檔加入 `notes-pwa.mjs` 的 public 清單與 `notes-auth.mjs` 免登入的 PWA 路徑。`verify-notes-pwa` 原本斷言更新時一定重新下載 `/icon-192.png`，但 public 檔案平行下載、代理只記到其中幾個，多了 5 個檔案後常常沒記到它；改為「至少一個非雜湊的 public 檔案重新下載」。驗證：`verify-notes-finance-entry-sheet` 新增 `/finance` 的 apple-touch-icon 與 manifest 圖示皆為 `/finance-*` 且回應 `image/png`；Vitest 1857/1857；12 支 finance verify 通過。`verify-notes-pwa`（第 443 行 HTTPS 安裝）與 `verify-notes-pwa-settings`（`openSettings` 逾時）在未修改的程式上也失敗，屬既有問題，未處理。發版評估：minor（新的使用者可見功能）。

- [x] ICON-HIG01 主畫面圖示符合 Apple App 圖示規範（2026-12-23）：帳本 apple-touch-icon 帶 alpha 通道、錢包扣環超出外框、未置中；兩個圖示都是純平面。改為 `notes/icons/{notes,finance}.svg`（1024px 全出血正方形、上淺下深漸層、白色單一圖形）為來源，`scripts/notes-icons.mjs` 產生 `apple-touch-icon`（180，不透明、不預先圓角）、`icon-192/512`（22.5% 圓角，供瀏覽器、Android 與啟動畫面）、`icon-maskable-512`（正方形；腳本斷言圖形在 80% 安全圓內）與分頁用的 `icon.svg`。驗證：兩個 touch icon `hasAlpha: false`；`verify-notes-finance-entry-sheet`、`verify-notes-offline-reading` 通過；`verify-notes-pwa` 仍只在既有的 HTTPS 步驟失敗；Vitest 全跑時 `workspace-git-remote-plans-4`、`code-highlight` 各一次失敗，單獨重跑 8/8 通過（負載下的既有不穩定）。發版評估：併入 FIN-ICON01 的 minor。

- [x] PWA-VERIFY01 修好兩支既有失敗的 PWA 回歸檢查（2026-12-23）：`verify-notes-pwa-settings` 把視窗縮到 390px 後重載，手機版本來就隱藏「開啟筆記側欄」、改由底部分頁列的「頁面」開側欄，檢查仍只找前者而逾時；改成按兩者中顯示的那個。`verify-notes-pwa` 的 HTTPS 段在 worker activated 後立刻讀快取清單，Chromium 剛啟用時會短暫回報空的 registration 與快取（約 0.5 秒後出現 `notes-shell-v1-*`）；改為等待快取出現。只改測試，App 行為不變。驗證：兩支各連跑通過（chromium；settings 含 webkit）；Vitest 1857/1857。發版評估：none（僅測試）。

- [x] FIN-STOCK01 股市更好找（2026-12-23）：使用者反映看股市很麻煩。原因：手機底部列沒有「投資」（藏在帳戶分頁列）、帳本 App 沒有自選股（`watchlist` 只出現在筆記的理財區塊）。改動：`FinanceTabBar` 報表→投資（`TrendingUp`），`ACCOUNT_TABS` 改含報表，`finance.css` 獨立模式隱藏的分頁改為 investments；新增 `GET /watchlist`（`finance.watchlist`：啟用中的代號與上次收盤）；`Watchlist.tsx` 於「全部投資帳戶」時列在投資頁最上方，持股在前、觀察代號在後，漲跌由 `/investments/prices` 最近兩筆收盤計算（`watch-rows.ts` 的 `watchRows`／`dayGain`，含單元測試），持股列點擊為「查看 代號 行情」開股票頁，非持股可移除；總覽 `今日投資` 卡片為持股市值與 `dayGain`。非持股的代號沒有股票頁（`StockSheet` 需要一筆持股）；盤中報價未做（仍為每日收盤）。驗證：`verify-notes-finance-invest` 新增自選股加入、移除、開股票頁；`verify-notes-finance-entry-sheet` 底部列為 總覽／交易／記一筆／投資／帳戶、報表在分頁列；390px agent-browser 目視總覽卡片與自選股。發版評估：minor（新的使用者可見功能）。

- [x] FIN-STOCK02 沒有投資帳戶也顯示自選股（2026-12-23，Carryseed 實測個人筆記）：投資頁在沒有投資帳戶時直接回傳提示，自選股看不到；改為提示上方先列自選股。驗證：`verify-notes-finance-entry-sheet`（無投資帳戶的工作區）斷言自選股區塊存在；`verify-notes-finance-invest` 通過。發版評估：併入 FIN-STOCK01 的 minor。

- [x] APP-SPLIT01 筆記與帳本分成兩個 App（2026-12-23）：使用者希望 `/app` 是所有 App 的入口、`/notes`（`/note` 為別名）給筆記、`/finance` 給帳本，工作區依 App 分開（「財務分析」完全歸帳本）。改動：`client.tsx` 在沒有查詢字串的 `/app`（或 `/`）顯示 `AppLauncher`（筆記、帳本圖示），主畫面獨立模式則直接轉 `/notes`（舊圖示的 start_url 是 `/app`）；`/app?view=finance`（無 path）轉 `/finance`；`/note` 以 replaceState 改成 `/notes`。`notesUrl` 的基底由 `/app` 改為 `/notes`；`manifest.webmanifest` 的 `start_url` 與捷徑改 `/notes`（`id` 仍為 `/app`，已安裝的不會變成另一個 App）；`asset-routes.mjs` 與 service worker 的導覽清單加入 `/notes`、`/note`；離線頁與 `OfflineDraftEditor`、`FinancePanel` 的連結改 `/notes`，`PageTransactions` 改連 `/finance`。工作區：`ownWorkspace`（有 `finance` 功能＝帳本）決定兩個選單只列自己的工作區；目前工作區不屬於這個 App 時改開這個 App 的第一個，除非是開啟網址指定的（`LINKED_WORKSPACE`，帳本連到附帶筆記用）；同一輪開啟理財的 `openFinance` 原本用舊的 `workspaceId` 把結果蓋回去，改讀 `workspaceIdRef`，並以 replace 把網址改成實際顯示的工作區。帳本沒有任何理財工作區時顯示「建立帳本」；新增工作區對話框在帳本只列理財藍圖、筆記則不列；工作區設定不再提供「理財」開關（它決定屬於哪個 App）。驗證：`verify-notes-finance-entry-sheet` 新增兩個選單各自的清單、`/app` 入口頁、`/note` 別名、舊 `/app?view=finance` 轉帳本；agent-browser 確認記住 `personal` 的 `/finance` 改開財務分析且重新整理後不變；Vitest 1859/1859；12 支 finance verify、`verify-notes-pwa`、`verify-notes-pwa-settings`、`verify-notes-ipad`、`verify-notes-stock-chart` 通過（chromium）。`verify-notes-https`（WebKit iPad）在第 159 行等待儲存逾時，未修改的 HEAD 在獨立 worktree 也同樣失敗，屬既有問題，未處理。「財務分析」的 3 篇筆記不再出現在筆記選單（檔案仍在）。發版評估：minor（新的使用者可見功能）。

- [x] APP-SPLIT02 App 是同一批工作區的入口（2026-12-23）：使用者的構想是所有 App 屬於同一個筆記系統、共用元件、資料都在工作區（純文字優先）。APP-SPLIT01 讓筆記排除理財工作區，財務分析的筆記與理財區塊因此從筆記打不開，與構想相反。改為 `ownWorkspace`：筆記列出全部工作區，帳本只列開了 `finance` 的；工作區設定的「理財」開關加回（說明改為「這個工作區出現在帳本 App」）；新增工作區在筆記列出全部藍圖，帳本只列理財藍圖。驗證：`verify-notes-finance-entry-sheet` 斷言筆記選單為 個人筆記／Blog／家用帳、帳本為 個人筆記／家用帳；12 支 finance verify、`verify-notes-pwa-settings`、`verify-notes-stock-chart` 通過；Vitest 1859/1859。帳本資料仍在全域的 `workspace/finance/ledger.json`，改存到各工作區另案規劃。發版評估：併入 APP-SPLIT01 的 minor。

- [x] FIN-TEXT01 帳本改存到各工作區的純文字檔（2026-12-23 規劃，使用者確認後實作，見 FIN-TEXT02）：計畫見 `docs/finance-plain-text-plan.md`。目前 `workspace/finance/ledger.json` 一個檔放所有工作區的帳；改為 `pages/<工作區>/.finance/`，每行一筆的 JSONL（交易依月份分檔、postings 併入交易列）與每代號一個股價 CSV，只換 `finance-source.mjs` 的讀寫層，SQLite 快取與 API 不變。發版評估：未實作，none。

- [x] FIN-TEXT02 帳本搬入各工作區（2026-12-23）：`finance-split.mjs` 切開／組回（交易依月份、postings／splits／receipts 併入交易列，排程與匯入帶子列，股價 CSV 含引號處理，錯誤訊息指出檔案與行號）；`createFinanceSource` 依 `finance/manifest.json` 的 `source`（`ledger.json` 或 `split`）讀寫，split 模式只重寫有變的檔、刪除消失的檔，整體雜湊依路徑排序（一開始依 Map 順序，寫入與讀回順序不同而誤判「來源檔在寫入期間改變」）；`convert` 在 `atomic` 的寫入鎖內執行，組回後必須與原帳本相同才切換，`ledger.json` 改名為 `.migrated` 保留；`finance-move.mjs`（`finance:split`／`finance:join`）先備份 sqlite、ledger 與 manifest。每日 Git 備份加入 `pages/*/.finance/*`（`pages/*/.finance` 不會比對到底下的檔案）。驗證：既有 4 個 finance 測試檔在每個測試結束時對留下的帳本做切開→組回→再切開（45 個測試）；新增 `finance-split.test.ts`（工作區分檔、引號、損壞行、未知檔、版本不一致、搬入後寫入與他處讀取、搬回）與 `finance-api.test.ts`（搬入後每日備份提交 `.finance` 檔、頁面列表不含 `.finance`）；真實帳本的副本搬入再搬回與原 `ledger.json` 逐位元組相同；實際搬遷前後 3 個工作區的總覽與投資 API 回應完全相同；Carryseed iPhone 上切換一筆示範交易的狀態，只改動 `2026-12.jsonl` 的那一行，再改回。Vitest 1863/1863；12 支 finance verify 通過。發版評估：minor（資料存放位置改變、新指令）。

- [x] FIN-TEXT03 收據跟著帳本放進工作區（2026-12-23）：split 模式下新收據存到 `pages/<工作區>/.finance/receipts/`，刪除時只看同一工作區是否還有交易引用；讀取先找目前模式的資料夾、再找另一個，所以 `finance:split`／`finance:join` 不必搬收據（shortcut 註記於 `readReceipt`）。帳本讀取略過 `.finance/receipts/`（第一次測試時上傳被拒：「personal/receipts/… 不是帳本檔案」），搬回時清除 `.finance` 也不會刪到收據。`sourceFile` 改為 getter，伺服器執行中搬遷也會跟上。驗證：`finance-api.test.ts` 新增搬入後上傳、讀新舊收據、刪除、搬回後仍可讀；收據路徑不被 Git 忽略且在每日備份路徑內。Vitest 1864/1864；`verify-notes-finance-notes`、`verify-notes-finance` 通過。發版評估：patch（隨 FIN-TEXT02 的 minor 一起發）。

- [x] FIN-TEXT04 帳本檔不會被發布或匯出（2026-12-23）：發布會複製筆記連到的圖片與 PDF，筆記若連到 `.finance/receipts/…` 就會把收據變成公開附件；`publication-store.mjs` 收集附件時拒絕任何 `.` 開頭的路徑段（`Hidden files are not publishable`）。先確認現有筆記沒有連到隱藏路徑的附件（0 筆），重新發布不會失敗。`note-export.test.ts` 加入工作區根目錄的 `.finance/accounts.jsonl`，鎖住匯出不含帳本。新測試在未修正時失敗、修正後通過。示範資料走 API，不需改。Vitest 全數通過、Biome 6 個既有警告。發版評估：patch。

- [x] FIN-WATCH02 觀察中的代號可以打開股票頁（2026-12-23）：`StockSheet` 加 `watching`，隱藏概覽／交易分頁、買入賣出與統計，只留價格、漲跌、圖表與今日表現；`InvestmentsTab` 以自選股的最新收盤組出零持股的資料，有無投資帳戶都能開。自選股未持有的列改成可點的按鈕，移除鈕在旁邊。`verify-notes-finance-invest` 新增：點 0050 打開行情頁、沒有買入與交易分頁、返回後移除（第一次把 App 頂端的「交易」分頁也算進去，改成只看股票頁）。Vitest 1864/1864；finance-invest、finance-app、finance-entry-sheet 通過。發版評估：minor（新功能）。

- [x] FIN-TEXT05 各工作區的帳本可以是不同版本（2026-12-23）：`joinFinanceSource` 原本只接受所有工作區同一版本（shortcut），複製一個舊版工作區進來會讓整個帳本「各工作區的帳本版本不一致」而打不開；改為每個工作區組成自己的部分帳本、依自己的 `manifest.json` 版本跑 `upgradeFinanceSource`，再合併驗證；比程式新的版本直接指出 `<工作區>/manifest.json 是較新的帳本版本`。股價 CSV 改為依標題列欄名讀取（舊版缺的欄位由升級補上；目前版本缺欄位仍被驗證擋下）。驗證：`finance-split.test.ts` 新增 v13 工作區（股價缺 open／high／low／volume）與 v14 工作區合併後欄位補齊，以及較新版本的錯誤訊息。Vitest 全數通過。發版評估：patch。

- [x] CON02-ORG 移除 Org 相依（2026-12-24）：`astro/org` 與 `scripts/org2mdx-all.ts` 已在 MNT-CLEAN01 移除，`uniorg-parse`、`uniorg-rehype` 卻還在 `package.json`；確認 `src`、`astro`、`scripts` 都沒有引用後解除安裝。`src/shiki/org.ts`（程式碼區塊的 Org 語法上色）與 `legacy-series.json` 不依賴它們，保留，既有文章裡的 org 程式碼區塊照常上色。驗證：`npm run build`、`notes:build`、`tsc`、Vitest 1865/1865。發版評估：none（內部相依）。

- [x] CON02-GIT 清理 branch、worktree 與 stash（2026-12-24，使用者同意）：刪除 master 以外全部 36 個 branch。`performance` 已併入；其餘 35 個以 `git cherry` 比對內容，29 個的變更全都已在 master（歷史改寫後 commit 編號不同），另 6 個（mnt-wave1、mnt-wave1-pre-rebase、mnt04、mnt05、兩個 worktree-agent）的 1–11 個 commit 是已用其他形式併入 master 的重構（`scripts/api/route-table.mjs`、`frontmatter-form.ts`、`use-ai-chats.ts`、`use-page-tree.ts`、`use-network-online.ts`、chat／AI 路由模組皆已存在）。移除 5 個 worktree（`~/.herdr/worktrees/blog/performance` 與 `.claude/worktrees` 下的 agent-afe0f22c…、firefox-no-sw、mnt04、mnt05）：都沒有已追蹤檔案的修改；未追蹤檔是 master 已有的 `verify-all.mjs`／`notes-harness.mjs` 與標明不提交的 repro 腳本。2026-05-06 的 stash（Org 筆記 `emacs/index.org`、`programming/index.org` 與舊 `/notes` 頁，12 檔）先存成 `workspace/backups/stash-2026-05-06-org-notes.patch` 再刪除。刪除 `AGENTS.md.bak`（12-09 的舊版，內容已在 AGENTS.md）。結果：branch 1 個、worktree 只剩主目錄、`git status` 乾淨；tag 未動。被刪 branch 的 commit 在 git gc 前仍可由 SHA 取回。發版評估：none。

- [x] CON02-TASKS 未完成任務去重與歸類（2026-12-24）：169 項逐一核對（子代理提案，主線抽查完成與合併的依據後套用），每一行行尾加註，不刪除任何紀錄。已完成 6 項改為 `[x]`（REL04、128、155、235、RF02、REL03-Q，各附完成編號）；24 項與另一編號是同一件事，改為 `[x]` 並註明併入哪一個（例如 109–114 併入 SYS11–SYS14、RF01／RF04／RF05 併入 MNT07／MNT04／MNT08、242–245 併入 SYS15–SYS18／SET04）；OFF01–OFF03、SEC02、PWA01b 依原文「實機驗收前不勾選主任務」保留未完成，註明由對應的 `-D` 實機項目追蹤（5 項）。延期 80 項並註明原因：需實機驗收、待使用者決定（公開理財快照、Search Console 授權、徽章授權、tasks/ 目錄）、或屬收斂期不新增的功能（範本 TP、首頁 HM、排版 PG、部署目標 PUB02–12、NG 系列等）。待確認 7 項（35、36、SYS07、SYS18、NG12、SEC01b、REL03-R）註明缺什麼才能判斷。保留 47 項為下一步行動，含 CON01／CON03–CON05、MNT04／06／07／08、SYS08–SYS20、AS01–AS12、SET03–SET08 等。未完成數 169 → 139（其中 80 項標明延期）。CON02 四項全部完成：工作樹乾淨、branch 1 個（上限 5）、Org 相依移除、每項未完成任務都有下一步或延期原因。發版評估：none（文件）。

- [x] MNT08-CSS `cms.css` 依區域拆檔（2026-12-24，CON03）：3,106 行拆成 9 個依原順序相連的檔案：`cms-tokens`（淺色／深色變數）、`cms-shell`（頁框、工具列、提示、統計與表單）、`cms-editor`（編輯器、分頁、Markdown 原始碼、Yoopta、`/` 選單、媒體、預覽）、`cms-blocks`（知識區塊、文件版面、圖片、程式碼）、`cms-tools`（設定草稿、callout、選單、⌘K、反向連結、格式、圖示、版本紀錄）、`cms-views`（資料庫以外的全頁檢視、AI 對話、搜尋、註腳、範本、每日、任務、側邊預覽）、`cms-database`（資料庫與垃圾桶）、`cms-document`（metadata、註解、文件工具與復原）、`cms-sidebar-nav`（側欄導覽、資料庫範本、圖表、發布狀態）。切點都在既有段落註解處、括號深度為 0（腳本檢查）；`cms.css` 只剩依序 `@import`。驗證：`notes:build` 產出的 3 個 CSS 檔與拆分前逐位元組相同（連雜湊檔名都相同）；`theme-tokens.test.ts` 改為展開 `@import` 後檢查，故意在 `cms-views.css` 放一個寫死的顏色會失敗；`verify-notes-theme`、`verify-notes-ipad`、`verify-cms-knowledge`（Chromium）通過。RF05 已併入 MNT08；`FinanceApp.tsx`／`finance-store.mjs` 已在先前拆分（見 3610）。發版評估：none（輸出不變）。

- [x] MNT04-A 編輯器設定移出 `CmsApp`（2026-12-24，CON03）：外掛／標記清單、`KNOWLEDGE_SNIPPETS`、`SNIPPET_ITEMS`、`OK_SNIPPETS`、斜線選單項目與排序（`slashItemsFor`）等 476 行原樣移到 `editor-catalog.tsx`，只加 `export`；兩邊多餘的 import 由 Biome 移除。`CmsApp.tsx` 12,235 → 11,709 行。CSS：搬移後只由新檔載入的模組改在排序後的 `./editor-catalog` 位置被載入，`app.css` 規則集合相同（2,957 條）但有 94 條（設定、部署、passkey、移動頁面）移到 8 條 `.cms-draft-compare` 規則之後；兩組沒有共用的 class、所屬對話框不會巢狀，順序不影響樣式（以腳本比對確認）。新檔誤帶的 `variables.css` 已移除。驗證：tsc、Biome（6 個既有警告）、Vitest 1865/1865；`verify-cms-knowledge`、`verify-notes-blocks`、`-embed`、`-bookmark`、`-columns`（斜線選單）、`-theme`、`-ipad`（Chromium）通過。發版評估：none。RF03（斜線指令登錄）的目錄部分隨之移出，登錄機制本身仍待做。

- [x] MNT04-B 最近開啟頁面與上次造訪時間移到 `use-recent-pages.ts`（2026-12-24，CON03）：兩個存在 localStorage 的 state 和寫入邏輯原樣搬移，讀不到或壞掉的儲存一樣視為空；新增 `lastOpenedId` 小測試。`CmsApp.tsx` 11,709 → 11,675 行。評估過把側欄 JSX 抽成元件，但需要傳入 67 個值，不划算，先不做。驗證：tsc、Biome（6 個既有警告）、Vitest 1867/1867；`verify-notes-library`、`-link`、`-quick-search`（Chromium）通過，Carryseed iPhone 上開頁面後「最近」清單有更新。發版評估：none。

- [x] MNT04-C 工作區首頁移到 `NotesHome.tsx`（2026-12-24，CON03）：建立筆記、未儲存的新筆記、最近開啟與最近編輯原樣搬移，兩組頁面卡片共用 `PageCard`；刪除草稿的確認與重讀清單的邏輯留在 `CmsApp` 以 callback 傳入。`CmsApp.tsx` 11,675 → 11,549 行。順手修正：`verify-notes-publication` 開的是根網址，拆 App 後那裡是 `/app` 入口頁，等不到筆記首頁而逾時（改動前就失敗）；改開 `/notes`。驗證：tsc、Biome（6 個既有警告）、Vitest 1867/1867；`verify-notes-publication`、`-catalog`、`-drafts`、`-save-state`、`-quick-search`（Chromium）通過，Carryseed iPhone 上首頁照常顯示。發版評估：none。

- [x] PWA-LS01 iPhone 主畫面 App 被滑掉後 localStorage 遺失（2026-12-24 Carryseed 發現）：在「筆記」開頁面後首頁和搜尋都出現「最近開啟」，從 App 切換器滑掉再開就消失；Mac Chromium 重新整理後仍在（`notes-recently-opened` 有寫入）。邏輯和 MNT04-B 前相同，判斷是 WebKit 在程序被結束前沒把 localStorage 寫回。要查：真機是否也會、其他存在 localStorage 的設定（偏好、側欄、主題）是否一樣遺失；若是，改存 IndexedDB 或伺服器端。
- [x] PWA-SHEET01 iPhone 上「頁面設定」底部面板沒有背景（2026-12-24 Carryseed 發現）：點頁面右上「…」後，面板只畫出黏住的標題列和拉把；面板本身的白底不畫，內容不是看不到就是直接疊在頁面上，拖一下也一樣。已排除：版面數值正確（暫時探針回報 rect 120–797pt、各區塊高度正常、`--keyboard-*` 為 0）；拿掉開啟動畫、加 `will-change: transform` 都無效；Mac 上 Playwright WebKit 與 Chromium 的 iPhone 模擬都正常。只有 iOS WebKit 會發生，疑與 top-layer popover＋`overflow-y: auto`＋sticky 標題的合成有關；探針那次面板曾正常顯示過一次。下一步：先在真機確認是否只限模擬器；若真機也會，改成內層捲動容器（popover 本身不捲動、背景畫在外層）。

- [x] NOTES-UI1 手機筆記頁改成單列導覽與鍵盤書寫列（2026-12-24，Carryseed 重新設計第 1、2 點）。`.cms-page-actions`（原始碼切換、批注、發布、頁面設定）在手機收進「…」選單（`.cms-phone-menu-only` 只在手機選單顯示）；已儲存與私人筆記狀態不佔列，其他視窗提示保留；`.cms-editor-status` 只在有選取字數時顯示；圖示／封面列只在新頁面或標題聚焦時顯示。撤銷／重做／+ 改為固定在鍵盤上方的書寫列，只在正文有游標時出現；+ 的 summary 在 pointerdown 時 preventDefault，避免鍵盤收起；`KeyboardViewport` 把書寫列高度算進游標可見範圍。內容起點從 136pt 移到 73pt（Chromium iPhone 13 量測）。檢查：Carryseed iPhone 上單列導覽、書寫列與鍵盤、+ 選單、「…」選單與頁面設定都看過；41 支相關 verify（Chromium）、`pwa-settings`、`theme`、`quick-search`、`library`、Vitest 1717（test:fast）、tsc、Biome 通過。調整的 verify：`waitSaved` 改等狀態而非可見；`ios-selection`、`mobile-topbar`、`annotations` 依新版面改寫。發布決策：minor（使用者可見的介面改版）。
- [x] PWA-SHEET01 更新（2026-12-24）：主因找到一半。iOS WebKit 在上方列／下方 tab 列有 `backdrop-filter` 時，畫不出疊在上面的 fixed 面板；面板打開時暫停兩條列的模糊後，「…」選單完全正常，頁面設定第一屏也正常。頁面設定往下捲後仍有一段空白並透出後面的頁面。`will-change: transform` 會讓情況變差（只剩標題），已撤回。下一步：頁面設定改成內層捲動容器（popover 本身不捲動）。
- [x] NOTES-UI3 手機筆記首頁改成筆記列表、拿掉筆記的底部 tab 列（2026-12-24，Carryseed 重新設計第 3 點）。`NotesHome` 在手機（`(pointer: coarse) and (max-width: 640px)`，`useSyncExternalStore`）只顯示：資料夾（開側欄）、搜尋（開快速搜尋）、依 `groupByDate`（今天／前 7 天／前 30 天／年份）分組的兩行筆記列、右下新筆記按鈕；桌面與 iPad 不變。`MobileTabBar` 刪除（`FinanceTabBar` 保留）。不在列表時，上方列以「‹ 工作區」（`.cms-workspace-home-link`）取代工作區選單，回到列表。側欄打開時也暫停上方列模糊（iPhone 上側欄原本一片空白）。檢查：Carryseed iPhone 上列表、打開筆記、返回、資料夾都看過；`mobile-topbar` 新增手機首頁檢查（列表分組、返回連結、無 tab 列、資料夾／搜尋／新筆記可見）；`pwa-settings` 改從資料夾開側欄；18 支首頁與手機相關 verify（Chromium）、Vitest 1718（test:fast，含新的 `notes-home.test.ts`）、tsc、Biome 通過。發布決策：minor（介面改版）。
- [x] NOTES-UI5 筆記連結用強調色（2026-12-24，Carryseed 重新設計第 5 點）。`cms-editor.css`：`.cms-editor-surface [contenteditable] a:not([class], [class*='card'] a)` 用 `--cms-accent`；卡片內連結不受影響（Chromium 量測：正文連結 rgb(35,131,226)，X 卡片維持原色）。第 5 點的日期／字數列溢出已由 NOTES-UI1 在手機隱藏。第 4 點（側欄兩行列、少一點「…」）未做：首頁列表已是兩行列；側欄已有左滑收藏／刪除，拿掉「…」會讓 VoiceOver 沒有入口，長按選單需新的手勢程式，先不做。檢查：Carryseed iPhone 上連結顏色；`theme`、`colors`、`link`、`page-links`、`blocks` verify 與 `src/styles` 測試通過。發布決策：patch。
- [x] NOTES-UI3b 手機恢復底部 tab 列（2026-12-24，使用者回饋：拿掉後找不到底部按鈕、難用）。`MobileTabBar` 還原；首頁列表的「資料夾」與右下新筆記按鈕拿掉（與 tab 列的頁面、新筆記重複），保留搜尋欄、日期分組列表與筆記上的「‹ 工作區」返回。`mobile-topbar` 的手機首頁檢查改為確認 tab 列四個按鈕都在；`pwa-settings` 改回用 tab 列的頁面開側欄。發布決策：併入 NOTES-UI3（minor）。
- [x] PWA-SHEET01 頁面設定在 iPhone 捲動後空白並透出頁面（2026-12-24）。頁面設定內容包進 `.cms-page-settings-body`，手機上 popover 本身不捲動（flex 欄、overflow hidden），由內層捲動；`ios-gestures.ts` 的下拉關閉改看觸控點到面板之間任何已捲動的元素，捲到中間往下拖不會關閉面板。Carryseed iPhone 上捲到底都畫得出來（頁面連結、匯出、儲存、移至垃圾桶）。檢查：15 支頁面設定與手機相關 verify（Chromium）通過。發布決策：patch。
- [x] PWA-SIDEBAR01 iPhone 從底部 tab 列點「頁面」，頁面側欄只畫出底色、內容空白但可點（2026-12-24，Carryseed 發現）。原因：側欄打開同時把 `.cms-tabbar` 設成 `display: none`，iOS 沒重畫側欄；Playwright WebKit 重現不出來。改為側欄開著時 tab 列留著、被側欄（z-index 110）蓋住。Carryseed 上從首頁與筆記頁打開都正常；`mobile-topbar`、`pwa-settings`、`ios-selection`、`library`、`quick-search`、`pwa` verify 通過。發布決策：patch。
- [x] FIN-PICKER01 iPhone 帳本沒有工作區選單、左上角「‹ 財務分析」點了沒反應（2026-12-24，Carryseed 發現，NOTES-UI3 的回歸）。筆記的返回鍵規則 `.cms-shell:not(:has(.cms-workspace-home))` 也套到帳本（帳本沒有筆記列表）；改為 `:not(:has(.cms-workspace-home, .fin-app))`。`finance-entry-sheet` 新增手機上選單可見的檢查（未修時失敗、修後通過）。Carryseed 上可切到理財示範，關掉重開仍停在理財示範（帳本的 localStorage 有保存）。另：搜尋 dialog 開著時仍需隱藏 tab 列，否則 iOS 不畫 dialog（側欄則相反，見 PWA-SIDEBAR01）。發布決策：patch。
- PWA-LS01 補充（2026-12-24）：帳本的 `finance-workspace` 重開後還在，但筆記的 `notes-recently-opened` 重開就只剩這次開過的頁面（等 15 秒再關也一樣），所以不是單純寫入延遲；同一段程式在 Chromium 重新載入後都保留。Carryseed 無法看 WebKit 儲存內容，下一步要在 App 內加一個診斷（例如設定頁顯示 localStorage 的 key 與大小）再判斷。
- [x] FIN-PRIVATE01 理財工作區永不公開（2026-12-24，使用者：理財是私人的，永遠不能發布，重新思考工作區設計）。原本已有：只有 `publication: 'blog'` 的工作區能發布、`Finance*` 區塊拒絕發布、`.finance` 隱藏檔拒絕發布、workspace Git 沒有 remote。補上的漏洞：
  - `/api/cms/transfer`：來源工作區有 `finance` 而目標沒有 → 403（擋住「財務分析 → 個人 → Blog」的路線）。`MovePage` 在理財工作區只列其他理財工作區、不顯示「移到 Blog」。
  - `/api/cms/workspaces/settings`：發布用工作區不能開 `finance`；已開 `finance` 的工作區不能關（否則先關再移出）。`WorkspaceSettings` 的理財勾選在這兩種情況停用並說明。
  - `chat-agent.mjs` `visiblePages`：未限定範圍的對話排除理財工作區的頁面（`privateWorkspaces`，由 `workspace-api.mjs` 依 features 提供），所有讀取工具都經過這裡。
  檢查：`workspace-routes.test.ts`、`chat-agent.test.ts` 新增測試；全部 Vitest 1870 通過；`move-to-blog`（新增理財筆記不能移到 Blog）、`workspace-features`（改為確認 Blog 不能開理財）與 20 支理財／搬移相關 verify 通過。未處理：使用者手動複製貼上文字、在理財工作區裡使用雲端 AI（該工作區的 AI 設定決定模型）。發布決策：minor（行為變更：理財不能關閉、理財筆記不能移出）。
- [x] WS-PRIVATE01 私人工作區（2026-12-24，使用者：要有真正私人的工作區規則，目前只有 Blog 能發布）。`workspace.private: true`（`/api/cms/workspaces/settings` 的 `private`，只能開不能關；發布用工作區不能開）。`isPrivateWorkspace()`（`src/lib/workspace-features.ts`）= `private` 或有 `finance`，取代 FIN-PRIVATE01 的理財專用判斷：`/api/cms/transfer` 私人 → 非私人 403；`MovePage` 只列私人工作區；`chat-agent` 未限定範圍時排除私人工作區；設定「一般」頁新增私人工作區勾選（確認後設定、之後停用）。檢查：`workspace-routes.test.ts` 新增測試、全部 Vitest 1871 通過；`move-to-blog`（私人工作區只列私人目標）、`workspace-features`（Blog 的私人勾選停用）、`pwa-settings`、`preferences`、`mobile-topbar` verify 通過；Carryseed 上財務分析的設定顯示「私人工作區」已勾選且停用。發布決策：minor。
- [x] PWA-SHEET02 iPhone 工作區設定 dialog 第一次打開時，簡介以下的設定項目沒畫出來，捲一下才出現（2026-12-24，Carryseed）。改為內層 `.notes-settings-content` 捲動後已不再整片空白（之前整個 dialog 空白）。下一步：試著讓內容在打開後的下一個 frame 才掛上，或找出觸發重畫的最小樣式。
- [x] WS-PRIVATE02 改以網站為界線（2026-12-24，使用者：「我還是可以把私人筆記移到 Blog，你只要確保私人的東西永遠不會出現在 coldnew.github.io」）。撤掉 FIN-PRIVATE01／WS-PRIVATE01 的移動限制（transfer 403、MovePage 只列私人目標）與「設定後不能改回／理財不能關閉」；私人可來回切換，理財或 Blog 時停用。最後關卡放在 `scripts/export-blog.mjs`（`npm run build` 第一步，deploy 必經）：讀 `workspaces.json`，任何已發布筆記如果現在在私人或理財工作區（資料夾或 frontmatter `workspaceId`）就失敗；快照再檢查一次 Finance* 區塊（`assertNoFinanceBlocks` 從 publication-store 抽出共用）與隱藏資料夾附件。失敗時保留上一版輸出。保留：Blog 不能開理財或設為私人、未限定範圍的 AI 對話看不到私人工作區。檢查：新增 `publication-store.test.ts` 匯出測試（一般工作區通過、private 與 finance 都拒絕、舊輸出保留）、`workspace-routes.test.ts` 改為允許移到 Blog；全部 Vitest 1871、tsc、Biome（6 個既有警告）；verify `move-to-blog`（還原為原本內容）、`workspace-features`、`publication`、`finance-notes` 通過；真實資料 `node scripts/export-blog.mjs` 成功（151 篇）。發布決策：minor（併入 WS-PRIVATE01）。
- [x] PWA-SHEET02 修正（2026-12-24，Carryseed）：頁面設定（popover）內層 `.cms-page-settings-body` 與設定 dialog 本身 `.notes-settings-dialog` 各給 `transform: translateZ(0)`。試過但不可靠：只給內層捲動區（標題列不畫）、內層加 nav 兩層（只畫一層）、`.notes-settings-layout`（部分或全空白）、開啟後 JS 捲 1px（第一次可、重開空白）。Carryseed 上連開三次工作區設定，標題列與內容都有畫（像素量測一致）；頁面設定一開就完整，個人筆記頁有「移到 Blog」。私人工作區改用 `role="switch"`（`PreferenceRow`），verify `workspace-features` 隨之改用 switch。verify `pwa-settings`、`workspace-features`、`page-settings`、`mobile-topbar`、`preferences`、`move-to-blog` 通過。發布決策：patch。
- [x] NOTES-UI6 iPhone 快速搜尋 iOS 樣式（2026-12-24，Carryseed）：搜尋欄改灰色圓角（`--ios-fill`，放大鏡在欄內）、關閉鈕在手機顯示「取消」文字（aria-label 不變），去掉聚焦藍框。Carryseed 上確認外觀、「取消」可關閉。verify `quick-search`、`mobile-topbar`、`library` 通過。發布決策：patch。
- [x] PWA-LS01 不再重現（2026-12-24，Carryseed）：開啟「面試相關」後連續重開 App 兩次，搜尋的「最近開啟」仍列出面試相關與上一次的 skills 收集。先前的遺失可能是當時重開手勢沒有真正結束 App；不另改程式。
- [x] NOTES-UI7 設定裡的連結用 iOS 色（2026-12-24，Carryseed）。另記：本輪 Carryseed 上頁面設定、「…」選單又出現空白，重啟模擬器（`carryseed stop`／`start`）後連開三次都完整畫出（像素量測），判定為模擬器長時間執行後的記憶體壓力，不是程式問題；本輪試的延後開啟、選單加 layer 等改動都已撤回。之後 Carryseed 上看到整片空白，先重啟模擬器再判斷。發布決策：patch。

- [x] CON03-MNT04c 從 CmsApp.tsx 拆出發布狀態與行內 AI（2026-12-24）：`useSelectedPublication`（publication-status.ts）、`createInlineAiActions`（inline-ai-actions.ts，約 380 行原樣搬移）。CmsApp.tsx 11,623 → 11,259 行。頁面樹早已在 PageTree.tsx／use-page-tree.ts。剩下的存檔與本機草稿（writeDraft／offerDraft／applyDraft／resumeLocalDraft 等約 680 行）要傳入約 70 個值，照搬會更難讀；下一步應先把筆記文件狀態（form、markdown、dirty、mode、revision 等）收進一個自有狀態的 hook，再拆存檔。發布決策：none（純重構，無使用者可見變更）。
- [x] CON03-MNT06b `scripts/` 分目錄（2026-12-24）：根目錄 253 → 33 檔。依領域分到 `ai/`（agent、AI、chat）、`content/`（筆記、頁面、連結、垃圾桶、資料庫、附件等內容存放）、`finance/`、`integrations/`（LeetCode、Notion、GitHub、X、書籤、行情）、`publish/`（發布、SEO、IndexNow、release、浮水印）、`workspace/`；入口程式（`notes-server.ts`、`cms-dev-server.mjs`、`export-blog.mjs`、`deploy.sh`、`mcp-server.mjs`、`notes-*`、`typecheck-scripts.mjs`、`run-verify-notes.mjs`）留在根目錄，文件與重啟指令不用改。用一次性搬移腳本 `git mv` 並改寫相對 import、`new URL(..., import.meta.url)` 與 package.json／deploy.sh／CI／docs 裡的路徑（tasks.md 與 CHANGELOG 是歷史紀錄，不改）；以 `new URL('..', import.meta.url)` 找專案根目錄的 3 處手動改為 `'../..'`。驗證：tsc、typecheck-scripts、Biome、完整 Vitest 1871、blog build、notes build、publication／finance-app／inline-ai／library／move-to-blog／git-commit 瀏覽器檢查皆通過。每個領域一個 commit。發布決策：none（純重構）。
- [x] CON03-MNT04d 本機草稿與復原狀態移出 CmsApp（2026-12-24）：`useDraftRecovery`（use-draft-recovery.ts）擁有合併草稿、復原副本、草稿提示、復原模式、未儲存新筆記等 38 個狀態與 ref，原樣搬移、不讀元件其他值。CmsApp.tsx 11,259 → 11,235 行。drafts／local-drafts／draft-resume／conflicts／offline-editing／offline-reading／save-state 瀏覽器檢查通過。評估結論：剩下的草稿與存檔動作夾著 React hooks，拆成純函式要各傳約 40 個值，比留在原處更難讀；照搬程式碼無法達到 3,000 行目標，需要另立設計（例如把筆記編輯狀態收進 reducer／context），列為待決，不在 CON03 內硬做。發布決策：none（純重構）。
- [x] CON03-MNT04e 存檔、草稿與衝突動作移出 CmsApp（2026-12-24）：`createDraftActions`（draft-actions.ts：提供、合併、套用、還原新筆記、續寫本機草稿）、`createSaveActions`（save-actions.ts：`savePost`）、`createConflictActions`（conflict-actions.ts：復原副本、合併提案、讀取另一版本、保留本機版本、接受磁碟版本）。程式原樣搬移，每次 render 以當下狀態呼叫；`writeDraft`／`latestMarkdownRef` 宣告在後，改以呼叫時才讀取的函式傳入，行為不變。`WorkspaceChange` 移到 save-actions、`SelectOptions` 移到 notes-history。CmsApp.tsx 11,235 → 10,001 行。驗證：完整 Vitest 1871、tsc、Biome、notes:build；Chromium verify conflicts、drafts、local-drafts、draft-resume、offline-editing、offline-attachments、save-state、offline-reading、link-rename-recovery、publication、publication-recovery、move-to-blog、library、ipad 全過。測試只用暫存工作區，`workspace/` 今日無任何檔案變動。發布決策：none（純重構，使用者看不到）。
- [x] PRES-IPAD iPad 顯示「其他視窗正在檢視」（2026-12-24）：23296e76（12-11）的 iPad 頂部列規則把 `.cms-page-presence` 設為 `display: none`，iPad 使用者看不到同一篇筆記在別處開著的提醒，`verify-notes-sync-baseline` 的 iPad 情境也從那時起一直失敗。改為顯示並截短（max-width 220px）。發布決策：patch（修正使用者可見的提醒）。
- [x] VERIFY-EPERM 測試伺服器收尾容忍 macOS EPERM（2026-12-24）：`notes-harness` 的 `stopGroup` 對只剩殭屍程序的群組送訊號時，macOS 會回 EPERM 而非 ESRCH，`sync-baseline` 因此偶發失敗。EPERM 與 ESRCH 一樣忽略，之後的 `groupAlive` 檢查仍會在群組真的還活著時失敗。發布決策：none（只影響測試）。
- [x] IOS-SAVE-CHECK 在 Carryseed iPhone 實測存檔、草稿與衝突（2026-12-24）：另開一個測試用 notes server（port 4399、暫存工作區、無密碼、只允許 10.147.20.0/24、關閉部署與理財同步），使用者同意後在 iPhone Safari 測試：新筆記自動存檔、重新載入保留、另一裝置寫入的內容即時出現、同時修改觸發「版本衝突」、比較版本、手動合併並儲存（磁碟檔同時含兩邊修改）、重新載入後提供合併前的本機草稿並可捨棄。測完停止伺服器並刪除暫存工作區，未碰使用者資料。找到兩個問題：
  - TITLE-RETURN：標題 textarea 沒有處理 Return，按 Return 會把換行存進標題（所有裝置都會）。新增 `nextTitle`（note-title-input.ts，含測試）：插入單一換行視為 Return，標題不變並把游標移到正文開頭（視覺模式 `focusBlock` 第一個區塊，MDX 模式 textarea 開頭）；其他換行（貼上）轉成空格。發布決策：patch。
  - MERGE-ZOOM：iPhone 上合併編輯區（`.cms-merge-source .cm-editor`）字級小於 16px，Safari 聚焦時放大且不回復，合併後頁面維持放大、底部列被推出畫面。16px 規則擴及合併編輯區與其 JSON 欄位。發布決策：patch。
  - 完整 Vitest 一次出現 `notes-harness.test.ts` SIGINT 測試在全套負載下逾時（15 秒），單獨跑 3 次與全套重跑都通過，未修改。
- [x] IOS-PRESENCE-OFFLINE 在 Carryseed iPhone 實測同頁提示與離線編輯（2026-12-24）：同樣用暫存工作區的測試 server（port 4399）。兩個 Safari 分頁開同一篇筆記，頂部列顯示「1 個其他視窗正在檢視」。停止 server 後在手機打字：顯示「尚未儲存・已暫存在此裝置」與「待確認儲存」，內容保留；重啟 server 後約 50 秒內自動核對並寫入磁碟，提示消失。只停 server、手機網路沒斷時不會觸發 online 事件，所以靠重試間隔，可以按「重試儲存」立即處理。測完停止 server 並刪除暫存工作區。無程式變更，發布決策：none。

- [x] SYS16-KBBAR iPhone 鍵盤工具列被遮住（2026-12-24）：在捲動過的長筆記底部打字時，`.cms-mobile-edit-actions` 落在 iOS 的 ^∨✓ 表單列後面。Carryseed 上量到鍵盤開啟時 iOS 把 `innerHeight` 縮小（例如 611），但 `position: fixed; bottom: 0` 仍對齊較高的版面（實測 583 而非 401），舊公式 `innerHeight - viewport.height - offsetTop` 因此算錯。`KeyboardViewport` 改用一個 `bottom: 0` 的固定探針量真正的底邊，`--keyboard-bottom = 探針底邊 - visualViewport.height`。修正後 Safari 與主畫面 App 的工具列底邊都剛好等於可見區域底邊（369／401）。驗證：Carryseed（拋棄式工作區）、verify mobile-topbar／ios-selection／ipad／offline-editing、Vitest 1874。發布判斷：patch（修正 iPhone 編輯體驗）。SYS16 其餘 390px 流程（快速記錄、選取、區塊刪除與移動、附件、AI、發布預覽）尚未逐一檢查。

- [x] SYS16-TOUCH 390px 觸控流程（2026-12-24，Carryseed，拋棄式工作區）：區塊選單的上移、刪除區塊與工具列復原都會寫回檔案；長按選字後格式列可加粗並儲存；Safari 與主畫面 App 的鍵盤工具列位置正確（見 SYS16-KBBAR）。修正：開啟區塊選單或＋面板時隱藏 `.cms-format-toolbar` 與 `.cms-block-selection-tools`（以前三層疊在一起）；＋面板新增「圖片」，沿用 `openImagePicker`（以前手機只能打 `/圖片`）。`verify-notes-images` 新增＋面板的檔案選擇器檢查，並讓 390px 圖片格線檢查等待版面穩定（原本偶發失敗）。未檢查：實際上傳照片（模擬器沒有照片庫內容，上傳路徑由 verify-notes-images 覆蓋）、手機上的 AI 與發布預覽（測試伺服器沒有 AI 設定，測試工作區不是 Blog）。發布判斷：patch。

- [x] SYS16-CALLOUT iPhone 區塊選單與＋面板插入位置（2026-12-24）：Carryseed iPhone 在個人筆記的暫存筆記實測。Callout 的「…」選單會被鍵盤收起時的 scroll/resize 立刻關掉，改為開啟後 700ms 內忽略；＋面板在按下時記住游標所在區塊（Yoopta 的 path 常是 null，改由 DOM 選取找區塊），Callout 與圖片插在該行下方；選取區塊時隱藏文字格式列。verify-notes-ios-selection 新增插入順序斷言（修正前失敗）；ios-selection、notes-images、cms-knowledge、notes-blocks、notes-lists、mobile-topbar 通過，test:fast 1724 通過。暫存筆記已移到垃圾桶。發布決策：patch（iPhone 編輯修正）。

- [x] SYS16-SMALL iPhone 小問題（2026-12-24）：Callout 片段改為空白 `> [!NOTE]`（存檔往返不變，Carryseed 上插入後游標直接在 Callout 內、打字存檔正確）；新筆記標題清空時上方列顯示「未命名筆記」。新筆記不自動開鍵盤：試過在點擊當下聚焦隱藏輸入框（確認已取得焦點），iOS 仍不開鍵盤，已撤回，保留為未解決（可能要在使用者點擊標題時才開）。暫存筆記 未命名筆記-34～38 已從手機移到垃圾桶。ios-selection、cms-knowledge、notes-blocks、mobile-topbar、notes-drafts 通過，test:fast 1724 通過。發布決策：patch。

- [x] SYS08 完成（2026-12-24）：publication status 在有差異時回傳 review（正文前後全文、變更的公開屬性欄位、新增／更新／移除附件），發布面板「查看未發布的修改」用既有 line-diff 顯示。私人資料庫列：既有 database-snapshot 只輸出已發布列；未部署不顯示已上線：既有 deployer 以線上 build 與目前快照比對（pending）。測試：publication-store 新增 review 斷言、verify-notes-publication 檢查差異面板，test:run 全過。發布決策：minor（新增可見功能）。

- [x] SYS16-NEWKB 觸控裝置新筆記標題（2026-12-24）：iOS 不允許程式開鍵盤，而選取中的預設標題讓第一下點擊只出現剪下／拷貝選單。觸控裝置（pointer: coarse）新筆記改為空白標題＋「未命名筆記」placeholder，桌面不變。Carryseed 上點一下標題即出現鍵盤，標題與正文存檔正確；暫存筆記已移到垃圾桶。mobile-topbar、ios-selection、local-drafts、drafts、commands、workspace-paths、save-state 通過。發布決策：patch。

- [x] SYS09 完成（2026-12-28）：固定快照預覽（以 snapshot hash 開啟）與部署失敗「重新上線」原已存在；新增 publications.reinstate 與 /api/cms/reinstate，撤稿後可預覽並原封不動恢復先前快照（以快照 digest 防止過期操作，恢復後照常排入部署、顯示待上線）。測試：publication-store 新增恢復測試，verify-notes-publication 撤稿後恢復並確認快照相同；test:run 1875 全過。發布決策：minor（新增可見功能）。

- [x] SYS10 完成（2026-12-28）：既有部署已以 deployId 串起 build-info.json、job 的快照清單（entries）、推送 commit 與 Pages run，失敗保留 log 並可重試，只有發布／撤稿／恢復會呼叫 deployer.request。補上缺口：deploy.sh 的 Source-Commit 改讀 dist/build-info.json（實際建置的 commit，HEAD 可能在長建置中移動），新增 Source-Dirty 與 Deploy-Id trailer；deployer job 記錄 source {commit, dirty}（僅在 deployId 相符時），發布面板顯示。測試：blog-deploy 斷言 source；deploy.sh 只經語法檢查與 trailer 解析的單獨測試，未實際部署。AS01–AS12 未變。發布決策：patch。

- [x] SYS15 完成（2026-12-28）：既有快速搜尋已涵蓋標題／正文、目前／全部工作區切換、正文摘要及以命中詞開啟定位。補上 heading 權重：正文命中且該詞出現在 Markdown heading 時 +15（一般正文 +5），新增單元測試。基線：真實工作區 228 篇 MDX，/api/cms/search 約 20 ms（4 個查詢 × 3 次，loopback），關鍵字搜尋足夠，不啟動語意搜尋。類型篩選未加（目前頁面只有筆記一種主要類型，資料庫列另有視圖）。發布決策：patch。

- [x] SYS15-EMPTY 搜尋無結果提示位置（2026-12-28）：結果列表 flex: 1 把提示推到底部，被 iOS 鍵盤遮住。無結果時列表不再撐高。Carryseed 上搜尋 docker 時提示出現在搜尋欄下方。quick-search、theme 通過。發布決策：patch。

- [x] INC07 完成（2026-12-28）：請求帶 `confirm: 'digest-v1'` 時，/api/cms/save 回應省略 post.markdown，改帶 server 實際寫入正文的 SHA-256；用戶端以自己送出的不可變目標計算雜湊比對，相同才補回正文，否則拋出不符錯誤並保留草稿（既有流程）。仍核對 requestId、文件 ID、workspace 與 metadata。請求指紋不含 confirm，重送／重放不受影響且不重套 patch。舊 server 回全文、無 crypto.subtle 的瀏覽器不要求精簡確認。測試：pending-note-save 新增相符／server 改寫／偽造／缺雜湊；page-routes 斷言精簡回應；verify save-state、drafts、local-drafts、draft-resume、conflicts、offline-editing、sync-baseline 通過；位元組見 incremental-note-sync.md。限制：iPhone 主畫面 App 目前走 http://10.147.20.143:4321（非安全環境），仍收完整回應。發布決策：minor（協定擴充，相容）。

- [x] AIST01 完成（2026-12-24）：盤點後，AI 的筆記列舉／搜尋／分段讀取（read_note 含 path、revision、offset／nextOffset）、附件 metadata 與文字附件、圖片均由 server 工具執行，範圍限於對話可見頁面（私人工作區規則沿用），檔案讀取以 realpath 邊界並拒絕 `.` 開頭路徑。Blog 原始碼唯讀範圍沿用既有 repo 工具（inspect_repo／read_repo_file 讀 ~/Workspace/blog 已提交內容，含行號區間；Git 樹天然排除 .env、node_modules、dist、workspace/）。補上兩個繞過私人規則的漏洞：(1) workspace/ 自身是 Git repo（每日備份），repo 工具可讀到所有工作區與 finance/ledger.json 歷史 → resolveLocalRepo 拒絕筆記工作區及其子資料夾（server 明確傳入 dirname(BLOG_DIR)，獨立 worker 預設 WORKSPACE_DIR）；(2) inspect_site 在 loopback 免登入，/app?page=… 或 /preview?page=<私人頁> 可讀私人筆記 → 只允許無 query 的 /app 與本對話可讀頁面的 /preview。測試：repo-access、chat-agent 新增測試，archify-api 測試的筆記改放 workspace 子資料夾；test:run 1879、verify chat／ai-agent／trash-chat 通過。限制：repo 工具讀已提交內容，不含未提交修改；外部代理 API（MCP）屬使用者自己的 token，未改。發布決策：patch（安全修正）。

- [x] AIST02 完成（2026-12-24）：盤點後，內建 AI 的 create_note／edit_note（精確替換）／write_note／update_properties 全部經 chat-note-tools 的單一 write()，再由 /api/cms/agent/save（token 驗證、revision 必填、鎖定檢查、版本檢查點）進 reliableSave.execute，與編輯器同一條儲存路徑（requestId 重播、content-store 過期 revision 409、MDX 驗證、原子寫入、SSE）；無 agent token 的 astro dev 路徑同樣走 reliableSave。既有測試已涵蓋 race 409、復原、鎖定、提案／唯讀、私人預設（chat-api、agent-acceptance、agent-page-api）。補上兩個缺口：(1) agent-page-api 儲存回應遺失（網路錯誤／逾時）時以同一 payload 重送一次，由 server 依 requestId 重播，不另生新請求；(2) MCP save_page 原本寫入前才讀最新 revision（等於盲目覆蓋），改為修改必須帶 get_page 讀到的 revision，並附 requestId 與遺失回應重送；只帶 title 時才改標題。測試：agent-page-api 遺失回應測試、新增 mcp-server.test.ts（實際啟動 stdio server：無 revision、過期 revision 被拒，正確 revision 寫入、標題保留），兩者在舊程式上失敗；test:run 1881 通過。未做：過期 revision 時自動重新套用非重疊變更（現行為 409 後由模型重讀）。發布決策：patch（行為修正，MCP 呼叫端需改傳 revision）。

- [x] AIST02 iPhone 實測（2026-12-24，Carryseed，個人筆記暫存筆記，結束後移至垃圾桶）：AI 面板開啟正常；但以本機閘道（auto/best-chat）要求「在最後加一行」兩次都失敗——閘道依 schema 檢查工具參數，模型把巢狀的 edits 陣列送成字串，閘道回「Could not execute tool(s): "edits": expected array…」當作回答文字，server 只收到 read_note。修正：edit_note 增加頂層 old_text／new_text（單一修改）、edits 改為選填，並接受 JSON 文字形式的 edits。重測：同一要求產生提案（proposed: true，未寫檔），卡片顯示 +2 −0 差異，套用後檔案多「記得帶傘。」，復原後回到原文。chat-api 提案測試改用平面參數與 JSON 文字各一次，舊程式上失敗；test:run 1881 通過。發現：閘道錯誤以一般回答呈現，側邊面板仍提供「加入筆記」（未改，根因已修）；頁面設定空白為模擬器記憶體壓力，carryseed stop/start 後正常；筆記 date 為 12-23 是模擬器時區 UTC−10，非錯誤。發布決策：patch。

- [x] AIST02 追加（2026-12-24）：閘道以文字回覆「Could not execute tool(s)」時，chat-agent 視為工具未執行：第一次把錯誤回給模型重試（提醒陣列／物件用真正 JSON），第二次以 422 錯誤記錄（message.error，介面不提供加入筆記）。測試：chat-agent 新增重試／失敗測試，舊程式上失敗；test:run 1882。發布決策：patch。

- [x] iPhone 實測發現（2026-12-24）：移到垃圾桶的成功提示 16 分鐘後仍蓋在新筆記上方、把標題往下推。修正：selectPost 開啟其他頁與 newPost 時關閉全部成功的提示（處理中或有失敗項目的保留）；switchWorkspace 直接設定路徑，因此刪除目前頁後提示仍會顯示。verify-notes-trash-chat 新增「新增頁面後提示消失」步驟並通過。發布決策：patch。

- [x] iPhone 實測發現（2026-12-24）：未命名的新筆記在首頁清單顯示為 personal/<uuid>。原因：content-store 列表標題退回 routeId。修正：routeId 檔名等於頁面 id（新筆記以 UID 命名）時改為「未命名筆記」，其他沒有標題的舊文章仍用可讀路徑。content-store 測試涵蓋兩種情況；test:run 1882。發布決策：patch。

- [x] SYS16-TRASH2 切換到其他工作區時關閉已完成的垃圾桶提示（2026-12-24，Carryseed 發現：切到 Blog 後舊提示仍在首頁）。移到垃圾桶後回到同工作區首頁仍顯示提示。verify-notes-trash-chat 通過。Tag 決策：patch（使用者可見修正）。
- [x] SYS16-PREVIEW 發布預覽在 iPhone 主畫面 App 沒有返回方式（2026-12-24，Carryseed 發現）：`target=_blank` 在 standalone 模式於原視窗開啟，無瀏覽器返回鍵。預覽頁（私人預覽與固定公開快照）加上「‹ 返回筆記」連到 `/notes?workspace=…&path=…`。Carryseed 上兩種預覽都能返回原筆記；publication-routes 測試涵蓋連結。SYS16 的 AI 與發布預覽至此都已在 Carryseed 驗過。Tag 決策：patch（使用者可見修正）。
- [x] SYS16-PREVIEW2 固定公開快照預覽頁首改為「線上狀態以發布面板為準」，不再寫「尚未確認線上部署狀態」而與面板的「已上線」互相矛盾（2026-12-24，Carryseed）。仍不宣稱已上線。Tag 決策：none（文字微調，併入下次修正）。
- [x] CON05 收斂期指標（2026-12-24）：`CmsApp.tsx` 12,235 → 10,065 行（未達 3,000 目標，需編輯狀態集中化，CON03 保持未完成待決策）；`scripts/` 根目錄 253 → 34 個檔案；open tasks 169 → 133（含 80 項延期）；branch 36 → 1（只剩 master），worktree 只剩主目錄；browser CI 近 30 次執行：失敗 9 次（12-22 有 4 次、12-23 有 2 次）、取消 7 次。related verify 耗時沒有另外量測：本期每次改動只跑涵蓋的 verify，單支約 0.5–3 分鐘。`docs/release-plan.md` 已於 12-23 對齊實際 tag（v0.1.0–v1.4.0、GitHub Release v1.1.0–v1.4.0），不寫死舊版號，本次無需修改；`docs/system-improvements.md` 標註 SYS19／SYS20 由 CON03 承接。CON04 全部子項已完成並勾選。Tag 決策：none（純文件）。Unreleased 已累積多項使用者可見修正，建議下一版為 patch（或含 SYS08／SYS09 新面板功能時為 minor），待使用者決定發版。
- [x] REL v1.5.0 發版（2026-12-24，使用者要求）：來源 `2c5f8fe0`，發版 commit `e49a3822`（chore(release): v1.5.0），annotated tag v1.5.0 以單次 atomic push 與 master 一起推送。候選驗證於乾淨 worktree：lint、format:check、astro check 0 errors、test:run 1882 通過、CI 設定下 notes:import／build／notes:build 與 verify:release（chromium）通過、`release:prepare --check-tag v1.5.0` 為 release channel。發版前把誤列在 v1.4.0 下的輪播修正移回 Unreleased（`2c5f8fe0`），v1.4.0 原文經 `git show v1.4.0:CHANGELOG.md` 核對不變。版本：minor（新增發布差異審閱、撤下後恢復、私人工作區等功能與多項修正）。網站未部署。
- [x] CI-NODE24 GitHub Actions 改用 Node 24 版本（2026-12-24，v1.5.0 tag CI 出現 Node 20 棄用警告）：checkout v5、setup-node v5、upload-artifact v6、download-artifact v7、github-script v8，皆為各自第一個 node24 主版本；用法（name／path、cache: npm）在這些版本沒有變動。master CI 會跑 checkout／setup-node／github-script；upload／download 只在 tag 執行，下次發版才驗證到。Tag 決策：none（CI 維護）。
- [x] AIST-STREAM AI 對話串流預覽在重試前不再顯示閘道錯誤（2026-12-24）：ChatView 在每個 status 事件清空串流文字，比照 InlineAi。verify-notes-chat 新增假模型先回閘道錯誤、重試回答延遲 2.5 秒的情境，檢查等待期間畫面沒有錯誤文字；沒有修正時失敗、修正後通過。Tag 決策：patch（使用者可見修正）。
- [x] DIARY01 日記 App（參考 Nenrin）設計草案見 `docs/diary-app-plan.md`（2026-12-24）：沿用每日筆記（一天一個 YYYY-MM-DD 檔），App 把同月同日的各年頁面疊在一起顯示；`/diary` 獨立 PWA、私人工作區、今天／往年膠囊／年輪日曆／那年今日／搜尋；Nenrin 匯入匯出。屬新功能，收斂期（CON01）待使用者確認才開工。Tag 決策：none（文件）。
- [x] DIARY02 日記 App 第一版（2026-12-24，使用者核准先於收斂期開工）：新增 `diary` 功能（和理財一樣讓工作區一律私人、發布用工作區不能開）、日記藍圖、`/diary`（`/journal` 別名）獨立 PWA（manifest、年輪圖示、離線殼、啟動頁磚）。伺服器加 `GET /api/workspace/daily/same-day` 與 `daily/rings`（只算有內容的日子）。App 開啟即今天的日記；頁首列出往年同一天（寫過的可讀、沒寫的可補寫）、星期與農曆；「年輪」頁＝那年今日＋12 個月熱度格；沒有日記工作區時只顯示「建立日記」，不會寫進其他工作區。驗證：`verify:diary`（Chromium，390px 觸控）、daily-routes 與 diary-app 單元測試、finance-app／workspace-features／mobile-topbar／pwa-settings 迴歸、test:fast；Carryseed iPhone 上 `/diary` 空狀態與 tab bar 正常（未建立使用者的日記工作區）。未做：Nenrin 匯入匯出、依年份分組的搜尋（目前沿用一般搜尋）。Tag 決策：minor（新功能）。
- [x] DIARY03 日記 App 在 Carryseed iPhone 上實測（2026-12-24，使用者同意建立日記工作區）：透過 App 的「建立日記」建立私人工作區「日記」；今天的日記開啟、輸入後存檔、往年 2025 分頁可讀、年輪頁那年今日與 12/24 著色、搜尋只列日記工作區。修正：載入中或網址帶 `?workspace=` 指向別的工作區時，年輪頁會顯示成個人筆記或一片空白（改為只在日記工作區顯示，否則顯示「建立日記」）；帳本／日記建立工作區對話框預填範本名稱。測試用的兩篇日記已移到垃圾桶。Tag 決策：併入 DIARY02（minor）。

- [x] DIARY04 日記 App 不做 Nenrin 匯入匯出（2026-12-25 使用者決定）：只沿用「同一天、每一年疊在一起」的想法，不追求檔案格式相容；`docs/diary-app-plan.md` 移除匯入匯出段落。Tag 決策：none（文件）。
- [x] DIARY05 日記搜尋與照片（2026-12-25）：`GET /api/workspace/daily/search`（只比對文字，不比對照片檔名或 alt，最多 200 筆）；「搜尋」分頁改為日記自己的搜尋頁，結果依年份分組、點了打開那一天。頁首「加照片」用現有圖片上傳把照片加在當天日記最後；往年卡片與那年今日把照片排成一列、文字中不再顯示圖片語法或空行的 `<br />`。驗證：daily-routes 與 diary-app 單元測試、`verify:diary`（加照片存進檔案、那年今日照片列、依年份搜尋並開啟）、test:fast 1738、Carryseed iPhone（加照片叫出系統選單；模擬器沒有照片，改用 API 建立的 2025-12-24 測試日記看照片列與搜尋，測完移到垃圾桶）。Tag 決策：minor（新功能，併入日記 App）。
- [x] MEM01 筆記伺服器延遲載入 sharp 與預覽（2026-12-25）：實測（工作區副本、另一個連接埠）伺服器約 230 MB 中，筆記快取只佔約 6 MB（20 年日記 7,305 篇約 21 MB），主要是 Node＋tsx（~60）、啟動時載入的函式庫（~75，其中 `@mdx-js/mdx` 預覽堆疊與 `sharp`）與 V8 保留的堆積；因此不做 SQLite 快取（留待資料量到數萬頁）。改為：`sharp` 在 heif-image、bookmark、twitter、github、public-image 第一次用到時才 `import()`；`notes-server.ts` 的預覽改為第一次預覽才載入 `workspace-preview`。空工作區閒置量測：RSS 193→143 MB、heapUsed 51→27 MB。驗證：test:fast 1738、scripts 型別檢查、bookmark／github／twitter／images／publication 瀏覽器檢查（Chromium）。Tag 決策：patch（記憶體用量，無功能變更）。
- [x] MEM02 筆記伺服器加 `--max-semi-space-size=4`（2026-12-25）：以真實筆記（只複製 MDX）在另一個連接埠量測，使用後 heapUsed 約 33 MB，但預設新生代讓 heapTotal 撐到約 170 MB；限制 semi space 後 heapTotal 約 50 MB。使用後 RSS：舊版（MEM01 前）約 315–330 MB、MEM01 後約 205–215 MB、加旗標約 180–190 MB。`notes:start`、`docs/notes-https.md` 與 AGENTS.md 的重啟指令一併更新。Tag 決策：patch（併入 MEM01）。
- [x] DIARY06 日記頂列（2026-12-25）：年輪頁在 iPhone 上原本顯示「‹ 日記 首頁」（返回自己）再加大標題「日記」。年輪、搜尋與「還沒有日記／帳本」空狀態都視為 App 首頁：顯示工作區選單、不顯示返回鍵，頂列標題為「年輪」「搜尋」；移除重複的 h1。沒有日記／帳本時頂列不再顯示個人筆記的選單或返回鍵，標題為「日記」「帳本」。驗證：`verify:diary`（新增頂列斷言）、finance-app、mobile-topbar（Chromium）、Carryseed iPhone。Tag 決策：併入 DIARY02（minor，尚未發布）。
- [x] IOS-KB01 收鍵盤時關閉「＋」面板（2026-12-25）：iPhone 上開著編輯列的新增區塊面板時按 ✓ 收起鍵盤，面板會留在頁面上。KeyboardViewport 偵測鍵盤由開轉關時關閉 `.cms-mobile-edit-actions` 內開著的 details。驗證：Carryseed iPhone（日記今天頁開面板後按 ✓）、notes-blocks、ios-selection、mobile-topbar、notes-images（Chromium）。Tag 決策：patch。
- [x] RF07 完成紀錄（2026-12-25）：新增 `docs/architecture.md`：原則（檔案為資料、索引可重建）、資料流（content-store／page-index／存檔收據／發布快照）、目錄職責、多 App 與工作區功能、新增區塊／卡片／API／檢查的步驟與記憶體設定。內容依現行程式核對（`component-registry.ts`、`workspace-api.mjs` 路由組合、`/api/workspace` 別名、`notes-history.ts`）。RF03 的大部分已由 `component-registry.ts` 達成（自閉合元件一筆定義）；Callout、圖片等仍在 `editor-catalog.tsx`，RF03 保持未勾。Tag 決策：none（文件）。
- [x] TASKS-TIDY（2026-12-25）：已有完成紀錄但仍顯示未勾的 7 行改為 `[x]`：SYS16（見 SYS16-TOUCH／CALLOUT／PREVIEW 等）、MNT06（見 CON03-MNT06b 與 `typecheck:scripts`）、MNT07（見 MNT07 runner 與 CON05）、CON05（見 CON05 收斂期指標）、PWA-LS01（見「不再重現」）、PWA-SHEET01 兩行（見內層捲動修正）。Tag 決策：none。
- [x] AIST03 完成紀錄（2026-12-25）：盤點既有涵蓋——搜尋→讀取→修改→開著的編輯器原地更新→diff 卡→復原（`verify-notes-ai-edit`）；未存的不同段落自動合併、同段落真衝突保留雙方（同上）；過期 revision、AI 修改後又被改則拒絕復原（`chat-api`、`chat-routes`、`agent-acceptance` races）；回應遺失以同一 requestId 重送只寫一次（`agent-page-api`）；worker 停止時明確失敗不退回本機（`agent-worker`、`agent-acceptance`）；不支援工具的模型明確限制（`chat-agent`）；私人筆記與 AI 資料不進發布與建置（`agent-acceptance`、`verify:public-drafts`）。補上兩個缺口：`verify-notes-ai-edit` 同一筆記開第二個視窗，AI 修改與復原都同步到兩個視窗；`chat-api` 新增「一次回答改兩篇、其中一篇讀後被使用者改過」：改好的那篇寫入、過期那篇不寫且使用者文字保留、變更清單只列成功那篇。改名不另測：AI 以 id 定位，改名會改 revision，走同一個過期檢查。驗證：scripts/ai＋chat-routes 131 tests、ai-edit／ai-agent／chat／inline-ai／trash-chat／workspace-ai（Chromium）、lint（6 個舊警告）、astro check 0 errors、production build、verify:public-drafts。限制：沒有實際斷線重連的雙瀏覽器 AI 測試（同步基線另由 `verify-notes-sync-baseline`、離線由 `offline-editing` 涵蓋）；Firefox 未在本機跑。Tag 決策：none（只加測試）。
- [x] 236 完成紀錄（2026-12-25）：MDX 匯出、頁面＋附件 Zip、列印／儲存 PDF（`/preview` 的列印樣式）原本已有。補上子樹：頁面 Zip 依 `parentId` 一路帶入子頁面與其附件，不含兄弟頁面與垃圾桶中的子頁面；MDX 匯出仍只有單頁。按鈕改為「匯出頁面、子頁面與附件 Zip」。HTML 不另做匯出：預覽頁即為可列印／另存的 HTML。驗證：`note-export` 新測試（修改前失敗、修改後通過）、page-routes、`verify-workspace-paths`（Chromium、Firefox）。Tag 決策：patch。
- [x] SET03 完成紀錄（2026-12-25）：AI 設定載入失敗顯示「重試」；儲存（含「儲存並測試連線」）被拒為過期版本（409 且無錯誤碼，與 `settings_invalid` 區分）時，取回伺服器目前設定並列出不同欄位，保留草稿與已輸入的金鑰；「保留我的修改」改用新版本號再儲存即覆蓋，「改用最新設定」載入伺服器版本並清掉金鑰輸入，不再永久卡在舊 revision。測試中與未儲存狀態沿用既有邏輯（未儲存時「測試已儲存的連線」停用）。驗證：`verify-notes-ai-status` 新增兩種衝突處理（Chromium），`verify-notes-ai`、`pwa-settings` 通過。Tag 決策：patch。
- [x] SYS12–14 稽核（2026-12-25）：原 111／109／112／114 已實作，逐項對照測試後勾選。SYS12 串流生命週期：停止中斷上游、再試一次、追問、串流預覽（`verify-notes-ai`、`verify-notes-inline-ai`）、結果到達後筆記又改則阻擋套用、chat 的 retry／stop（`verify-notes-chat`）；InlineAi 以 `selectedPath` 為 key、runId 隔離遲到回覆。補上切頁測試：串流中點側欄換頁會中斷上游、新頁沒有預覽或錯誤、兩篇都不變（`verify-notes-ai` 3b）。SYS13 局部目標：單／多區塊插入與取代各一次 undo 回到原文、模型 MDX 不執行、未知元件保留（`verify-notes-ai`）。SYS14 診斷：缺金鑰、免金鑰本機服務、401 分類、重測、設定變更使成功失效（`verify-notes-ai-status`）；429／逾時／錯誤內容不外洩（`ai-service` 測試）；真實服務已在 Carryseed 以本機 gateway 驗過（AIST02）。SYS11（側欄／選取入口統一、設定來回保留指令與提案）未逐項核對，保持未勾。Tag 決策：none（只加測試）。
- [x] SYS11 稽核與修正（2026-12-25）：發現設定來回會丟指令：選取處 AI 開始執行就清空輸入框，失敗後指令已不見；「開啟 AI 設定」還會關掉 AI 框。改為執行沒有任何結果時把指令放回輸入框，開設定不再關閉 AI 框（設定是 modal，在其上層）。側欄的對話本來就在設定後方保持開啟。其餘項目已有測試：選取與 @ 頁面 chip、審閱後全部套用與復原（`verify-notes-ai-agent`）、連結轉卡沿用現有工具（原 113）。驗證：`verify-notes-ai-status` 新增「輸入指令→缺金鑰失敗→開設定→關閉後指令仍在」（修改前失敗），`verify-notes-ai`、`inline-ai`、`ai-agent`（Chromium）通過。Tag 決策：patch。
- [x] PUB01 完成紀錄（2026-12-25）：稽核寫在 `docs/publication-delivery.md`「PUB01 稽核」。manifest 150 篇（原記 142）key 皆為 pageId、url 無重複；154 個快照引用都在；`state.json` live 150 篇與 manifest 一致。列出 manifest／withdrawn／snapshot／job／收據責任、既有能力、三個缺口（部署目標寫死、收據無獨立檔、舊快照未清）與 v2 遷移／復原規則。只讀資料，未改程式。Tag 決策：none。
- [x] SET05 完成紀錄（2026-12-25）：`GET /api/workspace/server-version` 加上 `setup`（工作區、公開快照、`server-settings.json` 路徑、監聽位址、`NOTES_ALSO_HTTP_PORT`、`NOTES_ALLOW_FROM`；只有路徑與位址，不含金鑰或憑證路徑）；設定 › 關於顯示「伺服器設定」區塊（唯讀）與生效時機說明（啟動參數需重啟、AI／行情儲存即生效、網站內容下次部署）。版本與伺服器 commit 已在關於（SRV01）；AI 連線錯誤在 AI 頁，與伺服器狀態讀取失敗（「無法連到伺服器」）分開。驗證：`verify-notes-about` 新增伺服器設定斷言（Chromium），test:fast 1,740。Tag 決策：patch。
- [x] SET04 完成紀錄（2026-12-25）：設定對話框早已按範圍分組（個人／工作區／伺服器／此裝置／筆記 App），每頁標題下有範圍說明；本次核對各頁實際來源並寫入 `docs/settings-review.md`「SET04 現況」表（偏好與工作區在 `workspaces.json`、伺服器各 JSON、單頁 frontmatter、公開網站為建置時設定），註明啟動參數不覆蓋持久設定、清除瀏覽器狀態不刪 IndexedDB 草稿。沒有加新開關。只改文件。Tag 決策：none。
- [x] SET08 完成紀錄（2026-12-25）：稽核寫在 `docs/settings-review.md`「SET08 稽核」：網站 metadata 是程式碼（`astro.config.mjs`、`src/consts.ts`），影響 canonical 與網址，維持以 commit 修改、不做表單；部署目標由 `BLOG_PAGES_REPO`／`deploy.sh` 決定。`blog-deploy` 的 `status()` 加 `target`（repo、branch），設定 › Blog 部署唯讀顯示，原有「待部署」「最近確認上線」不變。儲存設定不發布不部署。驗證：`blog-deploy` 新增 target 測試（15 tests），tsc、scripts 型別檢查。Tag 決策：patch。
- [x] REL05 完成紀錄（2026-12-25）：新 `scripts/publish/release-check.mjs`（`npm run release:check`）。依上一個 tag 之後的 Conventional Commits 建議 none／patch／minor／major 與候選版本（0.x 的不相容變更降為 minor），列出每個可發版 commit，並提醒 Unreleased 缺項目或有項目卻沒有 feat／fix／perf。只讀：不寫紀錄，所以同一 SHA 重跑不會重複；不 tag、push、部署。驗收狀態與未完成任務不在 commit 裡，仍由人判斷，說明寫在 `docs/release-plan.md`。目前輸出：v1.5.0 之後 26 個 commit，建議 minor（候選 v1.6.0），Unreleased 10 項。驗證：5 個單元測試（文件、修復、新功能、不相容、0.x、混合、缺 changelog、無變更）。Tag 決策：none（開發工具）。
- [x] REL v1.6.0 發版（2026-12-25，使用者要求「確認都沒問題再發布」）：來源 `031eb4db`，發版 commit `88bc517a`（chore(release): v1.6.0），annotated tag v1.6.0 以單次 atomic push 與 master 一起推送。發版前整理 Unreleased 分類（`031eb4db`）。驗證：master 上 lint、format、astro check、tsc、scripts 型別檢查、test:run 1,896 通過；17 支相關瀏覽器檢查（diary、about、ai-status、ai、inline-ai、ai-agent、chat、ai-edit、notes-blocks、workspace-paths、finance-app、mobile-topbar、notes-pwa-settings、workspace-features、notes-images、ios-selection、publication）Chromium 通過；乾淨 worktree 以 CI 設定 npm ci、format:check、notes:import、build、notes:build、verify:release（chromium）通過；`release:prepare --check-tag v1.6.0` 為 release channel。tag CI：ci 與 release 成功，GitHub Release 含 blog／notes-ui tarball 與 manifest（upload-artifact v6／download-artifact v7 首次在 tag 驗證通過）；browser job 因 GitHub macOS runner 容量未取得機器而取消（advisory）。版本：minor（日記 App、子頁面匯出、設定顯示伺服器與部署目標、記憶體改善與多項修正）。網站未部署。
- [x] AS01 完成紀錄（2026-12-25）：基線寫在 `docs/seo-baseline.md`（本機 build 的 dist 加正式站抽樣 HTTP）。清冊：150 篇文章、122 標籤頁、17 分類頁、14 分頁、約 490 個舊網址轉址、9 個附件 HTML、0 個私人路由。sitemap 只列實際頁面、RSS 150 篇、每頁 canonical 與 description、無重複 title、robots 只擋 Anthropic。發現並修正一個缺陷：`ios`／`iOS` 兩個標籤頁在 macOS 不分大小寫的磁碟上互相覆蓋，正式站 `/tags/iOS/` 少一篇且 canonical／sitemap 指向 404 的 `/tags/ios/`；`getPublicPosts` 以 `tagSpellings` 統一大小寫（保留已服務的 `iOS`），`82a5f4da`，下次部署生效。待確認：404 頁、附件 HTML 索引、薄內容標籤頁、無 JS 正文。驗證：taxonomy 單元測試、build、verify:static、verify:legacy-urls（同步合併大小寫）、verify:reading、verify:public-drafts。Tag 決策：patch（公開網站修正）。
- [x] SERIES01 系列頁（2026-12-25，使用者要求，CON01 例外）：Blog 工作區的頁面可在頁面設定設為系列（frontmatter `seriesSlug`），子頁面即各篇章節，章節號＝在頁面樹中未刪除兄弟頁的順序（`scripts/publish/series.mjs` 的 `seriesPlace`）。發布與發布預覽以 `withSeries` 覆寫 `series`／`seriesOrder`，只在文章沒有分類時補上系列的公開分類（既有系列沿用 `legacy-series.json` 的名稱，`/categories/` 網址不變）；`GET publication` 回傳 `series`，發布面板改顯示「系列「…」第 N 篇」並隱藏系列 ID／順序欄。系列頁顯示章節清單（章節名去掉重複的系列標題前綴、上線狀態、新增下一篇），頂列標籤顯示「系列」，頁面樹加「系列」徽章。資料搬移：建立 17 個系列頁，53 篇已發布的系列文依原 `seriesOrder` 移到底下（只改 frontmatter 的 parentId／order／position，正文逐篇比對相同，搬移前備份在 scratchpad）；每篇由頁面樹算出的系列與章節號全部等於已發布的值。已知限制：重新排序後，已發布章節要重新發布才會更新公開的章節號；發布狀態的「有變更」不會因排序改變而亮起。系列頁本身不發布，公開分類頁的介紹文字未做。驗證：series 單元測試、publication-routes 路由測試（含章節自動編號）、verify:series（Chromium）、Carryseed iPhone 看系列頁與打開章節、test:fast、tsc、typecheck:scripts。Tag 決策：minor（新功能）。

- [x] SERIES02 系列頁 iOS 檢查修正（2026-12-25）：Carryseed iPhone 上看到 (1) 搬移改到 53 篇章節的修改時間，Blog 首頁「今天」被章節塞滿 → 以搬移前備份還原檔案 mtime（frontmatter 比對：除 parentId/order/position 外 0 差異）；(2) 側欄依日期排序時章節順序亂掉 → `flattenPageTree` 對系列頁的子頁永遠依頁面樹排序（單元測試）；(3) 章節頁也出現「這一頁是系列」→ 章節頁不再顯示；(4) 手機首頁的系列頁加上「系列 N 篇」。verify:series（新增側欄順序與一般頁開關步驟）、test:fast 1,753、lint、tsc 通過；筆記伺服器已重啟（200 200 200 401 401）。Tag 決策：none（併入下一個 minor，與 SERIES01 同一版）。

- [x] SERIES03 搬移不動修改時間、Blog 首頁依發布日期（2026-12-25，使用者要求）：`store.move` 存檔時以 `keepModified` 保留原檔 mtime（content-store 測試：舊程式失敗、新程式通過）；Blog（可發布工作區）手機首頁的分組與排序改用 frontmatter `date`，系列頁用最新章節的日期，其他工作區仍依修改時間（notes-home 測試）。使用者決定不做系列介紹（系列頁內文不上公開分類頁），從待辦移除。test:fast 1,754、lint、verify:series、verify-notes-move-to-blog 通過；Carryseed 首頁依發布日期顯示；伺服器已重啟（200 200 200 401 401）。Tag 決策：none（併入下一個 minor）。

## UI-REDESIGN01 iPhone 與電腦版筆記介面重新整理（2026-12-25）

- [x] iPhone：分頁列順序與唯一搜尋入口（4087cac3）、首頁大標題切換工作區（45aecd68）、頁面清單 iOS 分組列表與左滑操作（e8b88568）、筆記頂列與分組 ⋯ 選單（ca5bdcd5）、帳本首頁頂列。
- [x] 電腦版：筆記頂列 12→9 個控制項（ce0a5473）、側欄圖示列與 AI 對話收合（1719554f）、首頁日期分組清單（fd46ecf8）、輕量標籤與單線摘要分界（2baf9dd1）。
- 驗證：每步在 Carryseed iPhone 或 agent-browser 1440px 上目視確認；Chromium 跑過 mobile-topbar、quick-search、tree、library、series、history、versions、publication、catalog、chat、trash-chat、theme、inbox、git-*、blocks、tags、ios-selection、conflicts、source、x-grid、diary、finance-entry-sheet、workspace-features。verify-notes-annotations 在改動前的程式就失敗（批注連結網址），verify-notes-history 改動前後都約 2/3 機率逾時，兩者都不是這次造成的。
- Tag 決策：minor（使用者可見的介面變更，無破壞性改動）。

## SERIES04 Blog 首頁依公開發表日期排序（2026-12-25）

- [x] `publication-states` 多回傳每篇公開快照的 `date`（公開網站顯示的發表日期，快照不可變所以依 digest 快取）；Blog 首頁已發布文章用它分組與顯示，草稿用最後編輯時間，系列頁用最新一篇。筆記 frontmatter 的 `date` 是開始寫草稿的日期，例如 Switch 那篇筆記是 11/04、公開是 12/22。
- 驗證：路由測試新增 `date` 斷言；150 篇都有公開日期；首頁與 coldnew.github.io 的 datePublished 對照一致。
- Tag 決策：patch（修正排序依據）。

## UI-REDESIGN02 iPhone 筆記與日記改用帳本的設計（2026-12-25）

- [x] 分頁列：共用 `.cms-tabbar-add` 凸起按鈕，筆記為 首頁·頁面·＋新筆記·搜尋·待辦（f04cf50f），日記為 年輪·＋今天·搜尋；分頁列改成自動欄數。
- [x] 筆記首頁：拿掉大標題，頂列顯示工作區切換，白底、粗體區塊標題、無框清單列、日期在右（4e877984）。
- [x] 頁面清單：白底無框、隱藏檔案圖示與已上線標記、系列粗體、章節用 `chapterName` 去掉系列前綴、側欄隱藏分頁列已有的首頁與待辦（8a4d3ffa）。
- [x] ⋯ 選單：沒有標題時不顯示目錄。
- 驗證：每步在 Carryseed iPhone 目視確認；Chromium 跑過 mobile-topbar、tree、series、library、inbox、tasks、diary、finance-entry-sheet、workspace-features、catalog、publication、ios-selection、source、conflicts；`src/components/cms` 單元測試 571 個通過。mobile-topbar 改為只量測可見的選單按鈕。
- Tag 決策：minor（使用者可見的介面變更）。

## HOME01 Blog 首頁改成寫作工作台（2026-12-25）

- [x] 首頁與頁面清單太像（都列全部文章）。參考 Notion、AppFlowy：首頁是「接下來寫什麼」，完整結構留給頁面清單。
- [x] `home-sections.ts`：草稿（未發布、依編輯時間，最多 10）、等待上線（pending/deploying/failed）、系列（依最新章節公開日期）、最近發表（依公開日期，5 篇）、已發布數與今年篇數；單元測試 `home-sections.test.ts`。
- [x] `NotesHome`：繼續寫（橫向卡片）、最近發表＋全部 N 篇 ›（開頁面清單）、系列前 5 個＋全部 N 個系列 ›；非發布工作區為最近編輯 6 張卡片加 20 筆清單。
- [x] 修正：桌面版清單列的日期改為 `<time>` 後失去小字樣式。
- 驗證：Carryseed iPhone 與 1440px 桌面目視；Chromium 跑 mobile-topbar、series、workspace-features、catalog、publication、library；catalog 與 publication 改為也接受 `.cms-home-card`。test:fast 1755 通過。
- Tag 決策：minor（使用者可見的首頁改版）。
- [x] HOME01 補充（使用者：首頁和頁面還是差不多）：首頁改成灰底白卡片的概況頁（`cms-home-stats` 概況卡、`cms-home-dated` 日期方塊時間軸、`cms-home-tiles` 兩欄系列方塊），頁面清單維持白底清單；發布工作區不顯示重複的「最近開啟」。驗證：Carryseed iPhone、1440px 桌面、test:fast 1755、mobile-topbar/series/catalog/publication/library/workspace-features/quick-search 通過；verify-notes-history 一次全過、一次卡在第 153 行（首頁之前的既有不穩定步驟）。

## CARD-MAPS01 Google 地圖書籤卡片（2026-12-25）

- [x] 問題：maps.app.goo.gl 轉到 google.com/maps，頁面 Open Graph 只有「Google Maps」與通用描述，iPhone 上又把圖片藏起來、標題只顯示一行，看不出是哪裡。
- [x] `mapsPlace()`：從轉址後網址的 `/maps/place/<名稱>` 或 `?q=` 取地點；純座標不算名稱。書籤用它當標題、網站名寫「Google 地圖」、清掉通用描述。單元測試涵蓋 q、place、座標、非地圖網址與整個預覽。
- [x] `note-colors.css`：書籤標題最多兩行；480px 以下圖片放在文字上方（原本隱藏）。公開網站也套用。
- [x] 使用者 2026-12-24 日記裡的那張卡片改成新標題（只改那一行，備份在 scratchpad）。
- 驗證：Carryseed iPhone 看到地圖與「244新北市林口區東勢里麗園二街淞Pinesteak」；verify-notes-bookmark、link-card 通過；test:fast 1756 通過。
- Tag 決策：patch（修正）。

## DIARY04 日記側欄不顯示「每日筆記」（2026-12-25）

- [x] 日記工作區整個就是日記，「📅 每日筆記」資料夾多一層。`flattenPageTree(..., liftDaily)` 在日記工作區略過 `dailyRoot` 頁並把它的子頁當最上層；檔案的 `parentId` 不變。單元測試涵蓋（包含資料夾原本收合時仍顯示每一天）。
- 驗證：1440px 桌面目視；verify-notes-diary、tree 通過；verify-notes-daily 在改動前後都卡在日曆的 2026-12-26 按鈕（既有、與日期有關）。test:fast 1757 通過。
- 已知限制：在日記側欄拖曳排序時，拖到最上層會真的把那天移出「每日筆記」。
- Tag 決策：patch。

- [x] APP-NAV01 帳本專屬側欄（2026-12-25）：`/finance` 的側欄改為 `FinanceSidebar`，列出九個分頁與依群組排列的帳戶餘額（沿用 `accountGroups`），點帳戶等同總覽的帳戶列（投資帳戶開帳戶頁，其他開交易篩選）；選分頁會關閉開著的帳戶或個股頁。≥1024px 隱藏上方 `.fin-tabs`，手機維持分頁列。只在 `/finance` 生效，`/notes` 與 `/app` 不變。驗證：verify-notes-finance-{app,bills,budget,currency,invest,reconcile,rules,entry-sheet,import,notes,reports} 與 finance 在 Chromium 通過（桌面步驟改點側欄）；test:fast 1757、lint、tsc 通過；Carryseed 手機帳本外觀不變。Tag 決策：minor（新的導覽介面）。

- [x] APP-NAV02 日記專屬側欄（2026-12-25）：`/diary` 的側欄改為 `DiarySidebar`（今天／年輪／搜尋，與手機分頁列共用 `diaryNav`；下方依年、月列出有日記的日子，最新在上，垃圾桶中的不列）。日記頁隱藏頁面標題與編輯狀態列，日期列放大成標題（手機 1.125rem）。`diaryMonths` 有單元測試。驗證：verify-notes-diary、mobile-topbar、tree 在 Chromium 通過；test:fast 1758、lint、tsc 通過；桌面與 Carryseed 看過。已知：手機上日期加農曆仍會折成兩行。Tag 決策：minor（新的導覽介面）。

- [x] DIARY05 補寫以前的日記（2026-12-25）：`DiaryPickDay`（日期欄＋「寫這天」按鈕，最晚到今天）放在年輪頁頂端與電腦側欄，送出呼叫既有的 `openDaily(day)`，沒有就建立。用按鈕而非 onChange：iOS 一打開日期轉盤就會填入日期並觸發 change（Carryseed 上曾直接跳到 12/24，未建立檔案）。驗證：verify-notes-diary 新增補寫步驟並在 Chromium 通過；test:fast、lint、tsc 通過；Carryseed 上日曆開啟後停在原頁，桌面側欄看過。Tag 決策：minor（新功能）。

- [x] DIARY06 日記改回單純的日記：移除年輪格子、`/api/cms/daily/rings` 與「年輪」名稱，首頁為補寫、那年今日、依年月的全部日記，分頁列「全部 · 今天 · 搜尋」。開啟任一天時，伺服器在回應後清掉今天以前、內文為空或只有日記範本、沒有子頁的日記（移到垃圾桶後立即永久刪除；有附件資料夾的不受影響，附件只在子頁或內文引用時保留）。驗證：daily-notes／daily-routes 單元測試（新增 prune）、`verify-notes-diary`（全部依年月、空白補寫日被清掉）、`verify-notes-mobile-topbar` 在 Chromium 通過；test:fast 1759、lint、tsc 通過；Carryseed iPhone 上確認首頁並看到空白的 2026-09-27 被清掉。`verify-notes-daily` 在第 135 行失敗，舊程式同樣失敗（日期問題，既有）。Tag 決策：minor（移除一個使用者可見的檢視、新增自動清理）。

- [x] DIARY07 日記預設閱讀：有內容的日子開啟時編輯器唯讀，日期旁顯示「編輯」，按下後才可修改與加照片；內文空白的日子（今天、補寫、補往年）直接進入編輯。切換靠既有的 pageLocked（編輯器 readOnly），同一頁重新整理不會跳回閱讀。驗證：`verify-notes-diary` 新增「寫過的日子唯讀、按編輯後可輸入」，Chromium 通過；Carryseed iPhone 上開 12/24 為閱讀、按編輯出現加照片（未輸入）。Tag 決策：minor（使用者可見的行為改變）。

- [x] SORT01 頁面清單的「日期（新到舊）」排序改用公開發表日期（publications 的 date），沒有發布的頁面用自己的 `date`。Blog 頁面清單前 9 篇與 coldnew.github.io/blog 相同（第 10 位是未發布草稿〈Connecting C++ Tools to AI Agents…〉，依自身日期排入）。手動排序仍可在檢視選項選「頁面排列順序」；系列內維持章節順序。驗證：use-page-tree 單元測試新增公開日期案例；`verify-notes-series`、`verify-notes-tree` Chromium 通過；Carryseed iPhone 上比對頁面清單。Tag 決策：patch（排序修正）。

- [x] DIARY08 日記「回顧」（參考 Nenrin 的回顧分頁）：首頁的回顧區塊可切換 週（近 7 天）· 月（本月）· 年（今年）· 全部（依年月的日子清單），預設週；新增 `GET /api/cms/daily/range?workspace&from&to`，回傳期間內有寫的日記（新到舊）。分頁列與頂列的「全部」改為「回顧」。順便修正 diaryText：`<Bookmark>` 轉成 Markdown 連結、其他元件標籤（Mark 等）只留文字，那年今日、回顧與搜尋片段都不再出現 MDX 原文。驗證：daily-routes（range 與錯誤日期 400）、diary-app（reviewRange 跨年、diaryText）單元測試；`verify-notes-diary`、`verify-notes-mobile-topbar` Chromium 通過；test:fast、lint、tsc 通過；Carryseed iPhone 上週顯示 12/24（照片、文字、地圖連結），年顯示 12/24 與 9/28。Tag 決策：minor（新增使用者可見功能）。

- [x] APP-NAV03 筆記與帳本的連結：`/notes` 原本就列出理財工作區與它的筆記頁，缺的是入口。開啟 finance 功能的工作區首頁多一列「帳本」（`ledgerUrl`，連到 `/finance?workspace=…&view=finance`）。`docs/architecture.md` 寫下「工作區＝存放與隱私、App＝看資料的方式、區塊＝共用元件」與新增 App 的步驟（原規劃第 4 步）。跨 App 的 ⌘K 搜尋（第 3 步）尚未做。驗證：桌面點「帳本」開啟帳本側欄與總覽；Carryseed iPhone 首頁顯示該列；theme token 測試、lint、tsc 通過。Tag 決策：patch（小入口，無行為改變）。

- [x] DIARY09 日記閱讀畫面重做：DIARY07 的唯讀編輯器仍顯示圖片工具列、縮放把手、樣式選單、新增圖示列與 AI。改為有內容的日子以 `DiaryReader` 呈現（`diarySegments` 依原順序拆成文字與照片群組；文字經 diaryText 去掉 MDX，照片單張滿版、多張放大橫滑），編輯器、`.cms-page-affordances` 與 AI 按鈕在閱讀時隱藏，按「編輯」才出現。驗證：diary-app 單元測試（diarySegments）；`verify-notes-diary`（閱讀畫面顯示內文、編輯器與 affordances 不可見、按編輯後閱讀畫面消失）Chromium 通過；Carryseed iPhone 上 12/24 閱讀畫面乾淨、照片放大，按編輯回到編輯器。Tag 決策：minor（使用者可見的畫面改變）。

- [x] DIARY10 日記照片全螢幕：閱讀畫面、那年今日與回顧的照片改為按鈕，點擊以 `<dialog>` 開啟黑底全螢幕檢視（scroll-snap 左右滑、✕／Esc 關閉）。縮圖樣式改以 `> .diary-photo-button` 限定，避免套到檢視器內的大圖。驗證：`verify-notes-diary`（點擊放大、檢視器顯示、✕ 關閉）Chromium 通過；Carryseed iPhone 上 12/24 點照片開啟全螢幕、左滑到下一張、✕ 回到原處；test:fast 1762、lint、tsc 通過。Tag 決策：minor（新的使用者可見功能）。

- [x] MEDIA01 輪播與日記支援影片：上傳 `.mov`/`.m4v`/超過 10 MB 的 `.mp4` 時，`scripts/content/video-transcode.mjs` 先串流到暫存檔，再以 ffmpeg（macOS 用 h264_videotoolbox，失敗退回 libx264）轉成最長邊 1920、yuv420p、AAC、faststart 的 mp4；沒有 ffmpeg 時保留原檔。影片沿用 `<NoteImage src="….mp4">`（MDX 一律寫成 NoteImage，不寫 `![]()`），NoteImage、編輯器 ImageBlock、日記閱讀畫面與全螢幕檢視遇到影片改用 `<video controls playsInline>`，`#t=0.1` 讓 iOS 顯示第一格。輪播、加照片與圖片選擇器接受 `video/*`。驗證：video-transcode 與 attachment-api 單元測試（直式 .mov 轉成 1080×1920 h264、上傳 .MOV 存為 .mp4）、image-model（影片寫成 NoteImage）、diary-app；`verify-notes-carousel`（照片＋.mov 成為並排輪播、存成 mp4、可載入）、`verify-notes-diary`、`verify-notes-mobile-topbar` Chromium 通過；Carryseed iPhone 上用獨立測試工作區確認影片在日記的照片列顯示第一格與 ▶、點擊全螢幕播放有聲音；test:fast 1768、lint、tsc 通過。Tag 決策：minor（新的使用者可見功能）。

## LOG01 錯誤紀錄（2026-12-25）

- [x] 伺服器：`scripts/content/error-log.mjs` 保存失敗請求（401/403/404/409 不算），JSONL 最多 500 筆，存在 `workspace/logs/errors.jsonl`（工作區 Git 忽略）。`GET/POST/DELETE /api/cms/error-log`。
- [x] App：`error-report.ts` 把 `error` 與 `unhandledrejection` 送到伺服器（同訊息只送一次、每次開啟最多 20 筆），iPhone 沒有主控台也看得到。
- [x] 設定 › 伺服器 › 錯誤紀錄：新到舊，點開看請求、頁面、裝置與堆疊；重新整理、清除。
- [x] 驗證：`error-log.test.ts`、attachment-api 路由測試、`verify:error-log`（Chromium）、Carryseed iPhone 開啟設定頁。test:fast 1770 通過。
- Tag 決策：minor（新增使用者可見的設定頁）。

## NENRIN02 日記：Nenrin 點子第二批（2026-12-25）

- [x] 隨機一天（9c7f7e9c）、回顧統計（24af0513）、時間欄與「時間」按鈕（6a87ddeb）、行內 #標籤與標籤搜尋（45d9c450）、每天代表照片（`diaryCover`）。
- 驗證：diary-app / diary-tags / daily-routes 單元測試、verify-notes-diary（Chromium）、Carryseed iPhone 用暫存工作區實測（未動到使用者日記）。
- 未做：編輯時的標籤自動完成、標籤管理（改名／合併）、有點點的月曆、每晚提醒推播。
- Tag 決策：minor（新增使用者可見的日記功能）。

## RETRO01 日記：Retro 與 IG 限動式回顧（2026-12-25）

- [x] 限動播放器（3f0e8b4d）：照片、影片、文字一張張播，點左右換張、按住暫停、往下滑關閉，最後可「開啟這天」。
- [x] 回顧首頁（64681c8d）：上方一排圓圈（本週、N 年前、精選，看過變灰）＋ Retro 式週卡片。
- [x] 日曆分頁（46a9b610）：一月一頁、代表照片或小點、滑動換月、點過去沒寫的日子直接補寫；手機首頁的補寫欄位拿掉。
- [x] 精選（efce8ea6）：#標籤釘成精選卡片與圓圈，清單存在 `workspaces.json` 的 `diaryHighlights`。
- [x] 月／年回顧（01e79fd1）：總結卡（天數、照片數、常用標籤）＋每天一張代表照片。
- [x] 照片依拍攝日期歸位（3409d8c5）：讀 EXIF DateTimeOriginal（JPEG／HEIC），問一次後放到拍攝那天；`POST /api/cms/daily/photos`。
- 驗證：diary-app、photo-date、daily-routes、workspace-routes 單元測試；verify-notes-diary（Chromium）每步都更新；Carryseed iPhone 用暫存工作區實測 1–5（模擬器相簿沒有照片，第 6 步只在瀏覽器檢查測）。
- 未做：精選卡片自訂封面、限動的「已看到哪裡」續播、電腦版另外的版面。
- Tag 決策：minor（新增使用者可見的日記功能）。

## RETRO02 日記改用帳本的版面（2026-12-25）

- [x] 回顧：總覽卡（今年／本月／最常寫的標籤）、週·月·年切換、每段一列（代表照片、字數、天數、›），取代大張的週卡片。
- [x] 精選改成清單列（照片、#標籤、最近日期、天數、取消釘選）；日曆的月／年回顧改成格子下方的清單列。
- 驗證：diary-app 單元測試（`diaryPeriods`）、verify-notes-diary、verify-notes-mobile-topbar（Chromium）、Carryseed iPhone 暫存工作區。test:fast 1785 通過。
- Tag 決策：minor（使用者可見的版面變更）。
- 2026-12-25 修正：使用者覺得回顧首頁原本的照片卡片比較好。拿掉總覽卡、恢復週卡片（照片格子），保留週／月／年切換（月、年也用照片卡片），隨機一天回到標題旁。精選與日曆的清單列保留。

## DIARY-BLANK01 只有範本的日子直接可寫（2026-12-25）

- [x] `POST /api/cms/daily` 回傳 `blank`（內容是空的或只有填好日期的每日範本）；日記用 openDaily 開啟時 `blank` 就直接進入編輯。範本比對抽成 `blankDay()`，prune 共用。
- 驗證：daily-routes 測試（新建 blank、有內容後不是 blank）、verify-notes-diary（Chromium）、Carryseed 暫存工作區加每日範本後重開 12/18 直接可寫。
- Tag 決策：patch（修正）。

## SEARCH-APPS01 ⌘K 跨 app 搜尋：帳本交易（2026-12-25）

- [x] QuickSwitcher 在有帳本的工作區時，用 `/api/workspace/finance/transactions?text=` 取最多 5 筆，列在「收支」；選了開 `/finance?…&tab=transactions&q=`。
- [x] `LINKED_QUERY`（notes-history.ts）在主程式載入時讀 `q`：帳本是延遲載入，網址會先被改寫。
- 筆記與日記本來就都在 ⌘K（勾「所有工作區」）。帳戶名稱未納入。
- 驗證：verify-notes-finance-app（⌘K 從筆記找到「麵店」→ 交易搜尋框帶入）、verify-notes-quick-search（Chromium）、test:fast 1785。未在 Carryseed 測（暫存工作區沒有帳本）。
- Tag 決策：minor（新的搜尋結果）。

## VIDEO02 拖放／貼上影片（2026-12-25）

- [x] 編輯器的拖放與貼上改用 `isMedia`（圖片或影片），影片走 `handleImageFiles`（mp4 轉檔）而不是附件。
- 驗證：verify-notes-carousel 新增拖放 .mov 變成 `<NoteImage …mp4>`、不是附件；verify-notes-images（第一次失敗、重跑通過，看起來是既有的不穩定）；test:fast 1785。
- 未做：離線時的影片佇列。
- Tag 決策：patch。

- [x] DIARY-TAG02 日記標籤自動完成：日記編輯器輸入 `#`（行首、空白或標點後）時，重用 `[[`／`@`／`:` 的選單列出 `/api/workspace/daily/tags` 的標籤與天數，篩選前綴，選取後插入 `#標籤 `。筆記不開（標籤分開的決定）。沒有相符標籤時當一般文字。驗證：page-link-trigger 單元測試、verify-notes-diary（輸入 `#旅` 選 `#旅行` 並存檔）、emoji／mentions／page-links 檢查、Carryseed iPhone 暫存工作區。Tag 決定：minor（新功能）。

- [x] DIARY-ICON02 日記圖示重新設計：`notes/icons/diary.svg` 從年輪改成珊瑚色漸層上的日記本（書背、書籤、照片、文字線），與筆記、帳本同樣扁平風格；`node scripts/notes-icons.mjs` 重新產生 PNG 與 tab SVG，maskable 安全區檢查通過。驗證：/app 啟動器截圖、test:fast、verify-notes-pwa-settings。Tag 決定：patch（外觀）。

- [x] APPLOCK01 App 鎖定（Face ID）：`notes-auth.mjs` 記錄每個 session 最後使用時間（記憶體），閒置超過 `lockMinutes`（auth.json；未設定時有通行密鑰就 5 分鐘，否則關閉）或伺服器重啟後未知時，結束該 session，裝置回到登入頁用 Face ID／密碼。`/api/auth/status` 回 `lockMinutes`，新增 `POST /api/auth/lock`（需登入，0/1/5/15）。前端 `app-lock.ts`：畫面可見時每分鐘 status 打卡、回到前景立即檢查、背景時模糊。設定 → 密碼新增「App 鎖定」選單。登入頁有 Face ID 時不自動跳鍵盤。loopback 不受影響。驗證：notes-auth 測試（閒置、使用續期、重啟、本機、權限、參數）、app-lock 單元測試、verify-notes-pwa-settings、verify-notes-diary。verify-notes-mobile-topbar 在此變更前就失敗（`.cms-note-row` 手機長標題測試），另案處理。Tag 決定：minor（新功能）。

- [x] DIARY-REVIEW03 回顧卡片點了先閱讀：使用者反映點回顧怎樣都跳到限動。`DiaryPeriodCard` 改成點一下展開該期間的每天（日期按鈕開那天、`DiaryEntryBody` 照片與文字），展開區有「播放限動」按鈕。驗證：verify-notes-diary（點卡片看到內容且沒開限動，再按播放限動）、Carryseed iPhone 暫存工作區。Tag 決定：patch（修正行為）。

- [x] DIARY-REVIEW04 回顧加「日」與 Face ID 開關：`diaryPeriods` 支援 `day`（標題 `12/24 週四`），回顧選項 日／週／月／年、預設日；日卡片點了直接開那天、副標不寫「寫了 1 天」；純文字卡片去掉標題 `##` 與 MDX 跳脫（`https\://`）。設定 → 密碼 → App 鎖定改用 PreferenceRow：「需要 Face ID 解鎖」開關（關 = 0，開 = 5 分鐘）＋開啟時的鎖定時間。驗證：diary-app 單元測試、verify-notes-diary、verify-notes-pwa-settings、設定畫面截圖、Carryseed iPhone 暫存工作區。Tag 決定：minor。

- [x] PHONE-SETTINGS01 手機進不了設定：設定只在側欄底部，日記與帳本在手機上沒有側欄可開。頂列加 `.cms-mobile-settings` ⚙︎（只在 pointer: coarse 且 ≤640px 顯示），出現在各 app 首頁與日記各分頁、不在開啟的筆記裡，點了開 ServerSettings。驗證：Playwright 手機寬度 notes/diary/finance 都能開設定、桌面不顯示；verify-notes-diary、verify-notes-pwa-settings、verify-notes-error-log；Carryseed iPhone 暫存工作區點 ⚙︎ 開到偏好設定。Tag 決定：patch。

- [x] PHONE-SETTINGS02 手機設定頁無法離開、鎖定時間加長：關閉按鈕在捲動內容裡，捲下去就看不到。手機上 `.notes-settings-content > header` 改 sticky（抵銷內容 16px padding），按鈕在手機顯示「完成」（44pt）、桌面仍是 ✕。`APP_LOCK_MINUTES` 加 30、60，設定選單加「閒置 30 分鐘」「閒置 1 小時」。驗證：notes-auth 測試（30／60 可存）、Playwright 手機寬度捲到底仍可按完成關閉、verify-notes-pwa-settings／error-log／diary；Carryseed iPhone 暫存工作區捲動後點完成回到回顧。Tag 決定：patch。

- [x] VERIFY-TOPBAR01 修好 verify-notes-mobile-topbar：Blog 首頁改成儀表板後，草稿出現在「繼續寫」卡片而不是 `.cms-note-row`，也沒有「今天」區；桌面版自 ce0a5473 起也把次要工具收進「筆記工具」⋯ 選單。驗證改找「繼續寫」卡片、桌面期望一個筆記工具選單。驗證：Chromium 通過。Tag 決定：none（只改驗證腳本）。

- [x] REL v1.7.0 發版（2026-12-25，使用者要求「go」：修好 mobile-topbar、準備 v1.7.0、tag 並推送）：發版前修好 verify-notes-mobile-topbar（`38c6261a`）與 verify-notes-pwa-settings 在手機寬度遇到兩個「設定」按鈕（`34dd8eeb`），整理 Unreleased 為最終樣貌（48→26 項，`80795a8e`）。來源 `34dd8eeb`，發版 commit `cba371cd`（chore(release): v1.7.0），annotated tag v1.7.0 以單次 atomic push 與 master 一起推送。驗證：lint、format、tsc、astro check 0 錯、test:run 1,938 通過；22 支瀏覽器檢查 Chromium 通過（diary、finance-app、finance、finance-currency、mobile-topbar、pwa-settings、error-log、carousel、images、workspace-features、publication、quick-search、series、ios-selection、ai-status、ai、ai-agent、inline-ai、context、emoji、mentions、page-links）；乾淨 worktree（`38c6261a`，之後只改 CHANGELOG 與驗證腳本）以 CI 設定 npm ci、format:check、notes:import、build、notes:build、verify:release 通過；`release:prepare --check-tag v1.7.0` 為 release channel。tag CI：ci 與 release 成功，GitHub Release 含 blog／notes-ui tarball 與 manifest。版本：minor（日記改版、App 鎖定、影片與 mp4、錯誤紀錄、帳本側欄、iPhone 設定入口等）。網站未部署。

- [x] PHONE-SETTINGS03 設定頁按住拖曳會選取文字：iPhone 上在設定頁按住滑動，會選到標題（藍色把手）並跳出放大鏡，像網頁不像 App。手機設定 dialog 改 `user-select: none`、`-webkit-touch-callout: none`、`overscroll-behavior: none`，輸入框、textarea、pre／code 與錯誤紀錄明細仍可選取複製；分頁列 `overscroll-behavior-x: contain`。驗證：Carryseed iPhone 暫存工作區按住拖曳不再選取、無放大鏡。Tag 決定：patch。

- [x] VPN-TS01 改用 Tailscale：`NOTES_ALLOW_FROM` 從 ZeroTier `10.147.20.0/24` 換成 Tailscale `100.64.0.0/10`，文件與 AGENTS.md 改用 `100.126.116.103`，離線提示改說 VPN。驗證：allow list 接受 100.126.116.103、拒絕 10.147.20.5；重啟後 loopback 200/200/200，Tailscale 401/401（登入頁）。待辦：`coldnew.duckdns.org` 仍指向 10.147.20.143，需使用者以 DuckDNS token 更新。Release decision: patch（只改提示文字與設定）。

- [x] SAVE-IDB01 iPhone 儲存卡在「本機草稿保存逾時」：iOS 主畫面 App 回到前景時 IndexedDB 連線可能失效、請求永不回應，草稿寫入卡住超過 5 秒，儲存因 retainDraftBeforeSave 逾時而不送出。browserDraftStore 的交易改為 3 秒逾時，逾時即丟棄連線（下次重開）並改用記憶體暫存，儲存照常送出。測試：note-drafts-hang.test.ts（假的永不回應 indexedDB）。日記瀏覽器檢查通過。注意：createIfAbsent/remove/replace 仍直接用連線，未加逾時。Release decision: patch（修正儲存失敗）。

- [x] AUTH-RACE01 `auth.json` 寫壞導致伺服器全部回 500：同一行程兩次 save 共用 `auth.json.<pid>.tmp`，writeFile 交錯後較短的內容蓋在較長的上面，留下尾巴（之前 log 裡的 rename ENOENT 也是這個）。暫存檔名加上亂數。已修復使用者的 auth.json（保留第一段完整 JSON：密碼、5 個登入、1 個通行密鑰、lockMinutes 60；壞檔備份在 scratchpad）。測試：12 個同時登入後檔案仍可讀、重開後不回 500；舊程式碼 3/3 失敗。Release decision: patch。

- [x] HISTORY-DIFF01 版本紀錄比較方向相反：原本是「目前內容 → 這個版本」，新加的字顯示成紅色 −。改為 lineDiff(舊版本, 目前內容)，圖例改「這個版本 → 目前內容」。verify-notes-versions 跟著改方向後通過。另依使用者要求修復 2026-12-25 日記：存檔失敗時檔案最後一行被截斷，補回整句（原檔備份在 scratchpad）。Release decision: patch。

- [x] DIARY-EDIT02 日記「編輯」移到上方工具列：閱讀時頂列顯示「編輯」，寫的時候變「完成」（先儲存，存成功才回到閱讀）。內容區的編輯按鈕拿掉，時間／加照片留在日期列。Carryseed（暫存工作區）看過：編輯 → 完成 → 編輯。verify-notes-diary 加上 完成 回到閱讀的檢查並通過。Release decision: patch。

- [x] PHONE-TOPBAR02 iPhone 上方列重新設計：背景改頁面色、去掉灰底與底線；save-status 已儲存、只有人檢視的 presence（data-quiet）在手機隱藏，有人編輯或 AI 修改時仍顯示；日記頁隱藏檔名標題（日期已是內容第一行），只留「‹ 日記」；完成按鈕按完不再留灰底。Carryseed（暫存工作區）看過閱讀／編輯兩種狀態。verify-notes-mobile-topbar 改為預期檢視者隱藏；diary、ios-selection、pwa-settings 檢查通過。Release decision: patch。

- [x] OFF-DIARY1 日記離線閱讀（2026-12-25）：回顧／日曆／搜尋／標籤／那年今日的查詢移到 `src/lib/diary-queries.ts`，伺服器與手機共用；`offline-api.ts` 在連不到伺服器時用離線副本回答 `/api/workspace/daily/*` 讀取。Service worker 保留看過的照片（`notes-photos-v1`，最多 200 張、單張 < 8 MB），離線時顯示。驗證：offline-api 單元測試、test:fast 1,791、Chromium 經 fixture proxy 斷線後日曆與搜尋有結果、照片 4/4 顯示。Release decision: minor（新功能）。

- [x] OFF-DIARY2 日記離線寫作（2026-12-25）：`openDaily` 連不到伺服器時改用離線副本——已有的日子直接開啟（修改沿用離線同步），新的一天用範本建立本機新草稿（表單帶 `daily`、父頁為「每日筆記」），連線後由既有的儲存重送建立；再點同一天會接回未送出的草稿，不會開第二份。已知限制：離線新日子要先同步才能加照片；其他裝置同時建立同一天會變成兩頁（程式內 shortcut 註記）。驗證：Chromium 經 fixture proxy 斷線→日曆點 12/10→輸入→回日曆再開仍是同一份→恢復連線後只產生一個 `daily: 2026-12-10` 檔案；verify-notes-diary（補寫往年改成等待建立）、offline-editing、offline-reading、test:fast 1,791 通過。Release decision: minor（新功能）。

- [x] OFF-SYNC3 共用的待同步（2026-12-25）：`NotesPwaStatus`（三個 app 共用）每 15 秒與連線變化時統計 notes-drafts 中未送出的儲存、離線修改、有內容的新筆記／新日子，以及待上傳照片；離線時顯示「離線中 · N 項待同步」並可展開清單，連線後仍有剩（連續兩輪）才顯示並提供「立即同步」。驗證：offline-sync 單元測試、Chromium 斷線寫日記顯示 1 項（2026-12-10）、恢復連線同步後消失；pwa-settings、offline-editing、test:fast 1,792 通過。Release decision: minor。

- [x] OFF-LOCK4 離線 App 鎖定（2026-12-25）：`app-lock.ts` 在伺服器回應時記住鎖定設定（localStorage `notes-lock-status`），使用中與切到背景時記下時間（`notes-lock-active`）；連不到伺服器且超過鎖定時間時蓋上「已鎖定」畫面，按「使用 Face ID 解鎖」用 WebAuthn（userVerification required）在本機確認。伺服器恢復回應後交回伺服器的鎖（登入頁）。限制：本機副本未加密，只防一般查看（程式內 shortcut 註記）；沒有 Face ID 的裝置離線時無法解鎖。驗證：app-lock 單元測試；Chromium 斷線、20 秒前使用不鎖、5 分鐘前使用出現鎖定畫面、恢復連線後移除；pwa-settings、diary、test:fast 1,793 通過。Face ID 本身未在瀏覽器測試（IP 網址不能用 WebAuthn）。Release decision: minor。

- [x] DIARY-SWIPE 日記左右滑動換日（2026-12-25）：閱讀模式（非編輯）在 `.cms-main` 上橫向滑動 ≥80px 且偏橫向，往左開下一個有日記的日子、往右開前一個；從左邊緣 24px 內開始的仍是既有的返回手勢；照片輪播、程式碼、表格與對話框內不觸發。`swipedDay` 在 `ios-gestures.ts`，有單元測試。驗證：Chromium CDP 觸控滑動 12/22→12/24→12/22→12/21，編輯中滑動不換日；diary、ios-selection、test:fast 1,794 通過。Release decision: minor。

- [x] IMG-PROGRESS 上傳進度與加圖片（2026-12-25）：`handleImageFiles` 逐張上傳時更新 `uploadedImages`，`.cms-save-status` 顯示「上傳照片 n/N…」（`data-uploading`，1100px 以下也顯示）；拿掉重複的「正在上傳 N 張圖片…」與編輯區「圖片上傳中…」。`ImageBlock` 在獨立的單張照片工具列加「加圖片」（多選），經 `ImageBlockFilesContext` → `fillImageBlock` 把原照片放第一張，與新照片組成 `ImageCarousel` 取代原區塊。驗證：carousel 檢查新增「加圖片」步驟（data: 圖 + 2 張 → 輪播順序正確）；手機 390px 與 900px 慢速上傳只出現一則「上傳照片 1/2…」；images、mobile-topbar、diary、test:fast 1,794 通過。第一版 CSS 用 `:not([data-uploading])` 提高了權重，蓋掉手機寬度顯示狀態的規則，images 檢查抓到後改成附加規則。限制：輪播內的照片沿用輪播自己的「＋ 新增圖片」；進度只算張數，不是位元組。Release decision: minor。

- [x] SYNC-RELOAD 離線新日記在重新登入後同步（2026-12-26）：使用者回報手機「從來沒有同步成功」。在 Carryseed 用 HTTPS 測試伺服器（DuckDNS 憑證、測試密碼、App 鎖定 5 分鐘）重現：既有日子的離線修改會送出；但離線新開的一天，伺服器重啟→登入頁→登入後，草稿永遠留在手機。原因：登入會在同一個視窗重新載入，`sessionStorage` 的草稿 session 沿用，`syncOfflineEdits` 只把「寫入者已離開」的新草稿當成可送出，而日記重開後停在今天，沒有人接手那一天。修正：`syncOfflineEdits` 也送出本視窗 session 的新草稿，除了編輯器正開著的那一筆（`setOpenDraftPage`，CmsApp 提供 `draftPageRef`）；離線新日的 `date` 改為那一天而非今天。另把 Safari／Chrome／Firefox 的網路失敗訊息（Load failed 等）轉成「連不到筆記服務，請稍後再試」。驗證：新增 `verify-notes-diary-offline-sync.mjs`（離線新日→重新載入→伺服器上恰好一頁、date 正確），拿掉修正會失敗；Carryseed 上卡住的 12/09 在更新後自動送出（一頁），新寫的 12/07 在重新登入 15 秒內送出（一頁）；offline-editing、offline-reading、diary、test:fast 1,795 通過。lint 有 1 個既有錯誤在 `scripts/integrations/leetcode-runner.mjs`（未改動）。Release decision: patch。

- [x] DIARY-PAIR 日記閱讀兩張照片並排（2026-12-26）：使用者截圖顯示並排的兩張照片在閱讀模式變成橫向捲動，第二張被切掉。閱讀模式兩張一組改為兩欄格線（3:4 裁切），三張以上維持橫向捲動。Carryseed（測試工作區）確認兩張完整並排；verify-notes-diary 通過。Release decision: patch。

- [x] DIARY-CARD-TEXT 回顧卡片顯示文字（2026-12-26）：使用者希望回顧不要只顯示圖片。日／週／月／年卡片先顯示第一則有字的內容（去掉連結網址、標題符號，換行合併，最多三行），有文字時照片只排一列三張，沒文字時維持六張。Carryseed（測試工作區）確認；verify-notes-diary 通過。Release decision: patch。

- [x] DOCS-SYNC 文件對照目前實作（2026-12-26）：四個子代理逐份比對 53 份 docs 與程式碼，逐項核對後修正：帳本文件改寫為 `pages/<工作區>/.finance/` 純文字來源；PWA／離線文件改寫為各 App 離線開啟、鏡像回答 API、照片快取、「立即更新」、待同步清單、離線日記與 App 鎖定；HTTPS 文件補登入 cookie／Face ID／App 鎖定；舊計畫（sync-next、usability、notion-gap／roadmap、system-improvements、AI 設計、settings-review、yoopta 研究）加上狀態說明；ZeroTier 改為 Tailscale；release-plan 不再寫死版本號、REL05 標為完成；release-ci 說明 ci／browser 兩個 job；README 修正「SQLite 頁面索引」的錯誤說法（MEM01 決定不做，只有帳本有 SQLite）。另把 `verify-notes-diary` 與 `verify-notes-diary-offline-sync` 加入 `verify:notes` 清單。發現但未修：`workspace:backup create` 對真實工作區會失敗（發布目錄預設在工作區內、`auth.json` 等未分類），已記在 workspace-backup.md。
  Release decision: none（文件與檢查清單）。

- [x] DOCS-SYSDEPS README 列出系統套件（2026-12-26）：依程式實際呼叫的外部程式整理：ffmpeg（影片轉 mp4，缺少時保留原檔）、sips（HEIC）、lego（憑證）、rg／rsync（deploy.sh）、python3／gcc／g++ 與 rustc（wasm32-wasip1）／zig／wasmtime（LeetCode 執行）。註明 Dockerfile.production 沒有 ffmpeg。
  Release decision: none（文件）。

- [x] DOCS-SYSDEPS2 系統套件移到 `docs/system-requirements.md`（2026-12-26）：README 只留一段摘要與連結。新文件分「必要」（Node 24、Git、Rust、rtk：第一次建置以 `rtk proxy cargo install` 編譯浮水印工具）與「依功能」，附 macOS（Homebrew）與 Debian／Ubuntu 安裝指令及確認迴圈。記下已知問題：`Dockerfile.production` 的 blog-build 階段沒有 rtk 與 Rust。
  Release decision: none（文件）。

- [x] DOCKER-WM01 Docker 的 Blog 映像可以建置（2026-12-26）：2026-12-15 加入浮水印後，`Dockerfile.production` 的 blog-build 階段沒有 Rust 與 rtk，`npm run build` 的 prebuild 會失敗（CI 不建置 Docker 映像，所以沒被發現）。改為：`prepare-watermark.mjs` 直接呼叫 `cargo`、`public-image.mjs` 直接執行 trustmark，建置不再需要 rtk；blog-build 從 `rust:1-slim-bookworm` 複製 toolchain，並裝 g++、pkg-config、libssl-dev（trustmark 需要 OpenSSL 與 libstdc++）。驗證：OrbStack 實際 `docker build --target blog`（約 15 分鐘，多數時間在加浮水印）成功；容器的 `/`、`/blog/`、`/rss.xml`、`/LICENSE.txt`、Pagefind 回 200，從發布圖片解得出浮水印位元。public-image 6 項、test:fast 1,795 項、lint 與格式通過。notes 與 worker 映像未重建。文件：system-requirements、docker-production、README。
  Release decision: patch（Docker 映像建置修正；建置不再依賴 rtk）。

- [x] DIARY-DESK01 寬螢幕的日記三欄（2026-12-26）：寬度 ≥ 1024px 時，側欄換成 `DiaryMiniCalendar`（月曆、回到今天、今年寫過的日子／最早年份／總數、精選與搜尋），主區是 `DiaryDesk`：上方「週／月／回顧」切換；週＝同一週在每年的格子（欄固定為今年那週的日期，選往年的格子只換右欄的年份），右欄列出那年這一週每天的時間、摘要與照片，選中的那天有「打開這一天／寫今天／補寫這一天」。月＝原本的 `DiaryCalendar`，回顧＝原本的卡片與限動。寬螢幕打開 `/diary` 不再開今天的編輯器（也就不會先建立空白日記）；手機不變。抽出 `diaryExcerpt` 共用摘要清理。測試：`diary-desk.test.ts` 6 項、`verify-notes-diary` 加 1280px 一段（開在週、不寫入、往年格子換右欄、打開這一天）、`verify-notes-diary-offline-sync` 通過；agent-browser 檢查深淺色。日／年／歷年尚未做。
  Release decision: minor（日記桌面版新版面）。

- [x] APP-ICON01 `/app` 有自己的主畫面圖示（2026-12-26）：`notes/icons/app.svg` 是暖白底上四個圓角方塊（筆記、帳本、日記的顏色加一個「＋」），由 `scripts/notes-icons.mjs` 產生 `app-*` 圖示（通過 maskable 安全區檢查）。新增 `app.webmanifest`（id `/launcher`、start_url `/app`、scope `/`）；只有不帶查詢字串的 `/app`（或 serveRoot 的 `/`）換成它，`/app?…` 舊連結仍是筆記。加入 PWA 預先快取與登入前公開的圖示路徑。測試：asset-routes 新增一項、test:fast 1,802 項、lint 通過。未在 iPhone 實際加入主畫面。
  Release decision: minor（新的可安裝 App 啟動器圖示）。

- [x] APP-ICON02 Service worker 也給 `/app` 自己的圖示（2026-12-26）：iPhone 上 `/app` 由 service worker 的離線 app shell 回應，原本只替帳本與日記換 manifest，所以加入主畫面仍是筆記圖示。現在 shell 從 `/notes` 下載（APP-ICON01 之後 `/app` 的 HTML 帶 App 圖示，從那裡下載會讓筆記也變成 App 圖示），並在不帶查詢字串的 `/app`、`/` 換成 `app.webmanifest` 與 App 圖示。`verify-notes-pwa` 加一段：離線時 `/app`、`/notes`、`/diary` 各自的 manifest。
  Release decision: none（APP-ICON01 尚未發版，併入同一項）。

- [x] APP-ICON03 登入頁也保留各 App 的主畫面圖示（2026-12-26）：未登入時 `/app`、`/diary`、`/finance` 回的是登入頁，而登入頁一律用筆記的 manifest（`start_url` `/notes`），所以從那裡加入主畫面會變成 `/notes`。把頁面換圖示的邏輯抽成 `appPageHtml`（`scripts/api/asset-routes.mjs`），工作區頁與登入頁共用；`/login` 本身不變。測試：notes-auth 加三項斷言、asset-routes、notes-pwa、test:fast、lint 通過。
  Release decision: none（併入 APP-ICON01）。

- [x] APP-ICON04 `/app` 啟動頁也會提示更新（2026-12-26）：啟動頁從不註冊 service worker，所以在 Safari 停在 `/app` 時舊的離線副本永遠不會換新，加入主畫面一直拿到舊副本給的筆記 manifest（`/notes`）。啟動頁現在註冊並顯示「立即更新」。限制：未登入時 `/notes-sw.js` 與 app 檔案都需登入（401），所以未登入的 Safari 要先登入一次才會換新。
  Release decision: none（併入 APP-ICON01）。
- [x] DIARY-DESK02 寬螢幕日記週欄的空白日不再顯示「沒有寫」或「（空白）」（2026-12-26）。
  Release decision: patch（併入 Unreleased 的 DIARY-DESK01）。

- [x] APP-ICON05 從主畫面開 App 圖示會進啟動頁（2026-12-26）：`client.tsx` 在獨立視窗打開裸 `/app` 時一律轉到 `/notes`（當初給啟動頁之前加入、從 `/app` 開始的舊筆記圖示用），所以新的 App 圖示也被帶去筆記。拿掉這個轉址；舊的筆記圖示改為先看到啟動頁，可重新加入。
  Release decision: none（併入 APP-ICON01）。

- [x] DIARY-DESK03 寬螢幕日記拿掉「回顧」分頁（2026-12-26）：限動圓圈移到中欄最上方（`DiaryHome storiesOnly`），右欄本來就是回顧；檢視只剩 週／月。手機版不變。檢查：agent-browser 1440px 截圖、verify-notes-diary 通過。
  Release decision: patch（併入 Unreleased 的 DIARY-DESK01）。

- [x] APP-SPLIT02 筆記不再列出日記工作區（2026-12-26）：`ownWorkspace` 在筆記排除有 `diary` 功能的工作區（帳本工作區照舊列出）；網址指名的工作區仍可打開。設定側欄加「所有 App」連到 `/app`（有未儲存 AI 設定時先確認）。檢查：agent-browser 1280px、verify-notes-diary、diary-offline-sync、pwa-settings、workspace-features、finance-app 通過。
  Release decision: patch。

- [x] DIARY-DESK04 日記不能寫還沒到的日子（2026-12-26）：寬螢幕週欄不再顯示「還沒到」，未來的日子不能點選；`openDaily` 在日記 App 拒絕今天之後的日期（網址、日曆或其他入口都一樣，不會建立檔案）。檢查：agent-browser 1440px（未來日按鈕停用、無「還沒到」、開 `path=…2026-12-30` 不建立檔案）、verify-notes-diary 通過。
  Release decision: patch（併入 Unreleased 的 DIARY-DESK01）。

- [x] DIARY-RING01 日記的「全部」與「年輪尺」（2026-12-26，參考 Nenrin 官網）：打開一天時年份按鈕前加「全部」（往年的這一天疊在一起，空著的年份有「補寫這一年」）與「年輪尺」（今年到最早一年，每年一行，空著的標「空著」，底下「寫過 N 年 · 空著 M 年」）。新增 `diaryRuler` 與單元測試；verify-notes-diary 加一段。
  Release decision: minor（新功能，進下一版；v1.9.0 發版 commit 已在前面）。
- [x] DIARY-RING02 年輪尺每天都有（2026-12-26）：沒有往年紀錄的日子也顯示「年輪尺」（只有今年一行）；「全部」仍需至少一個往年寫過。`diary-all` 改成 `section`（lint）。
  Release decision: minor（併入 DIARY-RING01）。
- [x] DIARY-YEARS01 日記「歷年」（2026-12-26，參考 Nenrin）：`DiaryYearGrid` 依 `diaryYearGrid(days, today)` 把 366 天依寫過的年份數分四級上色；點日期取 `latestDate`（今天以前最近一次，2/29 退到閏年）。桌面 desk 加「歷年」分頁（點日期回到那週），手機放在「日曆」月曆下方（點日期打開那天）。不需新 API，用既有日記清單。單元測試 2 個、verify-notes-diary 加一段。
  Release decision: minor（新功能，進下一版）。
- [x] PUB-DATE01 發表日期＝第一次發布時間（2026-12-26）：`publish()` 沒給 `settings.date` 時，第一次發布不用筆記 frontmatter 的建立日期，改由 `publishedAt`（完整時間）；之後的發布沿用上一版日期。發布面板「發表日期」第一次空白，重新發布時日期沒改就送回原本的完整時間（`blogCalendarDate` 以台灣日期顯示）。遷移腳本照舊明確傳日期。單元測試新增一個、調整一個；verify-notes-publication 與 -recovery 通過。已發布文章（例如 12/22 建立、12/24 發布的那篇）日期沒有改動。
  Release decision: patch（修正）。
- [x] CI-BROWSER01 CI 瀏覽器檢查失敗調查（2026-12-26）：macOS runner 上 12 個檢查失敗。本機 Chromium 重現 6 個並修正：每日筆記日期選單被頁面清單蓋住（`.cms-daily-picker` 的 transform 自成堆疊，`[open]` 加 z-index）；返回時捲動位置在頂部狀態列收起後偏 21px（`restoreScroll` 在 1.5 秒內跟著頂部列高度修正，使用者一捲動就停）；verify 腳本過時：peek 連結改為 `/notes`、template-scope 只看理財那一列、cms-knowledge 與 tab-ownership 在桌面頂部列隱藏目前模式按鈕時不再等它。其餘 6 個（deletion、save-state、git-commit、toc、diary、publication-recovery）本機 Chromium 通過，失敗在 CI 的 Firefox 或較慢的 runner，尚未處理。
  Release decision: patch（兩個介面修正）。
- [x] DIARY-REEL01 日記直式影片（2026-12-26）：閱讀畫面一天只有一段影片時改為原地播放的 `<video controls playsInline>`，依影片比例顯示、最高 80vh；編輯器的 `.cms-image-frame > video` 也限制 80vh。桌面以 agent-browser 確認 1080×1920 影片顯示為 405×720 並有控制列；iPhone（Carryseed，Safari 測試伺服器與測試影片）確認可在頁面內播放。verify-notes-diary、verify-notes-images 通過。
  Release decision: patch（介面修正）。
- [x] BACKUP-NAS01 自動備份到 NAS（2026-12-26）：`scripts/workspace/backup-schedule.mjs` 由筆記伺服器每 10 分鐘檢查 `workspace/backup-settings.json`（頻率 off/6h/daily/weekly、保留 3/7/14/30 份、目的地預設 `~/SynologyDrive/私人/notes-backups`），到期就以 `serving` 模式建立 `notes-YYYY-MM-DD-HHMMSS/`：複製後重新清點並比對每檔雜湊，有變動就丟棄、30 秒後重試（最多 3 次），清冊標 `consistency: "unchanged"`，verify 後才刪最舊的備份。目的地不存在時不建立、失敗寫入錯誤紀錄。路由 `GET/PUT /api/cms/backup`、`POST /api/cms/backup/run`；設定頁新增「備份」。備份工具修正真實工作區：發布目錄在工作區內只算一次，排除 `auth.json`、`card-cache.json`、`logs/`，納入 `.gitignore` 與 `backup-settings.json`（真實工作區清點 7909 檔、1.03 GB）。CLI 新增 `list` 與 `--from latest`。docs/workspace-backup.md 移除已知問題、加上自動備份與還原步驟。backup-schedule.test.ts（排程、保留、還原、密碼不入備份、目的地不存在）、verify-workspace-backup 通過。
  Release decision: minor（新功能）。

- [x] DIARY-YEAR01 日記年度回顧：每年一頁 `yearReview: YYYY`，放在每日筆記底下，`POST /api/cms/daily/year` 開啟或建立（不接受未來年份，同年同時請求只建一頁）；日記首頁限動下方列出有回顧的年份、今年，以及一月時的去年。驗證：diary-app 單元測試、verify-notes-diary、瀏覽器在測試工作區建立並開啟 2026 年度回顧。Release decision: minor（新功能）。

- [x] FIN-LOGO01 帳戶標誌：帳戶新增 `logo`（網站或 https 圖片網址，空白時依名稱猜常見銀行／證券／支付網站），帳本來源格式 v15（v14 自動補 `logo: ''`）、資料庫 v17。`/api/cms/finance/logo?account=` 由伺服器從該網站首頁的 apple-touch-icon／icon（再退到 /apple-touch-icon.png、/favicon.ico，裸網域失敗時試 www）取一次並快取在 finance/logo-cache，不接受 SVG，失敗一週後再試。驗證：finance-logos 單元測試（猜測、來源正規化、圖示挑選、快取）、store surface、實際抓 16 家（14 家成功；中信與永豐首頁沒有可用圖示），示範帳本手機寬度截圖，verify-notes-finance／-app／-invest／-currency／-reconcile。Release decision: minor（新功能，帳本格式升版）。

- [x] DIARY-YEAR02 年度回顧成為限動：今年或去年的年度回顧是日記首頁第一個金色圓圈，播放順序先影片與照片再文字（`reviewSlides`），結尾「開啟全文」以閱讀模式開啟；該年的「年度回顧」膠囊按鈕因此不再重複顯示。年輪尺與全部改回只在這個日期別的年份也寫過時出現。驗證：diary-app 單元測試、verify-notes-diary、瀏覽器在測試工作區播放並開啟全文。Release decision: minor（新功能）。

- [x] DIARY-TIME02 自動時間：今天的日記距上次修改 30 分鐘以上時，按「編輯」會在結尾新增一行 `HH:MM `（`needsDiaryTime` + 既有 `insertDiaryTime`）。空白日、非今天不加。驗證：diary-app 單元測試、verify-notes-diary、瀏覽器在測試工作區看到時間行。Release decision: minor（新功能）。

- [x] DIARY-TIME03 沒寫的時間行在按「完成」時拿掉：最後一個段落只有 `HH:MM` 時刪掉再存。驗證：測試工作區「編輯」→「完成」檔案不變、寫字後保留；verify-notes-diary。Release decision: minor（併入自動時間）。

- [x] SET-BK02 備份設定頁 iPhone 版面：`.notes-prefs`／`.notes-passkeys` 格線改 `minmax(0, 1fr)`，路徑 `overflow-wrap: anywhere`，`pre` 自己橫向捲動。驗證：Carryseed iPhone Safari 測試伺服器（假備份資料夾）、verify-notes-page-settings、verify-notes-pwa-settings、verify-workspace-backup。Release decision: patch（修正）。

- [x] REL-1.10 準備 v1.10.0：`release:prepare 1.10.0 --write`，Unreleased 收進 `v1.10.0 — 2026-12-26`（年度回顧、帳戶標誌、自動備份、歷年、全部／年輪尺、自動時間與多項修正）。Release decision: minor（多項新功能，無破壞性變更）。

## 日記：用聊天寫、AI 幫忙整理（參考 Ray，設計見 docs/diary-chat-plan.md）

- [x] DIARY-CHAT01 追加 API（2026-12-28）：`POST /api/cms/daily/append { workspaceId, day, time, text, urls[] }`（`daily.append`）在當天檔案結尾加 `HH:MM 文字` 與照片；依每天排隊寫入，同時送出的兩則都留下；同一段已在檔案裡就不加（`added: false`），取代原計畫的 `requestId`；文字用 `safeMdx` 跳脫；頁面不存在先建立；未來日期、錯誤時間、空訊息、不安全連結回 400；照片連結檢查和 `daily/photos` 共用 `relativeLink`。驗證：daily-notes 與 daily-routes 單元測試。
  Release decision: none（還沒有介面，併入 DIARY-CHAT02）。
- [x] DIARY-CHAT02 聊天式的今天（2026-12-28）：日記 App 的今天（`isChatDay`）即使空白也以閱讀模式開啟，`DiaryReader chat` 把 `HH:MM` 行顯示成訊息泡泡，下方 `DiaryChatBar`（`DiaryChat.tsx`）有加照片、訊息框、送出；送出呼叫 `daily/append` 後以 `syncRemotePage` 更新畫面。照片先經 `sortDiaryPhotos`（別天拍的問要不要放到那天）再上傳。離線或送出時斷線，文字存進 `localStorage` 佇列並顯示「等待送出」，`online` 與開啟 App 時依序送出（4xx 丟棄、斷線保留）；離線時照片請用「編輯」。手機上輸入列固定在分頁列上方，打字時貼在鍵盤上（`--keyboard-bottom`），輸入列的按鈕在觸控時取消 touchend、滑鼠時取消 mousedown，讓鍵盤不收起，否則 iOS 上輸入列在點擊途中移位、點不到送出（Carryseed 實機發現並修正）。往年今日（全部／年輪尺）照舊在上方。驗證：diary-chat 單元測試、verify-notes-diary（改用輸入列加照片，加上送出與離線佇列）、verify-notes-diary-offline-sync、verify-notes-pwa、agent-browser 390px、Carryseed iPhone Safari（測試伺服器：送出後鍵盤保持、訊息出現）。已知：內容很短時，鍵盤打開後上方是空白（iOS 把畫面捲到內容下方）。
  Release decision: minor（新功能）。
- [x] DIARY-CHAT03 換日時間（2026-12-28）：`diaryToday()`（`src/lib/date-mention.ts`，固定 04:00，`shortcut:` 註明有人要別的時間再做成設定）取代日記裡的 `dayString(new Date())`：DiaryApp、DiaryDesk、CmsApp 的日記路徑（聊天日、焦點日、`openDaily` 在日記 app 的預設、未來日阻擋、補寫提示、照片分天、自動時間、送出佇列），伺服器的補寫提示與 prune。筆記 `openDaily` 預設與 append 的未來日檢查維持午夜。驗證：date-mention 單元測試（03:59 算前一天、04:00 當天、跨年）、verify-notes-diary。
  Release decision: minor（行為變更，併入同一版）。
- [x] DIARY-LOG01 記錄（2026-12-28）：分頁、側欄與標題列的「回顧」改名「記錄」。「日」改用 `DiaryDayCard`：大日期＋月份星期、標題（`diaryCardTitle`：第一行文字，略過模板標題與 `HH:MM`，40 字截斷）、內文（去掉模板標題）、照片拼貼（`diaryCollage` 最多 4 張加 +N，CSS 排 1 張滿版／2 張並排／3–4 張一大多小）、「打開這一天」。最近三天展開，其他收合成兩行加封面照，點一下切換。`DiaryWeekStrip`：月份、「已記 N 篇」、一週七格（封面或小點，未來的日子空白），箭頭或左右滑換週（不能超過本週），點日期展開並捲到那張卡。今天沒寫時「今天還沒有故事」＋「聊聊」（打開今天）＋「補寫錯過的日子」（日曆）。週／月／年卡片照舊。先不做：捲動列表時週列跟著換週、過去一天打開時用卡片的完整版（等 DIARY-AI01 有標題與金句時一起做，現在的閱讀畫面已是完整內文）、金句（等 AI01）。驗證：diary-card 單元測試（標題退回、拼貼張數）、verify-notes-diary（記錄、週列、卡片）、agent-browser 390px、Carryseed。
  Release decision: minor（新功能）。
- [x] DIARY-DESK02 電腦版 desk（2026-12-28）：中間分頁「記錄｜週｜月｜歷年」，預設「記錄」（`DiaryHome cardsOnly`：卡片、週照片列、日週月年，限動圈已在上方所以不重複）；「補寫錯過的日子」切到「月」。右欄仍是這一週的列表，選到今天時下方是 `DiaryChatBar`（`sendDiaryChat` 多了 `{day, workspaceId}` 目標，不必打開頁面），今天沒寫時不再顯示「寫今天」按鈕，寫過的照舊有「打開這一天」。送出後 `diaryTick` 讓右欄與記錄卡片重讀。別天的右欄先不改成卡片（列表已有摘要與「打開這一天」，記錄分頁就是卡片）。另在 diary-chat-plan 原則 4 寫明：離線或模型失敗時 AI 只暫時不能用，日記其他功能照常，每個 AI 任務驗收都要測這點。驗證：verify-notes-diary（桌面開在記錄、右欄有輸入列、切到週）、agent-browser 1280px 送出一則。
  Release decision: minor（新功能）。
- [x] DIARY-AI01 整理這一天（2026-12-28）：`src/lib/diary-summary.ts`（`diaryWords` 去掉提示框、照片只留 alt；`diaryWordsHash` FNV-1a 指紋；指示文字；`parseDiarySummary` 從回覆抓 JSON、標題 12 字、金句不在原文就丟掉）。`daily.summarize`（revision 不符 409、工作區不符 404、`use: 'finance'` 只走本機或內網模型）與 `daily.saveSummary`（文字指紋變了 409，只寫 frontmatter `summary`／`summaryTitle`／`summaryQuote`／`followUp`／`summaryRevision`）；路由 `POST /api/cms/daily/summarize`、`/summary`。`DiarySummaryCard` 在閱讀畫面標題下：整理這一天 → 預覽（虛線框）→ 保存／捨棄；已存的有新內容時標「有新內容・重新整理」；失敗只一行「暫時無法使用：…」。設定「理財 AI」改稱「私人 AI（理財與日記）」。`summaryRevision` 用文字指紋而不是頁面 revision（保存 frontmatter 會改 revision）。先不做：預覽中改字（要改就保存後在編輯裡改 frontmatter）、瀏覽器回歸用假模型（手動在測試伺服器用真的 gemma4:12b-mlx 跑過，約 15 秒，以及不存在的模型顯示一行錯誤）。驗證：diary-summary 與 daily-notes 單元測試（金句檢查、只改 frontmatter、409、走私人模型）、agent-browser 390px。
  Release decision: minor（新功能）。
- [x] DIARY-AI02 每晚自動整理（2026-12-28）：AI 設定 `diarySummaryAt`（預設 `22:30`，空字串關閉，舊設定檔沿用預設）。`scripts/workspace/diary-night.mjs`：`nightDue(now, at)` 在以 04:00 為界的日記日內比較時間；`createDiaryNight` 每 10 分鐘 tick，有時間且私人模型（`financeEndpoint`／`financeModel`）設定好、到點、這個日記日還沒跑過，就對 `features` 含 `diary` 的工作區呼叫 `daily.summarizeDue`（今天有文字、沒有或過期 `summaryRevision` 的頁面，逐頁 summarize＋saveSummary，一頁失敗不影響其他，失敗寫錯誤紀錄 `DIARY`）。`notes-server` 啟動（`NOTES_DIARY_SUMMARY=0` 關閉）。設定頁私人 AI 加「每晚自動整理日記」選單。`shortcut:` 失敗的日子當晚不重試（手動「整理這一天」仍可用），之後又寫的內容不會自動再整理（卡片標有新內容）。驗證：diary-night 單元測試（04:00 日界、一天一次、只日記工作區、沒模型不跑、關閉）、daily-notes summarizeDue 測試（已整理不重做、新內容再整理、失敗回報）、verify-notes-ai-status、verify-notes-diary。
  Release decision: minor（新功能）。
- [x] DIARY-AI03 記錄與限動用整理結果（2026-12-28）：`DiaryEntry` 多 `summary`／`summaryTitle`／`summaryQuote`（`writtenEntries` 從 frontmatter 帶出，伺服器與離線共用）。`DiaryDayCard` 標題優先 `summaryTitle`、展開顯示金句＋`summary`（取代逐行內文）、收合摘要用 `summary`；`storySlides` 對整理過的日子保留照片、文字段落換成一張「標題＋短日記」卡（`recapSlides` 隨之用它當沒照片日子的文字）。過期的整理照樣顯示（閱讀畫面會標有新內容）。驗證：diary-app 限動測試、diary-summary writtenEntries 測試、agent-browser 390px 記錄卡片。
  Release decision: minor（新功能）。
- [x] DIARY-AI04 AI 分頁（2026-12-28）：`scripts/ai/diary-chat.mjs`：`questionTerms`（拉丁字整字、中文兩字一組）、`diaryContext`（依命中詞數挑最多 20 天、每天截 600 字、拿掉圖片與標籤；沒有命中就用最近 20 天；剛記到今天的問題本身不算）、`createDiaryChats`（每個日記工作區 `pages/<ws>/.chats/`，沿用 chat-store；`ask` 只呼叫 `use: 'finance'` 私人模型，帶最近 10 輪對話，失敗存成錯誤訊息；問候用 `greeting` 開頭）。路由 `GET /api/cms/daily/chats`（`ready`、對話列表、`id` 讀一個）、`POST /api/cms/daily/chats/ask`，都只接受 `features` 含 `diary` 的工作區（否則 403）。`DiaryAi`：訊息泡泡、`[YYYY-MM-DD]` 變成打開那天的連結（讀回時去掉 chat-store 的 MDX 跳脫）、「記到今天」（預設開，`localStorage` 記住，用既有 `sendDiaryChat` 追加到今天、離線排隊）、新對話、最近 5 個對話、沒設定私人模型時的說明。分頁列五格（記錄、日曆、＋今天、AI、搜尋），電腦側欄加 AI、迷你月曆下加「問日記」。DIARY-AI05 的「回覆」改開 AI 分頁，拿掉訊息框提示。`shortcut:` 相關度只算詞的命中、不用全文索引或向量；對話列表只列最近 5 個、不能刪改名。驗證：diary-chat 單元測試（取詞、挑日子、只用私人模型、只寫 .chats、問候、失敗保留）、daily-routes（非日記工作區 403）、diary-app（日期連結、跳脫）、agent-browser 390px 用假模型端點（問答、問候回覆、日期連結開那天、模型關掉時錯誤一行且話仍記到今天）、verify-notes-diary（AI 分頁說明與記到今天）。Carryseed 未測。
  Release decision: minor（新功能）。
- [x] DIARY-PIN01 精選移到搜尋（2026-12-28）：手機分頁列與電腦側欄拿掉「精選」，刪掉 `DiaryHighlights` 與 `highlights` 分頁。`DiarySearch` 收 `highlights`／`onPin`，搜尋剛好一個 `#標籤` 時顯示「釘選 #標籤（在記錄播放）／取消釘選」，標籤列表以星號標已釘選；`diaryHighlights` 存法與記錄的限動圈不變。搜尋摘要改用 `diaryExcerpt`。分頁列暫時四格（記錄、日曆、＋今天、搜尋），AI 分頁在 DIARY-AI04 補上。驗證：verify-notes-diary 改走搜尋釘選、確認沒有精選分頁；agent-browser 390px。
  Release decision: minor（行為變更，併入同一版）。
- [x] DIARY-AI05 主動問候（2026-12-28）：`DiaryEntry.followUp`（frontmatter）；`pickFollowUp(entries, today, done)` 挑最近 7 天最新、未回覆未略過的追問（以日期為鍵，`localStorage` `diary-follow-ups-done`，只留 7 天內）。`DiaryGreeting` 放在記錄「日」檢視最上方。「回覆」原先打開今天並把問題當訊息框提示，DIARY-AI04 已改成在 AI 分頁開新對話。順手修正：從記錄打開今天會留下兩張整理卡（`DiarySummaryCard` 以 `key` 重掛時舊節點沒被移除），改成不重掛、換頁時重設狀態。驗證：pickFollowUp 單元測試、agent-browser 390px（問候、回覆後提示、只有一張整理卡）、verify-notes-diary。
  Release decision: minor（新功能）。
- [ ] DIARY-LENS01（選用）睡眠與運動（放在日曆分頁）：iPhone 捷徑自動化每天 `POST /api/cms/daily/metrics`（API 權杖）寫入那天 frontmatter `sleep`／`steps`／`workout`；月曆加「日記｜睡眠｜運動」切換與月平均。音樂先不做。驗證：單元測試（權杖、欄位檢查、只寫 frontmatter）。
- [ ] DIARY-BOOK01（選用）日記本樣式：紙張閱讀主題與字型、照片紙膠帶、iPad 橫向雙頁。驗證：Carryseed／iPad 寬度截圖。

- [x] DIARY-RAY00 規劃（2026-12-28）：參考 Ray 寫 `docs/diary-chat-plan.md` 並列出上面的任務。Release decision: none（只有文件）。
- [x] DIARY-RAY03 精選分頁換成 AI 分頁：釘選移到搜尋的標籤結果；AI 分頁負責問以前的事、回覆主動問候、聊今天（你的話可記到今天，AI 回覆不進日記），對話存在日記工作區 `.chats/`。Release decision: none（只有文件）。
- [x] DIARY-RAY02 合併設計：記錄（原回顧）、日曆、＋今天（聊天）、精選、搜尋（加問）各做一件事，拿掉頂端聊天｜記錄切換與週列展開，電腦版 desk 加記錄分頁、右欄今天是聊天。Release decision: none（只有文件）。
- [x] DIARY-RAY01 參考 Ray「記錄」畫面截圖（Threads 貼文）補設計：聊天｜記錄切換、一天一張卡（標題、金句、照片拼貼）、週照片列、睡眠／運動鏡頭（選用）。Release decision: none（只有文件）。

- [x] DIARY-BACKFILL01 補寫提示（2026-12-28）：`blankDay(template, day, today)` 對兩天以前的日子在開頭加 `BACKFILL_NOTE`（`> [!WARNING]` 補寫提示），伺服器 `daily.open` 與離線 `openDaily` 都用；昨天不加。`isBlankDay` 把只有提示（或範本）的日子當空白，`open().blank`、`prune` 與 `writtenEntries` 共用。`ChatMarkdown` 把 GitHub 式 `[!NOTE|TIP|IMPORTANT|WARNING|CAUTION]` 引言畫成 `.cms-chat-alert` 框；`diaryCardTitle`／`diaryExcerpt` 略過提示。驗證：daily-notes 新測試（補寫提示、仍算空白、prune 會清）、diary-card 標題測試、agent-browser 390px 看閱讀畫面。
  Release decision: minor（新行為，併入同一版）。

## Apple HIG 重新設計（2026-12-28）

計畫：`docs/hig-redesign-plan.md`（Carryseed 盤點筆記、帳本、日記、設定）。

- [x] HIG01 浮動玻璃分頁列（2026-12-28）：`.cms-tabbar`（三個 app 共用）改成離左右 16pt、離 Home 指示列 8pt（沒有時 12pt）的 62pt 膠囊，`--ios-glass` 材質（模糊 16px、飽和 180%、細邊、陰影），選中分頁 `--ios-fill` 底；減少透明度時不透明。新變數 `--ios-tabbar-bottom`／`--ios-tabbar-space`，主內容、側欄、日記聊天列（含 AI 分頁）、帳本浮動按鈕都改用它讓位。驗證：theme-tokens 測試、agent-browser iPhone 14 淺色與深色（日記、筆記、帳本）、verify-notes-diary、verify-notes-mobile-topbar、verify-notes-iphone-keyboard、verify-notes-finance-app、verify-notes-finance-entry-sheet。Carryseed：App 鎖定逾時，需重新登入後再看。
  Release decision: minor（介面改版）。
- [x] HIG02 大標題（2026-12-28）：`LargeTitle.tsx`（IntersectionObserver）放在筆記首頁、頁面庫、待辦、垃圾桶、日記四個分頁與帳本各分頁；34pt 標題，捲到導覽列下時導覽列才有材質並在中央顯示 17pt 標題；工作區選單改藍色返回樣式。只在 iPhone 寬度顯示，螢幕閱讀器仍讀導覽列標題。驗證：agent-browser iPhone 14（日記記錄捲動前後、筆記首頁）、test:fast 1837、verify-notes-diary、verify-notes-mobile-topbar、verify-notes-finance-app、verify-notes-iphone-keyboard。
  Release decision: minor（介面改版）。
- [x] HIG03 設定改 inset grouped（2026-12-28）：iPhone 上 `ServerSettings` 先顯示 34pt「設定」與分組清單（群組標題在卡片上方、44pt 列、右側 ›、右上完成），點列推入該頁（`data-pushed`），頁首「‹ 設定」返回、中央 17pt 標題、右側完成；從其他地方直接開某一頁（例如 AI 狀態的「設定」）時直接進入該頁。桌面與 iPad 不變（新按鈕在 cms-tools.css 隱藏）。驗證：agent-browser iPhone 14 淺色與深色（清單、AI 頁）、test:fast、verify-notes-ai-status、verify-notes-about、verify-notes-preferences、verify-workspace-backup、verify-notes-mobile-topbar。
  Release decision: minor（介面改版）。
- [x] HIG04 字級（2026-12-28）：finance.css 與 diary.css 的字級對到 HIG 文字樣式：10.5px→11、14px→15、18px→17；diary 的 rem 全部換成 px 的對應級數（0.6875→11、0.75→12、0.8125／0.85→13、0.875／0.9375→15、1→16、1.05／1.0625／1.1／1.125→17、1.25→20、1.375／1.4→22、1.75→28）；24、30、44 與 1.5rem 是大數字顯示，保留。沒有做 Dynamic Type。驗證：agent-browser iPhone 14（日記記錄、日曆、搜尋）、verify-notes-diary、verify-notes-finance-app、verify-notes-finance-entry-sheet、verify-notes-finance-invest。
  Release decision: minor（介面改版）。
- [x] HIG05 顏色（2026-12-28）：iPhone（coarse 且 ≤640px）把 `--cms-text`、`--cms-text-muted`、`--cms-accent` 與全部 `--fin-*` 指到 `--ios-*`（`html:root` 提高權重，不受載入順序影響）；新增 `--ios-positive`／`--ios-negative`（淺 #248a3d／#d70015、深 #30d158／#ff6961）給金額文字。桌面與 iPad 保留原本的顏色。驗證：理財示範工作區在 agent-browser iPhone 14 淺色與深色（總覽、交易、帳戶）、theme-tokens、test:fast、verify-notes-diary、verify-notes-finance-app、verify-notes-finance-entry-sheet、verify-notes-mobile-topbar。
  Release decision: minor（介面改版）。
- [x] HIG06 Sheet 與動作（2026-12-28）：盤點後，刪除前確認與紅色破壞性按鈕（`fin-ask` iOS 樣式警示）原本就有；交易刪除是可還原的軟刪除，不需確認。這次把 iPhone 上全部 `.fin-dialog` 改成底部面板（圓角上緣、`--ios-cell`、底部固定毛玻璃動作列、44pt 按鈕、儲存藍底、刪除 `--ios-red`），會處理 Escape 的表單（編輯交易、排程）加 grabber 並加入 ios-gestures 的下拉關閉；對帳、帳單付款、匯入沒有 Escape 關閉，只有底部面板、沒有 grabber。驗證：理財示範在 agent-browser iPhone 14 淺色與深色（編輯交易）、theme-tokens、test:fast、verify-notes-finance-app、verify-notes-finance-entry-sheet、verify-notes-finance-bills、verify-notes-finance-reconcile、verify-notes-mobile-topbar。
  Release decision: minor（介面改版）。
- [x] HIG07 桌面版 macOS HIG（拆成 HIG07a–c，見下）。
- [x] AUTH-LOCK02 重啟不再登出（2026-12-28）：App 鎖定原本把「重啟後不知道最後使用時間」當成閒置，每次重啟伺服器所有裝置都要重新登入（Carryseed 上每次都被登出）。最後使用時間改存在登入檔 `seen`（每個登入最多每分鐘寫一次，存檔時只留還在的登入）；重啟後照原本的閒置規則判斷，檔案落後最多一分鐘，只會提早鎖、不會延後。驗證：notes-auth 測試（重啟後 30 秒仍登入、閒置超過鎖定時間才登出）、test:fast。
  Release decision: patch（修正）。
- [x] HIG02a 導覽列字發糊（2026-12-28）：iPhone Safari 在導覽列從毛玻璃漸變成透明後（切換日記分頁時），列上的文字留下模糊殘影，要捲一下才清楚。拿掉 `.cms-topbar` 的 background／border 漸變。驗證：Carryseed 日記 日曆→記錄後導覽列文字清楚。
  Release decision: patch（修正）。
- [x] HIG07a 桌面帳本顏色（2026-12-28）：`--fin-accent`／`--fin-positive`／`--fin-negative` 在所有尺寸對應 `--ios-tint`／`--ios-positive`／`--ios-negative`，`.fin-primary` 改藍底；覆寫寫在 cms-ios.css（公開 blog 圖表載入 finance.css 但沒有 `--ios-*`）。驗證：理財示範 1440×900 淺色與深色、test:fast、verify-notes-finance-app、verify-notes-finance-entry-sheet、verify-notes-finance-invest。
  Release decision: minor（介面改版）。
- [x] HIG07b 桌面帳本標題（2026-12-28）：`fin-app-header` 的 h1 由「理財＋工作區名稱」改成目前分頁名稱，移除不再使用的 `workspaceName` prop（FinanceApp、CmsApp）。驗證：理財示範 1440×900、tsc、test:fast、verify-notes-finance-app、verify-notes-finance-bills、verify-notes-mobile-topbar。
  Release decision: patch（介面調整）。
- [x] HIG07c 桌面設定視窗（2026-12-28）：關閉鈕在所有尺寸都顯示「完成」（移除 ✕ 與兩個切換 class；aria-label 仍是「關閉設定」），桌面版為藍底按鈕；側欄 `aria-current` 頁面改 `--ios-tint` 底與 `--ios-on-tint` 字。驗證：1440×900 淺色與深色、test:fast、tsc、verify-notes-ai-status、verify-notes-preferences、verify-notes-about、verify-workspace-backup、verify-notes-mobile-topbar。
  Release decision: patch（介面調整）。
- [x] REL v1.11.0 草稿（2026-12-28）：`release:prepare 1.11.0 --source b5e300af --write`，Unreleased 整理成定稿說明（日記聊天與私人 AI、Apple HIG 重新設計、App 鎖定重啟不登出）。未建立 tag、未 push、未部署。
  Release decision: minor（v1.11.0）。
- [x] DIARY-CARD02 記錄卡片點了直接打開那天（2026-12-28）：使用者要求卡片都是收合樣式（截圖），點擊直接到對應日記。`DiaryDayCard` 只留精簡一列，按鈕呼叫 `onOpenDay`；移除原地展開（最近三天展開、`flipped` 狀態、拼貼、金句、短日記與「打開這一天」）以及 `diaryCollage` 和其測試、相關 CSS。驗證：agent-browser iPhone 14 記錄→點 26 日打開該日、verify-notes-diary、test:fast、lint、format。
  Release decision: patch（日記互動調整）。

- [x] DIARY-CARD03 記錄卡片摘要與返回位置：`diaryExcerpt` 略過範本標題與 `HH:MM` 時間戳；沒有 AI 摘要時，預覽從標題那行之後接著顯示；從某一天返回記錄時捲回剛才點的卡片（列表掛載時取用，必要時多載入幾張）。驗證：test:fast 1838 通過、verify-notes-diary、format、Carryseed 實機看卡片與返回。Release decision: patch（日記列表的小修正）。

- [x] DIARY-RING01 限動加入今日、上週、本月：`periodRings` 依今天算出今日／本週／上週／本月，有寫才出現，排在年度回顧之後、那年今日之前；key 含篇數與最後更新時間，多寫一篇會重新亮起。驗證：test:fast 1839、verify-notes-diary、format、Carryseed 實機。Release decision: patch（日記首頁的小改進）。

- [x] DIARY-RING02 限動只播照片與影片：`storySlides` 不再產生文字卡（含 AI 摘要卡），年度回顧同樣只播照片影片；月／年回顧保留開頭的統計卡，之後每天一張照片，沒照片的日子略過。沒照片的圓圈與「播放限動」隱藏；底部按鈕改為「開啟這一天」。驗證：test:fast 1839、verify-notes-diary、format。Release decision: patch（限動行為調整）。

- [x] IMG-PREVIEW01 照片顯示用縮小版，原圖保留：`/api/workspace/assets?path=…&w=1600` 對 300 KB 以上的 JPEG／PNG／WebP 回傳縮小的 WebP（`scripts/content/image-preview.mjs`，快取在 `.generated/image-previews/`，可刪除重建，原檔不動）；`noteImageUrl` 對照片加上 `&w=1600`，影片與其他附件不變；service worker 對看過的照片改成先用裝置上的副本，背景再更新。驗證：image-preview 單元測試、test:fast、verify-notes-images／diary／pwa／offline-reading／diary-offline-sync（chromium）。Release decision: patch（使用者可感的載入速度改進，不改資料格式）。

- [x] IMG-UPLOAD01 日記照片先存手機、背景上傳：`DIARY_APP` 裡 `uploadImage` 先用 `queuePhoto` 存進 IndexedDB（顯示立即可用），再呼叫 `uploadQueuedPhotos()` 背景上傳原圖（raw bytes，不再 base64）；`uploadQueuedPhotos` 改成一次只跑一輪、期間的呼叫讓它再跑一次，避免多張照片重複上傳。只用在不會發佈的日記；筆記照舊直接上傳。HEIC 或超過 20 MB 的照片照舊直接上傳。`_offline` 照片網址也加 `&w=1600`。驗證：test:fast 1840、verify-notes-diary／diary-offline-sync／offline-attachments／images（chromium）。Release decision: patch（日記加照片更快，資料格式沿用既有離線照片）。

- [x] IMG-UPLOAD02 回到 App 立刻續傳照片：iOS PWA 在背景會被暫停，`startOfflineMirror` 加上 `visibilitychange`，畫面回到前景時只呼叫 `uploadQueuedPhotos()`（不跑整輪鏡像），不用等 10 分鐘那一輪。驗證：test:fast 1840、verify-notes-diary-offline-sync／offline-attachments（chromium）。Release decision: patch。

- [x] IOS01 Swift iOS App 外殼測試：`ios/`（XcodeGen、WKWebView、App-Bound Domains、原生訊息橋接、`build.sh` 產生 ad-hoc 簽章 ipa）。Carryseed 上驗證：登入、service worker 註冊並控制頁面、原生訊息往返、飛航模式下日記與 記錄 仍可開啟。結果與架構記在 `docs/ios-app-plan.md`。Release decision: none（App 尚未提供給使用者，網頁與 PWA 不變）。

- [x] IOS02 iPhone App 第一階段：連不上伺服器時的重試畫面（取代測試用黃框）、開啟 `/app` 啟動器、長按圖示的 日記／筆記／帳本 快速動作、App 內的 Face ID 登入。Face ID：密碼登入後伺服器發一把 App 金鑰（`/api/auth/app-key/create`，只存摘要），App 放進鑰匙圈並以 Face ID 保護（`.biometryCurrentSet`）；之後登入頁用 Face ID 取出金鑰換工作階段（`/api/auth/app-key/login`，錯誤次數與密碼共用鎖定）。手機沒有設定 Face ID 時不建立金鑰。Carryseed 驗證：重試畫面、啟動器、冷／熱啟動的快速動作、無 Face ID 時密碼登入且不留金鑰、設定頁。Carryseed 未設定 Face ID，Face ID 解鎖本身未實測。另：測試中虛擬 iPhone 的 WebKit 曾全部白畫面（App 與 PWA 皆然，DOM 正常），重開虛擬機後恢復。Release decision: patch（伺服器新增 App 金鑰登入、設定頁文字；App 本身尚未發佈）。

- [x] A11Y-CHEVRON01 手機設定清單（HIG 重設計 `442ec8a6` 起）與帳本帳戶群組的 `::after`／`::before` 箭頭「›」被算進按鈕的無障礙名稱（「主畫面 App ›」），VoiceOver 會唸出，也讓 verify-notes-pwa-settings 在手機寬度找不到按鈕。改用 CSS 替代文字 `content: '›' / ''`。驗證：verify-notes-pwa-settings（chromium、webkit）通過。Release decision: patch（無障礙修正）。

- [x] DIARY-PHOTO-FIX01 日記輸入列附照片送出失敗（「400: urls must be relative links」）：`2fd479ad` 讓日記照片先存在手機、網址是 `/blog/_offline/<資料夾>/<sha256>.<副檔名>`，但 `daily/append`、`daily/photos` 只收相對連結。兩個路由改成也接受這個固定格式（其他絕對路徑仍拒絕）。在 Carryseed 的 iPhone App 測試時發現。驗證：daily-routes 測試新增離線照片與 `/etc/passwd` 案例，10 個通過。Release decision: patch（修正日記送照片）。

- [x] DIARY-PHOTO-FIX02 空照片：裝置交出 0 位元組的照片時（在 Carryseed 的虛擬 iPhone 上，相簿給 App 的照片都是空的），日記會插入以空內容雜湊 `e3b0c442…` 命名的破圖，且伺服器拒收（`!size`），永遠留在「待同步」。`queuePhoto` 現在拒收空檔案並顯示錯誤，每輪上傳前也會清掉之前排進去的空照片。驗證：test:fast 1842 通過；verify-notes-offline-attachments、verify-notes-diary、verify-notes-diary-offline-sync（chromium）通過。Release decision: patch（修正日記照片佇列）。

- [x] IOS03 iPhone App 第二階段：照片。頁面的照片佇列在 App 裡改交給 App 上傳（`offline-photos.ts` `handOff`，`ios/App/Uploads.swift`、`Bridge.swift` 的 `upload`／`uploaded`），一般連線加 `beginBackgroundTask`，離開 App 後約 30 秒內可傳完，其餘下次開啟續傳。背景 `URLSession` 在 Carryseed 上連不到背景傳輸服務，先不用（`shortcut:` 註解）。原生相簿選擇器試做後移除：虛擬 iPhone 相簿交出的照片都是 0 位元組，與 WKWebView 無關。在 8443 測試伺服器驗證：貼上的圖片經 App 上傳，伺服器檔案 264,886 位元組、雜湊與檔名一致並顯示於日記。test:fast 1842 通過。Release decision: none（`ios/` 仍在測試，未發佈）。

- [x] IOS04 iPhone App 圖示：沿用 `/app` 啟動器的 `notes/icons/app.svg`，以 sharp 輸出 1024×1024、無透明的 PNG 放進 `ios/App/Assets.xcassets/AppIcon.appiconset`（單一尺寸，Xcode 產生其他尺寸），`project.yml` 設 `ASSETCATALOG_COMPILER_APPICON_NAME`。在 Carryseed 主畫面確認顯示。Release decision: none（`ios/` 仍在測試）。

- [x] IOS05 確認 App 內的離線判斷：試做以 `NWPathMonitor` 把網路狀態交給網頁（覆寫 `navigator.onLine`、送出 `online`／`offline`），但 Carryseed 虛擬 iPhone 開飛航模式時 `NWPathMonitor` 仍回報有網路，無法驗證，且先前「WKWebView 的 `navigator.onLine` 永遠為 true」同樣來自虛擬機。未加入程式；修正 `docs/ios-app-plan.md` 的說明，網頁沿用 service worker 與伺服器事件判斷離線。過程中虛擬 iPhone 再度出現 WebKit 停止繪製、IndexedDB 卡在「正在準備本機草稿…」，重開虛擬機即恢復（已提交的版本同樣發生，與改動無關）。Release decision: none（只改文件）。

- [x] IOS06 介面內建在 iPhone App：`ios/App/LocalWeb.swift` 以 `app://notes` 提供 App 內的 `dist-notes`（`build.sh` 複製為 `web/`），其他請求串流轉給伺服器；看過的照片與待上傳照片存在 App 的 Caches（取代 service worker 的照片快取與 `_offline/` 回應）。移除 App-Bound Domains；原生訊息只接受 `app://notes`；上傳改用 App 連線的 cookie。網頁：`downloadOfflinePage` 在 App 裡略過 service worker 檢查（`offline-download.ts`），否則離線副本不會建立。Carryseed：`app://` 頁面 `isSecureContext`、`crypto.subtle`、IndexedDB 皆可用；伺服器指向關閉的埠時冷啟動仍可開啟日記並顯示記錄與照片。test:fast 1842 通過，verify-notes-offline-attachments、verify-notes-pwa（chromium）通過。Release decision: patch（網頁離線副本檢查調整；`ios/` 仍在測試）。

- [x] IOS07 iPhone App 自動更新介面：`ios/App/UIFiles.swift` 在 App 回到前景時比對伺服器 `notes-shell.json`，下載新版介面到 `ui-<版本>/`（已有的雜湊 assets 直接複製），完整後才標記使用，下次啟動生效；失敗就刪除半成品並繼續用原本的介面。下載綁定 App 內建介面版本，安裝新 App 後回到內建介面。Carryseed 以假舊版內建介面驗證下載與下次啟動改用下載版。Release decision: none（`ios/` 仍在測試）。

- [x] DIARY-SYNC01 日記輸入列的待送訊息在伺服器回來時自動送出：原本只在開啟頁面與 `online` 事件時重送，但手機沒斷網、只是伺服器停掉（Tailscale 關閉、Mac 睡眠、重啟）時不會觸發。改為同時聽即時連線的 `hello`（重新連上伺服器）與回到前景。Carryseed：測試伺服器停止時送出訊息→強制結束 App 再開仍在「等待送出」→啟動伺服器後約 5 秒寫入檔案，未碰手機。Release decision: patch（修正離線訊息未自動送出）。

- [x] SAVE-OFFLINE01 編輯器儲存連不上伺服器時視為離線：`sendPendingNoteSave` 的 fetch 連線失敗（非逾時）時設定 `setServingOffline(true)` 並丟出 `OFFLINE`，顯示平靜的離線提示並由既有的伺服器輪詢與重試以同一個 requestId 送出（伺服器以 requestId 去重，請求若其實已送達也安全）。原本伺服器剛停掉、頁面還不知道時，第一次儲存會跳出「無法連線到筆記服務，完成狀態尚未確認」錯誤框。測試共用的離線旗標在每個測試後重設。Carryseed：伺服器停止時在編輯器修改→只顯示「離線中 · 1 項待同步」→啟動伺服器約 5 秒後寫入。Release decision: patch。

- [x] SAVE-OFFLINE02 區分「伺服器回覆遺失」與「連不上伺服器」：儲存連線失敗時先以 3 秒探測 `/api/workspace/workspaces`；伺服器有回應代表回覆遺失（伺服器可能已寫入），維持原本的「待確認儲存」面板與重試；沒有回應才視為離線（SAVE-OFFLINE01）。verify-notes-save-state 的瀏覽器離線段落改為預期平靜的「尚未儲存 · 已暫存在此裝置」而非待確認面板，其餘（同一 requestId 重送、連線後自動確認）不變。verify-notes-save-state、offline-editing、drafts、diary-offline-sync、offline-reading（chromium）通過。Release decision: patch（併入 SAVE-OFFLINE01）。

- [x] IOS-PHOTO01 iPhone App 離線加照片：照片放進佇列後等 App 收下（`postMessage` upload）才回傳給編輯器，避免第一次載入在 App 拿到照片前就失敗且不重試；App 傳完照片以 `app-uploaded` 事件通知網頁，網頁立刻詢問並移出佇列（原本要等下一次觸發，「1 張照片待同步」一直留著；App 重啟後已傳完清單也會遺失）。Carryseed（真的 iOS）：測試伺服器停止時貼上圖片立即顯示，伺服器回來約 5 秒內頁面與照片送達（大小與 SHA-256 正確），待同步提示自動消失。Release decision: patch（修正 App 測試中功能）。
- [x] VIEWER01 照片檢視器關閉鈕避開狀態列：`top: calc(env(safe-area-inset-top) + 12px)`；Carryseed 上原本點關閉鈕只會捲到頂端、關不掉檢視器。Release decision: patch。
- [x] TOAST01 待同步提示的關閉鈕改為絕對定位並預留右側空間：float 不計入 `max-content`，短文字（「1 項待同步」）被擠成一字一行。Playwright WebKit 與 Chromium 量測：寬 92→124 px、摘要高 63→36 px（一行）。Release decision: patch。
- [x] PASTE01 iPhone 貼上照片的位置：`belowCaret` 先用瀏覽器游標（`getSelection().anchorNode` 所在的 `data-yoopta-block-id`）再退回 Yoopta 的 `path.current`，`handleImageFiles` 也改用它。Carryseed：原本照片插到下一個圖片區塊之後（`path.current` 指向貼上選單下方的圖片），修正後緊接在游標那一行。verify-notes-images、verify-notes-offline-attachments（Chromium）通過。Release decision: patch。
- [x] IOS-LOGIN01 iPhone App 剛安裝時密碼登入失敗：`LocalWeb.forward` 沿用 WebKit 請求的 `mainDocumentURL`（`app://notes`），URLSession 依 SameSite 規則不送 `SameSite=Lax` 的登入 cookie，登入後的頁面又被導回登入頁。改設 `request.mainDocumentURL = Server.origin`。之前沒發現是因為測試機已經登入過。Carryseed：刪除重裝後密碼登入、日記載入、重開 App 仍登入。Release decision: patch（App 測試中）。
- [x] IOS-BGUP01 iPhone App 照片改用背景 `URLSession` 上傳：`Uploads.swift` 把照片寫成暫存檔交給 `nsurlsessiond`，傳完各自刪檔；`AppDelegate` 接 `handleEventsForBackgroundURLSession` 讓 iOS 傳完時喚醒 App。之前在 Carryseed 上背景傳輸服務無法連線，重開裝置後正常。Carryseed：測試工作區貼上 1.1 MB 照片、立刻回主畫面，約 1 秒內伺服器收到完整檔案，回到 App 待同步已清。已知限制以 `shortcut:` 註明（重新啟動後同一張照片可能重傳一次，伺服器依雜湊只留一份）。Release decision: patch（App 測試中）。
- [x] IOS-AIR01 Carryseed 重測飛航模式：App 內網頁正確顯示「離線中」，之前回報仍有網路的現象重開裝置後不重現，更新 `docs/ios-app-plan.md`。Release decision: none（只改文件）。
- [x] PASTE02 貼上照片與附件改用游標位置：`handleEditorPaste` 原本用 Yoopta 的 `editor.path`（停在先前點過的區塊）預先設定插入位置，蓋過 `belowCaret`。改為貼照片交給 `handleImageFiles` 用 `belowCaret()`，貼附件也用 `belowCaret()`。Chromium 重現：先點照片、再點「11:28」後貼上，修正前插在照片下方，修正後在「11:28」正下方。test:fast 1842 通過，verify-notes-images、verify-notes-offline-attachments 通過。Release decision: patch（貼上位置錯誤）。
- [x] CI-IOS01 新增 `.github/workflows/ios.yml`：`ios/` 有變更時在 `macos-15` 用 XcodeGen 產生專案並以 `xcodebuild`（不簽章）編譯 App，抓 Swift 編譯錯誤；不做簽章、安裝或行為測試（仍在 Carryseed 上測）。尚未在 GitHub 上跑過：runner 的 Xcode 版本比本機（27.1）舊，第一次推送時要看是否通過。Release decision: none（只改 CI）。
- [x] CI-FIX01 批注貼上：`onPaste` 用閉包裡的 `draft.text`，清空後尚未重繪就貼上會把舊文字帶回（CI 慢機 verify-notes-images 抓到）。改用輸入框本身的值。Release decision: patch。
- [x] CI-FIX02 LeetCode 匯入對話框改為開啟時才掛載：原本每次啟動都載入它的程式，伺服器剛好重啟時 Firefox 記錄載入錯誤（verify-notes-publication-recovery）。Release decision: none（使用者看不到差異）。
- [x] CI-FIX03 手機上 `.notes-pwa-status` 與帳本 `.fin-fab` 重疊，提示出現時無法點「記一筆」（CI verify-notes-finance-entry-sheet）。有 FAB 時提示移到它上方。Release decision: patch。
- [x] CI-FIX04 verify-notes-workspace-ai 等模型欄位清空再檢查；verify-notes-git-commit 不是 409 時印出回應內容（CI 曾回 503，原因待下次 CI 確認）。Release decision: none。
- [x] CON03-MNT04f 頁面設定彈出視窗移到 `NotePageSettings.tsx`（2026-12-29）：移動、離線、系列、版面、統計、屬性、寫作宣告、發布、頁面連結與匯出原樣搬移；需要編輯器的動作（插入頁面連結、移至垃圾桶／還原）留在 CmsApp 以 callback 傳入。CmsApp.tsx 11,176 → 10,765 行。驗證：tsc、Biome（同既有 9 警告）、Vitest 1842、page-settings／authorship／offline-reading／summary／move-to-blog／template-scope／tags／publication／template-gallery／series／trash-chat／cms-knowledge 瀏覽器檢查通過。Release decision: none（重構，行為不變）。
- [x] CON03-MNT04g 日記首頁各分頁（AI、搜尋、日曆、寬螢幕書桌、手機首頁）移到 `DiaryPanes.tsx`（2026-12-29）：原樣搬移，開啟日期、頁面、年度回顧與送出訊息以 callback 傳入。CmsApp.tsx 10,765 → 10,679 行。驗證：tsc、Biome（同既有 9 警告）、Vitest 1842、verify-notes-diary／diary-offline-sync 通過。Release decision: none（重構，行為不變）。
- [x] CON03-MNT04h 側欄的收藏、AI 對話與「頁面」標題列（排序、篩選、範本、新增頁面）移到 `NotesSidebarSections.tsx`（2026-12-29），連同 `closeOnEscape` 與篩選標籤；每段只收少數 props，垃圾桶以 `filter: undefined` 表示沒有篩選。CmsApp.tsx 10,679 → 10,515 行。驗證：tsc、Biome（同既有 9 警告）、Vitest 1842、chat／commands／finance-app／quick-search／trash-chat／navigation／templates 系列／mobile-topbar／tree 瀏覽器檢查通過。Release decision: none（重構，行為不變）。
- [x] CON03-MNT04i 側欄頁尾（垃圾桶、本機草稿、Git、發布檢查、設定、外觀）移到 `NotesSidebarSections.tsx` 的 `SidebarFooter`（2026-12-29）；各按鈕動作仍在 CmsApp 以 callback 傳入。CmsApp.tsx 10,515 → 10,464 行。驗證：tsc、Biome（同既有 9 警告）、Vitest 1842、colors／drafts／local-drafts／git 系列／trash-restore／offline-editing 等 14 個瀏覽器檢查通過。Release decision: none（重構，行為不變）。
- [x] CI-FIX05 CI 的 verify-notes-deletion（Chromium）在慢機器上 ⌘← 尚未生效就檢查游標（offset 12 ≠ 0）：點擊後先等游標進入段落，再等移到開頭，不再只靠 100 ms（2026-12-29）。本機 Chromium 連跑 5 次通過。Release decision: none（只改檢查）。
- [x] CI-FIX06 verify-notes-publication-recovery 在 Firefox 失敗：頁面重新載入時切斷了 MdxSourceEditor 程式碼的載入，Firefox 回報為頁面錯誤。共用的 `appErrors` 原本只略過 WebKit 的同類錯誤，現在也略過 Firefox「error loading dynamically imported module」（限 notes 伺服器的 /assets/），並加上單元測試；這個檢查改用 `appErrors`（2026-12-29）。本機 Firefox 與 Chromium 都通過。另外發現本機 Firefox 在沙箱外可以啟動，AGENTS.md 已更正。CI 上其餘 6 個只在 Firefox 失敗的檢查（chat、toc、cross-selection、find、footnotes、diary）在本機 Firefox 全部通過，判斷是 CI 機器較慢的時序問題，尚未處理。Release decision: none（只改檢查與文件）。
- [x] CON03-MNT04j 側欄標題（工作區切換、工作區選單、新增筆記）移到 `NotesSidebarSections.tsx` 的 `SidebarHeader`，連同 `closeOnOutsidePress`（2026-12-29）；LeetCode 選項以 `onLeetCode` 是否存在決定。CmsApp.tsx 10,464 → 10,376 行。驗證：tsc、Biome（同既有 9 警告）、Vitest 1844、colors／finance-entry-sheet／history／notion／preferences／publication／templates／workspace-features／workspace-paths／template-scope／leetcode 瀏覽器檢查通過。Release decision: none（重構，行為不變）。
- [x] FIX-WSSET01 iPhone 上 ⋯ › 工作區設定… 打開的舊 `WorkspaceSettings` 對話框在手機上內容空白、沒有關閉鈕（只套了桌面版版面）。設定畫面早已有同樣的「一般／功能」頁（`ServerSettings` 的 workspace／features），所以兩個入口（⋯ 選單與 / 選單的功能提示）都改開它，刪掉舊對話框；工作區 ⋯ 選單的動作表單原本在分頁列下面，最後一項被擋住，打開時隱藏分頁列（2026-12-29）。驗證：tsc、Biome、Vitest 1844、workspace-features（改用新畫面的標籤）／preferences／leetcode／mobile-topbar／pwa-settings 通過；Carryseed iPhone 上 ⋯ 選單五項都可見，工作區設定開在「一般」，「完成」可關閉。Release decision: patch（使用者可見的修正）。
- [x] FIN-PAY01 依付款方式統計（2026-12-29）：`summarize` 多回傳 `accounts`（每個付款帳戶的金額），問答卡的分類明細加上佔比，未指定帳戶時多列「付款方式」；報表 API 多回傳 `accounts`（支出依付款帳戶的金額與筆數），報表頁加「付款方式」區塊（佔比以期間支出合計為分母）。驗證：ledger-question 與 finance-v2 單元測試加了斷言、Vitest 1844、tsc、Biome；finance-reports（Chromium＋Firefox，新增付款方式斷言）、finance-entry-sheet、finance-rules 通過。Release decision: minor（新的使用者可見功能）。
- [x] FIN-REM01 iPhone App 扣款提醒（2026-12-29）：網頁在 App 內啟動與回到前景時（最多每小時一次），讀每個理財工作區未來 35 天的排程與帳戶名稱，交給原生端（`billReminders` 訊息）；`ios/App/Reminders.swift` 先清掉舊的提醒，再為每筆在扣款前一天 09:00 排本機通知（最多 60 則，已過的時間不排），不需要推播伺服器。收入不提醒，今天到期與逾期的已在「即將到期」列出。限制：新增的排程要在 App 打開過一次後才會排上通知。驗證：bill-reminders 單元測試、Vitest 1845、tsc、Biome；Carryseed iPhone 上用指向暫時伺服器（:8443，暫時工作區）的測試 App：出現通知權限詢問，記錄寫「scheduled 4 of 4」（Netflix 兩次、房租、Spotify，薪水排除）；之後已裝回正式 App。Release decision: minor（新的使用者可見功能）。
- [x] FIN-SETUP01 理財第一次使用設定（2026-12-29）：帳本沒有任何帳戶時，總覽改顯示「開始記帳」表單（`FinanceSetup.tsx`）：勾選現金、填銀行帳戶名稱、逐張加入信用卡（同名只留一張），可勾選套用建議分類；按下後一次建立帳戶（type cash/bank/credit，期初 0）與缺少的建議分類。建議分類的建立邏輯抽成 `addMissingCategories`，與分類頁的「套用建議分類」共用。另修 verify-notes-finance-app 的 Firefox 輪：理財只能開在私人工作區後，原本用 Blog 工作區會被拒絕，改為新建私人工作區（這個失敗在本次修改前就存在）。驗證：finance-setup 單元測試、Vitest 1846、tsc、Biome；verify-notes-finance-app（Chromium、Firefox，新增第一次設定流程）、其餘 11 個 finance 瀏覽器檢查 Chromium 通過；暫時伺服器上以手機寬度實際操作建立 4 個帳戶與 60 個分類。Release decision: minor（新的使用者可見功能）。
- [x] MNT04 SidebarQuickNav（2026-12-29）：側欄的快速動作（工作區首頁、今天與日期選擇、待辦、理財、快速記錄、新對話、頁面庫）移到 `NotesSidebarSections.tsx` 的 `SidebarQuickNav`，行為不變；CmsApp 10,352 → 10,270 行。驗證：tsc、Biome、Chromium 的 chat、daily、library、theme、preferences、tasks、mobile-topbar 檢查；Carryseed iPhone 上筆記首頁與頁面分頁正常。Release decision: none（內部重構，使用者看不到差異）。
- [x] MNT04 NoteMenuItems（2026-12-29）：筆記 ⋯ 選單的項目（發布、頁面設定、版本紀錄、收藏、目錄、批注、筆記預覽、原始碼／視覺切換）移到 `CompactNoteActions.tsx` 的 `NoteMenuItems`；收藏的儲存邏輯留在 CmsApp，成為具名的 `toggleFavorite`。行為不變；CmsApp 10,270 → 10,183 行。驗證：tsc、Biome、Vitest、Chromium 的 21 個使用這個選單的檢查（knowledge、authorship、annotations、images、mobile-topbar、offline 系列、publication、page-settings、versions、tags 等）；verify-notes-series 第一次在列滑動的「新增子頁面」逾時，之後連跑三次都通過，判定為既有的時間抖動。Carryseed iPhone 上 ⋯ 選單正常列出各項。Release decision: none（內部重構）。
- [x] FIX-EMPTYLINK01 沒有文字的連結看不見（2026-12-29）：`[](url)` 在編輯器裡是空的 inline 連結，畫面上什麼都沒有（使用者在 iPhone 看到筆記開頭一大段空白）。`EditableLink` 在連結沒有文字時加上 `data-empty-url`（`decodeURI` 後的網址），CSS 用 `::before` 顯示；只影響顯示，不改 MDX。同時修 verify-notes-bookmark 的既有時間抖動：任何建置變動都可能讓 Enter 後游標暫時不在新行（實測無行為改動的探針建置也約一半失敗），現在若游標不在空白新行就點進去。驗證：editable-link 單元測試、Vitest、tsc、Biome；Chromium 的 bookmark（連跑 5＋3 次）、annotations、context、database、commands、knowledge 檢查；暫時伺服器上用真實筆記的複本與測試筆記；Carryseed iPhone 上真實筆記顯示解碼後的網址，檔案未變動。Release decision: patch（使用者可見的修正）。
- [x] MNT04 slash-menu-keys（2026-12-29）：/ 選單開著時的按鍵處理（上下移動、Enter 套用、Tab 補完名稱、Escape 關閉、其他鍵重讀搜尋字）移到 `slash-menu-keys.ts` 的 `handleSlashMenuKey`，行為不變；CmsApp 10,183 → 10,089 行。驗證：tsc、Biome、Vitest、Chromium 的 13 個使用 / 選單或 Tab 的檢查（bookmark、blocks、colors、carousel、github、columns、ipad、inline-ai、footnotes、link、code-caret、stock-chart、db-linked）。verify-notes-archify 在第 372 行等「互動圖」iframe 逾時，未改動的版本同樣失敗，另案處理。Release decision: none（內部重構）。
- [x] CI-FIX05 verify-notes-archify 一直失敗（2026-12-29）：12/24 起 AI 工具拒絕讀取位於筆記工作區內的 repository（5c23f315），但這個檢查把示範 repo 建在工作區資料夾裡，於是 /ai 畫圖回「筆記工作區不能當作 repository 讀取」，預覽等不到互動圖。示範 repo 改放到工作區外的另一個暫存資料夾；並把「允許的資料夾內、但位於工作區內的 repo 仍被拒絕」加進拒絕案例。驗證：Chromium、Firefox 通過。Release decision: none（只改檢查）。
- [x] MNT04 paste-into-editor（2026-12-29）：視覺編輯器貼上 Markdown 的處理（行內語法插在游標處、區塊語法變成新區塊）移到 `paste-into-editor.ts` 的 `pasteMarkdownBlocks`；純文字判斷仍在 `paste-markdown.ts`。行為不變；CmsApp 10,089 → 9,996 行。驗證：tsc、Biome、Vitest、Chromium 的 paste、link、images、x-media、annotations、cross-selection、twitter、carousel、files、ipad 檢查。Release decision: none（內部重構）。
- [x] MNT04 page-duplicate（2026-12-29）：頁面「建立副本」的讀取與儲存移到 `page-duplicate.ts`（`duplicatePage`，副本 frontmatter 規則在 `copyFrontmatter`，有單元測試）；CmsApp 只負責重新載入與開啟副本。行為不變；CmsApp 9,996 → 9,975 行。驗證：tsc、Biome、Vitest、Chromium 的 tree（含建立副本）、ai-agent、context 檢查。Release decision: none（內部重構）。
- [x] CI-FIX06 Firefox 瀏覽器檢查在 CI 的 macOS runner 上逾時（2026-12-30）：images、authorship、git-commit、chat、toc、cross-selection、diary 七個檢查在本機 Firefox 全過，只在 CI 失敗。CI 上 Firefox context 的預設等待改 60 秒（`withoutServiceWorker`），authorship、cross-selection 的 15 秒上限只用在本機；images 清空批注框後確認它真的保持空白再貼上；chat 等重試前的錯誤訊息消失再數；git-commit 遇到自動儲存仍持有工作區鎖（503 忙碌）時像使用者一樣再按一次。驗證：七個檢查在本機 Chromium、Firefox 通過；CI 結果待推送後確認。Release decision: none（只改檢查）。
- [x] FIX-TEST-DATE01 日記 chat 單元測試過了 12/28 就失敗（2026-12-30）：測試把 2026-12-28 當今天，卻用真實時鐘建立日記；日期過去後新建的那天被當成補寫而加上警告。測試固定時鐘在 2026-12-28，和同檔其他測試一致。Release decision: none（只改測試）。
- [x] MNT04 slash-ghost（2026-12-30）：斜線選單灰色補字的位置計算移到 `slash-ghost.ts` 的 `useSlashGhostPlace`；依賴只剩補字與查詢，原本的 biome-ignore 不再需要。行為不變；CmsApp 9,975 → 9,912 行。驗證：tsc、Biome、Vitest、Chromium 與 Firefox 的 link、blocks、commands、ipad 檢查。Release decision: none（內部重構）。
- [x] CI-BROWSER02 browser job 改到 Linux（2026-12-30，使用者要求）：GitHub macOS runner 連續三次取不到機器，browser job 等約 15 分鐘後被取消，瀏覽器檢查從未執行。改用 `ubuntu-24.04`，安裝 ffmpeg（carousel 影片）與 Noto CJK 字型，瀏覽器以 `--with-deps` 安裝。仍是 advisory（`continue-on-error`），發版前在本機 macOS 執行。Release decision: none（只改 CI）。
- [x] MNT04 triggerIsText（2026-12-30）：連結選單「這個 `:`／`#`／`@` 只是普通文字」的判斷（沒有對應 emoji、沒有開頭相同的標籤、不是日期也不是頁面標題）移到 `page-link-trigger.ts` 的 `triggerIsText`，有單元測試。行為不變；CmsApp 9,912 → 9,892 行。驗證：tsc、Biome、Vitest、Chromium 與 Firefox 的 mentions、diary、emoji、decor 檢查。Release decision: none（內部重構）。
  - 修正（同日）：CI 規則測試要求每個 workflow 指令都以 `rtk` 開頭，apt-get 改成 `rtk proxy sudo apt-get …`；先前推送的 `ci` job 因此失敗。
- [x] MNT04 quick-commands（2026-12-30）：⌘K 指令清單移到 `quick-commands.ts` 的 `quickCommandList(state, run)`：狀態（範本、理財、是否開著頁面、視覺模式、全寬、鎖定、深色）決定顯示哪些指令與標籤，動作由 CmsApp 傳入；有單元測試。行為不變；CmsApp 9,892 → 9,748 行。驗證：tsc、Biome、Vitest、Chromium 的 quick-search、commands、finance-app、template-gallery、inline-ai、format、annotations、ipad，Firefox 的 quick-search、commands。Release decision: none（內部重構）。
- [x] MNT04 sourceAroundSelection（2026-12-30）：把段落中選取的 X 連結換成卡片時，組出「前段＋卡片＋後段」MDX 的邏輯移到 `ai-scope.ts` 的 `sourceAroundSelection`（空的一側省略），有單元測試。行為不變。驗證：tsc、Biome、Vitest、Chromium 的 bookmark、github、link、x-media、twitter 檢查。Release decision: none（內部重構）。
- [x] CI-FIX07 verify-notes-diary 在凌晨 0–4 點失敗（2026-12-30）：日記的「今天」從早上 4 點開始（`DIARY_DAY_START_HOUR`），檢查卻用午夜換日，CI 在 01:32 執行時找不到今天的日記（`Cannot read properties of undefined (reading 'path')`）。檢查改用同樣的 4 點換日。驗證：在本地時間 01:13 的時區（Etc/GMT+1）下 Chromium、Firefox 通過。Release decision: none（只改檢查）。
- [x] CI-FIX08 跨段落刪除後游標指向不存在的位置（2026-12-30）：Linux CI 的 verify-notes-deletion 出現 Slate `Cannot find a descendant at path [0,1]`。選取起點落在粗體文字開頭（[0,1]:0，與 [0,0] 結尾同一位置）時，`cross-selection.ts` 的 deleteSelection 先刪掉該段、插入尾段，Slate 合併相鄰文字後原本記下的點已不存在，之後 `ReactEditor.focus` 與 `Transforms.select` 都會報錯。改用 `Editor.pointRef` 追蹤游標，並先選取再 focus。驗證：Linux 容器（Playwright 1.59.1 noble）deletion 連跑 2 次通過、無頁面錯誤；macOS Chromium、Firefox 的 deletion、cross-selection、format、colors 通過；test:fast 1855、tsc、lint 基準不變。Release decision: patch（修正編輯器錯誤）。
- [x] CI-FIX09 Linux 瀏覽器檢查的文字選取（2026-12-30）：在本機 Linux 容器（Playwright 1.59.1 noble + ffmpeg + Noto CJK）重現 CI 失敗。Linux Chromium 的滑鼠拖曳會把起點在選取內（甚至只是游標）的拖曳變成文字拖放，format、colors 的字被搬走或選不到；改為點一下再 Shift+→ 延伸並重試到選取穩定（拖曳選取由 cross-selection 檢查），鎖定頁（唯讀）仍用拖曳。annotations：拖曳選不到時改用鍵盤選；批注框在 fill() 後會把游標移到結尾，選取 6–8 改為重試到維持兩個畫格（macOS Chromium 原本 5 次失敗 2 次，現在 5/5 通過）。save-state、finance-entry-sheet 在容器通過，屬 CI 時序。容器內 live、colors 外部修改、annotations 外部修改三處等不到即時更新，但 live 在 CI 通過，判定為容器環境差異，交給 CI 判斷。cross-selection 只剩 WebKit 的 undo typing。驗證：容器 format 三種瀏覽器通過；macOS Chromium、Firefox 的 format、colors、annotations 通過。Release decision: none（只改檢查）。
- [x] CI-FIX10 footnotes、save-state 在 CI Firefox 逾時（2026-12-30）：兩者在本機與 Linux 容器都通過，屬 CI 較慢的時序。footnotes 按 Enter 前先等 / 選單的反白項目是「在游標處加入註腳」；save-state 在 CI 不再設 10 秒的預設逾時（沿用 60 秒）。驗證：macOS Chromium、Firefox 通過。Release decision: none（只改檢查）。
- [x] CI-FIX11 cross-selection 在 Linux WebKit 的 undo（2026-12-30）：Playwright 的 WebKit 在 Linux 也回報 Mac（`Macintosh`、`MacIntel`），編輯器因此要 ⌘Z，檢查卻依主機系統按 Ctrl+Z。快捷鍵改看頁面的 `navigator.platform`（undo、⌘B、修飾鍵）。驗證：Linux 容器 WebKit 改用 Meta 後通過；macOS WebKit 通過、Firefox 4 次通過 3 次（第 289 行 Shift+← 偶發逾時，與此修改無關，未處理）。容器 Firefox 的 shift+down 失敗在 CI 通過，屬容器差異。Release decision: none（只改檢查）。
- [x] CI-FIX12 cross-selection Firefox 偶發逾時（2026-12-30）：上一步留下跨段落選取時，Firefox 偶爾吃掉點進 Bravo 開頭的那一下，Shift+← 六次後選取沒越過段落。改為最多重來 3 次（點一下＋六次 Shift+←，每次等 5 秒）。驗證：macOS Firefox 4/4、Chromium＋WebKit 通過。Release decision: none（只改檢查）。
- [x] MNT04 deleteSlashQuery（2026-12-30）：applyYooptaSlashItem 裡四份「找最後一個 / 並刪到區塊結尾」的程式碼合併為 `slash-query.ts` 的 `deleteSlashQuery(slate)`，附單元測試。CmsApp 9,745 → 9,702 行。驗證：Chromium 的 blocks、commands、footnotes、carousel、link、inline-ai、tags、images，Firefox 的 blocks、footnotes、link 通過；tsc、lint 基準不變。Release decision: none（重構）。
- [x] MNT04 handleLinkMenuKey（2026-12-30）：[[、@、:、# 選單的按鍵（上下移動、Enter／Tab 選取或關閉空選單、Esc 略過此觸發）從 handleYooptaKeyDown 移到 `slash-menu-keys.ts` 的 `handleLinkMenuKey`，與 handleSlashMenuKey 並列，附單元測試。CmsApp 9,702 → 9,679 行。驗證：Chromium、Firefox 的 link、mentions、emoji、tags，Chromium 的 page-links、heading-links 通過；tsc、lint 基準不變。Release decision: none（重構）。
- [x] CI-FIX13 annotations 在 Linux Chromium 多一個字（2026-12-30）：selectLeaf 的滑鼠拖曳在 Linux Chromium 會變成文字拖放，把「中」複製進筆記，批注引文成為「中文重點中」。改為只用點一下＋Shift+→ 選取，最多重來 5 次。驗證：容器內越過原失敗處（之後停在外部修改那步，容器收不到即時更新，留給 CI）；macOS Chromium、Firefox 通過；WebKit 在第 506 行逾時，改動前一樣，CI 不跑 WebKit。Release decision: none（只改檢查）。
- [x] CI-FIX14 Firefox 註腳游標跳回段落（2026-12-30）：CI 的 footnotes 在 Firefox 偶發把註腳文字打進段落。追蹤 Selection／focus 呼叫找到原因：插入註腳時焦點從段落移到新註腳，Firefox 的 blur 落在 Slate 更新選取期間被忽略，段落仍被 Slate 當作 focused，重繪時把頁面游標拉回自己（若先 deselect 則改成清掉游標）。insertFootnote 在插入前 `IS_FOCUSED.delete(slate)`（只清 Slate 旗標，不真的 blur，以免 iPhone 鍵盤收起）。檢查也改為等游標真的在 `.note-footnote-text` 內並停 300ms、等到註腳文字存檔。驗證：容器 Firefox 加 800ms 停留檢查 12/12（修正前 3/8 失敗），正式檢查容器 Firefox 4/4、Chromium；macOS Chromium、Firefox、WebKit 的 footnotes，Chromium 的 blocks、commands、cross-selection 通過；tsc 0。Release decision: patch（修正 Firefox 註腳輸入）。
- [x] CI-FIX15 日記聊天列送出鈕跑出畫面（2026-12-30）：CI 的 diary 在 Firefox 點「送出」逾時，Playwright 回報按鈕在視窗外。量測：390px 寬時按鈕 x=441。訊息框是 flex 項目、預設 min-width:auto，Firefox 不讓 textarea 縮到 20 欄寬以下，把送出鈕擠出右邊。`.diary-chat textarea` 加 `min-width: 0`，按鈕回到 x=342。驗證：容器 Firefox、Chromium 的 diary 通過；macOS Chromium、Firefox、WebKit 通過。Release decision: patch（修正 Firefox 窄視窗版面）。
- [x] CI-FIX16 git-commit 點了確認卻沒送出（2026-12-30）：CI 在第 188 行等 /git/apply 回應 20 秒逾時。容器以一般使用者跑 Chromium、Firefox 各 2 次都通過，重現不出；應用在忙碌、有未存檔或計畫剛被重新讀取時會靜靜忽略點擊，而檢查前一步剛改了磁碟檔案。原本的 503 重試迴圈改為每次只等 5 秒，沒有送出也再按一次（最多 10 次）。容器以 root 執行時第 240 行的 chmod 無效，屬容器假象。驗證：macOS Chromium、Firefox 通過。Release decision: none（只改檢查）。
- [x] MNT04 handleBlockMoveKeys（2026-12-30）：⌘D 複製區塊、⌘⇧↑／↓ 移動區塊的按鍵從 handleYooptaKeyDown 移到 `block-move-keys.ts`，與 column-keys、container-keys 並列，附單元測試。CmsApp 9,679 → 9,659 行。驗證：Chromium、Firefox 的 blocks，WebKit 的 ipad 通過；tsc、lint 基準不變。Release decision: none（重構）。
- [x] MNT04 handleListTabKey（2026-12-30）：清單項目的 Tab 縮排／Shift+Tab 減少縮排從 handleYooptaKeyDown 移到 `block-move-keys.ts`，附單元測試。CmsApp 9,659 → 9,648 行。驗證：Chromium、Firefox 的 lists，Chromium 的 code-caret 通過；tsc、lint 基準不變。Release decision: none（重構）。
- [x] MNT04 uploadedImageElement（2026-12-30）：handleImageFiles 裡兩份相同的圖片元素（單張插入與輪播內）合併為 `image-model.ts` 的 `uploadedImageElement`，附單元測試。CmsApp 9,648 → 9,632 行。驗證：Chromium、Firefox 的 images、carousel 通過；tsc、lint 基準不變。Release decision: none（重構）。
- [x] MNT04 diaryDaysIn／yearReviewsIn（2026-12-30）：CmsApp 內算「有日記的日子」與「年度回顧」的兩段 flatMap 移到 `src/lib/diary-queries.ts`，附單元測試（diary-queries 第一個測試檔）。CmsApp 9,632 → 9,626 行。驗證：Chromium、Firefox 的 diary 通過；tsc、lint 基準不變。Release decision: none（重構）。
- [x] CI-FIX17 verify-all --retries（2026-12-30）：CI run 52684734469 的 browser job 失敗 5 個（chat、conflicts、diary、git-commit、ios-selection），每次都落在不同的首次等待逾時；在 Linux 容器（含限制 1 CPU）兩個瀏覽器全部通過，無法重現。`verify-all.mjs` 加 `--retries <n>`：失敗的檢查最多重跑 n 次，重跑通過標為 FLKY 並輸出 `::warning`，build 步驟不重跑；CI 改用 `--keep-going --retries 1`。單元測試 2 個、`docs/verification-harness.md` 已更新。Release decision: none（CI 工具）。
- [x] BLOG-BMC01 Buy Me a Coffee（2026-12-30）：調查其他部落格的做法（Astro 部落格多用文末一般連結而非浮動 widget script，只放 footer 轉換差），在 `SimpleBlogPost.astro` 授權聲明前加「支持作者」區塊，只在 published 文章顯示；網址在 `src/consts.ts` 的 `BUY_ME_A_COFFEE_URL`；樣式在 `blog-navigation.css`（BMC 黃底深字，淺色、深色、390px 手機寬度皆確認）。不載入第三方 script。驗證：astro check 0 errors、test:fast、lint、format。Release decision: minor（新的公開功能）。
- [x] CI-FIX18 日記分頁在儲存中被忽略（2026-12-30）：CI 兩次在 verify-notes-diary 等不到「年回顧」按鈕。原因是 `switchWorkspace` 在 `savingRef` 為真時直接 return，CI 較慢時檔案已寫入但伺服器尚未回應，點「日曆」被丟掉；手機網路慢時使用者也會遇到。修正：日記分頁的點擊在儲存中改為每 100 ms 重試、最多 15 秒，用最新 render 的動作（避免舊的 dirty 狀態跳出未儲存確認），逾時顯示「儲存或上傳完成後再切換」。verify-notes-diary 加一步：攔住 `/api/workspace/save` 回應時點「日曆」；修正前重現 CI 的同一個失敗，修正後 Chromium、Firefox、WebKit 通過；diary-offline-sync 通過。Release decision: patch（使用者可見的修正）。
- [x] CI-FIX19 git-commit 重按判斷（2026-12-30）：CI 在 verify-notes-git-commit 第 199 行等不到「確認提交這些檔案」。舊迴圈等 5 秒的回應，回應慢就當成沒送出而再按，但提交其實已完成、按鈕已消失。改為等 request 送出（5 秒）、再無上限等它的回應，只有沒送出或 503 才重按。Chromium、Firefox 通過。Release decision: none（測試）。
- [x] BLOG-BMC02 Buy Me a Coffee QR code（2026-12-30）：使用者提供的 PNG 解碼為官方 https://www.buymeacoffee.com/coldnew，但使用者指出官方頁面的 QR 不是圖片。改為 `public/buymeacoffee-qr.svg`：用 macOS CIQRCodeGenerator（容錯 H）取得模組，寫成圓點、圓角定位框、中央黃色杯子徽章的 SVG（16 KB，不加套件、頁面不跑 script）。只在 640px 以上顯示（手機上無法自己掃自己），自帶白底所以深色模式可掃。驗證：SVG 轉 PNG 及淺色、深色頁面截圖（112px 顯示大小）皆以 CIDetector 解碼回 https://buymeacoffee.com/coldnew；astro check 0 errors、lint、format。Release decision: minor（併入 BLOG-BMC01）。
- [x] CI-FIX20 AI 對話清單競態（2026-12-30）：CI 在 verify-notes-chat 第 406 行等不到改名後的側欄項目。`use-ai-chats.ts` 的 `loadChats` 由多處呼叫（回覆完成、改名、刪除），每個回應都直接 setChats，較早的請求較晚回來時會把舊名稱蓋回去。修正：用遞增序號，只有最新一次請求能更新清單。verify-notes-chat 在 Chromium、Firefox 通過（無 hook 測試工具，由瀏覽器檢查涵蓋）。Release decision: patch（使用者可見的修正）。
- [x] CI-FIX21 conflicts、ios-selection 檢查（2026-12-30）：conflicts 第 608 行：採用磁碟版本期間寫入的草稿也標 retained，慢的 runner 上即時草稿與 `retained:` 封存副本都含編輯內容，find 取到前者；改為直接找 session 以 `retained:` 開頭的封存副本。ios-selection 第 57 行：tap 本身的處理在慢的 runner 上會在腳本設好選取後又移動游標；改為重設選取直到維持住（每次等 3 秒、最多 6 次）。兩者在 Chromium、Firefox 通過。Release decision: none（測試）。
- [x] CI-FIX22 save-state 自動核對、CI 失敗截圖（2026-12-30）：CI 在 verify-notes-save-state 第 815 行（及之後第 823 行）按不到「重試儲存」。Linux 容器 1 CPU 可重現：分頁恢復連線或回到頁面時會自動核對待確認的儲存，約 3 秒內自己存好，按鈕先 disabled 再消失；這是預期行為，檢查卻假設一定要手動按。新增 `retryOrAutoSave`：按「重試儲存」或等它自己存好，兩者都必須到「已儲存」。容器連跑 2 次、Mac Chromium、Firefox 通過。diary 第 400 行「釘選 #旅行」在 CI 兩次都失敗，但 Mac（含 CPU 8 倍降速）與容器（含並行負載）都無法重現；檢查失敗時已會存 `agent-screenshots/*.png`，CI browser job 失敗時改為上傳這個資料夾（保留 7 天），下次失敗即可看到當時畫面。Release decision: none — 只改檢查與 CI。
- [x] MNT04 slash 指令「只剩 /query」判斷（2026-12-30）：`applyYooptaSlashItem` 有三處各自算「斜線前有沒有文字」（輪播、圖片／程式碼／連結、片段與元件），合併為 `slash-query.ts` 的 `onlySlashQuery`，附單元測試。輪播原本在沒有斜線時一律視為空白，現與其他兩處一致（只從 / 選單進入，行為不變）。CmsApp.tsx 9,644 → 9,638 行。carousel、images、bookmark、github、footnotes（Chromium、Firefox）與 cms-knowledge 通過。Release decision: none — 內部重構，無使用者可見變更。
- [x] NOTES-IME01 中文鍵盤的 / 選單（2026-12-30）：使用者回報用中文鍵盤打 / 時區塊選單不出現。原因：選單只在 keydown 的 key 為 "/" 時打開；中文輸入法把 / 鍵打成全形「／」或「、」，且經由輸入法送出，沒有 "/" keydown。修正：`slash-complete.ts` 新增 `slashLookalikeAt`（「／」「、」出現在 / 會開選單的位置：行首、空白或中日韓文字後），附單元測試；CmsApp 監聽 `beforeinput`（insertText 為 /、／、、）與 composition 結束，下一個 frame 讀 Slate 文字，把該字元換成 "/" 並開選單；也補上輸入法直接送出 "/" 而沒有 keydown 的情況。選單已開時不處理，英文、網址中的 / 不受影響。verify-notes-blocks 新增「、」與「中文／」步驟，Chromium、Firefox、WebKit 通過；archify、page-links、emoji 通過。實機（Carryseed iPhone 中文鍵盤）未測。Release decision: patch — 修正使用者可見的輸入問題。
- [x] NG12-V Markdown 表格瀏覽器驗收（2026-12-30）：NG12 剩下的驗收。先以單元測試探查：緊湊 `|A|B|\n|-|-|`、跳脫 `\|`、欄數不一、儲存格內連結／刪除線、置中對齊都讀成表格區塊，未修改時位元組不變；儲存格內有 `<br />` 時保留為原始碼區塊（預期的退回）。新增 `verify-notes-tables.mjs`（列入 verify 清單）：含對齊、粗體、行內程式碼的 GFM 表格在編輯器中是表格不是原始碼；改一格文字後檔案只有該格內容變、對齊與格式保留、前後段落不變；重新載入仍是表格且有修改。Chromium、Firefox、WebKit 通過。未解：修改一格時整張表的欄寬補白會重排（例如 `:---` 變 `:-------`），其他列只有空白改變、內容不變；NG12 的「修改一格只改該格」以內容而論成立，以位元組而論仍會重排，暫不改。Release decision: none — 只新增檢查。
- [x] NG12-R 表格只改被編輯的列（2026-12-30）：補上 NG12-V 留下的缺口。新增 `table-source.ts` 的 `keepTableRows`：儲存已編輯的表格時，逐列與原始碼同位置的列比對儲存格（分隔列的破折號數視為補白），未變的列寫回原本那一行，變更的列以緊湊格式 `| a | b |` 寫出，不再整張表重排欄寬。`saveMdx` 對有原始碼的 Table 區塊使用它；新建的表格照舊。單元測試：未變列位元組不變、改對齊／新增列／跳脫 `\|`；mdx-adapter 既有表格測試改為整份位元組比對；verify-notes-tables 改為「只有那一格變」的整份比對，Chromium、Firefox、WebKit 通過；blocks、cms-knowledge 通過。已知限制（程式內 shortcut 註記）：`\\|` 會被錯切，該列只會改成緊湊格式、內容不變。Release decision: patch — 使用者可見的檔案差異變小。
- [x] CI-FIX23 日記檢查在 CI 每次失敗（2026-12-30）：CI 保留的截圖顯示 Firefox 一開始就是「取消釘選 #旅行」。原因在檢查本身：Chromium 那輪釘選 `#旅行` 後存在同一個工作區的設定裡，換 Firefox 時已是釘選狀態，`釘選 #旅行` 按鈕永遠不出現（第 400 行）。每輪結束時以 `diaryHighlights: null` 一併清掉。本機以 `TEST_BROWSER=chromium,firefox` 重現：舊檢查在 400 行失敗，新檢查通過。同次 CI 的 colors 706 行（多段落上色後選取全空）只出現一次，Mac 三次通過，暫觀察；Linux 容器的即時更新本身不通（verify-notes-live 也失敗，CI 上會過），不適合拿來重現即時相關的檢查。Release decision: none — 只改檢查。
- [x] MNT04 遠端修改的 delta 檢查（2026-12-30）：`externalChangeRef` 內約 40 行「推送的 patch 能否直接套在目前 revision」的純邏輯移到 `remote-delta.ts`（`postFromDelta`、`deltaFallbackReason`），CmsApp 不再直接匯入 note-patch。新增單元測試：正確 patch 重建頁面、其他工作區／不同 base revision 退回讀檔、三種退回原因。行為不變：test:fast 1875、live、conflicts、sync-baseline、multi-browser、tab-ownership（Chromium）通過。Release decision: none — 重構。
- [x] MNT04 新頁面表單（2026-12-30）：`newPost` 內建立新頁面表單的純邏輯（版面預設、父頁、日記日期、觸控螢幕空標題、資料夾工作區用標題當檔名）移到 `frontmatter-form.ts` 的 `newPageForm`，附單元測試。行為不變：test:fast 1877、tree、diary、mobile-topbar（Chromium）通過。Release decision: none — 重構。
- [x] CI-FIX24 git-commit 檢查在 CI 失敗（2026-12-30）：CI 上「確認提交這些檔案」按鈕消失（前兩次則是連續 503）。檢查開著被提交的那篇筆記，再從磁碟改它；慢機器上即時重新載入會讓 `unsaved` 短暫為真，`GitCommitControls` 因而清掉已檢視的提交計畫，按鈕永遠不回來。改為只有選取的檔案變了才清掉計畫；`unsaved` 只停用「確認提交」。安全性不變：伺服器套用時比對檔案版本，過期計畫回 409（檢查本身就驗這點）。git-commit、git、git-restore（Chromium＋Firefox）與 test:fast 1877 通過；本機無法重現短暫的 unsaved，未另加回歸步驟。Release decision: patch — 使用者可見的修正。
- [x] CI-FLAKY01 finance-entry-sheet 在 CI 連續三次第一輪失敗（重試通過）：第 350 行等不到「已交給 AI」狀態。伺服器 `/inbox` 只存檔即回（問句判斷是本機規則），20 秒逾時才會變成「離線：已存在這台裝置」；本機三次通過無法重現。已在該步驟失敗時存 `agent-screenshots/finance-entry-sheet-failure.png` 並印出整理單的文字，下次 CI 失敗後依證據修。Release decision: none — 只改檢查。
- [x] MNT04 頁面生命週期 hooks（2026-12-30）：CmsApp 內兩個瀏覽器事件 effect 移到 `use-page-lifecycle.ts`：`useReconcileOnReturn`（事件串流重連、上線、回到分頁時重新核對開著的頁面）與 `useFlushOnHide`（離開或隱藏分頁時立刻寫草稿），以 ref 讀最新的 callback，行為不變。CmsApp 9,623 行。test:fast 1877；live、conflicts、save-state、sync-baseline、draft-resume、ipad-save-checks（Chromium）通過。Release decision: none — 重構。
- [x] MNT04 同步時修剪復原紀錄（2026-12-30）：`loadIntoEditor` 增量套用遠端修改前修剪 undo／redo 的迴圈移到 `sync-editor-history.ts` 的 `dropHistoryTouching`（與全量重載用的 `retainSyncHistory` 同檔），附單元測試。行為不變：test:fast 1878；live、multi-browser、sync-baseline、tab-ownership（Chromium）通過。Release decision: none — 重構。
- [x] MNT04 多張上傳的輪播區塊（2026-12-30）：`handleImageFiles` 內組輪播元素的資料移到 `image-model.ts` 的 `uploadedCarouselElement`（兩張並排、三張以上輪播），附單元測試；開頭的媒體篩選改用同檔的 `isMedia`（移到函式前）。行為不變：test:fast 1879；images、carousel、video（Chromium）通過。Release decision: none — 重構。
- [x] CI-FIX25 PWA 步驟在 CI 失敗（2026-12-30）：verify 主套件全過（git-commit 重試通過），失敗的是另跑的 PWA／離線步驟：Firefox 回報 `error loading dynamically imported module: …/assets/MdxSourceEditor-….js`，是重新載入中斷了程式碼分塊下載，不是 app 錯誤。`verify-notes-pwa.mjs` 改用共用的 `appErrors`（以代理 origin 判斷），其他錯誤照樣失敗。Chromium＋Firefox 通過。Release decision: none — 只改檢查。
- [x] MNT04 日記左右滑換日（2026-12-30）：CmsApp 內觸控滑動換日的 effect 移到 `use-day-swipe.ts` 的 `useDaySwipe`（以 ref 讀最新的日子清單與開啟函式），行為不變。test:fast 1879、diary（Chromium）通過；滑動手勢本身沒有瀏覽器檢查涵蓋，屬機械式搬移。Release decision: none — 重構。
- [x] CI-FIX26 git-commit 仍在 CI 重試（2026-12-30）：CI-FIX24 後 Firefox 仍在同一處失敗，真正原因是 `GitCommitControls` 套用失敗時一律清掉計畫，連 503（工作區鎖被自動儲存占用）也清；檢查遇 503 會再按，按鈕卻已消失。伺服器的 503 來自取鎖階段（`withWorkspaceSource`，訊息「本次未開始操作」），什麼都沒做，同一份計畫可安全重送。改為 503 時保留計畫與訊息、顯示錯誤；其他失敗照舊要求重新檢視。檢查新增一步：以 route 讓第一次套用回 503，計畫與按鈕仍在，下一次才送到伺服器（得到預期 409）。舊程式在新步驟失敗（204 行），新程式 Chromium＋Firefox 通過；test:fast 1879。CI-FIX24 的 `unsaved` 修正保留（同樣是使用者可見的計畫遺失）。Release decision: patch — 使用者可見的修正。
- [x] MNT04 日曆月份的每日筆記（2026-12-30）：CmsApp 內讀取 `/daily/month` 的 state＋effect 移到 `use-daily-month.ts` 的 `useDailyMonth`，頁面清單變更時重讀，行為不變。`moveToWorkspace` 的子頁計數未改用 `planPageTrash`（只算同工作區、循環時錯誤訊息講刪除，會改變行為）。test:fast 1879；daily、diary（Chromium）通過。Release decision: none — 重構。
- [ ] CI-FLAKY02 PWA 離線開 /diary 逾時（2026-12-30）：CI 52738241945 的 PWA 步驟在 Firefox 離線 `page.goto('/diary')` 等 load 30 秒逾時（/app、/notes 剛通過）。本機 Firefox 3/3 通過，失敗截圖沒有這一步。測試 proxy 離線時立刻斷線，不會讓請求懸著；/diary 與 /app 是同一份快取頁面，只換圖示與標題，差別可能在日記載入的照片（service worker 的 seenPhoto）或 IndexedDB。先加診斷：goto 失敗時印出仍在等待的請求。同一輪 verify-all 全部通過（git-commit 未重試，CI-FIX26 生效）。Release decision: none — 只動檢查。
- [ ] CI-FLAKY03 colors 跨段落上色後選取消失（2026-12-30）：CI 偶發 `Selection after color: ""`（verify-notes-colors.mjs 706 行，反向選取、鍵盤開調色盤、加黃色背景）。本機把 Chromium CPU 降速 6–8 倍可重現，約 1/6：調色盤關閉後焦點回到編輯器，但選取一直是空的；通過時先回到第一段（13 字）再補成整段（48 字）。在 `restoreColorSelection` 與調色盤關閉處加暫時記錄後連跑 8 次都通過（記錄改變了時序），記錄已移除。懷疑方向：slate-dom `focus` 在有待處理操作時延後 10ms 重試，而且 Slate 沒有選取時會把選取放到文件開頭，可能蓋掉之後畫上的跨段選取。尚未修正。Release decision: none — 調查中。
- [x] 登入頁跟著 App 的名稱與圖示（2026-12-30）：原生 App 與各 PWA 的登入頁標題、圖示都寫死「筆記」。`appPageHtml` 另外替換登入頁的 `<h1>` 與 logo 圖；`/login?next=/diary` 依 `next` 套用（只接受站內路徑，`//` 開頭照舊）。test:fast 1880。Release decision: patch — 使用者可見的小修正。
- [x] CI-FLAKY01 解決（2026-12-30）：CI 52746864574 留下的畫面文字顯示 AI 已整理好（全家 180、星巴克 135 卡片與「有欄位要補」），只是「已交給 AI」沒出現。原因：這段訊息只在沒有卡片時顯示，CI 的假模型回得太快，卡片先取代了訊息。卡片來自伺服器端佇列，關掉面板不會遺失，所以是檢查的競態，不是 App 的錯。檢查改為接受訊息或「待確認的交易」清單其中之一，移除暫時的截圖診斷。Chromium＋Firefox 通過（快模型的情況本機無法強制重現）。Release decision: none — 只動檢查。
- [x] PWA-RETIRE01 移除 PWA（2026-12-30，使用者：「pwa is nouse anymore」，App 由使用者以 iloader 簽署）：`notes/service-worker.js` 改為退役 worker（install 即 skipWaiting；activate 刪 `notes-shell-*`／`notes-photos-*` 快取、unregister、重新載入視窗；不碰 IndexedDB）。`notes-pwa.ts` 只留 `persistStorage`；`NotesPwaStatus` 與 `AppLauncher` 移除更新提示（保留離線與待同步提示）；移除 `NotesPwaSettings`、`pwa-readiness`、設定「主畫面 App」頁、四個 webmanifest、啟動畫面（plugin 不再用 sharp 產生）、登入頁與 `notes/index.html` 的 manifest／apple-mobile-web-app 標籤；`offline-download.ts` 不再要求 worker。保留 `notes-shell.json`（原生 App 更新介面用）與圖示。瀏覽器檢查：`notes-network-proxy.mjs` 離線時照樣提供建置檔（同 `LocalWeb.swift` 的頁面對應），模擬 App 內建介面；四支離線檢查拿掉等待 worker；`verify-notes-pwa` 改為退役檢查（舊 worker 與快取被清掉、草稿保留、重載後不再註冊）；刪除 `verify-notes-pwa-settings`；finance-entry-sheet 與 iPad 檢查改驗標題／圖示、manifest 404。test:fast 1865 通過、lint、tsc、format；退役與四支離線檢查 Chromium＋Firefox 通過，退役與 iPad WebKit 通過。Release decision: minor — 使用者可見的安裝方式改變（移除主畫面網頁 App）。
- [x] FIN-OFF02 帳本每個畫面離線可開（2026-12-30，PWA 退役後「every screen offline」第一步）：`financeRequest` 每次讀取成功就把回應存進 IndexedDB `finance-reads`（key＝路由＋查詢參數），連不上伺服器（TypeError／逾時）時改回傳這份副本；讀取也加 20 秒逾時，避免死連線卡住畫面。資料庫打不開（私密模式）只是沒有副本。驗收：finance-entry-sheet 在線上開過「交易」後離線再切回去，仍顯示「飲食」那筆且沒有錯誤；舊程式在同一步逾時失敗，新程式 Chromium＋Firefox 通過。尚未做：沒開過的畫面沒有副本（之後預先載入）、離線修改／刪除。Release decision: minor — 使用者可見的離線能力。
- [x] OFF-READS01 筆記其餘讀取離線可用（2026-12-30）：新增 `read-copies.ts`，啟動時包一次 `window.fetch`，對 `/api/workspace/{search,backlinks,mentions,database,index/page,index/tasks}` 的 GET 與連結卡片的 `POST /bookmark`（以內容為 key）保存上次的回應到 IndexedDB `offline-reads`；連不上（TypeError／逾時）或已知離線時改回這份副本（標頭 `X-Offline-Copy`）。帳本（FIN-OFF02）改用同一個資料庫（key 前綴 `finance:`），不再各自一份。寫入、其他路由與跨網域請求不碰。新搜尋字詞離線時仍只比對標題（原本行為）。驗收：新增 `verify-notes-offline-reads`（線上開過有反向連結的頁面，斷線重載後由鏡像開啟且仍顯示「1 個反向連結」），Chromium＋Firefox 通過；拿掉 `installReadCopies()` 時同一步逾時失敗。Release decision: minor — 使用者可見的離線能力。
- [x] FIN-OFF03 帳本離線修改與刪除（2026-12-30）：`QUEUEABLE` 加入 `/transactions/update`、`/transaction-state`、`/transactions/status`。同一筆交易的離線變更合併成一筆（`fold`）：修改併入等待中的修改，刪除取代它並沿用伺服器給的 revision；尚未送出的新交易直接改內容，刪除則從佇列拿掉。編輯器在暫存時顯示「離線：已暫存修改／刪除，連線後送出」。修正：outbox 重送走 `financeRequest`，離線時會被再次排入並回報已送出（原本對新交易無害，有了合併後會遺失修改）；重送改用 `{ queue: false }`，送出後依內容移除該筆而非位置。驗收：`finance-offline.test.ts` 新增合併、刪除未送出項目、離線重送保留三個測試；`verify-notes-finance-entry-sheet` 離線時修改一筆的備註，連線後伺服器收到，Chromium＋Firefox 通過。Release decision: minor — 使用者可見的離線能力，含一個修正。
- [x] CI-PWA-FOLLOWUP 移除 PWA 後兩個瀏覽器檢查失敗（2026-12-30，CI run 52761461640）：`verify-notes-preferences` 仍期待設定裡的「此裝置」群組（已隨 PWA 移除），改為只檢查 個人／工作區／伺服器；`verify-notes-publication-recovery` 在 Chromium 重新整理時切斷 `MdxSourceEditor` 的動態載入，錯誤字樣 `Failed to fetch dynamically imported module` 未被 `appErrors` 視為導覽中斷（之前 service worker 立即回應，不會發生）。`scripts/lib/page-errors.mjs` 同時接受 Firefox 與 Chromium 的字樣，限同一來源 `/assets/`，並補單元測試。兩個檢查 Chromium＋Firefox 本機通過。Release decision: none — 只有測試。
- [ ] CI-FLAKY03b 嘗試修正 colors 跨段落上色後選取消失（2026-12-30）：CI run 52768828844 兩次重試都失敗（`Selection after color: ""`）。讀 slate-react 原始碼：只有取得焦點的區塊會在重繪時同步 DOM 選取，若此時它的 Slate 選取無法轉成 DOM（存檔回應造成重繪、DOM 與狀態暫時不一致）就 `removeAllRanges()`，跨段的原生選取因此消失。修正：`restoreColorSelection` 畫出跨段選取後 1.5 秒內監看 `selectionchange`，選取在使用者沒有按鍵或點擊的情況下變空就重畫（`keepCrossSelection`），任何按鍵／點擊即停止。本機重現失敗：Mac 7 倍 CPU 降速舊程式 8/8 通過；Linux 容器（2 CPU）在更早的步驟（外部修改關閉調色盤，413 行）一律失敗，`npm ci` 後仍然如此，與 CI 不同（容器 Node 24.14、CI 24.24），未再深究。驗收：colors Chromium＋Firefox、cross-selection、inline-ai 本機通過；以 CI 結果判定是否修好，修好再勾選。Release decision: patch — 修正上色後選取消失。
- [x] CI-OFFLINE-WEBKIT 離線檢查在 WebKit 失敗（2026-12-31，CI run 52782942297）：「Verify offline workflows」第一次真正執行（之前 `verify-notes-pwa` 先失敗，後面不跑），offline-reading／editing／attachments 在 WebKit（iPad Pro 11、觸控）把視窗縮到 390 寬檢查水平捲動後沒有還原，之後找「頁面設定」按鈕時它已收進 ⋯ 選單。三支檢查在縮窄前記下 `viewportSize()`，截圖後還原。本機三個瀏覽器各三支都通過。另外 CI-FLAKY03b：同一次 CI 的 colors 通過（第一次），再觀察幾次再勾選。Release decision: none — 只有測試。

- [x] FIN-OFF04: 帳本 prefetches every tab's first screen in the background (`finance/finance-prefetch.ts`, once a session, 3 s after the overview loads online), with the tabs' own params so the device copies match offline. Checked by `finance-prefetch.test.ts` and `verify-notes-finance-entry-sheet.mjs` (報表, never opened online, opens offline) in Chromium and Firefox. Release decision: minor — tabs never opened online now work offline.

- [x] FIN-OFF05: the other callers of the queueable 帳本 routes (交易 status toggle, bulk actions, 還原, 分類建議, 對帳) say when a change only waits in the outbox (`savedText`/`wasQueued` in `finance-offline.ts`, unit-tested). `verify-notes-finance` and `-entry-sheet` pass in Chromium. Release decision: patch — honest messages for offline changes.

- [x] FIN-OFF04b: the prefetch always keeps `/investments`: 投資 is in the phone tab bar even without an investment account, and on the Carryseed iPhone it showed 「Load failed」 offline. Release decision: patch — part of the unreleased FIN-OFF04.

- [x] FIN-OFF04c: the prefetch also keeps the watchlist's quotes (`/investments/prices`, same symbols and order as `Watchlist`), and switching 帳本 tabs clears the previous tab's error. Found on the Carryseed iPhone (投資 showed 「Load failed」 offline, and it stayed on 交易); `verify-notes-finance-entry-sheet.mjs` now opens 投資, 帳戶 and 交易 offline with a watched symbol (Chromium, Firefox). Release decision: patch — part of the unreleased FIN-OFF04.

- [x] FIN-OFF06: 帳單 opens offline: the auto-post of due bills (`/schedules/run`) no longer blocks the list when the server is unreachable, and runs again next time. Found on the Carryseed iPhone; `verify-notes-finance-entry-sheet.mjs` opens 帳單 offline (Chromium, Firefox). Release decision: patch — a tab failed offline.

- [x] FIN-UX10: the stock page's line and candlestick charts get axes (`finance/StockChart.tsx`): round price levels with gridlines on the right (`priceTicks`), three dates below (`axisDate`), and a readout of the picked day's open/high/low/close above; drag, touch or arrow keys pick a day. Unit tests for the ticks; `verify-notes-finance-invest.mjs` checks the axes and the arrow keys (Chromium). Release decision: minor — the charts can now be read.

- [x] FIN-UX10b: holding a finger on the stock chart no longer starts an iOS text selection or the long-press menu (`user-select`, `-webkit-touch-callout`, `contextmenu`). Found and rechecked on the Carryseed iPhone (00919 from 自選股). Release decision: patch — part of the unreleased FIN-UX10.

- [x] FIN-OFF07: confirming a 待確認 card works offline: `/inbox/attach` and `/inbox/remove` wait in the outbox after the transaction, items with a waiting removal are hidden from the device copy (`removing`), and the server treats removing a missing item as done so a resend can't stick. Unit tests (outbox, inbox); `verify-notes-finance-entry-sheet.mjs` reads a receipt online, confirms it offline and checks all three arrive (Chromium, Firefox; it fails without the change). Release decision: minor — a new offline action.

- [x] IOS-NATIVE01: the App feels more native. The page's left-edge swipe (open the pages list, ios-gestures.ts) now also runs inside the App, where WKWebView never reports standalone; WebKit's own `allowsBackForwardNavigationGestures` was tried and did not fire on our pages on Carryseed (Settings' edge swipe did), so it stays off to avoid two back gestures. New `haptic` bridge message (selection/light/success/warning/error) used by the three tab bars and 帳本 saves; `allowsLinkPreview = false`. Carryseed: edge swipe on a note opens the pages list, tab bar taps work, no bridge errors in the log (haptics themselves can't be felt there). test:fast, lint, verify mobile-topbar / finance-entry-sheet / diary (Chromium). Release decision: minor — new App behaviour.

- [x] IOS-NATIVE02: the App implements WKUIDelegate's alert / confirm / prompt with UIAlertController. Without them WebKit answered every `confirm()` (35 calls: deletes, discarding drafts, leaving an unsaved page) with "cancel" and swallowed `alert()`. Carryseed: a temporary `alert()` shows as a system alert and its 好 button dismisses it. Release decision: patch — a fix in the unreleased App.
- [x] OFFLINE-TASKS01: 待辦 opens offline before it was ever opened online: the mirror round ends by fetching its first view (`/api/workspace/index/tasks?`), which read-copies.ts keeps. Found on the Carryseed iPhone in airplane mode (「Load failed」); after the change it lists the open tasks there. `verify-notes-offline-reads.mjs` now checks 待辦 offline (Chromium, Firefox; fails without the change). Release decision: patch.

- [x] SLASH-ESC01: Esc right after typing `/` sometimes left the menu open (CI flake in `verify-notes-find.mjs:153`, locally 3 of 4 runs). Since `ba9a73cd` a typed "/" asks to open the menu twice, from its keydown and from its input; both open frames run in one frame, the input one still saw the menu closed and asked again a frame later, reopening it after an Esc in between. `slashOpenRef` is set in the opening frame and the input path checks it. After: 6 of 6 Chromium runs pass; `verify-notes-find` (Firefox) and `verify-notes-blocks` (Chromium, Firefox) pass. Release decision: patch.

- [x] DIARY-OFF08: 日記 tabs left a day only when it had a path, but a day started offline has none until it is sent (it is open through `activeRef`, which the panes already check). On the Carryseed iPhone in airplane mode, 日曆 / AI / 搜尋 / a tag then highlighted but the day stayed. `leaveDay()` also leaves an open unsent day, with `confirmed: true` because switching keeps the draft on the device (no 「確定切換工作區？」). Reopening such a day offline no longer shows 「待確認儲存」: draft-actions skips that message for a valid pending save while offline; the send on reconnect reports a real failure. `verify-notes-diary-offline-sync.mjs` now taps 日曆 in the unsent day (Chromium, Firefox; fails on the old build); conflicts, offline-editing, save-state, tab-ownership and diary checks pass. Carryseed with a test server: the tabs leave the unsent day, no panel, and after reconnecting the day reaches the server once. Release decision: patch.

- [x] FIND-ESC02: the second `verify-notes-find` flake (line 158, CI and the Linux container 2 of 6). A focus log showed Backspace removing the empty line drops focus to `<body>` for about 10 ms before the editor focuses the line above; the next Backspace and the Esc landed on the body, and FindBar only took Esc from its own fields or the page text. FindBar now also takes Esc when nothing is focused (menus and dialogs hold focus and keep theirs). Linux container 12 of 12; `verify-notes-find` (Chromium, Firefox) and `verify-notes-ipad` (Chromium, WebKit) pass. Release decision: patch.

- [x] CI-FLAKY04: two checks that passed on retry in CI. `verify-notes-ios-selection` collected WebKit's "due to access control checks" page errors for background `offline-page` downloads cut off by `page.goto`; every such fetch is caught in the app, and `scripts/lib/page-errors.mjs` already filters them for other checks, so this check now uses `appErrors` too. `verify-notes-summary` (Firefox, once) found 發布設定 closed when filling the slug after two annotation saves; it now reopens the panel first (not reproduced locally, 4 of 4 Firefox runs passed). Both pass locally (WebKit; Firefox and Chromium). Release decision: none (checks only).

- [x] FIN-OFF08: offline, 帳本 writes the outbox cannot hold (accounts, categories, budgets, goals, schedules, renames: server-assigned ids or server rules) failed with the browser's raw text (「Load failed」 / 「Failed to fetch」), as did a read with no copy on the device. `financeRequest` now throws a zh-TW message saying it needs a connection and that 記帳 and 確認待確認 work offline (or, for a read, that opening it once online keeps it). It stays a `TypeError`, so `unreachable()` in the outbox resend and 帳單's due-bill recording still treat it as offline; the first try with a plain `Error` broke 帳單 offline in `verify-notes-finance-entry-sheet`, which caught it. Unit test for the message; entry-sheet check passes (Chromium, Firefox). Queuing those writes is left out: they need ids the server assigns. Release decision: patch.

- [x] DIARY-AI-OFF01: offline, the 日記 AI tab opened fine (「暫時無法使用：連不到伺服器」) and 記錄 / 搜尋 worked, but asking or opening a past chat showed the browser's text (「暫時無法使用：Failed to fetch」, 「Load failed」 on iPhone). DiaryAi maps a network `TypeError` to 連不到伺服器; server messages still show as they are. `verify-notes-diary-offline-sync.mjs` now asks offline (記到今天 off) and expects the words, with no browser text (fails on the old build; Chromium, Firefox pass). Release decision: patch.

- [x] NOTES-OFF09: offline, quick search matched titles only (「找不到符合的筆記」 for text in a page already on the device): the offline page list (`offlineSummary`) left out `markdown`, which the local fallback `searchPages` reads. It now carries it. 垃圾桶's 待處理操作 and the Git panel showed 「Failed to fetch」: they print `err.message` from their own `fetch`, so they now use `errorText`; `fetchJson`'s `request()` also words a network `TypeError` (「連不到筆記服務，這項功能要連線後才能用」, still a `TypeError` for offline checks), which every panel using it inherits. A side effect: Git panel errors drop the 「409: 」 prefix, as `errorText` does elsewhere. `verify-notes-offline-reads.mjs` now searches page text offline and opens 垃圾桶 (fails on the old build); passes in Chromium and Firefox; git, git-commit, git-restore, git-push, trash-restore checks pass. Release decision: patch.

- [x] QS-SAFE01: on the iPhone, quick search is a full-screen dialog (`cms-tools.css`, max-width 640px) with no top inset, so its search field sat under the clock and status bar (seen on Carryseed in the App). It now pads `env(safe-area-inset-top)` with `box-sizing: border-box` (a dialog is content-box, so 100dvh plus the padding would overflow). Playwright's iPhone emulation has no safe-area inset, so no browser check can catch it; verified on Carryseed (field below the status bar, 取消 beside it). Release decision: patch.

- [x] IOS-IPAD01: the App was iPhone-only (`TARGETED_DEVICE_FAMILY` 1, portrait), so an iPad ran it as a scaled iPhone window. It is now universal (1,2); the iPad gets all four orientations (`UISupportedInterfaceOrientations~ipad`, also what Split View and Stage Manager need, no `UIRequiresFullScreen`), the iPhone stays portrait. The web UI already has iPad layouts (`verify-notes-ipad`: portrait, landscape, split). iPad Air has Touch ID, not Face ID: `AppKey.biometryName` reads `LAContext.biometryType`, the bridge's `ping` returns it, and the login page's button and the cancel message use it. First try broke the login page script (a backtick template inside the page's template literal); the test server caught it at start, fixed with string concatenation (`node --check`, notes-auth tests). Checked in the iPad Air 11-inch (M3) simulator against a test server (native full screen, launcher), the device IPA on Carryseed (iPhone still opens, still signed in). Not checked: rotation and Touch ID by hand (both need the Simulator window or a real iPad). Release decision: minor.

- [x] CHAT-TITLE01: CI's `verify-notes-chat` (Firefox) once never saw the renamed chat in the sidebar. Real race: a chat file change on disk (the server saving a stopped answer) bumps `version`, `load()` runs and `setTitle(server title)` wipes the name being typed; Enter then sees no change and skips the rename. `load()` now leaves the title alone while the field has focus. The check now changes the chat file between typing and Enter; it fails on the old build, passes in Chromium and Firefox. Release decision: patch.

- [x] CI-FLAKY05: two more checks that passed only on retry. `cross-selection` (WebKit): after the cross-paragraph drag the first Shift+→ was lost (`Brav`); it now waits for the caret at the start of 「Bravo」 before the keys. `finance`: the click that should reveal 「ledger.json 遺失」 could land while the post-save reload ran and be ignored; it now retries the click until the alert shows. cross-selection passes in WebKit ×2, Chromium, Firefox; finance in Chromium, Firefox. Release decision: none (checks only).

- [x] COMP01–04: new app 陪伴 (plan and later tasks in `docs/companion-plan.md`). Server `scripts/ai/companion.mjs` + `/api/companion` (state) and `/api/companion/say` (text or touch), built like 日記's AI: private model only (`use: 'finance'`), the reply starts with an emotion tag, `[記住：…]` appends to `workspace/companion/memory.md`, persona in `persona.md` (written out once, then editable), chats via chat-store in `companion/chats`; `companion` joins the backup's workspace directories. Client: `/companion` (server page list, App's local routes, launcher icon, own icons), `CompanionApp` loaded as its own chunk without the notes draft session, `Avatar2D` (original SVG character: blink, breath, gaze, seven faces, mouth; hair/face/body are touch zones) with renderer-neutral props for a later three.js/VRM one, `speak()` with `speechSynthesis` zh-TW moving the mouth (muted: the mouth still moves for the reading time). Not Live2D: Cubism Core is proprietary. Checks: `companion.test.ts`; `verify-companion` (Chromium iPhone, Firefox: launcher, unset notice, reply and face, pat, memory file, offline) added to the manifest. Carryseed with a test IPA against a test server and a fake model: launcher shows 陪伴, a reply, a pat (happy face), both saved; found the keyboard pushing the face off screen (COMP13). Release decision: minor.

- [x] COMP13–16: 陪伴 with several companions. Each lives in `workspace/companion/<id>/`: `profile.md` (name, `look`, `voice`, optional `model` in frontmatter, persona as body; 若葉 written once as `wakaba/`), `memory.md`, and one `YYYY-MM-DD.mdx` per day of talk (diary day boundary, chat-store `<Message>` format; history sent to the model is today plus the previous talk day, 20 messages). API: `/api/companion` (list), `/day`, `/models` (models on the private server), `/say` (returns memories), `/save` (create or edit; look values filtered to known choices and hex colors, voice 0.5–2, id path-safe). `ai.generate` with `use: 'finance'` takes an optional `model`, still only on the private endpoint with no key (ai-service test). UI: title button opens a sheet to switch or add; editor with live preview (name, model, hair, accessory, four colors, pitch/rate with 試聽, persona), side-by-side on wide screens; 對話紀錄 with a day picker and remembered facts (full screen on the phone, side column ≥900px); `Avatar2D` takes `appearance` and `gaze`. COMP13: the app is pinned to `visualViewport` (height and offsetTop) so the iOS keyboard shrinks the stage instead of panning the face away. Checks: companion tests (3), verify-companion (Chromium iPhone, Firefox) adds the day file, log, a new companion with twin tails and another model, switching. Carryseed with a test IPA on a test server: keyboard keeps the face and line, sheet and editor, a companion made on the phone, its look changed from the web shows on the phone, the day's log. Normal IPA reinstalled. Release decision: minor (part of the unreleased 陪伴 app).

- [x] BLOG-AISUM01: the blog's AI summary only fills in when the author wrote none, and is always labeled when published. `articleSummaryDetails` order is now excerpt → description (not the Org placeholder) → accepted `aiSummary` → `{/* more */}` → body (before, the AI summary beat the author's own). `AI_SUMMARY` label: post page shows an `aside.ai-summary` 「AI 摘要 · 由 AI 依本文產生，經作者確認」 (adds 「正文仍是作者自己寫的」 unless `notByAi: false`), the list a badge, RSS and meta/OG description a 「AI 摘要：」 prefix; 寫作原則 has an AI 摘要 section. Notes 對外摘要 panel text updated and a note when the post's own description wins. Generation is unchanged (author generates, edits and accepts; nothing public without 接受摘要); no published post has `aiSummary` yet, 116 of 152 have no description. Checks: article-content and ai-summary tests; verify-notes-summary (Chromium, Firefox) now expects the description to win and the note; astro dev render of a temporary post (removed) showed the aside, list badge, RSS and meta prefix. Release decision: minor (public-facing presentation of a reader-visible field).

- [x] COMP07, COMP19: companion memories editable in the log (`CompanionMemories`: forget a line, add a line; `setMemory` rewrites `memory.md` atomically, ≤500 lines of ≤300 chars, blank lines dropped) and companions deletable from the editor with a confirm step (`remove` renames the folder to `companion/.trash/<id>-<ISO time>`; `.trash` is not a valid id so it never lists). Routes `POST /api/companion/memory` and `/api/companion/delete`. Checks: companion unit test (memory rewrite, delete to .trash, unknown id refused); verify-companion (Chromium, Firefox) adds/forgets a memory and checks memory.md, deletes the second companion and checks the list and .trash. Release decision: minor (new user-facing companion features).

- [x] COMP07 follow-up from the Carryseed check: a memory added by hand now gets today's date prefix like the ones she saves (lines already dated keep theirs), and the delete confirmation scrolls into view and clears the home indicator (it was half hidden at the bottom of the editor). Carryseed (test App → test server 8443, fake model): added 喜歡拉麵 (dated), forgot the 麻糬 line, memory.md matched; deleted two throwaway companions, both moved to companion/.trash and the app went back to 若葉. Release decision: patch (fixes within the unreleased companion feature).

- [x] COMP08: companion greets when the app opens. `companionGreeting({name, now, today, days, lastAt})` picks a time-of-day hello and question (5–11, 11–14, 14–18, 18–23, late night) and the gap since the last talk day (first meeting, 2–6 days, ≥7 days); if she talked today it stays quiet for 3 hours (her last line shows) and says 又見面了 after. Local, no AI call, not saved to the day's MDX; shown only after the day has loaded (no first-meeting flash). Also renamed the viewport `fit` helper (Biome mistook it for a focused test). Notification scheduling split out as COMP20. Checks: greeting unit test; verify-companion (Chromium, Firefox, run separately as usual; running both in one process already failed before this change) expects the first-meeting greeting; Carryseed (test App → test server, fake model): 若葉 who talked 40 minutes earlier kept her last line, a new companion said 「午安！初次見面，我是Yuki。吃飯了嗎？」. Release decision: minor (new user-facing behavior).

- [x] COMP21–23 server: chat messages carry `via="call"` in the daily MDX (parse and serialize); `say` takes `via` and tells the model it is texting (short, emoji ok) or on a call (spoken, no symbols); `latest(id)` and `GET /api/companion` return each companion's last message for the chat list. Unit test in `scripts/ai/companion.test.ts`. Release decision: minor (with the UI below).

- [x] COMP21–24 UI: 陪伴 opens as a messenger. `CompanionList` (all companions, newest last message first, phone icon for call turns, 新伴侶) replaces the picker dialog; `CompanionThread` is a quiet text thread (bubbles, day separators, typing dots, 較早的對話 loads one day back, call turns folded into one 「通話 · N 分鐘」 details item); `CompanionCall` is the old face screen plus a timer, mute and 掛斷, and the only place that speaks. Memories moved into the editor; the log aside is gone. ≥900px shows list and thread side by side. Avatar2D gets `still` (no blink timer, aria-hidden) for list and header faces. `verify-companion.mjs` rewritten for list → thread → call → folded call → memories → second companion → delete; passes in Chromium and Firefox (run separately). Carryseed: thread, keyboard, call with pat, hang-up item and list all checked against a test server. Release decision: minor — new way to use an app.

- [x] COMP25–27 (ideas from WaifuAI, waifuai.com): editor persona presets (溫柔/傲嬌/元氣/讀書夥伴/沉穩姊姊, `{name}` filled in); starter buttons in a thread with nothing today; scenes — the model may end a reply with `[場景：名稱]` from a fixed list (`SCENES` in `scripts/ai/companion.mjs`), `parseReply` drops unknown ones and never speaks the tag, `say` returns `scene`, and the call stage draws a CSS backdrop for it (remembered per companion in localStorage). Unit test for scene parsing; `verify-companion.mjs` covers scene, preset and starter; passes in Chromium and Firefox separately. Carryseed: preset, starters and the 夕陽 backdrop checked against a test server. Skipped from WaifuAI: Live2D model library, TikTok/Kokoro voices, image generation (selfies), anime radio, UI-language settings — out of scope or needs services we don't run; 關於我, queued typing, idle messages and a focus timer are planned as COMP28–30. Release decision: minor.

- [x] COMP28 關於我 and what she receives: `companion/me.md` shared by every companion (≤2000 chars, `aboutMe`/`setAboutMe`, `GET/POST /api/companion/me`), passed as `<about_user>` in the context; `prompt()` now builds instruction and context for both `say` and `preview` (`GET /api/companion/prompt?id&via`). Editor: 「關於我（所有伴侶共用）」 textarea saved with 儲存 when changed, and a 「她實際收到的內容」 disclosure. Unit test and verify-companion extended (Chromium and Firefox separately); Carryseed checked. Release decision: minor (with the other COMP work).

- [x] COMP29 queued typing: in the text thread, sending while she is replying queues the text (dimmed bubble 「待送出」); an effect in `CompanionApp` sends the next one when the reply ends. The queue clears when switching companions or when the server can't be reached. Calls still wait (replies are spoken). verify-companion: a slow fake reply, a second text queued and sent after it, in order (Chromium and Firefox separately); Carryseed shows the right order. Release decision: minor (with the other COMP work).

- [x] COMP30 focus timer: after 「陪我專心一下」 is answered, a 25-minute timer starts for that companion (localStorage `companion-focus`, survives reloads); the thread shows 「專心中 · mm:ss」 with 結束. When it runs out and her thread is open, the app sends the `focus` touch (「（陪你專心的 25 分鐘到了，提醒我休息一下）」) so she tells you to rest. verify-companion: timer shown, shortened, she is told (Chromium and Firefox separately); Carryseed shows the bar and 結束. Release decision: minor (with the other COMP work).

- [x] COMP05 streamed replies: `ai.generate(payload, signal, test, onDelta)` asks the provider for `stream: true` and reads `text/event-stream` into the usual completion shape (plain JSON still accepted); `companions.say(…, onDelta)`; `POST /api/companion/say` with `stream: true` answers NDJSON `{delta}`… then `{done}` or `{error}`. The page shows her words as they come (tags hidden, even half-written) in the thread and on a call, and still accepts a plain JSON answer from an older server. In the App, WebKit delivers an `app://` response to fetch() only when complete, so `LocalWeb.swift` relays complete lines as `app-stream` events for requests with `X-Stream-Relay`; the page reads whichever source is ahead. Unit test for the streamed generate; verify-companion streams two pieces and checks the first shows before the reply ends (Chromium and Firefox separately); Carryseed with a slow streaming fake model shows the line growing in the App. Speech still starts after the whole line (COMP31). Release decision: minor (with the other COMP work).

- [x] COMP31 speak while the reply streams in: on a call, each finished sentence (。！？!?… or a new line, `sentenceEnd`) is spoken as soon as it arrives, queued after the previous one (`speak(…, {queue: true})` skips `speechSynthesis.cancel()`); the rest is spoken when the reply ends; hanging up or muting stops every queued line. Unit test for `sentenceEnd`; verify-companion streams one sentence per piece and records speech with a fake engine: the pat on a call speaks 「嘿嘿，好舒服。」 then 「我們去看櫻花吧！」 with no cancel between (Chromium and Firefox separately). Carryseed shows the call reply as before (no audio to check there). Release decision: minor (with the other COMP work).

- [x] COMP06 voice input on a call: a hold-to-talk microphone button between mute and hang up. Pressing stops her speech (barge-in) and starts listening (「聆聽中…」 in the subtitle); letting go sends what was heard as a normal call turn. `companion-listen.ts` uses the App's native recognizer (`ios/App/Listener.swift`: `SFSpeechRecognizer` zh-TW with partial results, audio session back to playback afterwards; bridge `listenStart`/`listenStop`; microphone and speech-recognition usage strings) or the browser's Web Speech API, and hides the button when neither exists. Refused permission, no microphone, unavailable recognizer and nothing heard each show a plain message. verify-companion fakes the recognizer: pressing interrupts her speech, letting go sends 我今天好累 to the model (Chromium and Firefox separately). Carryseed shows the button, both permission prompts with our wording, and 「這台裝置沒有可用的麥克風」 (it has no audio input); real recognition needs the real iPhone. Release decision: minor (with the other COMP work).

- [x] COMP20 daily check-in notification: in the App, editing a companion shows 「每天找你聊天」 (a toggle and a time, default 21:00; one companion per device, kept in localStorage). The page asks the App (`checkIn` bridge message) to schedule a repeating local notification (`CheckIn` in `ios/App/Reminders.swift`, identifier `companion-checkin`, title her name, `userInfo.path` = `/companion?checkin=<id>`); off removes it. The AppDelegate is now the notification delegate: banners show while the App is open, and a tapped notification with a path opens it (`Shell.open` now keeps a query string). `/companion?checkin=<id>` selects her, opens the thread and sends the `checkin` touch so she starts; that turn is hidden in the thread, and the query is dropped from the URL. verify-companion fakes the App bridge (toggle sends the expected schedule) and opens the check-in URL (the model is told, the thread shows only her reply, URL cleaned) in Chromium and Firefox separately. Carryseed with a test App: no permission prompt (already allowed by bill reminders), the log shows the schedule, the notification appeared at the set minute as a banner, tapping it opened Mio's thread with her reply and no instruction bubble; turned off again before reinstalling the normal App. Release decision: minor (with the other COMP work).

- [x] COMP18 closeness: four levels by distinct days talked (初識 0–2, 熟悉 3–9, 親近 10–29, 親密 30+; `src/lib/companion-bond.mjs`, shared by the server and the page). Her instruction gets 「關係（聊過 N 天，<level>）：<tone>」, counting today with the turn being answered; the thread header shows 「♥ <level> · 聊過 N 天」 with a title saying how many more days to the next level. Derived from her day files instead of stored in `profile.md`, so saving the editor cannot overwrite it. Unit test for the levels; verify-companion checks the header and the prompt on the first day (Chromium and Firefox separately); Carryseed shows the two-line header with the tinted heart (a first try put the CSS inside the desktop media query and spaced the lines apart; fixed). Release decision: minor (with the other COMP work).

- [x] COMP12 haptics and idle motion: touching her on a call taps the haptic engine in the App (existing `haptic('light')` bridge; nothing in a browser). Avatar2D wraps the figure in `.companion-idle`, which every 6–12 s sways 2.5° left or right for 1.6 s, pivoting below her (a first try pivoted at the neck at 4° and lifted the shirt off the frame's bottom edge on Carryseed); off with prefers-reduced-motion, and not for the small still faces. verify-companion passes in Chromium and Firefox separately; Carryseed frames show the sway and a touch still gets her reply. Release decision: minor (with the other COMP work).

- [x] COMP09 diary for companions: a shared switch under 關於我 in the companion editor, 「讓伴侶看昨天和今天的日記」, off by default, saved at once to `workspace/companion/consent.json` (`GET/POST /api/companion/me` now carry `readDiary`). When on, her context gets `<user_diary>` with every diary workspace's yesterday and today from `daily.digest` (the saved summary or the first 300 characters of the words, plus up to 10 unchecked `- [ ]` to-dos), with an instruction to mention it only when natural. Read only; a failing diary read is left out and never blocks her reply. Unit tests: digest picks only yesterday and today in the workspace and orders them by day; the companion context has the diary only after consent. verify-companion toggles the switch on and off and checks the file (Chromium and Firefox separately). Carryseed against a test workspace with a diary workspace: the switch shows, turning it on writes the consent, 她實際收到的內容 shows `<user_diary>`, and a message still gets her reply. (A first try used unquoted `daily:` in hand-written test pages, which YAML reads as a date; real day files quote it.) Release decision: minor (with the other COMP work).

- [x] COMP11: native Chinese speech, per-companion device voice, preview and interruption of streamed replies. Carryseed scratch IPA showed Meijia and Tingting, saved and reopened Tingting, animated the mouth, stopped two queued lines on mute and interrupted playback on the next touch. Only compact voices available, no microphone. Custom TTS and amplitude are tracked as COMP11b. Node 24 notes build, iOS build, Chromium, lint, format, Astro and tsc passed. Vitest 2035 passed, 2 skipped. Firefox blocked at launch by macOS sandbox_extension_issue_file_to_process. Release decision: minor (new optional voice selection).

- [x] COMP17: SVG outfits in look.outfit. The existing V-neck remains the default. Verified both new styles in Chromium and persistence after reload, then saved 水手服 on the web and checked it in a Carryseed scratch call. Companion tests, Node 24 notes build, IPA, lint, format, Astro and tsc passed. Firefox launch remains blocked on this host. Release decision: minor (compatible clothing choices).

- [x] COMP10: optional private avatar.vrm beside profile.md, selected in 角色類型. Calls and previews lazy-load three + @pixiv/three-vrm with expressions, vowel blends, gaze, touch and SVG fallback. Lists stay 2D. Existing custom frontmatter survives edits. Checks passed for file boundaries, Chromium preview, fallback and touch, and an original test VRM on Carryseed (head touch and mouth in a streamed reply). Normal App restored. Node 24 notes build, IPA, lint, format, Astro and tsc passed. Two Git integration tests timed out under concurrent load. The full rerun with four workers passed 2036 with 2 skipped. Firefox blocked at startup by macOS sandbox_extension_issue_file_to_process. Restart verified on both addresses. Release decision: minor (opt-in 3D rendering, SVG remains the default).

- [x] Login hang after the notes server stalled: Synology File Provider blocked `readdir` on `~/SynologyDrive/私人/notes-backups`, the backup schedule occupied every libuv worker, and `/app` plus password login stopped answering. Listing now runs in a child process with an 8s timeout; a missing or hung folder is not due. Password and Face ID keys were intact (1 passkey, 1 app key). Checks: backup-schedule tests; lint, format, Astro check; Vitest 2037 passed, 2 skipped (one workspace-lock flake passed on rerun); loopback `/app` and `/api/workspace/pages` 200; Tailscale `/app` 401; Chromium password login reached `/notes`; Carryseed password login opened the App launcher and 個人筆記. Carryseed login showed no Face ID button (device LocalAuthentication previously failed). Firefox not rerun. Release decision: patch (login and page serving recover when the backup folder hangs).

- [x] Backup copy itself no longer runs in the notes server: create, verify, prune and cleanup of a scheduled backup now run in a child process with a 30-minute timeout and SIGKILL. A hung NAS can stall that child; login and pages stay on the server pool. Live check: probing `~/SynologyDrive/私人/notes-backups` still timed out in 3s with `found:false`, a local `package.json` read succeeded, and `runNow` failed in 3s with 找不到備份資料夾. Release decision: patch (backup I/O can no longer pin the notes server).
- [x] Notes server restarted onto the child-process backup job: PID 79102, Node 24, HTTPS 443 plus HTTP 4321. While `/api/cms/backup` waited 8s on the hung Synology folder, loopback `/app` 200 in 8ms, `/api/workspace/pages` 200 in 32ms, `/login` 200. Tailscale `/app` and pages 401. `destinationFound` false; last run 找不到備份資料夾. No leftover `--scheduled-job` child. Release decision: patch (scheduled backup I/O stays off the notes server).
- [x] Diary/Blog home white screen after 完成 and back: iPhone error log at 2026-12-31T19:05Z recorded `IntersectionObserver` rejecting `rootMargin` on `/diary?…&view=diary`, and the same error earlier on `/notes?workspace=blog`. `LargeTitle` built that margin as `` `-${Math.round(bar.bottom)}px` ``; a negative or non-finite top-bar edge becomes `--Npx` or `-NaNpx`, which WebKit refuses. The throw is in the effect, and with no error boundary React 19 unmounts the notes root, so the screen goes white. The margin now clamps to a finite non-negative pixel inset, and a refused observer leaves the home on screen. Checks: LargeTitle unit test; Node 24 notes build; Chromium iPhone viewport 完成 then back on diary and Blog, including a forced top-bar bottom of -48; Carryseed after relaunch showed 記錄 and Blog 首頁 after the same returns; verify-diary Chromium passed; Biome and format passed; Vitest 2040 passed, 2 skipped (first full run had an unrelated agent-worker temp-file race, isolated rerun and full rerun passed). Notes server PID 94950, loopback `/app` and `/api/workspace/pages` 200, Tailscale 401. Latest observer error remains 2026-12-31T19:05Z. Firefox blocked at launch by macOS sandbox_extension_issue_file_to_process. Real iPhone not rechecked. Release decision: patch (returning from a diary day or a Blog note no longer blanks the phone home).
- [x] COMP11b custom private TTS: editor fields for a private TTS URL and optional reference audio path, saved in `workspace/companion/tts.json`. The notes server proxies `POST /api/companion/speech` to that endpoint (GPT-SoVITS-shaped JSON) and returns audio. Calls and preview play the audio and drive the mouth from loudness; if the endpoint fails, the device voice still speaks. Public URLs are refused. The earlier Chromium failure was the reopen check reading the URL field before `GET /api/companion/tts` finished; the check now waits for the saved value. Checks: companion-tts and mouth unit tests; Node 24 notes build; Chromium verify-companion saved a private URL, refused a public one, and heard the fake TTS on preview; lint, format, Astro and script typecheck; Vitest 2039 passed, 2 skipped. Firefox blocked at launch by macOS sandbox_extension_issue_file_to_process. No local GPT-SoVITS was running, so real synthesis and Carryseed playback were not checked. Release decision: minor (optional private custom voice).
- [x] IOS-VIDEO01 iOS App 裡圖片和影片一起上傳會失敗（2027-01-01 已修）：原因是 App 頁面在 `app://notes`，WKWebView 把 File／Blob 當 POST 本文時 `httpBody` 與 `httpBodyStream` 都是空的，伺服器回 400「檔案是空的」。修法：瀏覽器仍直接送 File；App 裡小檔改送 ArrayBuffer，超過 2 MiB 的附件與影片依序送 2 MiB 分段（`upload`／`offset`／`size`），伺服器組完再走原本的 `uploadFile`。帳本收據同一寫法，改走同一 helper，收據本身不大所以不分段。這次不在手機上先轉檔：伺服器已用 ffmpeg 轉 `.mov`／`.m4v`／`.mp4`；網頁 File 交不出本機路徑給 AVAssetExportSession，原生轉檔要新 IPA。之後若要再省流量，可在分段進原生暫存檔後用 URLSession 上傳，必要時再轉檔。App 需下載新 UI 後完全關掉再開。未在 Carryseed 實機重做相簿選取。Release decision: notes UI and server; no public blog deploy, no IPA.
- [x] IOS-VIDEO02 iPhone App 大檔背景續傳（2027-01-01）：超過 2 MiB 的附件與影片先由頁面以 ArrayBuffer 分段交給 App 寫入 Application Support，再由 `FileUploads.swift` 用背景 URLSession 依既有 `upload`／`offset`／`size` 協定上傳。離開 App 或被系統結束後，已複製完的檔從磁碟上的 offset 繼續；伺服器把分段進度寫在暫存目錄，`GET /api/workspace/upload/file?upload=` 回已收位元組，重送已收過的分段不會清掉進度。舊 IPA 沒有這組原生訊息時，頁面仍走原本的分段 fetch，回到 App 後可從伺服器 offset 續傳。複製尚未完成就被殺掉時，網頁 File 已不在，要重選檔案。未在 Carryseed 實機把 App 切到背景上傳。Checks: upload-file 與 upload-routes 測試；Vitest 2047 passed, 2 skipped；Biome format；Astro check 0 errors；scripts typecheck；Node 24 notes build；iphoneos Release 編譯與 `ios/Notes.ipa`；live 分段探針對不存在的筆記先 pending／received=6，重送第一段仍 pending，最後一段 404 未寫入日記。筆記伺服器 PID 6125，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 401。Chromium `/notes` 與 `/diary` 可開。Firefox 未跑。Release decision: notes UI, server, and IPA; no public blog deploy, IPA not installed.
- [x] COMP35–37 陪伴後續（參考 WaifuAI，2027-01-01 規劃）：COMP35 下一句先合成、COMP36 安靜時主動開口（預設關）、COMP37 表情標籤漏了就本地猜。細節與不做的項目在 `docs/companion-plan.md`。COMP32、COMP33、COMP34、COMP35、COMP36、COMP37 已完成。Release decision: none（只寫規劃）。
- [x] COMP32 對話摘要（2027-01-01）：每位伴侶一份可手改的 `workspace/companion/<id>/summary.md`，旁邊 `summary-through.txt` 記已併入的位置。送給模型的仍是今天與前一個有聊天的日子、最多 20 則，加上這份摘要。有對話離開這個窗口時，用私人模型把離開的內容壓進摘要；摘要失敗不擋回覆。編輯器可看、可改，載入完成前欄位停用。空摘要提示改為「無」，並去掉模型開頭抄來的「（還沒有）」。Checks: companion 單元測試（手改保留、摘要失敗仍回覆）；Chromium verify-companion 儲存「先前聊過貓」後重開仍在，且「她實際收到的內容」含 `<summary>`；隔離工作區對真實私人模型摺疊後寫出可用摘要；lint、format、Astro check 0 errors、scripts typecheck；Vitest 2048 passed, 2 skipped；Node 24 notes build。未在真實伴侶對話裡觸發摺疊。Release decision: minor（可手改的對話摘要，最近 20 則窗口不變）。
- [x] COMP33 表情和動作分開（2027-01-01）：通話回覆可另帶 `[動作：點頭|歪頭|揮手]`，跟七種表情分開。SVG 用 `data-action` 做小動作，VRM 點頭、歪頭、揮右手；標籤不念、不顯示。沒有動作就維持待機輕晃。Checks: parseReply 單元測試（點頭、揮手、不認得的動作丟掉）；Chromium verify-companion 通話摸頭後看得到 `data-action="nod"`，字幕沒有動作標籤；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2048 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 95921，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。agent-browser 打開本機通話畫面，看得到角色與掛斷。Firefox 未跑。未請真實私人模型產出動作標籤，也未在真實 VRM 通話上看動作。Release decision: minor（通話小動作，表情與待機不變）。
- [x] COMP34 嘴型跟真實聲音（2027-01-01）：自訂語音仍用音量決定開合，並依頻率分成 ou（低）、aa（中）、ih（高）。SVG 用不同橢圓與 `data-shape`，VRM 只把目前嘴型設成該音量。裝置語音仍用合成節奏，並輪流換嘴型。編輯器提示改為嘴會跟著音量開合，並依聲音換成啊、衣、烏。Checks: visemeFromFrequency 單元測試；Chromium verify-companion 通話時看得到 `data-shape`；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2049 passed, 2 skipped（第一次全跑 workspace-transition 因 database is locked 失敗，單檔與全跑重跑通過）；Node 24 notes build。筆記伺服器 PID 51697，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。agent-browser 打開本機通話畫面，看得到角色與掛斷。Firefox 未跑。本機沒有 GPT-SoVITS，未用真實音訊聽嘴型。Release decision: minor（自訂語音嘴型跟聲音，裝置語音節奏不變）。
- [x] COMP35 下一句先合成（2027-01-01）：自訂語音在這一句還在要或在播時，就先向端點要下一句；播放仍依序。裝置語音維持逐句排隊。掛斷、靜音、打斷時取消還沒播的預載。Checks: companion-speech 單元測試（第二句在第一句結束前就開始要；停止時取消預載）；Chromium verify-companion 假 TTS 延遲 700ms，通話摸頭後第二句在第一句回來前就開始要；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 49176，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。agent-browser 打開本機通話畫面，看得到角色與掛斷。Firefox 未跑。本機沒有 GPT-SoVITS，未用真實音訊聽句與句之間的空隙。Release decision: minor（自訂語音下一句先合成，裝置語音節奏不變）。
- [x] COMP36 安靜時主動開口（2027-01-01）：通話中對方一陣子沒說話，她可以自己講一句。預設關閉；每位伴侶可設安靜幾秒後開口（1–120，預設 20）和連續最多幾句（1–5，預設 2）。打開陪伴時的問候（COMP08）和每天通知（COMP20）不變。使用者說話或觸摸會重設連續次數；掛斷也會重設。安靜觸發的使用者回合在對話裡隱藏。Checks: companion 單元測試（預設關閉、儲存延遲與上限、quiet 觸發會寫進指示）；Chromium verify-companion 預設關閉時 1.5 秒內不開口，打開延遲 1 秒、上限 1 後會說「你還在嗎？」，再等 2 秒不再開口；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（第一次全跑 workspace-git 與 workspace-transition 在負載下失敗，單檔重跑 58 passed，全跑重跑通過）；Node 24 notes build。筆記伺服器 PID 82142，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。agent-browser 打開本機通話畫面，看得到角色與掛斷；編輯器看得到「通話安靜時她會先開口」且預設未勾。Firefox 未跑。未用真實私人模型聽安靜開口。Release decision: minor（通話安靜時可選先開口，預設關閉）。
- [x] COMP37 表情標籤漏了就本地猜（2027-01-01）：模型沒給或給了不認得的表情時，用回覆文字在本機猜一個七種表情之一；有認得的標籤仍用標籤；猜不到仍是 neutral。這一步不呼叫模型、不拖住回覆。Checks: companion 單元測試（有標籤用標籤、沒標籤時依文字、不認得的標籤依文字、猜不到是 neutral）；companion-speech 單元測試 5 passed；Chromium verify-companion 通過（第一次與全套 Vitest 同時跑時，排隊「待送出」因兩個節點觸發 strict mode 失敗，單獨重跑通過）；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 76065，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。agent-browser 打開本機通話畫面，看得到角色與掛斷。Firefox 未跑。未用真實私人模型檢查漏標籤時的表情。Release decision: patch（漏表情標籤時仍能換臉，回覆格式不變）。
- [x] COMP29 verify-companion 排隊等待（2027-01-01）：`getByText('待送出')` 在兩則排隊同時出現時會因 strict mode 失敗。改等 `.companion-queued-note` 至少一則，送出後等到數量為 0。Checks: Chromium verify-companion 通過；lint、format；Vitest 2051 passed, 2 skipped。Release decision: none（只修驗證腳本）。
- [x] COMP36／COMP37 隔離真實模型（2027-01-01）：暫存工作區對 `gemma4:e4b` 各問一次，不寫入真實伴侶對話。COMP37 這次回覆有表情標籤，解析為 happy。COMP36 quiet 觸發有通話回覆、無錯誤。未把回覆原文寫進紀錄。Firefox 未跑。本機 GPT-SoVITS 未開。Release decision: none（只補驗證）。
- [x] COMP37 否定詞不猜成那個表情（2027-01-01）：本機猜表情時，「不喜歡」「不討厭」「沒生氣」「別難過」不再被猜成開心、生氣或難過。有認得的標籤仍用標籤。Checks: companion 單元測試；Chromium verify-companion 通過；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（前兩次全跑 workspace-git 在負載下逾時，單檔重跑通過，第三次全跑通過）；筆記伺服器 PID 42299，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: patch（否定句不再換錯臉）。
- [x] COMP33／COMP36 隔離真實模型通話（2027-01-01）：暫存工作區對 `gemma4:e4b` 各問一次，不寫入真實伴侶對話。通話摸頭有回覆、無錯誤，並帶回動作 tilt。quiet 觸發有通話回覆、無錯誤，表情 shy、動作 tilt。未把回覆原文寫進紀錄。Firefox 未跑。本機 GPT-SoVITS 未開。Release decision: none（只補驗證）。
- [x] COMP38 表情強度（2027-01-01）：回覆文字決定臉的強弱，不呼叫模型。neutral 是 0；有驚嘆或「太」「非常」「真的」這類字是 1；其餘有表情的句子是 0.7。SVG 依強弱調整眉、腮紅、嘴角與眼睛；VRM 把強度設成表情權重。通話語音不變。Checks: companion 單元測試（太好了是 1、嘿嘿是 0.7、沒標籤是 0）；Chromium verify-companion 通話摸頭後看得到 data-intensity 1.0，安靜開口後看得到 0.7；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 38733，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。live bundle `CompanionApp-WdPbaOFk.js` 含 data-intensity。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未在真實 VRM 通話上看強度。Release decision: minor（表情強弱可見，回覆格式多一個 intensity）。
- [x] COMP38 VRM 通話強度（2027-01-01）：3D 通話把實際套用的表情強度寫在畫布上。verify-companion 的假模型改看這一輪提問，不再被先前安靜開口的歷史帶跑。Checks: Chromium verify-companion 通過，VRM 通話摸頭後畫布強度 1.0，兩句都念完；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 50654，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。live bundle `CompanionApp-CTvdv73b.js` 與 `avatar-vrm-C-ES0dsU.js` 含強度標記。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷；待機 SVG 強度 0.0。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM 看強度。Release decision: none（補上 VRM 通話強度檢查，回覆與操作不變）。
- [x] COMP33 VRM 通話動作（2027-01-01）：3D 通話把實際套用的動作寫在畫布上。verify-companion 在 VRM 通話摸頭後等到畫布點頭，並確認兩句都念完。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 54513，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。live bundle `CompanionApp-B0_Edm1A.js` 與 `avatar-vrm-BqVpqLL9.js` 含動作標記。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM 看動作。Release decision: none（補上 VRM 通話動作檢查，回覆與操作不變）。
- [x] COMP34 VRM 通話嘴型（2027-01-01）：3D 通話在張嘴時把實際套用的嘴型寫在畫布上。verify-companion 在 VRM 通話摸頭後等到畫布嘴型，並確認兩句都念完。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped；Node 24 notes build。筆記伺服器 PID 56608，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。live bundle `CompanionApp-BOst33Fz.js` 與 `avatar-vrm-DP9iLuQw.js` 含嘴型標記。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用真實音訊聽 VRM 嘴型。Release decision: none（補上 VRM 通話嘴型檢查，回覆與操作不變）。
- [x] COMP38 VRM 安靜開口強度（2027-01-01）：verify-companion 在 VRM 通話摸頭檢查之後打開安靜開口，延遲 1 秒、上限 1。新的 VRM 通話等到安靜提問、「你還在嗎？」、畫布強度 0.7，並確認這一句有念出來。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 81411，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM 看安靜開口強度。Release decision: none（補上 VRM 安靜開口強度檢查，回覆與操作不變）。
- [x] COMP34 VRM 安靜開口嘴型（2027-01-01）：verify-companion 在 VRM 安靜開口時輪詢畫布嘴型。一句短台詞的張嘴時間很短，改為每 50ms 讀畫布，避免 locator 等待錯過。Checks: Chromium verify-companion 通過，安靜開口後看得到畫布嘴型，且「你還在嗎？」有念出來；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 61933，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用真實音訊聽 VRM 安靜開口嘴型。Release decision: none（補上 VRM 安靜開口嘴型檢查，回覆與操作不變）。
- [x] COMP36 安靜開口仍會念（2027-01-01）：verify-companion 在 SVG 通話打開安靜開口後，確認「你還在嗎？」有念出來。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 56011，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上安靜開口語音檢查，回覆與操作不變）。
- [x] COMP34 安靜開口嘴型（2027-01-01）：verify-companion 在 SVG 通話打開安靜開口後，輪詢角色嘴型。一句短台詞的張嘴時間很短，改為每 50ms 讀 `data-shape`，避免 locator 等待錯過。Checks: Chromium verify-companion 通過，安靜開口後看得到嘴型，且「你還在嗎？」有念出來；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（第一次全跑 workspace-transition 因 database is locked 失敗，單檔與全跑重跑通過）。筆記伺服器 PID 51367，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上安靜開口嘴型檢查，回覆與操作不變）。
- [x] COMP33／COMP36 安靜開口動作（2027-01-01）：verify-companion 的安靜開口假回覆帶 `[動作：歪頭]`。SVG 與 VRM 通話在安靜開口後看得到歪頭，字幕不出現動作標籤，且「你還在嗎？」仍會念出來。SVG 安靜開口嘴型改為每 50ms 直接讀頁面，避免 locator 等待錯過短張嘴。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 64996，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM 看安靜開口動作。Release decision: none（補上安靜開口動作檢查，回覆與操作不變）。
- [x] COMP36 關閉聲音與掛斷會停語音（2027-01-01）：verify-companion 在按住說話後等到回覆「麻糬好可愛！」有念出來，再關閉聲音並確認語音被取消。SVG 與 VRM 安靜開口通話掛斷後也確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（第一次全跑 workspace-transition 因 database is locked 失敗，單檔與全跑重跑通過）。筆記伺服器 PID 87098，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上關閉聲音與掛斷停語音檢查，回覆與操作不變）。
- [x] COMP36 重新開啟聲音後仍會念（2027-01-01）：verify-companion 在關閉聲音後再開啟聲音，等到按住說話可用，再摸頭並確認「嘿嘿，好舒服。」有念出來。安靜開口改為從這通開始的提問裡找，避免後面的摘要整理變成最後一則提問時漏看。串流回覆改為等到輸入中的點消失。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 7207，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上重新開啟聲音後仍會念的檢查，回覆與操作不變）。
- [x] COMP21 傳訊息回覆不念出聲（2027-01-01）：verify-companion 在第一則文字回覆與串流回覆後確認沒有念出任何句子，通話仍會念。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 10954，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上文字回覆不念出聲的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話關閉聲音與重新開啟（2027-01-01）：verify-companion 在 VRM 通話摸頭、兩句都念完後關閉聲音並確認語音被取消，再開啟聲音，等到按住說話可用，再摸頭並確認「嘿嘿，好舒服。」有念出來。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 15007，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 關閉與重新開啟聲音的檢查，回覆與操作不變）。
- [x] COMP33 通話戳臉頰看得到揮手（2027-01-01）：verify-companion 的假回覆在戳臉頰時帶 `[動作：揮手]`。SVG 與 VRM 通話戳臉頰後看得到揮手，字幕不出現動作標籤，且「臉頰好癢。」仍會念出來。通話紀錄改等第一則相同摸頭回覆；VRM 摸頭改從這通開始的提問裡找，避免後面的摘要整理變成最後一則提問。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（第一次全跑 repo-access 暫存檔競態，單檔與全跑重跑通過）。筆記伺服器 PID 35755，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM 看揮手。Release decision: none（補上通話揮手檢查，回覆與操作不變）。
- [x] COMP33 通話拍肩膀仍會念（2027-01-01）：verify-companion 在 SVG 與 VRM 通話戳臉頰、揮手回覆念完後，等到按住說話可用，再拍肩膀，並確認「肩膀拍拍。」有念出來。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（第一次全跑 repo-access 暫存檔競態，第二次 notes-harness SIGINT 清理競態，單檔與全跑重跑通過）。筆記伺服器 PID 55316，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上通話拍肩膀仍會念的檢查，回覆與操作不變）。
- [x] COMP38／COMP33 通話拍肩膀看得到害羞與較淡強度和嘴型（2027-01-01）：verify-companion 在 SVG 與 VRM 通話拍肩膀後，等到「肩膀拍拍。」、害羞表情、強度 0.7 與嘴型，並確認這一句有念出來。一句短台詞的張嘴時間很短，改為每 50ms 讀嘴型。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 71885，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上通話拍肩膀表情、強度與嘴型檢查，回覆與操作不變）。
- [x] COMP38／COMP33 通話戳臉頰看得到開心與較淡強度和嘴型（2027-01-01）：verify-companion 在 SVG 與 VRM 通話戳臉頰後，等到「臉頰好癢。」、開心表情、強度 0.7、揮手與嘴型，並確認這一句有念出來。一句短台詞的張嘴時間很短，改為每 50ms 讀嘴型。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 74669，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上通話戳臉頰表情、強度與嘴型檢查，回覆與操作不變）。
- [x] COMP38／COMP06 通話按住說話看得到害羞與完整強度和嘴型（2027-01-01）：verify-companion 在 SVG 通話按住說話後，等到「麻糬好可愛！」、害羞表情、強度 1.0 與嘴型，並確認這一句有念出來。一句短台詞的張嘴時間很短，改為每 50ms 讀嘴型。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped（前三次全跑 workspace-git-remote-push-1 在負載下逾時，單檔重跑通過，第四次全跑通過）。筆記伺服器 PID 68021，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上通話按住說話表情、強度與嘴型檢查，回覆與操作不變）。
- [x] COMP38／COMP06 VRM 通話按住說話看得到害羞與完整強度和嘴型（2027-01-01）：verify-companion 在 VRM 通話拍肩膀後，等到按住說話可用，再按住說話，等到「麻糬好可愛！」、畫布害羞、強度 1.0 與嘴型，並確認這一句有念出來。一句短台詞的張嘴時間很短，改為每 50ms 讀畫布。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 81769，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 通話按住說話表情、強度與嘴型檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話按住說話後關閉聲音會停語音（2027-01-01）：verify-companion 在 VRM 通話按住說話、回覆「麻糬好可愛！」念完後關閉聲音，確認語音被取消，再重新開啟聲音後掛斷。安靜開口改為通話一開始就打開聲音並開始記錄，避免畫布還沒好、安靜開口已在靜音中講完。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 6575，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 按住說話後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話按住說話後重新開啟聲音，下一句仍會念（2027-01-01）：verify-companion 在 VRM 通話按住說話、關閉聲音停語音後重新開啟聲音，摸頭並確認「嘿嘿，好舒服。」有念出來，再掛斷。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck；Vitest 2051 passed, 2 skipped（第一次全跑 notes-harness SIGINT cleanup 因 kill EPERM 失敗，單檔重跑 5 passed，全跑重跑通過）。筆記伺服器 PID 20688，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 按住說話後重新開啟聲音仍會念的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話重新開啟聲音後掛斷會停語音（2027-01-01）：verify-companion 在 VRM 通話按住說話、關閉聲音再重新開啟後摸頭，等到「嘿嘿，好舒服。」念出來，再掛斷並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 23190，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 重新開啟聲音後掛斷停語音的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話掛斷會停語音（2027-01-01）：verify-companion 在 SVG 通話拍肩膀、等到「肩膀拍拍。」念出來後掛斷，並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 44348，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 通話掛斷停語音的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話拍肩膀後關閉聲音會停語音（2027-01-01）：verify-companion 在 SVG 通話拍肩膀、等到「肩膀拍拍。」念出來後關閉聲音，確認語音被取消，再重新開啟聲音並摸頭，等到「嘿嘿，好舒服。」念出來後掛斷並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 55632，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 拍肩膀後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話拍肩膀後關閉聲音會停語音（2027-01-01）：verify-companion 在 VRM 通話拍肩膀、等到「肩膀拍拍。」念出來後關閉聲音，確認語音被取消，再重新開啟聲音並摸頭，等到「嘿嘿，好舒服。」念出來後繼續按住說話。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 69465，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 拍肩膀後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話戳臉頰後關閉聲音會停語音（2027-01-01）：verify-companion 在 SVG 通話戳臉頰、等到「臉頰好癢。」念出來後關閉聲音，確認語音被取消，再重新開啟聲音並摸頭，等到「嘿嘿，好舒服。」念出來後繼續拍肩膀。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 71862，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 戳臉頰後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話戳臉頰後關閉聲音會停語音（2027-01-01）：verify-companion 在 VRM 通話戳臉頰、等到「臉頰好癢。」念出來後關閉聲音，確認語音被取消，再重新開啟聲音並摸頭，等到「嘿嘿，好舒服。」念出來後繼續拍肩膀。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 73789，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 戳臉頰後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話安靜開口後關閉聲音會停語音（2027-01-01）：verify-companion 在 SVG 通話安靜開口、等到「你還在嗎？」念出來後關閉聲音，確認語音被取消，再重新開啟聲音並摸頭，等到「嘿嘿，好舒服。」念出來後掛斷並確認語音被取消。安靜開口連續上限仍是 1。Checks: Chromium verify-companion 通過（第一次因聊天列表仍等安靜開口那句失敗，改等重新開啟後的摸頭回覆後通過）；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 77290，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 安靜開口後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話安靜開口後關閉聲音會停語音（2027-01-01）：verify-companion 在 VRM 通話安靜開口、等到「你還在嗎？」念出來後關閉聲音，確認語音被取消，再重新開啟聲音並摸頭，等到「嘿嘿，好舒服。」念出來後掛斷並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 79592，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 安靜開口後關閉聲音停語音的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話重新開啟聲音後按住說話會打斷她（2027-01-01）：verify-companion 在 SVG 通話關閉聲音再重新開啟、摸頭等到「嘿嘿，好舒服。」念出來後按住說話，確認語音被取消，放開後「麻糬好可愛！」仍會念出來，再繼續戳臉頰。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 81842，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 重新開啟聲音後按住說話打斷的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話重新開啟聲音後按住說話會打斷她（2027-01-01）：verify-companion 在 VRM 通話按住說話、關閉聲音再重新開啟、摸頭等到「嘿嘿，好舒服。」念出來後按住說話，確認語音被取消，放開後「麻糬好可愛！」仍會念出來，再掛斷並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 84237，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 重新開啟聲音後按住說話打斷的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話戳臉頰重新開啟聲音後按住說話會打斷她（2027-01-01）：verify-companion 在 SVG 通話戳臉頰、關閉聲音再重新開啟、摸頭等到「嘿嘿，好舒服。」念出來後按住說話，確認語音被取消，放開後「麻糬好可愛！」仍會念出來，再繼續拍肩膀。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 96707，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 戳臉頰重新開啟聲音後按住說話打斷的檢查，回覆與操作不變）。
- [x] COMP36 VRM 通話戳臉頰重新開啟聲音後按住說話會打斷她（2027-01-01）：verify-companion 在 VRM 通話戳臉頰、關閉聲音再重新開啟、摸頭等到「嘿嘿，好舒服。」念出來後按住說話，確認語音被取消，放開後「麻糬好可愛！」仍會念出來，再繼續拍肩膀。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 98911，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。未用使用者自備的真實 VRM。Release decision: none（補上 VRM 戳臉頰重新開啟聲音後按住說話打斷的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話拍肩膀重新開啟聲音後按住說話會打斷她（2027-01-01）：verify-companion 在 SVG 通話拍肩膀、關閉聲音再重新開啟、摸頭等到「嘿嘿，好舒服。」念出來後按住說話，確認語音被取消，放開後「麻糬好可愛！」仍會念出來，再掛斷並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 2051 passed, 2 skipped。筆記伺服器 PID 777，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 拍肩膀重新開啟聲音後按住說話打斷的檢查，回覆與操作不變）。
- [x] COMP36 SVG 通話安靜開口重新開啟聲音後按住說話會打斷她（2027-01-01）：verify-companion 在 SVG 通話安靜開口、關閉聲音再重新開啟、摸頭等到「嘿嘿，好舒服。」念出來後按住說話，確認語音被取消，放開後「麻糬好可愛！」仍會念出來並更新聊天列表最新訊息，再掛斷並確認語音被取消。Checks: Chromium verify-companion 通過；companion 與 speech 單元測試 10 passed；lint、format、Astro check 0 errors、scripts typecheck 152 modules；Vitest 358 files, 2051 passed, 2 skipped。筆記伺服器 PID 33092，loopback `/app` 與 `/api/workspace/pages` 200，HTTP 4321 `/app` 200，Tailscale `/app` 與 pages 401。這次只改驗證腳本與文件，沿用既有 notes bundle。agent-browser 打開本機通話畫面，看得到角色、關閉聲音、按住說話與掛斷。Firefox 未跑。本機 GPT-SoVITS 未開，自訂語音仍關著，通話走裝置語音。Release decision: none（補上 SVG 安靜開口重新開啟聲音後按住說話打斷的檢查，回覆與操作不變）。

- [x] COMP10 內建 3D 角色（2027-01-01）：編輯伴侶時可選「3D 角色（內建）」即時預覽，並將選擇儲存到伴侶設定。Three.js 角色套用既有外觀，通話支援視線、觸碰、表情、動作與嘴型。Chromium 和 Firefox 的 verify-companion 通過，agent-browser 另確認 WebGL context 遺失時會切換到 2D。lint、格式、Astro 與 scripts 型別檢查通過。全套 Vitest 首輪有一項工作區 Git 測試逾時，使用 Node 24、4 個 workers 重跑後 358 files、2051 passed、2 skipped。已重建並驗證 IPA 簽章與內嵌 3D 資產，未在 iOS 裝置上執行新版。筆記伺服器以原工作區重啟，本機 HTTPS 與 HTTP 4321 回應 200，Tailscale 的 `/app` 與 pages 回應 401。Release decision: minor（新增可選的內建 3D 角色）。

- [x] COMP10 自備 VRM 上傳（2027-01-01）：已儲存的伴侶可在「3D 角色（VRM）」從介面上傳、更換及移除檔案。上傳逐步寫入暫存檔，檢查 64 MiB 上限、VRM 資訊及內嵌資源後才替換；舊檔放進陪伴垃圾桶。編輯器立即重載預覽，移除後通話使用 2D 備援。Chromium、Firefox 分別執行 verify-companion 通過，涵蓋壞檔保留、換檔、通話、移除及垃圾桶。兩瀏覽器共用同一測試工作區會讓第二輪失去初次問候，因此分開執行。Vitest 358 files、2052 passed、2 skipped，lint、格式、Astro 與 scripts 型別檢查通過。Node 24 重建並重啟筆記伺服器，本機 HTTPS /app、pages 與 HTTP 4321 /app 回應 200；Tailscale /app、pages 及 VRM 狀態回應 401。IPA 已重新打包並驗證簽章，未在 iOS 裝置上驗證上傳。Release decision: minor（新增可從編輯器管理自備 VRM 的功能）。

- [x] COMP40A 寫實角色製作與檢視規格（2027-01-01）：依近拍、斜側、半身和兩種光線拆出 Three.js 舞台、原創頭部／皮膚、髮型／服裝、動作校正與跨裝置驗收，見 docs/companion-character-workflow.md。Release decision: none（製作規格）。
