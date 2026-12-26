# 範本系統與可訂製工作區首頁

2026-11-07，僅規劃與設計，未修改 runtime、工作區來源、設定或公開網站。任務追蹤為 tasks.md 的 TP01–TP10、HM01–HM08。

## 結論與目前能力

可以做出符合我們定位的 Notion 式範本系統，而且已經有基礎，不需要另外建立一套文件格式或編輯器。

| 項目 | 程式碼已確認的能力 | 下一步缺口 |
| --- | --- | --- |
| 一般頁面範本 | template: true；空白未鎖定頁可套用正文，補入標題／icon／tags；templateTitle；日期／星期／時間 TemplateValue | 統一選擇器、預覽、目的地、變數、來源版本及附件獨立複製 |
| 每日筆記 | 每 workspace 建立每日筆記，找 dailyTemplate，使用 instantiateTemplate；同日請求去重 | 明確預設範本 ID、時區及多範本選擇規則；不以找到的第一篇作長期設定 |
| 資料庫列 | schema.defaults、rowTemplate、新列正文與屬性 | 統一範本服務及欄位映射，避免與一般／每日範本各自演進 |
| 工作區首頁 | 名稱、說明、新筆記、未儲存草稿、最近開啟與最近編輯 | 目前 JSX 固定，沒有可保存的區塊排序／隱藏或指定首頁頁面 |

依據：src/lib/templates.ts、CmsApp.tsx 的 applyTemplate／空白頁選擇器／cms-workspace-home、scripts/content/daily-notes.mjs、databases.mjs、workspace-registry.mjs。本次是程式碼盤點，不表示已驗證完整介面或重現所有使用問題。

產品目標是讓「研究筆記、會議、文章草稿、專案、工作區入口」可以重複建立；維持單人使用、MDX 為內容來源、設定與必要 JSON 可進 Git、新內容私人。範本更新不會自動改寫已建立的筆記。

## 範本的三個層次

1. **單頁範本（第一批）**：正文、圖示／封面、明確的頁面預設值與變數。支援技術研究、文章草稿、讀書筆記、會議與每日筆記。
2. **資料庫列範本（統一既有流程）**：以目的資料庫 schema 為準，建立正文及合規 properties；使用者輸入優先於預設值，關聯值不能無條件複製到別的資料庫。
3. **專案／首頁組合包（後續）**：根頁、子頁、資料庫、檢視、附件及內部連結一起複製。不是單純複製 MDX 字串，必須產生新的 ID 對照表並重寫已知引用。

範本仍是普通 MDX 頁面，沿用 template: true，不要求使用者搬到特定硬編碼 templates 目錄。可擴充 templateConfig 作為有版本的設定，保留現有 templateTitle、dailyTemplate 的相容讀取。例如以下僅為候選表示，實作前需核定 schema：

```yaml
template: true
templateTitle: '研究：{topic}'
templateConfig:
  version: 1
  kind: page
  variables:
    topic:
      type: text
      required: true
```

正文可延伸既有 `<TemplateValue name="topic" />`，但只接受有定義的型別變數，不使用 eval、任意 JavaScript 或字串執行。日期／星期／時間在一次實例化中使用同一個建立時間與明確時區；純文字變數依 MDX 上下文跳脫，不能變成 JSX、import 或 expression。未知 MDX 和 frontmatter 在範本原文件仍保留，不為了支援範本強行格式化整篇內容。

## 建立與套用流程

「新增」可選空白或範本，範本選擇器預設目前 workspace，可明確切換其他 workspace；顯示名稱、簡介、類型、預覽與目的地。空白頁面、指令面板、每日筆記、資料庫新增及首頁快捷入口共用同一個服務契約，不各做一套替換規則。

先讀取範本 revision、收集變數與目的 workspace／parent，產生建立計畫並預覽；確認後以 server content store 建立。既有空白頁可繼續使用套用模式；非空白頁只提供明確的「插入到目前位置」或另外建立頁面，不預設覆蓋正文，保護游標、未儲存草稿與 undo。預覽後來源或目的版本變動要重新核對。

