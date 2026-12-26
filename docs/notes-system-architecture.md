# 單人筆記系統：Blog 是具有發布能力的 workspace

筆記系統管理多個 workspace；Blog 是其中一個具有發布能力的 workspace，其選定頁面、選定版本可輸出為靜態網站。單人使用，不加入多人協作或 CRDT。

## 資料與責任

- Workspace：以穩定 ID、名稱與發布能力定義內容範圍，各自有首頁、頁面樹、搜尋、收藏與垃圾桶。這不是帳號或權限邊界。
- Page：全域穩定 ID、workspaceId、MDX 正文、父頁面、排序、標籤與附件。父子頁面須在相同 workspace；私人 page:ID 連結可跨 workspace。新頁面不會因 metadata 缺省而公開。
- Editor：Yoopta 與 MDX adapter。一般儲存只更新 Page。
- Publication：獨立的 Blog 設定、來源 revision、不可變正文／附件快照與 active manifest。
- Exporter：只讀 active manifest，生成 Astro 可用的內容與附件，不讀取目前筆記正文。
- Astro：只消費生成內容，產出 Blog、RSS、搜尋與 sitemap。

工作版本與公開版本可以不同。公開後繼續修改筆記時，Blog 維持原快照；只有明確更新發布版本才改變下次 build。發布版本更新仍不等於遠端部署。

## 儲存配置

`workspace/`（可用 `WORKSPACE_DIR` 改位置）下的 `pages/` 是私人資料目錄，與應用程式碼／公開輸出分離，不納入公開站點或程式碼 commit。MDX 是唯一可編輯正文來源。

`publications/blog` 保存可版本控制的公開 manifest、MDX 快照及內容定址附件。這些是明確發布的歷史版本，不是第二份可獨立編輯的筆記。

`.generated/content/blog` 是可重建的 Astro 輸入，禁止手動編輯。原本的 `src/content/blog` 是一次性遷移來源，已移除。

## Workspace 歸屬與相容性

預設提供 `personal`（個人筆記）及 `blog`（Blog），可建立其他筆記 workspace。定義在私人 `workspace/workspaces.json`，未建立 registry 時使用相同的內建預設；建立自訂 workspace 後原子保存。Blog 定義的 `publication: "blog"` 對應現有靜態輸出目標，本階段沒有多網站建置。

頁面依 `pages/<workspaceId>/<標題>.mdx` 存放（`.layout.json` 啟用 workspace-title 配置，用 `npm run notes:layout:migrate` 搬遷），frontmatter 的 `workspaceId` 與資料夾一致。未填 workspaceId 的舊文件讀取時歸入 Blog；新筆記使用目前 workspace，API 未指定的新根頁預設個人筆記。

跨 workspace 移動是 revision 保護的明確操作，保留 ID、正文、公開快照與網址；檔案移到目標工作區資料夾，附件複製過去，相對連結隨之改寫，並重設父頁面及排序。本階段以單頁為單位，有子頁面時需先移動子頁面，避免多檔寫入出現部分完成；一般儲存不能繞過這個操作。

移入 Blog 不會發布；移出也不會自動撤下已發布版本。公開版本與網址獨立存在，需明確撤下後重建／部署才從網站移除。移出的頁面不能更新公開版本，移回 Blog 後才可更新。

## 單人 server

筆記 API／儲存核心不依賴 Vite。正式筆記 server 提供已建置的 Yoopta UI、筆記 API、私人附件及筆記預覽。Astro dev 僅是 Blog 開發工具，並可重用同一核心作相容入口。

UI 從 `/app` 選擇 App（筆記、日記、帳本），再選擇 workspace，進入其首頁、頁面樹、搜尋、收藏、最近編輯及垃圾桶。一般筆記 workspace 不顯示 Blog 操作；Blog workspace 的頁面才提供建立／更新發布版本。移出但仍有公開快照的頁面保留撤下入口。筆記預覽與 Blog 輸出預覽分開。

## 發布邊界

- 第一版以整個頁面為發布單位。含私人段落的工作筆記先整理成獨立發布頁，不加入自動猜測或遮蔽。
- 子頁面不繼承發布；連結不會自動公開目標頁。
- 公開連結只解析至已發布快照；附件從該次快照取得，不跟隨私人目錄後續修改。
- 文件狀態、垃圾桶、筆記修改時間與 Blog 發表日期是不同欄位。
- 遷移保留目前所有公開文章網址與 aliases；私人內容只匯入 Workspace。

## 驗收

1. 不啟動 Astro dev 也能使用筆記系統與預覽。
2. 新筆記可編輯、儲存、組織，未發布時不進入任何 Blog 產物。
3. 發布 A 後將筆記改為 B，再 build 仍輸出 A。
4. 明確更新發布版本後才輸出 B；附件也遵守相同版本邊界。
5. 撤下文章不刪除筆記，重建不再輸出其頁面、RSS、索引及獨佔附件。
6. 修改標題、移動頁面及遷移保留既有 Blog 網址；錯誤 revision 不覆蓋新內容。
7. 切換 workspace 後樹、搜尋與最近頁面只顯示目前範圍；一般 workspace 不出現發布表單。
8. 建立 workspace 不發布文件，跨 workspace 移動不改變附件、ID、公開快照及網址。
