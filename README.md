# 單人 MDX 筆記系統與靜態 Blog

主要產品是管理多個 workspace 的私人筆記系統：Yoopta 提供編輯介面，MDX 保存正文。Blog 是其中一個具有靜態發布能力的 workspace，公開網站使用明確選定的快照；儲存筆記不會改變公開版本。既有 Markdown 保持相容，Org-mode 不再維護。

## 開始使用

```sh
rtk npm install
rtk npm run notes
```

開啟 http://127.0.0.1:4324。正式文章與公開快照存於獨立的 `workspace` Git 儲存庫；新工作區可直接執行 `notes`。若有另一份舊文章目錄需要一次性匯入，使用 `rtk proxy env BLOG_IMPORT_ROOT=/path/to/old/blog npm run notes:import`；匯入會複製筆記與附件、不覆蓋已有檔案，首次建立公開快照，重跑不會重新發布已撤下文章。

`notes` 建置介面並啟動獨立 Node 伺服器，不需要 Astro dev。介面修改後重新建置；可分別使用 `notes:build`、`notes:start`。預設只監聽本機，適用單人使用，沒有多人協作或帳號系統。

- 新筆記從視覺編輯開始，900ms 閒置後自動儲存，也可使用 Cmd/Ctrl+S；支援原始碼、分割與最後儲存版本的私人預覽。
- 側欄提供搜尋、收藏、頁面樹、最近筆記與垃圾桶。拖曳或鍵盤表單可調整父頁面與排序，不改檔名或頁面 ID。
- `[標題](page:頁面ID)` 支援內部連結與反向連結；私人預覽連到私人頁面。
- 頁面採單一頂列與直接寫作畫布；右上角「⋯」開啟屬性、統計、頁面連結及垃圾桶操作，Escape 或點擊外部可關閉。頂列圖示可切換視覺／原始碼模式。
- 一般段落、H1–H3、行內格式、連結、簡單引用、Callout 與 Mermaid 支援視覺編輯。複雜清單、表格、未知 JSX 與巢狀元件保留成局部來源區塊，未修改部分保留原文。獨立 Markdown 圖片使用原生 Image 區塊；視覺模式可用 `/image`、貼上或拖放上傳，滑過圖片可替換、編輯替代文字與說明、調整寬度／對齊及放大檢視。簡單靜態雙欄圖片群組保留外層原文，群組標籤仍以來源模式修改。
- 程式碼區塊可直接在語法高亮上編輯，支援語言選擇、複製、Tab／Shift+Tab 縮排與選取範圍縮排；長行可水平捲動或切換換行。`/code` 建立相同介面的區塊，既有 fence 的檔名與 metadata 保留。
- 非法 MDX 暫停自動儲存；目前分頁的 sessionStorage 保存未儲存復原資料。外部修改造成 revision 衝突時停止寫入，需保留文字後重新載入磁碟版本。
- 垃圾桶保留正文與附件；刪除已發布筆記會撤下其下次匯出版本。有子頁面時需先移動子頁面。

`workspace/pages/` 的筆記／附件、`workspace/workspaces.json` 與 `workspace/finance/` 的完整財務來源可進 Git。SQLite 是可重建索引；金鑰設定、資料庫、暫存與備份仍被忽略。程式不會自動 commit／push，只有實際提交的版本受到 Git 保護。公開快照有獨立歷史，不能取代私人來源。詳見 [儲存與復原](docs/finance-storage.md)。

完整離線備份使用 `rtk npm run workspace:backup -- create --to /secure-backups/new-backup --offline`；先停止服務與其他 writer，目的地須不存在。工具納入歷史、對話、恢復紀錄與公開快照，排除 API 設定及衍生索引，並能驗證與還原到全新目錄。操作與隔離演練見 [工作區備份與還原](docs/workspace-backup.md)。

## 透過 ZeroTier 查看

