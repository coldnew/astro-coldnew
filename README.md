# astro-coldnew

單人使用的 MDX 筆記工作區，加上一個由它發布的靜態 Blog。公開網站：<https://coldnew.github.io/>

> A single-user MDX notebook (Yoopta visual editor, files as the source of truth) with an explicit publish step to a static Astro blog.

筆記以 MDX 檔案保存在本機，用瀏覽器中的 Yoopta 視覺編輯器或 CodeMirror 原始碼模式撰寫。Blog 只是其中一個工作區：只有按下「發布」時，才會把該篇文章固定成快照，靜態網站也只從快照建置。儲存筆記不會改變線上版本。

## 特色

**App**

同一個工作區資料夾，用不同的 App 打開；每個都能各自加到 iPhone 主畫面：

- `/app`：所有 App 的入口。
- `/notes`（也可用 `/note`）：筆記。
- `/diary`（也可用 `/journal`）：日記，一天一個 MDX 檔。預設閱讀模式，按「編輯」才寫；有回顧（日／週／月／年照片卡片、那年今日、隨機一天）、日曆、精選 #標籤、IG 式限時動態播放、月／年回顧、依年份分組的搜尋。照片依拍攝日期歸到那一天，iPhone 影片上傳時轉成 mp4。
- `/finance`：帳本。私人工作區，永遠不會發布到 Blog。

**筆記工作區**

- 檔案即來源：MDX／Markdown 與附件存在 `workspace/pages/`，可交給 Git 管理；未知的 frontmatter 與無法視覺化的 MDX 片段原樣保留，儲存時記錄 `createdAt`／`updatedAt`。
- Yoopta 視覺編輯：段落、標題、列表、表格、引用、Callout、程式碼、數學式、圖片（含圖說與來源）、圖片並排與輪播、分欄、影片、X／GitHub／連結卡片、互動圖等區塊；需要時可切換到有語法檢查的 MDX 原始碼模式與分割預覽。
- 多個工作區（個人筆記、Blog、自訂），各自有首頁、頁面樹、收藏、快速搜尋、每日筆記、待辦、收件匣與垃圾桶；`[標題](page:頁面ID)` 內部連結、`[[` 連結選單與反向連結。
- 資料庫：表格、看板、畫廊、列表、行事曆與時間軸檢視，關聯、彙總、公式、CSV 匯入匯出與多列範本，可嵌入任何筆記。
- 自動儲存與 revision 衝突保護、多分頁同步、版本紀錄、本機草稿復原、Git 提交／還原；頁面可匯出為 MDX 或 ZIP。
- 可選的 ✦ AI：設定任一相容 Chat Completions 的端點後，可用行內提示（⌘J、`/ai`）或側欄對話整理、續寫、翻譯、改寫與畫架構圖；修改先以差異預覽，確認後才套用，並可檢視實際執行的工具紀錄。
- 批注與私人想法、標籤建議、外部連結預覽、註腳、目錄、emoji 與文字顏色。
- 理財記帳工作區（帳戶、預算、帳單、報表、投資），資料同樣存成可版本控制的純文字檔；⌘K 也能搜尋收支。
- 圖片輪播與日記都支援影片；拖放或貼上的影片也一樣，iPhone 影片會轉成 mp4。
- iPhone／iPad 有 iOS 風格介面；PWA 提供介面快取、選擇性離線閱讀與離線編輯。
- App 鎖定：其他裝置閒置一段時間（1 分鐘到 1 小時，可關閉）後要用 Face ID 或密碼解鎖，切到背景時畫面模糊。
- 設定 → 錯誤紀錄：伺服器與 App 的失敗紀錄，存在 `workspace/logs/`，不進版本控制。
- 檔案是唯一來源；SQLite 只是可重建的索引快取，刪掉會自動重建。

**靜態 Blog**

- Astro 7.5 靜態輸出：RSS、sitemap、Pagefind 全文搜尋、主題／系列／標籤／分類／歸檔頁；iPhone／iPad 有專屬閱讀版面。
- SEO：每篇文章的 Open Graph 圖卡、JSON-LD（BlogPosting、BreadcrumbList）、圖片尺寸與載入優先順序、精簡摘要；部署後以 IndexNow 通知搜尋引擎。
- 文章頁顯示最後更新日期、閱讀時間與字數；giscus 留言（GitHub Discussions）。
- 舊網址相容：既有文章網址與舊站路徑保持可用。

## 發布模型

```text
workspace/pages/*.mdx ──(發布)──▶ workspace/publications/blog/ ──(build)──▶ dist/ ──(deploy)──▶ GitHub Pages
      私人筆記                          固定的公開快照與附件                  靜態網站
```

