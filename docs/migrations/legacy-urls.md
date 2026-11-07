# 舊站網址、標籤與分類

新網站保留現有文章 URL，並額外輸出舊站實際使用的網址。發布快照是唯一公開來源；文章撤回後，下次建置也會移除其舊網址轉址。

## 文章網址

- 根目錄短網址：`/e71fca4a/` → `/blog/project-euler-練習/`。
- 非 `/blog` 前綴的 alias：`/pratice/project_euler_clojure/index.html`。
- 精確的歷史檔名：`/blog/2013/06/29_dafa8.html`，不是只產生去掉 `.html` 的另一條路徑。
- 原始 `/index.html`、目前 `/blog/<alias>/` 的相容路徑繼續可用。
- 轉址保留 query string 和 fragment。它保留片段字串，不會把舊 Org 自動產生的 heading ID 換成新的 MDX heading ID。

GitHub Pages 使用靜態檔案，不依賴 rewrite 或應用伺服器：每條 alias 寫成對應的 HTML 檔，包含 canonical、noindex、meta refresh、保留 query／hash 的 `location.replace` 與手動連結。這是靜態 HTML 導向，沒有宣稱伺服器回應 HTTP 301。JavaScript 關閉時仍可透過 meta refresh／連結到新頁面，但 query／fragment 保留主要由 JavaScript 處理。

建置產生 **283 個精確轉址**，清單在 `dist/legacy-redirects.json`。`.nojekyll` 同時產生，確保 GitHub Pages 提供 `_astro` 等資源。檢查衝突後才寫入；相同目的地去重，跨文章 alias、與現有正式頁面／未知實體檔案衝突則停止建置，不覆蓋正文。

短網址與原始 ALIAS 來自 `src/data/legacy-blog.json` 的 114 篇歷史紀錄；額外的現行 MDX `alias` 由公開快照讀取。建置不需要原始 Hexo repo 或 Org runtime。

另修正 `blogSlug()` 的 `.map(githubSlug)` 回呼問題：陣列索引意外被當成 preserveCase 參數，造成第二段以後保留大寫，與 Astro 的小寫實體路徑不同。修正兩個最近加入的巢狀網址（STM32 的 `v2`、HTC 的 `hboot`）；原有 34 個公開網址維持不變。驗證會逐層比對檔名大小寫，避免 macOS 大小寫不敏感的檔案系統掩蓋 GitHub Pages 的 404。

## 標籤與分類

- `/tags/` 列出 **122 個標籤**，`/categories/` 列出 **18 個分類**（含未分類）。
- 每個頁面只列出該標籤／分類的公開文章，文章數量與去重後 metadata 一致。
- 標籤和分類路徑都支援斜線及逐段 URL 編碼，例如 `/tags/c/c++/`；文章、列表與索引共用路徑函式。
- 文章可同時顯示系列與全部分類；缺少分類的公開文章歸入「未分類」，不用改寫 MDX。
- 舊 Hexo 的 `category_map` 轉址可用，例如 `/categories/ultra96/`、`/categories/pratice/`。
- 舊標籤的空格／特殊符號 slug 可用，例如 `/tags/raspberry-pi/` → `/tags/raspberry%20pi/`。
- 唯一歷史歧義：Hexo 把 `c` 和 `c++` 都轉成 `/tags/c/`。保留目前 `/tags/c/` 和 `/tags/c++/` 的獨立內容，不將前者覆蓋為轉址；兩個頁面提供同名舊網址的互相連結。該歧義列在建置報告中。

114 篇舊文的 tags／category 與舊站原始資料逐篇核對一致，無需再次改寫正文或重新發布文章。新的設定仍寫在 MDX frontmatter 的 `tags`（字串清單）、`category`（字串或清單）；修改後依現有發布流程更新快照。

## 驗證

`rtk npm run verify:legacy-urls` 已加入 `verify:release`：檢查所有轉址的 HTTP 200／實體檔案、145 篇 canonical 路徑大小寫、114 篇歷史 metadata／短網址／原始 ALIAS、全部標籤／分類頁文章數；Chromium／Firefox 驗證根目錄／`.html`／`index.html`／分類映射／標籤轉址、query／hash 保留、頁面連結與 390／1440px。單元測試另外檢查路徑隔離、衝突拒絕、只為已發布文章建立 alias、重跑不覆蓋正文與多分類／特殊符號。

研究依據：舊站 `_config.yml` 的 `permalink: :abbrlink/`、`filename_case: 0`、`category_map`，以及 Hexo 6.1 官方 [tag 模型](https://github.com/hexojs/hexo/blob/6.1.0/lib/models/tag.js)、[category 模型](https://github.com/hexojs/hexo/blob/6.1.0/lib/models/category.js)、[hexo-util slugize](https://github.com/hexojs/hexo-util/blob/2.7.0/lib/slugize.js)。

## 分類與連載的可見入口

分類資料與連載順序原本有保留，但主選單漏了分類、手機入口不明顯。現在桌面主選單、手機正文上方及導覽抽屜都提供分類／系列入口；Android Things 分類頁增加「按順序閱讀」，連到既有明確系列的三篇順序：介紹、Raspberry Pi 3 安裝 OS、GPIO 的輸出控制。文章頁同時顯示分類與系列，底部有前後篇。分類仍保留舊站的群組意義，不把所有分類自動轉成有指定順序的系列，也不更動草稿權限。

驗證已加入 verify-navigation：390／1440px 都從首頁點分類、Android Things 分類、系列閱讀順序，再進入第一篇確認分類及下一篇；另保留完整 release、草稿不公開、標籤分類與舊網址檢查。

## 首次 GitHub 部署前補查

比對部署 repo 的既有根目錄短網址，再補 19 個可唯一對應目前公開快照的舊網址（src/data/additional-legacy-aliases.json）；這些文章原本已在新專案，只有短網址未涵蓋在 114 份 Org 對照中。未加入任何新文章或草稿。精確轉址總數由 283 增至 302。舊部署另有 3 篇目前來源／公開快照皆不存在的文章，本次不另行匯入或重新發布。