```sh
rtk proxy env NOTES_ALLOW_FROM=10.147.20.0/24 npm run notes:start -- --host --port 4321
```

`--host` 不帶值時監聽 `0.0.0.0`，也可使用 `--host <ZeroTier-IP>`。CLI 的 `--host`／`--port` 優先於環境變數；未指定時沿用 `NOTES_HOST`、`HOST` 與 `NOTES_PORT`，預設為 `127.0.0.1:4324`。上述遠端編輯指令使用 `http://<ZeroTier-IP>:4321/app`。介面有修改時先以 Node 24 執行 `notes:build`，再重啟。

請將 `NOTES_ALLOW_FROM` 換成自己的 ZeroTier 網段；未設定時只接受本機。需要 iPad HTTPS 時，可設定 `NOTES_TLS_CERT`／`NOTES_TLS_KEY`，並選用 HTTP 轉址 listener；憑證準備、iPad 信任與切換方式見 [HTTPS 設定](docs/notes-https.md)。

## 工作區

PWA 已提供安全環境下的介面快取、離線連線提示與安全更新；不快取筆記／API，也不提供離線筆記編輯。ZeroTier HTTP 的 4321 仍可線上使用；離線重開提示需 HTTPS，詳見 [PWA 範圍與更新](docs/notes-pwa.md) 與 [HTTPS 設定](docs/notes-https.md)。

側欄可切換「個人筆記」、「Blog」或建立自己的 workspace。每個 workspace 有自己的首頁、最近頁面、搜尋、頁面樹、收藏與垃圾桶；私人連結仍可跨 workspace 引用。

既有文件未填 `workspaceId` 時保留在 Blog，原始檔案不需重寫。新筆記歸屬目前 workspace，API 未指定的新根頁預設「個人筆記」。一般 workspace 不顯示 Blog 發布表單，Blog workspace 內也可以有私人草稿與參考資料。

在「右上角 ⋯ → 筆記屬性 → 移動到工作區」可移動已儲存的頁面，保留 ID、正文、檔案與附件路徑。父頁面與排序重設；有子頁面時需先移動子頁面。移入 Blog 不自動發布，移出也不自動撤下公開快照；移出的已發布頁面保留撤下入口，更新版本則需先移回 Blog。

Workspace 是單人整理範圍，不是帳號／權限邊界。私人 registry 在 `workspace/workspaces.json`，請與筆記一起備份。本階段支援多個筆記 workspace、一個 Blog 發布目標，未加入多網站建置。

## 明確發布與部署

在 Blog workspace 右上角「發布」（或「⋯ → Blog 發布」）設定公開標題、網址與其他公開資訊，再按「建立 Blog 發布版本」。往後編輯筆記仍是私人草稿，只有按「更新 Blog 發布版本」才替換快照。公開網址首次確定後保持穩定；公開 metadata 與私人筆記資訊分開。

發布會固定整頁 MDX 與直接引用附件的位元組。子頁面不會自動發布；指向未發布頁面的 `page:` 連結會阻擋發布。`published: true` frontmatter 不具發布權限，也沒有自動隱藏私人區塊的功能，請確認整頁內容可公開。

```sh
rtk npm run build
rtk npm run verify:release
rtk npm run preview
```

建置只讀 `publications/blog` 的有效 manifest 與快照，不讀工作中的私人筆記。`dist/` 包含選定版本的 HTML、RSS、sitemap、Pagefind 與附件。撤下後須重新建置並部署，線上版本才會移除；撤下不刪除筆記或既有快照歷史。

`public/` 內檔案無條件公開，私人附件應放在 workspace。附件需使用明確的靜態引用。`rtk npm run deploy` 會驗證、同步至既有 `ref/coldnew.github.io`、提交並 push；此流程不部署筆記伺服器或寫入 API。

Blog 開發可用 `rtk npm run dev`（4321）；搜尋需要先建置，或使用 `dev:search`。日常筆記使用獨立的 4324 伺服器。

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

