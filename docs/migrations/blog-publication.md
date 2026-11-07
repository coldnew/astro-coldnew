# 舊站日期與完整 Blog 發布

目前發布範圍是 `workspaceId: blog`、`published: true`、非草稿且未刪除的 **141 篇**文章。原有 4 篇草稿維持 `published: false`，不在發布範圍；個人工作區與垃圾桶也不在範圍內。發布代表建立可追溯的公開快照，並建置靜態輸出；沒有執行 GitHub Pages 部署／推送。

## 日期依據

- 114 篇有舊站來源：直接讀取 `coldnew.github.io/source/_posts` 的 `#+DATE`／`#+UPDATED`，並以匯入紀錄的 SHA-256 確認來源未變。時間按 `Asia/Taipei`（UTC+08:00）換成完整 ISO instant，不使用檔案 mtime 或本次遷移時間。
- 其中 32 篇原始檔沒有 `UPDATED`，後續已從舊站 HTML 的 `article:modified_time` 恢復實際更新時間；建立與更新時間相同時，前台維持既有規則，只顯示建立日期。
- 原有日期大部分已正確。GPIO 文章的日期曾被編輯表單截成只有日期，本次恢復到完整時間；7 篇校正更新日期欄位，清除會蓋過正確 `updated` 的 `updatedDate`。
- 沒有舊站來源的文章保留原有日期。唯一沒有日期的 MCP 筆記，使用原始 `src/content/blog/Connecting-C++-Tools-to-AI-Agents-Using-the-Model-Context-Protocol.mdx` 最早 Git author date：`2026-08-12T12:00:57+08:00`。這是 Git 首次收錄時間，不聲稱為作者精確撰寫時間，也不以遷移 commit 當更新日期。

原始修正計畫與前後 SHA-256 見 [blog-publication.json](./blog-publication.json)，發布結果見 [blog-publication-result.json](./blog-publication-result.json)。MDX 正文逐字保留，只改指定頂層日期欄位及 `published: true`；其他 frontmatter、ID、標題、檔案路徑與附件不改。

## 發布流程

```sh
rtk proxy node scripts/migrations/publish-blog.mjs
rtk proxy node scripts/migrations/publish-blog.mjs --apply
rtk proxy node scripts/migrations/publish-blog.mjs --apply --publish
rtk npm run build
rtk proxy node --import tsx scripts/migrations/verify-blog-publication.mjs
rtk npm run verify:release
```

第一行預檢；`--apply` 才修改 MDX，`--publish` 額外透過既有 publication store 建立快照。腳本會先檢查所有附件、頁面連結、日期與 URL 衝突，再寫入；保留修正當時已儲存的正文，遇到讀取後的並行修改會停止。頁面連結允許指向同批預定公開的文章，個人筆記連結不會因此取得發布權限。

公開資料在 `publications/blog/`（Git 索引），`.generated/content` 與 `dist/` 為可重新產生的輸出。保留 34 個既有公開 URL，新增 111 篇；20 個既有快照因最新正文或 metadata 改動而更新，合計 131 個新快照。829 份公開附件納入輸出。再次執行為 **0 個 MDX 變更、0 個發布更新**。

## 完整文章啟用時修正的問題

- Astro 設定載入器結束後，newLISP grammar 的動態 import 不能再透過其 Vite runner 執行：伺服器改用靜態載入底層 Lisp grammar，仍與編輯器共用 newLISP 規則。
- `C/C++` 標籤含 `/`：標籤路由改為 catch-all，連結逐段編碼，保留標籤原文。
- 相同文章中多個舊 alias 正規化後重複：去重，跨文章衝突仍報錯。既有 `/blog/<alias>/` 轉址維持可用。
- 靜態隱私／導覽驗證改以實際發布清單與 generated content 判斷，不再把 `src/content/blog` 的歷史 `published: false` 當成新快照的權限。

## 驗證

`verify-blog-publication.mjs` 核對全部 145 篇的工作區、公開快照與靜態 HTML 日期，114 篇舊日期依據、829 份附件、沒有個人筆記被發布；Chromium／Firefox 檢查建立／更新日期、舊轉址、斜線標籤與 390／1440px。另執行單元測試、Astro check、lint、靜態建置與完整 release 驗證。

## 2026-11-07 舊站可見日期修正

先前僅核對原始檔，未包含 Hexo 為缺少 UPDATED 的 32 篇文章產生的更新日期。已逐篇讀取全部 114 個線上舊頁的 `article:published_time`、`article:modified_time` 與可見日期；發表日完全相符，32 個更新日期需要補回。證據紀錄為 `legacy-published-dates.json`（URL、HTML SHA-256、原始檔 SHA-256 及時間），修正計畫為 `blog-date-repair.json`。原始 `blog-publication.json` 保留作為第一輪遷移紀錄，不再視為最新更新日期依據。

舊主題的 post.swig 主日期使用 post.updated，雖然 HTML time 的 itemprop 寫 dateCreated；因此不能把舊頁的主要可見日期當成真正發表日。新版明確分開「發表於」及「更新於」，使用台北時區 YYYY-MM-DD，datetime／SEO／RSS 保留正確 ISO instant；歸檔年份也使用台北時區，避免建置主機時區影響日期。日期修正沒有改寫正文或將建立日期換成更新日期。重新建置與發布 32 篇快照，原有網址不變。

修正驗證：330 個單元測試、UTC／America/Los_Angeles／Asia/Taipei 三種建置主機時區的日期測試、Astro check／lint 通過。以 TZ=UTC 完整重建後，145 篇 HTML 的可見發表日期與 114 篇舊站可見更新日期逐篇一致；Chromium／Firefox 日期、轉址及 RWD 通過。4325 實際預覽：Android Things 介紹為發表 2017-05-10／更新 2018-05-18，GPIO 為發表 2017-05-11／更新 2017-05-12。重跑發布為零修改。

## 草稿撤回與發布規則修正

先前誤把「全部 blog 文章」解讀為包含草稿，已撤回並恢復以下原始 published:false 文件：Connecting C++ Tools to AI Agents Using the Model Context Protocol (MCP) 筆記、ghostty-config: 方便配置 ghostty 的網站、在 opencode 內使用 dcp 動態管理上下文、在 opencode 內使用 rtk 減少系統命令 token 使用量。目前是 141 個公開快照，正文保留在本地私人 MDX；過去 145 篇的數字僅為錯誤批次的歷史紀錄，不代表可再次發布草稿。

批次腳本只挑選明確 published:true 且非草稿的 Blog 文件，絕不改寫 published 權限，也不自動發表無此欄位／published:false 的新筆記。支援 draft:true 的公開過濾與發布拒絕；快照若帶 draft:true，靜態輸出直接失敗。修正後重跑只處理 141 篇、零 MDX 修改及零發布。明確的私人筆記單篇發布流程仍需使用者操作，不由批次遷移授權。

新增 verify:public-drafts 並加入 release 檢查，確認四篇不在公開清單、generated MDX、實際路由、任何 HTML/XML/JSON、RSS／分類標籤／首頁、Pagefind 搜尋結果。333 個單元測試、Astro check／lint、完整建置、release 檢查與所有公開日期驗證通過後恢復 4325 預覽。未部署 GitHub Pages。
