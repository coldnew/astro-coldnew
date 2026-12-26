# astro-coldnew

一個人用的筆記系統：所有內容都是本機的 MDX 純文字檔與照片，用筆記、日記、帳本幾個 App 打開同一個工作區，想公開的文章再明確「發布」成靜態 Blog。公開網站：<https://coldnew.github.io/>

> A single-user notebook where plain MDX files are the source of truth. Several apps (notes, diary, ledger) open the same workspace, work offline as iPhone PWAs, and an explicit publish step feeds a static Astro blog.

## 設計原則

- **檔案就是資料。** 筆記、日記與附件都是 `workspace/` 裡的 MDX 與圖片，可以直接用編輯器打開、交給 Git 管理。搜尋、反向連結等都是讀檔案時算出來的；帳本另有可重建的 SQLite 查詢索引，刪掉會自動重建。不認得的 frontmatter 與 MDX 片段會原樣保留。
- **一個工作區，多個 App。** App 是同一份資料的不同介面，共用元件：筆記裡可以放理財圖表，日記也是一頁頁筆記。
- **預設私人，發布另外按。** 儲存、標示可公開、部署是三個分開的動作。只有 Blog 工作區能發布；帳本永遠不會出現在網站上。
- **手機上要像原生 App。** 每個 App 都能加到 iPhone 主畫面，沒有訊號時照樣能讀能寫，連線後自動同步。

## App

| 網址 | App | 用途 |
| --- | --- | --- |
| `/app` | 入口 | 列出所有 App |
| `/notes`（或 `/note`） | 筆記 | 頁面樹、資料庫、待辦、收件匣、每日筆記；Yoopta 視覺編輯與 MDX 原始碼模式 |
| `/diary`（或 `/journal`） | 日記 | 一天一個 MDX 檔，預設閱讀模式；回顧、那年今日、日曆、精選 #標籤、限時動態式播放 |
| `/finance` | 帳本 | 帳戶、交易、預算、帳單、報表與投資，存成純文字檔 |

各 App 共用的功能：

- **編輯**：段落、表格、Callout、程式碼、數學式，圖片、輪播與影片（iPhone 影片轉成 mp4），X／GitHub／連結卡片，`[[` 頁面連結與反向連結，⌘K 快速搜尋（也搜得到收支）。
- **儲存**：自動儲存並以 revision 防止覆蓋；版本紀錄、本機草稿復原、工作區 Git 提交與還原。
- **離線**：PWA 保留介面與選定的頁面，離線時的修改與新寫的日記先存在裝置上，回到線上後送出；三個 App 都顯示同一個「待同步」數量。
- **安全**：遠端裝置需登入，可用 Face ID（通行密鑰）。App 鎖定會在閒置 1 分鐘到 1 小時後要求重新解鎖，切到背景時畫面模糊。
- **AI（可選）**：接任何相容 Chat Completions 的端點後，可用 ⌘J、`/ai` 或側欄對話整理、續寫、翻譯；修改先以差異預覽，確認後才套用。
- **錯誤紀錄**：設定 → 錯誤紀錄，列出伺服器與 App 的失敗，存在 `workspace/logs/`。

## 快速開始

需要 Node.js 24 與 Git。其他系統套件依功能需要，缺了只影響那個功能：

| 套件 | 用途 | 缺少時 |
| --- | --- | --- |
| `ffmpeg` | 把 iPhone 的 .mov 與大於 10 MB 的 mp4 轉成 1080p H.264 mp4 | 保留原檔，不轉檔 |
| `sips`（macOS 內建） | HEIC 照片轉 JPEG（有 HEVC 的 libvips 時優先用 sharp） | 非 macOS 需要支援 HEVC 的 libvips |
| `lego` | 以 DuckDNS DNS-01 申請 HTTPS 憑證（`scripts/notes-cert.sh`） | 自行準備憑證 |
| `rg`、`rsync` | 部署 Blog（`scripts/deploy.sh` 啟動時檢查） | 無法部署 |
| `python3`、`gcc`／`g++` | LeetCode 資料庫執行 Python、C、C++ 解答 | 該語言無法執行 |
| `rustc`（加 `wasm32-wasip1` target）、`zig`、`wasmtime` | LeetCode 在 WebAssembly 沙箱編譯執行 Rust、C、C++ | 沙箱無法執行 |