`/topics/` 與 `/series/` 提供完整入口；讀者導覽即使在 dev 預覽也只顯示公開內容，私人筆記樹留在獨立筆記伺服器。

## 專案結構與設定

- `workspace/workspaces.json`：workspace 定義，未自訂時使用內建個人筆記／Blog。
- `workspace/pages/personal/`、`workspace/pages/blog/`：各工作區的 MDX 與附件；檔名由標題產生，使用 Git 版本控制。
- `workspace/pages/.layout.json`、`.paths.json`：目錄格式與舊路徑索引，改名保留筆記 ID／書籤。詳見 [工作區目錄](docs/workspace-layout.md)。
- `workspace/finance/ledger.json`、`manifest.json`：完整財務來源，可進 Git。
- `workspace/data/finance.sqlite`：可由來源重建的查詢索引，Git 忽略。
- `workspace/publications/blog/`：追蹤於獨立 workspace Git 儲存庫的公開 manifest、不可變快照及附件。
- `.generated/content/`：由有效公開快照重建的 Astro 輸入。
- `fixtures/blog/`：CI 專用的公開文章與私人草稿範例；正式內容存於獨立的 `workspace` Git 儲存庫。若需從舊來源匯入新工作區，可指定 `BLOG_IMPORT_ROOT` 再執行 `npm run notes:import`。
- `src/components/cms/`：Yoopta 編輯器與筆記介面。
- `scripts/notes-server.ts`、`workspace-api.mjs`、`workspace-preview.tsx`：獨立伺服器、共用 API 與私人 MDX 預覽。
- `scripts/content-store.mjs`：原子儲存、revision、階層與垃圾桶。
- `scripts/publication-store.mjs`、`export-blog.mjs`：發布快照與靜態輸入生成。
- `astro/mdx/`、`src/pages/`：MDX 編譯與靜態 Blog。

環境變數 `WORKSPACE_DIR` 指定工作區根目錄（筆記位於其 `pages/`）；`PUBLICATION_DIR` 指定公開快照目錄；`NOTES_PORT` 指定筆記伺服器連接埠。測試可另設 `GENERATED_CONTENT_DIR` 與 `BLOG_OUT_DIR` 隔離建置輸入與產物。

架構與驗收紀錄見 [設計文件](docs/notes-system-architecture.md)及 [tasks](docs/tasks.md)。完整語法範圍見 [MDX 知識語法契約](docs/mdx-knowledge-syntax.md)。清單／表格完整視覺 adapter、巢狀 Tabs／Cards、元件 registry 與 OKF 匯出是後續工作。

## 驗證

```sh
rtk npm run test:run
rtk npm run lint
rtk npm run format:check
rtk npm run astro -- check
rtk proxy npx playwright install chromium
rtk npm run verify:notes
rtk npm run build
rtk npm run verify:release
```

`verify:images` 可單獨建置並驗證圖片上傳／替換／貼上／拖放、縮放／undo／redo、重新載入、私人預覽、雙欄圖片與手機比例。

`verify:notes` 建置筆記介面，以獨立暫存工作區啟動 production 筆記伺服器，驗證 Yoopta 往返、undo／redo、復原、私人預覽及明確發布；另建置隔離的 Astro 網站，確認草稿與子頁面不會進入 HTML、RSS、Pagefind，附件版本固定，撤下與重新發布保持網址。測試結束會清除暫存資料。

`verify:release` 檢查正式產物、附件、版面、導覽與閱讀定位。Yoopta 的跨區塊 history 隔離集中在 `block-history.ts`，升級時必須重跑瀏覽器驗證。

### 文章標題與閱讀定位

文章標題由 frontmatter 的 title 產生 H1；新文章正文請從 H2（`##`）開始，子章節依序使用 H3／H4。既有文章的 heading 與錨點保留，以維持外部連結相容性。目錄會標示目前章節，手機點選後收合；鍵盤可透過「跳至正文」跳過導覽。