- 新筆記預設私人。儲存、標示可公開與部署是三個分開的動作。
- 發布會固定整篇 MDX 與其引用的附件；之後的編輯在再次發布前都不會公開。
- 指向未發布頁面的 `page:` 連結會阻擋發布；子頁面不會隨父頁面自動發布。
- 建置只讀發布快照，不讀私人筆記；`verify:release` 會確認草稿沒有進入 HTML、RSS、sitemap 與搜尋索引。

## 快速開始

需要 Node.js 24。

```sh
npm install
npm run notes
```

開啟 <http://127.0.0.1:4324>。`notes` 會建置筆記介面並啟動獨立的 Node 伺服器（不需要 Astro dev）；修改介面後重新執行，或分別使用 `notes:build` 與 `notes:start`。第一次啟動會建立空的 `workspace/`。

若要從另一份舊的文章目錄一次性匯入：

```sh
BLOG_IMPORT_ROOT=/path/to/old/blog npm run notes:import
```

### 從其他裝置連線

伺服器預設只監聽本機。要從 VPN（例如 Tailscale）或區網中的其他裝置使用 HTTP，請明確列出允許的網段；遠端使用者需登入：

```sh
NOTES_ALLOW_FROM=100.64.0.0/10 npm run notes:start -- --host 0.0.0.0 --port 4321
```

使用 `https://coldnew.duckdns.org/app` 時，需依 [notes-https](docs/notes-https.md) 設定憑證並在 443 port 啟動 HTTPS；上方的 4321 指令只提供 HTTP。PWA 與離線功能見 [notes-pwa](docs/notes-pwa.md) 與 [notes-offline](docs/notes-offline.md)。

## 建置與部署 Blog

```sh
npm run build            # 由發布快照產生 dist/（含 Pagefind）
npm run verify:release   # 檢查產物、版面、導覽、閱讀與私人內容排除
npm run preview          # 預覽 dist/
npm run deploy           # 建置、驗證、同步到 GitHub Pages 儲存庫並 push，再通知 IndexNow
```

`deploy` 預期 `ref/coldnew.github.io` 是網站儲存庫的 checkout；使用在其他網站時請修改 `scripts/deploy.sh`。筆記伺服器也提供部署按鈕，背後執行相同流程。Blog 開發預覽可用 `npm run dev`；需要搜尋時用 `npm run dev:search`。

首次建置公開圖片需要 Rust 與網路，以取得固定版本的 TrustMark 工具與模型；快取後可離線重建。選型、驗證與限制見 [公開圖片的像素浮水印](docs/public-image-watermark.md)。

`public/` 內的檔案一律公開；私人附件請放在工作區內。

### 通知搜尋引擎（IndexNow）