建立時一定產生新頁 ID，清除 template／dailyTemplate 角色、來源 ID／parent、垃圾桶狀態、公開位置／alias／快照綁定、操作歷史及其他不可繼承管理欄位。新頁目的 workspace／parent 與使用者明確輸入優先於範本預設。內容欄位及未知 frontmatter 的複製策略在預覽中說明，不默默丟掉或盲目複製所有欄位。即使源範本曾公開，實例也預設私人，不進發布或自動部署佇列。

可記錄私人建立來源 templateId、templateRevision／digest、appliedAt 與輸入參數策略，方便重現；這些不是公開 metadata。敏感參數可不保存或只保存已遮蔽記錄。版本追蹤是溯源，不是讓範本未來更新覆蓋實例。

附件複製到新頁所屬附件範圍，或使用有明確所有權的不可變內容儲存；實例不能因原範本刪除而斷圖。路徑只能引用允許的 workspace 資產，校驗大小／類型／雜湊，不自動下載外站內容。未知元件的附件無法判定時提出警示，不能宣稱已完整複製。

組合包建立前先列出所有頁／資料庫／附件，分配舊 ID→新 ID；再依已知語法處理 parent、page:ID#heading、資料庫 view／relation／rowTemplate 等引用。內部引用指向新實例，外部引用明確保留或要求重新選取，不能指向來源範本的私人資料而使用者不知情。未知 expression 不執行；無法可靠轉換的項目保留並在計畫中標示。用 idempotency key 與可恢復建立日誌處理雙擊、重啟及部分失敗，不留下假成功的半套專案。

## 工作區首頁：提供兩種模式

**內建 dashboard 模式**：可排列／隱藏既有區塊，增加收藏／固定頁、今天／每日筆記、待辦、收件匣、範本快捷入口與資料庫檢視。預設保留目前最近開啟／編輯，採少量有用區塊，不先做任意大小的格線設計器。區塊內容一律使用既有頁面／索引／資料庫 API，首頁不是另一份資料真相。

**普通頁面模式**：指定一篇目前 workspace 內的頁面為首頁，藉既有 Yoopta 自由排版文字、Columns、連結與 DatabaseView。首頁預設作閱讀／操作入口，按「編輯首頁」開啟同一篇普通頁面的既有編輯流程；不建立第二份首頁內容或第二個編輯器。可從「首頁範本」建立這篇頁面後指定它，形成完整的個人工作台。

工作區首頁設定保存到版本化的 workspaces.json，以 pageId 指向頁面，改檔名／標題不影響綁定。候選結構如下（目前 registry 是 v1，需相容遷移；不是已支援的設定）：

```json
{
  "home": {
    "mode": "dashboard",
    "pageId": null,
    "sections": [
      { "id": "quick", "kind": "quick-actions", "visible": true },
      { "id": "recent", "kind": "recent-pages", "visible": true, "limit": 8 },
      { "id": "pins", "kind": "pinned-pages", "visible": true, "pageIds": [] }
    ]
  }
}
```

首頁模式、固定頁、區塊順序及預設範本 ID 是工作區內容設定，可進 Git；最近開啟的實際資料、臨時收合／捲動是瀏覽器偏好，不寫進共用來源。每個工作區獨立，切換個人筆記與 Blog 不互相覆蓋；設定提供 revision 檢查、保留未知欄位、恢復預設與先預覽後保存。預設每日／資料庫／一般新頁範本的繼承需明確，目的地專用設定優先，失效 ID 提示後退回空白，不任意換成另一個範本。

自訂首頁不能讓未儲存草稿／衝突／資料恢復提示消失：這些留在 app shell 的固定安全區。首頁頁面被刪除、移出 workspace 或損毀時，顯示可操作的預設首頁與修復入口，不清除原設定或反覆重新導向；切換首頁仍保護當前未儲存筆記。