CI 與部署在 build 後共用 `npm run verify:release`。唯讀格式檢查使用 `npm run format:check`；首次執行瀏覽器驗證前需 `npx playwright install chromium`。靜態 `/build-info.json` 記錄來源 commit、工作目錄是否有變更及建置時間。

### 舊站文章回遷

舊站 `_posts` 的 MDX 回遷已完成：新增 107 篇私人 Blog 筆記，7 篇已有版本保持原樣，751 個附件納入 Git。新文章尚未發布；來源對照、語法調整與重跑方式見 [舊站遷移紀錄](docs/migrations/legacy-articles.md)。可用 `rtk npm run verify:legacy-articles` 檢查。

### 私人筆記 AI 助手

側欄「伺服器設定」管理所有工作區共用的 AI 連線。填入完整 Chat Completions API 網址、模型 ID、選填金鑰後儲存，再按「測試已儲存的連線」。支援這個 API 契約的遠端或本機服務；金鑰留白保留原值，勾選清除才刪除。模型與網址不預先替你啟用。OpenAI 官方端點必須有金鑰，缺少時助手顯示「缺少 API 金鑰」且不送出請求；localhost／私人網段等本機服務可不填金鑰。設定與助手會顯示「尚未測試」「可使用」「認證失敗」「找不到模型或端點」「暫時受限」「無法連線」等狀態，依最近一次測試或實際請求的結果判斷，結果只對同一組設定有效，改設定後回到「尚未測試」。認證或模型錯誤需先修改設定；限流、逾時等暫時問題仍可重試。模型名稱由目標服務驗證，不在本機猜測。

文章頂列 ✦ 以目前筆記正文為範圍；選取文字後的浮動工具列可只處理選取內容，區塊右鍵選單可只處理目前區塊。可摘要、整理、續寫、翻譯成繁體中文、精簡或輸入自訂指令。按下產生時只傳送明示範圍與指令，不讀取其他文件或圖片內容。

助手可以直接輸入要求，或點快捷任務填入指令；⌘／Ctrl + Enter 送出。選取處的小面板標示原區塊，全文對話在側邊，手機使用全螢幕。回覆先顯示可編輯草稿，也能展開查看送出的原文及修改前後比較。整篇助手可加入末尾；局部助手可插入區塊下方，或明確接受後取代單一區塊的選取文字／正文，保留前後文與 Callout／列表屬性，沿用自動儲存與 undo／redo。跨區塊選取僅提供插入；圖片、程式碼與未知 MDX 元件不提供正文取代。筆記變更後禁止套用舊結果；選取範圍失效時必須重新選取。關閉／取消會中斷請求。

設定存於忽略版本控制的 `workspace/server-settings.json`，檔案權限 0600；金鑰以明文供伺服器使用，請另行備份保管，不要隨筆記加入 Git。瀏覽器只收到是否已儲存金鑰。設定、金鑰與未接受草稿不進入發布快照或靜態 Blog；接受後仍須另行明確發布。AI 回覆不會當成可執行 MDX 插入。支援本次開啟內的連續對話：輸入「再短一點」會帶上固定來源、先前問答與上一版草稿。失敗／取消不寫入文件，追問失敗保留上一版；重新開始清空對話，正文變更需重新開始或重新選取。可輸入 `@` 或按「@ 引用筆記」搜尋標題，最多加入 5 篇唯讀參考；預設只列目前工作區，勾選後才列其他工作區。來源可預覽／移除，追問固定來源版本；來源變更會拒絕生成，需重新開始並重新加入。尚無串流或自動語意搜尋。

`rtk npm run verify:ai` 使用隔離筆記與本機假模型驗證（含 verify-notes-ai-status 的設定／錯誤狀態），不需要真實金鑰，也不發出付費 API 請求。相容端點需接受 `messages`、`store: false`、`max_completion_tokens` 與文字回覆；契約參考 [OpenAI Docs](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)。