Blog 以 [IndexNow](https://www.indexnow.org/) 通知 Bing 等搜尋引擎重新抓取。金鑰檔 `public/444893af809d4e63988611cf4931244e.txt` 會隨 Blog 部署到網站根目錄，搜尋引擎以它確認提交來源；金鑰本來就是公開的。

每次部署 push 後，`deploy.sh` 會等 GitHub Pages 提供這次建置的 `build-info.json`，再送出這次部署提交中新增或修改的 sitemap 頁面與被移除的頁面。送出失敗只會警告、不會讓部署失敗；設定 `INDEXNOW=0` 可略過。手動操作：

```sh
node scripts/publish/indexnow.mjs --all                            # 預覽 dist/ sitemap 中的所有網址
node scripts/publish/indexnow.mjs URL…                             # 預覽指定網址
node scripts/publish/indexnow.mjs --deploy ref/coldnew.github.io   # 預覽最後一次部署變更的頁面
node scripts/publish/indexnow.mjs --all --submit                   # 確認線上金鑰檔後送出
```

只有加上 `--submit` 才會連線。全部重送請留給大改版。

## 版本與發版

軟體版本與 Blog 部署分開追蹤：版本對應不可變的 annotated Git tag，更新說明寫在 [CHANGELOG](CHANGELOG.md) 的 `Unreleased`。

```sh
npm run release:prepare -- 1.2.3 --source <HEAD SHA> --date YYYY-MM-DD --notes <notes.md> --write
npm run release:prepare -- --check-tag v1.2.3
```

版本準備需要乾淨的 checkout。建立 tag 並與 master 一起 push 後，CI 驗證 tag 來源、建置與打包產物，再建立 GitHub Release；Release 內文是該版的 CHANGELOG 段落，加上依 Conventional Commit 類型分組的繁體中文提交紀錄。流程見 [發版計畫](docs/release-plan.md) 與 [發版 CI](docs/release-ci.md)。

## 專案結構

| 路徑 | 內容 |
| --- | --- |
| `src/components/cms/` | Yoopta 筆記介面（React） |
| `src/pages/`、`src/layouts/`、`astro/mdx/` | 靜態 Blog 的路由、版型與 MDX 編譯 |
| `src/styles/reading.css` | 編輯器、私人預覽與 Blog 共用的閱讀樣式 |
| `scripts/notes-server.ts`、`scripts/workspace/workspace-api.mjs` | 筆記伺服器與 API |
| `scripts/content/content-store.mjs` | 原子儲存、revision、階層與垃圾桶 |
| `scripts/publish/publication-store.mjs`、`scripts/export-blog.mjs` | 發布快照與 Blog 建置輸入 |
| `scripts/publish/seo-build.mjs`、`scripts/publish/indexnow.mjs` | 建置後的 OG 圖卡、sitemap 與圖片提示；IndexNow 提交 |
| `scripts/deploy.sh`、`scripts/publish/blog-deploy.mjs` | 部署流程與筆記伺服器的部署工作 |
| `scripts/release-*.mjs`、`scripts/lib/github-release.mjs` | 版本準備、CI 驗證打包與 GitHub Release |
| `scripts/verify/verify-*.mjs` | Playwright 端對端驗證 |
| `workspace/` | 個人資料（筆記、發布快照、理財），本儲存庫不含 |
| `fixtures/blog/` | CI 用的公開文章與草稿範例 |
| `docs/` | 設計文件、驗收紀錄與工作清單 |

## 設定

| 環境變數 | 用途 |
| --- | --- |
| `WORKSPACE_DIR` | 工作區根目錄（預設 `./workspace`） |
| `PUBLICATION_DIR` | 發布快照目錄（預設 `workspace/publications/blog`） |
| `NOTES_HOST`、`NOTES_PORT` | 筆記伺服器位址（預設 `127.0.0.1:4324`）；CLI 的 `--host`、`--port` 優先 |
| `NOTES_ALLOW_FROM` | 允許連線的用戶端網段（CIDR，以逗號分隔） |
| `NOTES_DEPLOY` | 設為 `0` 時停用伺服器內的部署按鈕 |
| `BLOG_SITE_URL` | 公開網站網址（預設 `https://coldnew.github.io`），用於部署確認與 IndexNow |
| `INDEXNOW` | 設為 `0` 時部署後不通知 IndexNow |
| `BLOG_IMPORT_ROOT` | `notes:import` 匯入舊文章的來源目錄 |
| `GENERATED_CONTENT_DIR`、`BLOG_OUT_DIR` | 測試時隔離建置輸入與產物 |

AI 連線、Git 遠端與部署狀態等設定存於 `workspace/` 內被 Git 忽略的檔案，金鑰不會進入發布快照或靜態網站。容器化部署見 [docker-production](docs/docker-production.md)、`compose.production.yml` 與 `.env.production.example`。

## 開發與驗證

```sh
npm run lint           # Biome
npm run format:check
npx astro check        # 型別檢查
npm run test:run       # Vitest
npx playwright install chromium firefox webkit
npm run verify:notes   # 以暫存工作區驗證筆記編輯與發布流程（三種瀏覽器）
npm run build && npm run verify:release
```

另有許多聚焦的 `verify:*` 指令（圖片、列表、AI、原始碼編輯、理財等），見 `package.json`；驗證工具說明見 [verification-harness](docs/verification-harness.md)。

CI（`.github/workflows/ci.yml`）在 master、PR 與 tag 上執行：

- `ci`（Ubuntu 24.04）：lint、格式、型別、單元測試，以 `fixtures/blog/` 建置兩份產物並跑 `verify:release`；tag 時再驗證來源並打包。發版由這個 job 把關。
- `browser`（macOS）：完整的 `verify:notes` 與 PWA／離線驗證，每個失敗腳本都以 annotation 標出。部分腳本在 hosted runner 上仍有時序不穩定，因此僅供參考、不阻擋發版；發版前請在本機跑完整驗證。

## 文件

- [系統架構](docs/notes-system-architecture.md)、[Yoopta 與 MDX 設計](docs/yoopta-mdx-design.md)
- [MDX 知識語法契約](docs/mdx-knowledge-syntax.md)、[原始碼編輯器](docs/mdx-source-editor.md)
- [工作區目錄](docs/workspace-layout.md)、[工作區 Git](docs/workspace-git.md)、[備份與還原](docs/workspace-backup.md)
- [離線閱讀](docs/notes-offline.md)、[離線編輯](docs/notes-offline-editing.md)、[離線附件](docs/notes-offline-attachments.md)
- [發布與交付](docs/publication-delivery.md)、[發版計畫](docs/release-plan.md)、[發版 CI](docs/release-ci.md)、[giscus 留言](docs/giscus-comments.md)
- [理財設計](docs/finance-design.md)、[日記 App](docs/diary-app-plan.md)、[AI 助手設計](docs/ai-assistant-design.md)
- [工作清單與驗收紀錄](docs/tasks.md)、[更新紀錄](CHANGELOG.md)

## 授權

本專案的程式碼採 [MITNC-1.0](LICENSE) 授權；Blog 文章內容維持 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hant)。第三方程式碼與套件依各自的授權條款。
