# 本機 MDX 筆記工作區與靜態 Blog

本機以 Astro dev server 編輯筆記，production build 輸出純靜態 blog。MDX 是主要內容格式，既有 Markdown 保持相容；Org-mode 不再維護。

## 開始使用

```sh
rtk npm install
rtk npm run dev
```

開啟 `http://localhost:4321/cms`。點 **New** 建立私人筆記，展開 **Post metadata** 設定標題、父頁面、排序、標籤及公開狀態。閒置 900ms 自動儲存，也可用 Cmd/Ctrl+S。檔案位於 `src/content/blog`，新筆記使用獨立檔名，改標題或父頁面不改網址。

- 左側搜尋涵蓋正文、標題、標籤與路徑；頁面可收合，瀏覽器會記住收合狀態。搜尋會暫時展開結果，清除後恢復。
- 「頁面排列順序」下可拖曳把手：放在頁面上緣／中央／下緣分別代表排在前面／移入頁面／排在後面；拖至「工作區根目錄」可移回最外層。其他排序及搜尋期間停用拖曳。
- 也可展開側欄「移動頁面」，選擇來源、目標及位置後確認，所有欄位均能以鍵盤操作。移動不改 ID、檔名、正文或公開網址；有未儲存內容時需先完成儲存。
- `order` 控制排序群組，相同群組使用 `position` 插入排序鍵；移動只修改來源文件的 metadata。來源或目標在磁碟上變更後會拒絕舊版本的移動。
- 「頁面連結與反向連結」可插入 `[標題](page:頁面ID)`，渲染時解析成目前網址。
- 視覺編輯使用 MDX AST adapter：一般段落、H1–H3、行內格式、連結與簡單引用可直接編輯。Markdown alerts 與簡單 JSX Callout 支援類型、標題與富文字正文；Mermaid 支援來源編輯及即時預覽。
- 未支援的 JSX、imports、註解、表格、清單與複雜巢狀結構保留成局部 MDX 來源區塊，不再禁止整篇視覺編輯。未編輯區塊保留原文；程式碼保留語言及 metadata。這是第一階段的保守範圍，尚未完成所有元件的視覺化。
- 視覺編輯可使用 `/` 指令或 Callout／Mermaid／MDX 區塊按鈕，並提供撤銷／重做。頁面連結選單在視覺模式中插入 `page:ID` 連結，正式網站會解析成文章網址。
- MDX 語法不合法時會暫停自動儲存，內容仍保留在目前分頁的復原資料中；修復後恢復儲存。Mermaid 的圖形錯誤只影響預覽，diagram 來源仍可儲存。
- split／preview 使用正式 Astro 頁面的最後儲存版本。新筆記需儲存後才有預覽；語法錯誤會顯示 Astro 錯誤頁。
- 垃圾桶保留正文與附件，還原後一律私人。有子頁面的頁面需先移動子頁面。
- 外部編輯造成 revision 衝突時會停止自動儲存。先複製需要保留的文字，再重新載入磁碟版本。
- 未儲存內容暫存於目前分頁的 sessionStorage，重新載入可復原；正式內容與歷史仍應以檔案及 Git 保存。

目錄以文章最淺的標題為第一層，字級依序為 14／13／12px；較深層維持 12px，縮排每層 12px、最多 36px。

文章右側目錄依內容區寬度顯示：至少 1024px 時使用 sticky 目錄；窄螢幕使用文章上方「本頁目錄」展開檢視。公開網站左側導覽以覆蓋方式開啟，不影響正文及目錄位置。

## 公開 Blog 導覽

首頁、文章、分頁、主題、系列、標籤與歸檔共用同一個網站導覽，統計一律來自全站公開文章。點左上角按鈕開啟；Escape、關閉按鈕或外部遮罩可關閉，鍵盤焦點會回到開啟按鈕。手機使用同一套內容。

- 側欄提供作者、搜尋、主題、歸檔與 RSS；不再列出整份文章清單。
- 主題定義在 `src/lib/blog-navigation.ts` 的 `BLOG_TOPICS`，可合併多個 tag，篇數按文章去重。
- 系列定義在同檔的 `BLOG_SERIES`。文章需明確填寫下列 metadata，category 不會自動推斷為系列：

```yaml
series: coding-agent-cpp
seriesOrder: 2
seriesLabel: CMake 專案的建立
```