若普通頁面需要動態「最近頁面／待辦／範本按鈕」，後續才增加受限的 WorkspaceWidget registry 元件。只允許已知讀取與明確建立動作，不開放任意 query／SQL／JavaScript；操作區分唯讀查詢及需使用者點擊的寫入，不在渲染時建立筆記、呼叫 AI 或排程。資料庫檢視已可用，先復用 DatabaseView。

工作區首頁與公開 Blog 首頁是不同概念。指定首頁不會發布／撤稿任何文章，也不修改 GitHub Pages 根網址；新建首頁私人，動態 workspace widget 必須標示 private-only 並在公開檢查中拒絕或由明確設計的靜態快照機制處理，不能直接將私人聚合資料輸出。若指定的普通頁面本來已有公開快照，綁定首頁不會自動更新那份快照。

## 第一版及後續順序

- 第一批：TP01–TP05＋HM01–HM03。統一安全單頁範本、目的地與附件，內建首頁能保存區塊順序與固定頁。
- 第二批：TP06＋HM04–HM06。統一每日／資料庫預設，指定普通頁面首頁，補齊錯誤恢復及 RWD。
- 第三批：TP07–TP09＋HM07–HM08。組合包、初始私人範本、可攜套件與選用動態 widgets。
- TP10 週期範本屬條件式後續：先確認需求，再接持久排程；時區／夏令時間／離線補跑／重試去重／取消需定義。不默認啟用，第一版不做雲端範本商店、團隊權限或背景 AI 自動寫作。

## 可擴充工作區藍圖（Workspace Blueprints，已實作 WT01–WT07）

> 實作在 `src/lib/workspace-blueprints.ts` 與 `scripts/workspace/workspace-blueprints.mjs`，內建 7 個藍圖：blank、leetcode、knowledge-base、reading-notes、project-planner、finance、diary。型別與下文草案的差異：欄位是 `pinnedKeys`；`databases`、`templates`、`pages` 都是選填；另有 `features`。

為了讓不同用途的工作區（例如「LeetCode 刷題與複習」、「技術研究／RFC」、「閱讀書單」）能像 Notion Template 一樣一鍵建立且可自由擴充，工作區範本不建立另一套儲存引擎，而是將「工作區設定（`workspaces.json`）＋資料庫根頁（`database` frontmatter）＋列範本（`template: true`）＋自訂首頁（`<DatabaseView />`）」組合成宣告式的 **Workspace Blueprint**：

```ts
export type WorkspaceBlueprint = {
  id: string; // 例如 'blank' | 'leetcode' | 'knowledge-base'
  version: 1;
  name: string;
  icon: string;
  description: string;
  home: {
    mode: 'dashboard' | 'page';
    pageKey?: string; // 對應 pages[].key，實例化後重寫為實際新 pageId
    pinnedKey?: string[];
  };
  databases: Array<{
    key: string; // 藍圖內部符號鍵，如 'problems-db'
    title: string;
    icon?: string;
    rowTemplateKey?: string; // 對應 templates[].key，實例化後寫入 database.rowTemplate
    properties: DatabasePropertySchema[]; // 沿用既有 scripts/content/databases.mjs 結構
    views: DatabaseViewConfig[]; // 表格、看板、日曆、清單等檢視與預設 filter/sort
    defaults?: Record<string, unknown>;
  }>;
  templates: Array<{
    key: string; // 符號鍵，如 'problem-solution-tpl'
    title: string;
    templateTitle?: string;
    icon?: string;
    properties?: Record<string, unknown>;
    markdown: string; // 支援 <TemplateValue name="date|weekday|time" />
  }>;
  pages: Array<{
    key: string; // 符號鍵，如 'home-page'
    title: string;
    icon?: string;
    parentKey?: string;
    markdown: string; // 支援 <DatabaseView database="$key:problems-db" view="..." /> 與 [連結](page:$key:...)
  }>;
  importers?: Array<{
    id: string; // 例如 'leetcode-problem'
    label: string;
    targetDatabaseKey: string; // 匯入時作為哪個資料庫的子頁（列）
    rowTemplateKey?: string; // 匯入時套用的列範本並填入擷取欄位
  }>;
};
```

