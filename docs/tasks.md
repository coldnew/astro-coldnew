# 本機筆記工作區與靜態 Blog

以 MDX 為主要內容格式，保留既有 Markdown 相容性；Org-mode 不再納入開發、轉換或雙向編輯規劃。單人、本機優先，部署產物維持純靜態，不部署寫入 API。

## 架構與原則

- 檔案是唯一正文來源；編輯器狀態及索引可重建。
- 新筆記預設私人；儲存、納入公開建置、實際部署分開。
- 維持既有文章網址。頁面 ID、父頁面與排序獨立於檔名。
- 不支援的 MDX 保留原文，使用原始碼模式；第一版不承諾任意 JSX 的視覺編輯。
- 預覽使用正式 Astro 渲染；公開產物只包含公開頁面與其附件。
- 外部編輯衝突必須顯示，不能靜默覆蓋。每個小步驟各自 commit。

## 實作清單

- [x] 01 建立此計畫與驗收範圍。
- [x] 02 更新 MDX 開發規範，停止 Org-mode 工具入口，抽離仍在使用的 MDX plugin。
- [x] 03 集中公開判斷，修正所有列表與路由，依公開內容選取附件。
- [x] 04 本機內容服務：穩定 ID、metadata 保留、原子儲存、revision 衝突與同名保護。
- [x] 05 編輯器：私人預設、自動儲存、衝突處理、離開保護、取消整頁 reload。
- [x] 06 統一正文狀態；MDX 保護與正式網站預覽。
- [x] 07 工作區：頁面階層、排序、全文搜尋、內部連結與反向連結。
- [x] 08 垃圾桶與還原。
- [x] 09 發布前檢查、部署同步清除撤下內容，保留本機預覽入口。
- [x] 10 production build、測試與瀏覽器驗收，記錄已知限制。

## 驗收

1. 建立私人 MDX 筆記，自動儲存後重新載入可恢復。
2. 外部修改後，舊 revision 儲存回傳衝突並保留磁碟內容。
3. MDX／Mermaid／未知 metadata 經來源模式編輯後保留。
4. 頁面可設父頁面與排序，改標題不變更既有網址。
5. 本機可搜尋正文、插入頁面連結、查看反向連結。
6. 垃圾桶可還原，刪除的頁面不參與公開建置。
7. 私人頁面不進入公開清單、HTML、RSS、sitemap、Pagefind 或附件產物。
8. 公開文章透過正式 Astro 預覽；撤下後同步可刪除舊產物。

## 第一版範圍

不加入多人協作、帳號系統、Notion database、每頁獨立發布快照或 Org-mode 相容層。公開頁面每次 build 使用最新已儲存內容；設為公開不代表已部署。此工作不執行遠端部署。

## 驗證紀錄

每一步完成後在此補上檢查結果。commit 對應上方步驟編號，可由 git log 查閱。

- 02：確認正式 config 不再引用 Org plugin；移除三個轉換 npm 指令，保留歷史程式但停止維護。

- 03：公開查詢集中至 getPublicPosts；所有公開列表／RSS／路由共用，dev 單篇仍可預覽私人頁；附件改為僅複製公開文件引用的資源。完整 build 於 10 驗收。

- 04：新增可獨立測試的 content store；SHA-256 revision、原子替換、同名 409、穩定 UUID、未知 metadata 保留與路徑檢查。3 個儲存／並行衝突測試通過。

- 05：900ms debounce 自動儲存、revision 衝突暫停、sessionStorage 未儲存復原、離開保護及私人預設。移除 API 主動 full reload；外部檔案監看仍由 Vite 管理，以復原機制保護工作。

- 06：移除 Yoopta 草稿／Apply 狀態與簡化 Markdown 預覽；視覺編輯直接更新唯一正文。進階 MDX 僅允許來源編輯；iframe 顯示最後儲存版本的正式 Astro 頁面。

- 07：加入頁面階層／排序、全文搜尋、page:ID 連結與反向連結；父頁面變更不移動檔案或網址。舊文件的確定性 ID 首次儲存後保持一致，伺服器拒絕階層循環。

- 08：垃圾桶採 deletedAt 軟刪除，保留正文／附件／ID，還原預設私人；有子頁面時先要求移動子頁面。新增還原測試。

- 09：build 前檢查重複 ID／網址、公開頁面指向私人或不存在的 page: 連結；工作區可手動檢查。部署同步使用 --delete 移除撤下產物、排除 .git，並修正新增檔案的變更判斷。未執行 deploy。

- 驗收修正 A：以 dev websocket 工作區註冊阻止 Vite full-reload 清空編輯器，文章預覽仍照常重載；修正 effect 相依與舊文件 ID 穩定性。變更檔案 Biome 檢查通過。

- 驗收修正 B：實際瀏覽器捕捉 Vite config runner 關閉後動態 import 失效，改為靜態 Node import；新筆記自動儲存與未儲存內容復原已在瀏覽器通過。Vitest 範圍改為正式 MDX／工作區，不再執行退役 Org 測試。

- 驗收修正 C：空白正文也納入 debounce 儲存；新文件使用預先分配的獨立檔名，改標題不改檔名；頁面樹保留使用者選取的排序方式。

- 驗收修正 D：整理受影響檔案的 import／格式並補上 README 操作、發布、衝突與格式限制說明。

- 10：最終 build 成功（44 頁）；22 個正式 MDX／內容服務／發布／頁面樹測試通過。Astro check：0 errors、0 warnings（5 hints）。全庫 Biome lint 通過，仍有 11 個既有 warning、7 個 info。
- 瀏覽器驗收：新筆記私人預設、自動儲存、reload 復原、垃圾桶／還原、外部修改 409 且磁碟內容不變。以頁面標記確認自動儲存沒有重載工作區。
- 靜態產物驗收：4 篇私人文件的路由與標題未出現在 HTML／XML；production preview 的 /cms 與 /api/cms/posts 都回 404；Pagefind 搜尋未返回私人文件路由。附件公開／私人／垃圾桶／未引用情境由自動測試覆蓋。
- 新增 `rtk npm run verify:static`，建置後可重複檢查私人路由與 dev 入口未部署。驗收用筆記已移除，沒有更動原有文章，沒有執行遠端部署。

## 後續可擴充項目

- 頁面樹目前用父頁面／排序欄位整理，尚無拖曳頁面、收藏或收件匣專用檢視。
- 進階 MDX 採原始碼保留策略，尚未實作任意 JSX 的視覺化區塊。
- 公開附件需直接、靜態引用；尚無動態附件依賴圖或附件永久清理。
- 未儲存復原僅在目前分頁 sessionStorage，長期歷史使用 Git；衝突需要複製文字後手動整合。
- dev workspace 的 full-reload 隔離使用 Vite websocket client socket，升級 Vite 時應重跑瀏覽器驗收。

- 驗收修正 E：dev 日誌揭露舊 MDX getEntryInfo 將 YAML 全部當字串，造成新筆記 order schema 失敗。改用 Astro parseFrontmatter，加入 number／boolean／array／巢狀 metadata 回歸測試，重新驗證新筆記正式預覽與 build。

- E 修正後複驗：帶數字 order／陣列 tags 的私人筆記已在工作區 iframe 正常渲染；視覺區塊編輯直接自動儲存 MDX。22 個測試通過，build 44 頁成功，Astro check 0 errors／0 warnings，lint 0 errors。包含驗收筆記在內的 5 個私人路由均未部署，驗收標題／正文不在 HTML、XML、JS 產物。已清除驗收筆記。