ZeroTier 連線若 TCP 接通但 HTTP 逾時，請確認 macOS 防火牆允許的是**實際執行中的 Node 路徑**。本機曾允許 nvm Node 24，但服務使用 Homebrew Node 26，造成這個現象。切換到已允許的 Node 後再以 HOST=0.0.0.0 啟動即可；不必關閉防火牆。本機目前使用：

```sh
rtk proxy env HOST=0.0.0.0 /Users/coldnew/.nvm/versions/node/v24.14.0/bin/node --import tsx scripts/notes-server.ts
```

### 區塊右鍵操作

視覺編輯區對段落或區塊按右鍵，即可複製原始碼、重複區塊、在下方插入文字、刪除、撤銷／重做或開啟針對目前區塊／選取文字的 AI 助手。操作目標是右鍵點到的區塊。鍵盤可用 Shift+F10 開啟，方向鍵／Home／End 選擇，Enter 執行，Escape 關閉；手機可長按約 650ms，移動手指會取消觸發。選單會避開畫面邊界，點外部或捲動即關閉。文字輸入框、程式碼 textarea、連結、側欄與空白處也使用自製選單。欄位支援複製、全選、刪除與可用時的剪貼簿貼上；Ctrl／⌘ C、V、Z 維持原生文字編輯。連結可複製網址或在新分頁開啟。

### 編輯與發布的外觀

Yoopta、私人 MDX 預覽與靜態 Blog 共用 `src/styles/reading.css` 的閱讀規格，包含標題層級、段落行高，以及 Callout 的配色／圖示／留白。Callout 的類型與標題設定收進右上角「⋯」；平時顯示正式標題與正文。Mermaid 先顯示圖表，展開來源後才編輯程式碼。圖片仍使用共用 NoteImage 呈現契約。

編輯畫布維持筆記系統的導覽與頁面操作；原始碼 textarea、區塊把手與選取狀態屬於編輯控制。未知／動態 MDX 元件仍保留來源，尚未全部轉為可視化元件；表格與複合元件的原生 adapter 持續依 docs/tasks.md 的既有步驟推進。外觀調整不會重新儲存既有筆記，公開文章仍需明確發布。

### Markdown 列表與連結

既有 MDX 的無序、有序、巢狀、待辦與多段落列表，會載入為 Yoopta 原生列表。Enter 新增項目，Tab／Shift+Tab 調整縮排，待辦可直接勾選；有序列表保留非 1 的起始編號。列表內的 `[文字](網址)`、一般段落連結與 `[文字][參照]` 都以連結顯示，參照定義預設收合。連結文字可像一般文字選取與編輯；Ctrl／⌘ 點擊或右鍵「在新分頁開啟」可開啟來源。

未修改的列表保留原始 Markdown（包括標記、換行與空白）；編輯時只重新序列化相鄰列表，其他區塊原文保留。含程式碼、圖片或任意 JSX 的複雜列表項目仍保留來源，以避免遺失內容。`rtk npm run verify:lists` 使用隔離筆記驗證匯入、連結、編輯與手機版面。

