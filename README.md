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
- 基本 Markdown 可使用視覺編輯與 `/` 區塊指令。含 JSX、表格、Mermaid 等進階內容時使用 MDX 原始碼，避免轉換遺失。
- split／preview 使用正式 Astro 頁面的最後儲存版本。新筆記需儲存後才有預覽；語法錯誤會顯示 Astro 錯誤頁。
- 垃圾桶保留正文與附件，還原後一律私人。有子頁面的頁面需先移動子頁面。
- 外部編輯造成 revision 衝突時會停止自動儲存。先複製需要保留的文字，再重新載入磁碟版本。
- 未儲存內容暫存於目前分頁的 sessionStorage，重新載入可復原；正式內容與歷史仍應以檔案及 Git 保存。

目錄以文章最淺的標題為第一層，字級依序為 14／13／12px；較深層維持 12px，縮排每層 12px、最多 36px。

文章右側目錄依內容區寬度顯示：至少 1024px 時使用 sticky 目錄；手機及開啟左側欄後空間不足時，改用文章上方「本頁目錄」展開檢視。

## 發布

**儲存到本機、納入公開建置、部署上線是不同動作。** 新筆記預設 `published: false`；既有文件未填此欄位時，沿用公開行為。

```sh
rtk npm run publish:check
rtk npm run build
rtk npm run verify:static
rtk npm run verify:layout
rtk npm run preview
```

在 metadata 勾選「納入下次公開建置」後，下次 build 會採用該頁最新已儲存內容。公開頁面不可使用 `page:` 連結指向私人或不存在的頁面；發布檢查會阻擋。資料夾 `meta.json` 的 `published: false` 也會排除其下內容。

`dist/` 包含公開文章、導覽、RSS、sitemap、Pagefind 及公開文件直接引用的內容附件。`public/` 是無條件公開目錄，不要把私人附件放入其中。動態計算的附件路徑需改成明確的靜態引用；不再整批複製未引用附件。

`rtk npm run deploy` 會建置、同步至既有 `ref/coldnew.github.io`、提交並 push。同步會刪除已撤下的產物，保留 `.git`；請勿在該部署目錄放置需獨立保存的手工檔案。CMS 與檔案 API 僅存在於 dev server，不會部署。

`verify:layout` 會自行啟動暫時的靜態伺服器，以 Playwright 驗證手機與桌面排版；執行前需先 build，並已安裝 Playwright Chromium（`rtk proxy npx playwright install chromium`）。

## 專案結構

- `src/components/cms/`：React／Yoopta 筆記工作區。
- `scripts/content-store.mjs`：原子檔案儲存、revision、階層、垃圾桶。
- `scripts/cms-dev-server.mjs`：dev 專用 API。
- `src/content/blog/`：MDX／Markdown 與附件。
- `astro/mdx/`：正式 MDX 編譯、頁面連結與附件建置。
- `src/lib/public-posts.ts`：共用公開內容查詢。
- `src/pages/`：靜態 blog 路由。
- [docs/tasks.md](docs/tasks.md)：逐步實作及驗收紀錄。

## 驗證

```sh
rtk npm run test:run
rtk npm run lint
rtk npm run astro -- check
```

第一版以單人、本機使用為範圍。未加入多人協作、Notion database、任意 MDX 視覺區塊或每頁獨立發布快照。收藏、收件匣、圖片上傳等功能仍可繼續改善；保留檔案格式與既有公開網址是目前優先原則。