### 實例化與重映射流程（Instantiation Pipeline）

1. **預覽（Dry-run Plan）**：選擇藍圖並輸入工作區名稱後，先計算預計新增的工作區 ID、資料庫頁、列範本頁、首頁與預設視圖清單，不直接寫入磁碟。
2. **符號鍵重映射（Symbolic Key Remapping）**：確認建立時，為藍圖中每個 `databases[].key`、`templates[].key`、`pages[].key` 產生全新 UUID，建立 `Map<symbolicKey, newPageId>`，並以 AST／結構化替換重寫：
   - 子頁與資料庫列的 `parentId`
   - 資料庫 frontmatter 的 `database.rowTemplate`
   - 頁面正文內的 `<DatabaseView database="$key:..." view="..." />`
   - 頁面正文內的 `[標題](page:$key:...)` 連結
   - `workspaces.json` 的 `home.pageId`、`home.pinned` 與 `defaultTemplates`
3. **私人與檔案事實來源保證**：所有由藍圖產生的頁面、資料庫與列範本一律預設 `published: false`，直接寫入 `workspace/pages/<workspaceId>/` 下的標準 `.mdx` 檔。建立後即可自由增刪資料庫屬性、修改列範本或調整首頁，不鎖定結構。
4. **匯出為自訂藍圖（Export as Blueprint）**：使用者可將現有工作區的「結構層」（首頁排版、資料庫 schema 與 views、`template: true` 列範本頁）匯出為自訂藍圖 JSON／組合包（自動排除一般私人資料列與發布狀態），並將真實 `pageId` 逆向轉為符號 `key`，實現可攜、可擴充的 Notion 式工作區範本生態。

### 內建工作區藍圖規劃

- **`blank`（空白工作區）**：僅含預設內建首頁與標準筆記結構。
- **`leetcode`（LeetCode 刷題與複習工作區）**：
  - **題庫資料庫（`problems-db`）**：內建 `lcId`（題號）、`difficulty`（Easy／Medium／Hard）、`status`（Todo／Practicing／Mastered／Review）、`tags`（多選演算法分類）、`languages`（C++／Python／Rust 等）、`url`（題目連結）、`lastPracticed`、`nextReviewDate`（間隔複習日期）、`timeComplexity`、`spaceComplexity` 屬性，以及「全部題目（Table）」、「刷題狀態看板（Board）」、「今日待複習（Filtered Table）」三個檢視。
  - **解題筆記列範本（`problem-solution-tpl`）**：預設包含題目描述、解題思路、時間／空間複雜度、多語言程式碼區塊與測試案例段落。
  - **工作區首頁（`leetcode-home`）**：嵌入待複習檢視、題庫總覽 `<DatabaseView />` 與「從 LeetCode 網址／題號快速匯入」入口（綁定 `leetcode-problem` importer）。
- **`knowledge-base`（技術研究與讀書筆記工作區）**：
  - 內建「研究主題／RFC 資料庫」與「閱讀清單資料庫」、RFC 範本頁及研究首頁。

驗收重用 templates.test、verify-notes-templates、verify-notes-daily、資料庫與首頁相關 fixture；根據改動範圍補上未知 MDX、附件獨立性、ID 重映射、並發與恢復。只用隔離 workspace／來源，Chromium／Firefox 與 390px 觸控／鍵盤可操作；沒有功能變更時不跑建置。每個小步獨立 commit，功能完成不代表自動部署公開 Blog。

## 參考

- [Notion database templates](https://www.notion.com/help/database-templates)：參考一鍵建立結構化資料庫頁及可選重複範本的互動。
- [Notion duplicate public pages](https://www.notion.com/help/duplicate-public-pages)：參考複製頁面及子頁到目的工作區的流程；我們仍需自行定義 MDX／ID／資產策略。
- [Notion sidebar／Home](https://www.notion.com/help/navigate-with-the-sidebar)：參考分區組織與 Home 自訂入口，不宣稱我們會完整複製其所有功能。