Firefox 的一般右鍵已納入跨瀏覽器驗證。Firefox **Shift＋右鍵** 是瀏覽器保留的原生選單繞過方式，不會發出 contextmenu 事件，網站無法用 preventDefault 攔截；見 [MDN contextmenu 說明](https://developer.mozilla.org/en-US/docs/Web/API/Element/contextmenu_event)。不需要修改 Firefox 設定。

`rtk npm run verify:context` 驗證 Chromium 與 Firefox 的區塊、連結、欄位、側欄、空白處、對話框與鍵盤操作。先以 `rtk proxy npx playwright install chromium firefox` 安裝測試瀏覽器；不使用或更改日常 Firefox profile。

### 編輯時的文件目錄

筆記右上角「文件目錄」列出 H1–H6，依層級縮排並標示目前章節；修改標題即時更新。寬螢幕（1440px 起）固定顯示在右側，窄螢幕由按鈕展開，點選後收合。視覺模式可跳到原生標題；H4–H6 等來源區塊會切到 MDX 並定位游標，原始碼模式亦可直接跳轉。程式碼中的 # 不會誤列入目錄。手機可點目錄以外處收合；Escape 或關閉按鈕會把焦點交還目錄按鈕。鍵盤在按鈕按 Enter／空白鍵／↓ 可進入章節連結。章節很多時，目錄本身會捲動讓目前章節保持可見，不會帶動正文。

### 匯入 X／Twitter 貼文

在 Yoopta 段落選取完整的 X／Twitter 網址，或完整的具名推特連結，再按浮動工具列「AI 助手」，就會自動擷取並預覽卡片，不必挑任務或重新貼網址。按「以卡片取代選取連結」後，該連結在原位置轉為區塊卡片；同一段的前後文分列卡片上下並保留格式，單次撤銷／重做可還原整個轉換。未確認、取消或已失效的選取不會替換原文。此捷徑只抓取指定貼文，預設不呼叫模型；需要整理重點時可再勾選並擷取。

只有完整且可驗證的單一連結才啟用自動辨識；部分連結文字與一般選取仍是原本的寫作助手。段落以外的區塊會保留原文並提供下方插入，不會拆解列表或 Callout。

在 AI 助手選擇「X／Twitter 貼文卡」，貼上單篇 `/status/` 網址；目前範圍已有網址時會自動帶入。伺服器透過 [X 官方 oEmbed](https://docs.x.com/x-for-websites/oembed-api) 取得公開原文，可選擇再請已設定的 AI 整理重點。先預覽原文卡片及可編輯的 AI 整理，明確按插入後才寫入筆記；文件變更會禁止套用舊預覽。

參考 stock 專案的 XPostCard，卡片保存作者、帳號、日期、來源、原文及抓取時間。Yoopta、私人預覽與靜態 Blog 共用呈現；發布後不需連線 X 或載入 widgets.js。原文可直接匯入，不必設定模型；AI 僅收到該貼文資料，不會附帶私人筆記。AI 整理失敗仍可保留原文卡片。

目前支援可由官方 oEmbed 取得的公開貼文文字及連結；作者頭像透過公開 syndication 資料取得，確認貼文與作者一致後，下載並轉成 96px WebP 附件，隨發布快照固定保存。擷取頭像失敗仍可匯入原文，以作者首字顯示；私人、刪除、無法嵌入的貼文會顯示錯誤，不捏造內容。個人頁、X 長文章及貼文圖片／影片下載尚未支援。擷取途中可取消；取消後不會套用延遲回覆，可以重新擷取。接受匯入仍不會自動發布。`rtk npm run verify:twitter` 使用隔離筆記、假上游與假模型驗證匯入、歷史、目錄及靜態發布，不需要金鑰。

### MDX 原始碼編輯

「MDX 原始碼」與分割預覽已使用 [CodeMirror 6](https://codemirror.net/examples/)，不再是 textarea。提供行號、語法著色、程式碼折疊、配對、Tab／Shift+Tab 縮排、多游標、搜尋取代與獨立的撤銷／重做。點上方「搜尋／取代」或 Ctrl／⌘ F，Ctrl／⌘ S 儲存。輸入 `<Ca` 等元件名稱可補全片段，亦可用 Ctrl Space 手動開啟；預留欄位可繼續填寫。

原文是 MDX：`import/export`、JSX、`{expression}`、動態 props、未知元件與註解都直接保留。錯誤定位使用專案正式的 MDX parser，只檢查、不執行程式碼；無效草稿會保留並暫停覆寫有效檔案。外部載入／切換筆記不進入前一份文件的編輯歷史，CRLF 文件維持換行格式。目錄跳轉、圖片／元件插入與自製右鍵操作沿用同一個 CodeMirror 交易。

預覽使用伺服器正式 MDX 渲染，包含自訂元件。這次替換的是原始碼模式，Yoopta 視覺模式保留。比較與邊界見 [選型文件](docs/mdx-source-editor.md)。`rtk npm run verify:source` 可獨立驗證原始碼編輯流程。

### 圖片並排元件

MDX 可使用 `<ImageGrid columns="2">`，內放兩個 `<ImageGridItem title="…">`，各自使用 Markdown 圖片或 `NoteImage`。不必撰寫 grid class；寬畫布並排、窄畫布自動上下排列，圖片不裁切。私人預覽與靜態 Blog 共用元件及樣式，Yoopta 仍可編輯每張圖片。GPIO 文章已遷移此語法，附件及公開網址保留。完整範例見 [MDX 語法契約](docs/mdx-knowledge-syntax.md#圖片並排)。


### 視覺模式的刪除操作

滑過區塊左側可選取或刪除區塊；Shift 點選另一個區塊可選取中間範圍，也可從正文左側空白處拖曳框選。選取後按 Backspace／Delete，或使用底部「刪除所選區塊」；Escape 取消選取並返回編輯。刪除全部內容後仍保留一個可輸入的空白段落。

在圖片、程式碼等特殊區塊前後的段落邊界按刪除鍵，第一次先選取特殊區塊，再按一次才移除。圖片及程式碼也有直接刪除按鈕；圖片群組可只刪一張，右鍵可選擇刪除整組。剩下一張時自動使用整欄，最後一張移除時刪除群組。手機可使用圖片／程式碼按鈕或長按選單。

跨段落拖曳選取文字後刪除，保留未選取的前後文。區塊刪除與群組單張刪除都可用一次 Ctrl／⌘ Z 復原；欄位、程式碼輸入框與 MDX 原始碼維持各自的文字刪除操作。移除圖片引用不會刪除磁碟附件。`rtk npm run verify:deletion` 使用隔離資料在 Chromium／Firefox 驗證這些行為。


Twitter 卡片使用最高 440px 的靠左引用排版，24px 頭像、單列作者資訊與 13px 正文，保留貼文全文；作者／頭像、原文網址、@提及與 hashtag 均可開啟來源。擷取時保存原文錨點的目標網址，具名連結不再被攤平成純文字；舊卡片中的完整 HTTP 網址、@提及和 hashtag 也會自動連結。頭像屬於本機附件，私人預覽與靜態網站使用相同卡片，不載入 X widgets.js，不在閱讀時連線取得貼文。更新編輯器樣式後，已部署 Blog 仍需重新建置並部署。


AI 助手的可用性診斷與後續重構見 [設計文件](docs/ai-assistant-design.md)，另有 [互動原型](docs/prototypes/ai-assistant.html)。原型使用固定範例，與正式助手分開；連線狀態、就地編輯、串流及本頁對話的產品實作進度列於 docs/tasks.md 106–114 與 167–177。

日常記錄、搜尋、導航、私人復原與發布的後續改善見 [易用性規劃](docs/usability-roadmap.md)，各項驗收與待實作步驟列於 docs/tasks.md 117–130。


文章中的 YouTube 影片可使用 `<VideoEmbed url="https://www.youtube.com/watch?v=…" title="影片標題" />`，共用響應式播放器與來源連結。Yoopta 支援 `/video` 插入、原生預覽、網址／標題／說明設定、刪除與復原；舊的已知 YouTube iframe 保留來源並相容呈現。完整範圍見 [影片語法](docs/mdx-knowledge-syntax.md#影片嵌入)。`rtk npm run verify:video` 可驗證 Chromium／Firefox 與隔離靜態輸出。

每張 Twitter 卡片可按作者列右側的「貼文卡片排版」調整靠左／置中／靠右，以及精簡／寬版／填滿欄寬。MDX 可直接加 `align="center" width="compact"`；設定隨筆記保存，預覽與發布共用。

圖片右上角的設定現在優先顯示「排版與大小」：靠左／置中／靠右、25／50／75／100% 快捷尺寸，以及 10–100% 自訂寬度（Enter 或「套用寬度」確認）。仍可拖曳圖片兩側調整，維持原比例；圖片群組中的百分比以所在欄位為基準。「原始尺寸」只還原寬度，保留對齊。來源網址與替代文字收在下方，版型以 NoteImage 屬性保存。

### 摘要分界

在 Yoopta 輸入 `/摘要`、`/more` 或 `/excerpt`，選擇「摘要分界」；也可從區塊插入選單加入。它會顯示虛線標記，可拖曳、刪除與復原，不需要編輯原始碼。

MDX 儲存為 `{/* more */}`，既有 Markdown 使用 `<!-- more -->`。未填手動摘要時，自動摘要取第一個頂層分界之前的文字，沿用摘要長度上限；手動 `excerpt` 優先，其次為有效 `description`。列表、RSS 與文章 metadata 共用規則。文章頁和私人預覽仍顯示完整正文，分界不會變成公開分隔線；程式碼範例或行內註解中的 `more` 不會截斷摘要。

`rtk npm run verify:blocks` 的隔離 Chromium／Firefox 流程涵蓋摘要分界插入、刪除、一次 undo、儲存重載、手機排版與完整文章預覽。


### 個人批注與 AI 摘要

在筆記右上角「批注與對外摘要」開啟獨立面板，切換「個人批注」與「對外摘要」；也可從指令面板或 AI 助手進入。資料與正文一起存於原本的 `.mdx` frontmatter；每則批注預設私人，只有勾選「導出到靜態文章」的文字會在明確更新公開版本後顯示於文章末尾。取消勾選後也需要更新公開版本，才會移除已公開的內容。批注為純文字，不執行 MDX。

AI 摘要使用伺服器 AI 設定，只送出目前文章已儲存的正文，不包含批注或其他頁面。產生後先顯示提案，接受才寫入 `aiSummary`。文章改變時取消待處理提案，不自動重新生成或修改正文。摘要用於 RSS、文章列表與網頁描述，不另插入文章正文；它是公開 metadata，不是秘密資料。公開版本需明確更新才會採用新的摘要。

摘要優先序為：已接受 AI 摘要 → 手動 excerpt → description → 摘要分界前內容 → 正文。清空 AI 摘要即恢復後續規則。

文章格式盤點（2026-11-07）：工作區、舊內容目錄與公開產出均沒有 `.md` 文章，現有文章皆為 `.mdx`。README 與設計文件繼續使用 `.md`；讀取舊 Markdown 的相容能力保留，新筆記預設建立 MDX。


摘要與批注操作已補強：

- 未接受提案暫存在此裝置的 IndexedDB，重新載入可復原；其他會話的提案需選擇還原。接受後仍以 MDX 為來源，這些私人暫存不會導出。
- 重新生成時保留人工編修的原提案，成功後再決定是否取代；失敗／停止保留原內容。正文改變後，舊提案只供閱讀，不能直接套用。
- 接受摘要時保存私人的來源辨識資訊；正文改寫或舊摘要來源未知時，發布前須檢查並明確沿用，或重新產生。手動編輯摘要代表以目前正文重新確認；清空則恢復一般摘要規則。
- 發布面板顯示真正採用的摘要、來源，以及 AI 摘要優先於文章描述的情況。預覽尚未更新時不能送出發布。
- 每則批注顯示私人／待公開／快照已含／待移除；刪除批注與接受摘要可就地復原。復原使用目前清單合併，避免覆蓋後續批注修改；不攔截原生文字 Undo。
- 「固定公開快照」預覽讀取選定版本及其附件，後續私人編輯不會改動它。快照內容預覽與私人筆記預覽不同，也不代表 GitHub Pages 已部署；沒有線上證據時會明示未確認。
