# 公開網站 URL 與索引基線（AS01）

2026-12-25 量測。來源：本機 `npm run build` 的 `dist/`（使用者實際公開內容），加上對 coldnew.github.io 抽樣的 HTTP 狀態。只讀，不改爬蟲政策或部署。

## URL 清冊

| 類別 | 數量 | 來源與規則 |
| --- | --- | --- |
| 文章 | 150 | publication manifest 的 `url`（pageId 對照，不重算 slug） |
| 標籤頁 | 122 | `/tags/<名稱>/`，大小寫不同的同名標籤合併為一頁（見下方缺陷） |
| 分類頁 | 17 | `/categories/<名稱>/`，含系列章節排序 |
| 分頁 | 14 | `/page/N/` |
| 其他頁 | 7 | 首頁、`/about/`、`/archives/`、`/search/`、`/writing-principles/`、`/tags/`、`/categories/` |
| 舊網址轉址 | 約 490 | `legacy-redirects.mjs` 產生的靜態 HTML（meta refresh＋JS，保留 hash 與 query） |
| 附件 HTML | 9 | `/blog/_assets/<digest>.html`，文章附帶的 HTML 檔，沒有 canonical |
| 私人路由 | 0 | `dist/` 沒有 `/app`、`/notes`、`/finance`、`/diary`、`/preview`、`/api` |

## 已有

- **canonical**：除附件 HTML 外每頁都有，且等於自身網址（修正後 0 個不一致）。
- **sitemap**：310 個網址（修正前 311，多出的是 404 的 `/tags/ios/`），全部對應到實際頁面；不含轉址、私人或 noindex 頁；150 篇文章全部列入。`lastmod` 只出現在 150 篇文章上。
- **RSS**：150 篇。
- **description、title**：每個可索引頁都有 description；title 沒有重複。
- **JSON-LD**：151 頁（文章 BlogPosting 與首頁）。
- **robots.txt**：允許所有搜尋爬蟲，只擋 Anthropic 的爬蟲（依網站授權聲明），並指向 `sitemap-index.xml`。
- **noindex**：目前沒有任何頁面使用。
- **正式站抽樣**：首頁、文章、`/tags/iOS/`、sitemap、robots、RSS 皆 200；不存在的網址 404。

## 已修正的缺陷

- **大小寫不同的標籤互相覆蓋**：`ios`（Switch 那篇）與 `iOS`（LinPad 那篇）產生兩個標籤頁，macOS 的磁碟不分大小寫，建置時寫進同一個資料夾。正式站 `/tags/iOS/` 只列出 Switch 一篇，canonical 與 sitemap 指向 GitHub Pages 上 404 的 `/tags/ios/`。已改為合併成 `/tags/iOS/`（`82a5f4da`），下次部署後生效。其他標籤與分類沒有大小寫重複。

## 待確認（未量測前不當成缺陷）

- **404 頁**：`dist/` 沒有 `404.html`，GitHub Pages 回應的是預設 404 頁。是否要自訂屬 AS02／AS03 決定。
- **附件 HTML**：9 個沒有 canonical 的附件頁是否該 noindex，留給 AS03 的索引政策。
- **薄內容標籤頁**：122 個標籤頁多數只有 1–2 篇，是否值得索引留給 AS03／AS08。
- **無 JS 正文、結構化資料內容的正確性**：未逐頁比對，屬 AS05／AS07。