macOS 可用 `brew install ffmpeg lego ripgrep rsync zig wasmtime python`，Rust 用 [rustup](https://rustup.rs) 安裝後執行 `rustup target add wasm32-wasip1`。開發與檢查另需 Playwright 瀏覽器（見[開發](#開發)），代理工具另用 `rtk`（見 `AGENTS.md`）。`Dockerfile.production` 的映像只裝了 Git，影片不會轉檔。

```sh
npm install
npm run notes        # 建置介面並啟動筆記伺服器
```

開啟 <http://127.0.0.1:4324/app>。第一次啟動會建立空的 `workspace/`。修改介面後重新執行 `npm run notes`，或分開執行 `notes:build` 與 `notes:start`。

從舊的文章目錄一次性匯入：

```sh
BLOG_IMPORT_ROOT=/path/to/old/blog npm run notes:import
```

### 從手機或其他裝置使用

伺服器預設只接受本機連線。要讓 VPN（例如 Tailscale）裡的裝置連進來，列出允許的網段，遠端裝置要登入：

```sh
NOTES_ALLOW_FROM=100.64.0.0/10 npm run notes:start -- --host 0.0.0.0 --port 4321
```

iPhone 主畫面 App、Face ID 與離線功能需要 HTTPS：設定方式見 [notes-https](docs/notes-https.md)，PWA 與離線見 [notes-pwa](docs/notes-pwa.md)、[notes-offline](docs/notes-offline.md)。

## 資料放在哪

```text
workspace/                  個人資料，不在這個儲存庫裡
├── pages/                  筆記與日記（MDX）與附件，每個工作區一個資料夾
├── publications/blog/      已發布的文章快照，Blog 只從這裡建置
├── finance/                帳本（純文字）
├── logs/                   錯誤紀錄（不進版本控制）
└── auth.json 等            密碼、登入與設定（不進版本控制）
```

備份與還原見 [workspace-backup](docs/workspace-backup.md)，目錄細節見 [workspace-layout](docs/workspace-layout.md)。

## 發布到 Blog

```text
workspace/pages/*.mdx ──(發布)──▶ workspace/publications/blog/ ──(build)──▶ dist/ ──(deploy)──▶ GitHub Pages
      私人筆記                          固定的公開快照與附件                  靜態網站
```

- 發布會把整篇 MDX 與它引用的附件固定成快照。之後的編輯要再發布一次才會公開。
- 連到未發布頁面的 `page:` 連結會擋下發布；子頁面不會跟著父頁面一起發布。
- 建置只讀快照，不讀私人筆記。`verify:release` 會確認草稿沒有出現在 HTML、RSS、sitemap 與搜尋索引裡。

```sh
npm run build            # 由發布快照產生 dist/（含 Pagefind 搜尋）
npm run verify:release   # 檢查產物、版面與私人內容排除
npm run preview          # 預覽 dist/
npm run deploy           # 建置、驗證、推到 GitHub Pages，再通知 IndexNow
```

`deploy` 預期 `ref/coldnew.github.io` 是網站儲存庫的 checkout；用在其他網站時請修改 `scripts/deploy.sh`。筆記伺服器的部署按鈕執行同一套流程。

Blog 本身是 Astro 靜態網站：RSS、sitemap、Pagefind 全文搜尋、系列／標籤／分類／歸檔頁、Open Graph 圖卡與 JSON-LD、giscus 留言，舊網址保持可用。部署後會以 [IndexNow](https://www.indexnow.org/) 通知搜尋引擎（`INDEXNOW=0` 可略過，手動操作見 `scripts/publish/indexnow.mjs`）。公開圖片會加上像素浮水印，首次建置需要 Rust 與網路，見 [公開圖片的像素浮水印](docs/public-image-watermark.md)。

`public/` 裡的檔案一律公開，私人附件請放在工作區內。

## 開發

```sh
npm run lint             # Biome
npm run format:check
npx astro check          # 型別檢查
npm run test:fast        # Vitest，略過較慢的 Git 測試
npm run test:run         # 完整 Vitest
npx playwright install chromium firefox webkit
npm run verify:notes     # 以暫存工作區跑筆記端對端驗證
```

`package.json` 裡還有許多聚焦的 `verify:*`（日記、離線、圖片、理財等），說明見 [verification-harness](docs/verification-harness.md)。系統怎麼組成、如何新增區塊或 API，見 [architecture](docs/architecture.md)。

CI（`.github/workflows/ci.yml`）在 master、PR 與 tag 上執行：`ci` job 跑 lint、型別、單元測試與 `verify:release`，負責把關發版；`browser` job 在 macOS 跑瀏覽器驗證，部分腳本在 hosted runner 上不穩定，只供參考。

## 版本與發版

軟體版本與 Blog 部署分開：版本是 annotated Git tag，更新內容先寫在 [CHANGELOG](CHANGELOG.md) 的 `Unreleased`。

```sh
npm run release:prepare -- 1.2.3 --source <HEAD SHA> --date YYYY-MM-DD --notes <notes.md> --write
```

tag 與 master 一起 push 後，CI 驗證並打包，再建立 GitHub Release。流程見 [發版計畫](docs/release-plan.md) 與 [發版 CI](docs/release-ci.md)。

## 參考

### 環境變數

| 變數 | 用途 |
| --- | --- |
| `WORKSPACE_DIR` | 工作區根目錄（預設 `./workspace`） |
| `PUBLICATION_DIR` | 發布快照目錄（預設 `workspace/publications/blog`） |
| `NOTES_HOST`、`NOTES_PORT` | 筆記伺服器位址（預設 `127.0.0.1:4324`）；`--host`、`--port` 優先 |
| `NOTES_ALLOW_FROM` | 允許連線的網段（CIDR，以逗號分隔） |
| `NOTES_DEPLOY` | 設為 `0` 停用伺服器內的部署按鈕 |
| `BLOG_SITE_URL` | 公開網站網址（預設 `https://coldnew.github.io`） |
| `INDEXNOW` | 設為 `0` 部署後不通知 IndexNow |
| `BLOG_IMPORT_ROOT` | `notes:import` 的來源目錄 |
| `GENERATED_CONTENT_DIR`、`BLOG_OUT_DIR` | 測試時隔離建置輸入與產物 |

AI 端點、Git 遠端與部署狀態存在 `workspace/` 裡不進版本控制的檔案，金鑰不會進入快照或網站。容器化部署見 [docker-production](docs/docker-production.md)。

### 專案結構

| 路徑 | 內容 |
| --- | --- |
| `src/components/cms/` | 筆記、日記、帳本的 React 介面 |
| `src/pages/`、`src/layouts/`、`astro/mdx/` | Blog 的路由、版型與 MDX 編譯 |
| `scripts/notes-server.ts`、`scripts/api/` | 筆記伺服器與 API 路由 |
| `scripts/content/` | 原子儲存、revision、頁面索引與日記 |
| `scripts/finance/` | 帳本的儲存與 API |
| `scripts/publish/`、`scripts/export-blog.mjs` | 發布快照、Blog 建置輸入、SEO 與 IndexNow |
| `scripts/deploy.sh` | 部署流程 |
| `scripts/verify/` | Playwright 端對端驗證 |
| `fixtures/blog/` | CI 用的公開文章與草稿範例 |
| `docs/` | 設計文件、驗收紀錄與工作清單 |

### 文件

- [系統架構](docs/architecture.md)、[Yoopta 與 MDX 設計](docs/yoopta-mdx-design.md)、[MDX 知識語法](docs/mdx-knowledge-syntax.md)
- [日記 App](docs/diary-app-plan.md)、[理財設計](docs/finance-design.md)、[AI 助手設計](docs/ai-assistant-design.md)
- [離線閱讀](docs/notes-offline.md)、[離線編輯](docs/notes-offline-editing.md)、[離線附件](docs/notes-offline-attachments.md)
- [工作區 Git](docs/workspace-git.md)、[備份與還原](docs/workspace-backup.md)、[發布與交付](docs/publication-delivery.md)
- [工作清單與驗收紀錄](docs/tasks.md)、[更新紀錄](CHANGELOG.md)

## 授權

程式碼採 [MITNC-1.0](LICENSE)（MIT + NO CLAUDE）授權。Blog 文章內容採 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hant)，並同樣適用 MITNC-1.0 第 2 節的排除條款：不授予 Anthropic、其關係企業及其爬蟲、模型與服務（包括 Claude）任何權利，也不允許用於文字與資料探勘。網站上的完整條款在 <https://coldnew.github.io/LICENSE.txt>，`robots.txt` 也封鎖了 Anthropic 的爬蟲。

第三方程式碼與套件依各自的授權條款。
