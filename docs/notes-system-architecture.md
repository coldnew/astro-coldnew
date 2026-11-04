# 單人筆記系統：Blog 是發布出口

筆記系統是主要產品；Blog 是選定頁面、選定版本的靜態輸出。單人使用，不加入多人協作或 CRDT。

## 資料與責任

- Workspace：MDX 頁面、穩定 ID、父頁面、排序、標籤與附件。新頁面不會因 metadata 缺省而公開。
- Editor：Yoopta 與 MDX adapter。一般儲存只更新 Workspace。
- Publication：獨立的 Blog 設定、來源 revision、不可變正文／附件快照與 active manifest。
- Exporter：只讀 active manifest，生成 Astro 可用的內容與附件，不讀取目前筆記正文。
- Astro：只消費生成內容，產出 Blog、RSS、搜尋與 sitemap。

工作版本與公開版本可以不同。公開後繼續修改筆記時，Blog 維持原快照；只有明確更新發布版本才改變下次 build。發布版本更新仍不等於遠端部署。

## 儲存配置

`workspace/pages` 是預設私人資料目錄，透過 `WORKSPACE_DIR` 可改位置，與應用程式碼／公開輸出分離，不納入公開站點或程式碼 commit。MDX 是唯一可編輯正文來源。

`publications/blog` 保存可版本控制的公開 manifest、MDX 快照及內容定址附件。這些是明確發布的歷史版本，不是第二份可獨立編輯的筆記。

`.generated/content/blog` 是可重建的 Astro 輸入，禁止手動編輯。原本 `src/content/blog` 留作一次性遷移來源，不再是日常筆記儲存位置。

## 單人 server

筆記 API／儲存核心不依賴 Vite。正式筆記 server 提供已建置的 Yoopta UI、筆記 API、私人附件及筆記預覽。Astro dev 僅是 Blog 開發工具，並可重用同一核心作相容入口。

UI 以頁面、頁面樹、搜尋、收藏、最近編輯及垃圾桶為主；Blog metadata 與發布動作放在獨立面板。筆記預覽與 Blog 輸出預覽分開。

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