系列文章的側欄會顯示目前系列與閱讀順序；一般文章不顯示不相關系列。文末提供系列前後篇及最多三篇依共同標籤挑選的延伸閱讀。現有 category 與文章網址保持相容。

`/topics/` 與 `/series/` 提供完整入口；讀者導覽即使在 dev 預覽也只顯示公開內容，私人筆記樹留在 `/cms`。

## 發布

**儲存到本機、納入公開建置、部署上線是不同動作。** 新筆記預設 `published: false`；既有文件未填此欄位時，沿用公開行為。

```sh
rtk npm run publish:check
rtk npm run build
rtk npm run verify:static
rtk npm run verify:layout
rtk npm run verify:navigation
rtk npm run preview
```

在 metadata 勾選「納入下次公開建置」後，下次 build 會採用該頁最新已儲存內容。公開頁面不可使用 `page:` 連結指向私人或不存在的頁面；發布檢查會阻擋。資料夾 `meta.json` 的 `published: false` 也會排除其下內容。

`dist/` 包含公開文章、導覽、RSS、sitemap、Pagefind 及公開文件直接引用的內容附件。`public/` 是無條件公開目錄，不要把私人附件放入其中。動態計算的附件路徑需改成明確的靜態引用；不再整批複製未引用附件。

`rtk npm run deploy` 會建置、同步至既有 `ref/coldnew.github.io`、提交並 push。同步會刪除已撤下的產物，保留 `.git`；請勿在該部署目錄放置需獨立保存的手工檔案。CMS 與檔案 API 僅存在於 dev server，不會部署。

`verify:layout` 與 `verify:navigation` 會自行啟動暫時的靜態伺服器，以 Playwright 驗證排版、導覽連結、系列、搜尋與鍵盤操作；執行前需先 build，並已安裝 Playwright Chromium（`rtk proxy npx playwright install chromium`）。

## 專案結構

- `src/components/cms/`：React／Yoopta 筆記工作區。
- `scripts/content-store.mjs`：原子檔案儲存、revision、階層、垃圾桶。
- `scripts/cms-dev-server.mjs`：dev 專用 API。
- `src/content/blog/`：MDX／Markdown 與附件。
- `astro/mdx/`：正式 MDX 編譯、頁面連結與附件建置。
- `src/lib/public-posts.ts`：共用公開內容查詢。
- `src/lib/blog-navigation.ts`：公開 Blog 的主題、系列、統計與接續閱讀模型。
- `src/components/BlogFrame.tsx`：共用公開頁面框架與導覽。
- `src/pages/`：靜態 blog 路由。
- [docs/tasks.md](docs/tasks.md)：逐步實作及驗收紀錄。

## 驗證

```sh
rtk npm run test:run
rtk npm run lint
rtk npm run astro -- check
```

第一版以單人、本機使用為範圍。未加入多人協作、Notion database、任意 MDX 視覺區塊或每頁獨立發布快照。完整 Tabs／Cards 巢狀編輯與公開內容的 OKF 匯出留待後續；保留檔案格式與既有公開網址是目前優先原則。

### 知識語法驗證

`npm run verify:cms` 會啟動暫時 dev server，建立獨立私人測試文件，驗證 Yoopta 的往返、Callout、Mermaid、page links、auto-save、undo／redo、非法來源復原與正式網站預覽；結束後清除文件並關閉 server。可用 `CMS_BASE_URL=http://127.0.0.1:4321 npm run verify:cms` 指向已啟動的本機 server。CI 會在 production build 前執行。

完整語法與保存範圍見 [MDX 知識語法契約](docs/mdx-knowledge-syntax.md)。Yoopta 6.0.5 的跨區塊 history 隔離集中在 `src/components/cms/block-history.ts`；升級時必須重跑 `verify:cms`，不能只驗證序列化函式。

### 文章標題與閱讀定位

文章標題由 frontmatter 的 title 產生 H1；新文章正文請從 H2（`##`）開始，子章節依序使用 H3／H4。既有文章的 heading 與錨點保留，以維持外部連結相容性。目錄會標示目前章節，手機點選後收合；鍵盤可透過「跳至正文」跳過導覽。

CI 與部署在 build 後共用 `npm run verify:release`。唯讀格式檢查使用 `npm run format:check`；首次執行瀏覽器驗證前需 `npx playwright install chromium`。靜態 `/build-info.json` 記錄來源 commit、工作目錄是否有變更及建置時間。
