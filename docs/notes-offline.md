# 離線閱讀（OFF01）

## 現在的行為

在 HTTPS 開啟過任一 App 後，三個 App（筆記、日記、帳本的外殼）離線都能直接開啟：

- **筆記與日記的內容**：`offline-api.ts` 在伺服器 5 秒沒回應時，改從此裝置的鏡像回答 `/api/workspace/{pages,page,workspaces}` 與日記的 `daily/{range,same-day,search,tags,month}`，所以回顧、日曆、精選、搜尋、那年今日離線都可用。之後的請求直接用鏡像，並每 4 秒探測伺服器，回應後恢復線上。
- **照片**：看過的照片存在 `notes-photos-v1`（見 [PWA](./notes-pwa.md)）。
- **寫入**：離線的修改與新寫的日記先存成草稿，回到線上後自動送出，見 [離線編輯](./notes-offline-editing.md)。三個 App 都顯示同一個「N 項待同步」。
- **App 鎖定**：離線時若已到鎖定時間，畫面蓋上「已鎖定」，可用此裝置的 Face ID 解鎖（`app-lock.ts`）；回到線上後改由伺服器的登入鎖定。
- `notes-offline.html`（下面的 OFF01 閱讀入口）只在還沒有 App 外殼時出現。

**自動鏡像（OFF04）**：在 HTTPS 開啟工作區時，`offline-mirror.ts` 於啟動後 5 秒、每 10 分鐘及恢復連線時，下載所有未刪除、非範本頁面中缺少或 revision 已變的文字副本（不含附件；已逐頁下載附件的頁面續保留附件）。伺服器上已移到垃圾桶的頁面，鏡像也會刪除。選取頁面時隱藏清單，以「‹ 所有離線筆記」返回。

以下是 OFF01 的手動下載：在已儲存筆記的「頁面設定」選擇「供此裝置離線使用」，下載這一頁的原始正文、frontmatter、靜態閱讀內容與本機引用附件。手動下載會另外保存附件；檔案仍是唯一正文來源，副本不回寫伺服器，也不是備份。OFF02 已加入[離線 MDX 草稿與重連核對](./notes-offline-editing.md)，使用原有草稿流程；閱讀副本本身仍唯讀。

## 使用方式

1. 在受信任的 HTTPS（`https://coldnew.duckdns.org` 或本機 loopback）開啟工作區，等待離線介面準備完成。HTTP（例如 4321 port）沒有離線功能，也不會自動切換網址或搬移草稿。
2. 完成儲存，開啟頁面設定，按「供此裝置離線使用」。只有筆記、附件及版本核對全部完成，且 IndexedDB transaction 確認成功，才顯示「離線副本已完整下載」。
3. 從頁面設定或「伺服器設定 → 主畫面 App」開啟「閱讀與管理離線筆記」。斷線重開工作區也會進入同一個唯讀閱讀入口，不自動恢復或同步草稿，需明確開始離線編輯。
4. 搜尋僅涵蓋已下載頁面的標題與正文。未下載頁面的 URL 明確顯示不可用，不以其他副本冒充該頁。閱讀畫面列出最後下載時間、revision 及內容用量估算；離線無法確認遠端是否更新。
5. 連線後回原筆記，副本 revision 不同時提示更新；需手動下載新版。可以取消下載、取消單頁離線使用，或在閱讀管理頁明確清除全部副本。

此裝置資料依 origin／瀏覽器分開。變更 HTTP／HTTPS、主機名稱、連接埠或瀏覽器前，先確認原視窗的儲存與草稿。實際 iPad 信任憑證、主畫面安裝與休眠驗收仍由 SEC02／PWA01b-D 追蹤。

## 閱讀範圍與下載限制

- 靜態文章、標題、列表、表格、程式碼，以及本機圖片／音訊／影片可閱讀；本機附件可另存檔案。預覽不展開連結資料庫或下載理財資料。
- 外部圖片、第三方 iframe、互動元件、樣式與動態資料不下載。閱讀畫面說明降級範圍；無法編譯的 MDX 仍以原始正文呈現，另可展開原始 MDX。原始正文與未知 metadata 仍保留在副本，伺服器筆記不修改。
- 單檔最多 20 MiB、每頁內容最多 64 MiB、最多 128 個本機引用附件。缺檔、下載中途版本變更、取消或配額不足，均不提交半份副本；已有副本保留。容量不足時不刪除其他筆記或草稿來騰空間。
- [瀏覽器可能清除 IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)。沒有副本或資料被清除時顯示重新下載指引，不聲稱這份副本永遠存在。

## 資料與安全界線

正文及附件位元組只放在獨立 `notes-offline-reading` IndexedDB；自動鏡像的文字副本也在這個資料庫。service worker 的 UI 快取只含建置白名單的靜態檔；看過的照片另存在 `notes-photos-v1`。離線寫入沿用 `notes-drafts`，連線後由 OFF05 自動同步，沒有另一套草稿資料庫。

下載前也會向正在使用的 worker 確認閱讀能力，避免新版還在等待時，舊介面沒有閱讀入口卻允許下載。下載以頁面 ID 和 revision 綁定；伺服器從同一份已讀取的頁面渲染，下載完附件後再讀一次目前 revision。移除副本時同 transaction 取消該 ID 的下載 reservation；另一視窗正在下載也不能在移除後偷偷把副本寫回。新版完整寫入才替換舊版，失敗維持原副本，依 [IndexedDB transaction 的完成與中止語意](https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction)。

預覽 HTML 經白名單重建，不保留 script、事件、style、iframe 或任意網路 URL；讀取時再次清理，附件只用當次建立的 Blob URL。閱讀框採 sandbox，只允許 same-origin 供 Blob 解碼，**不允許 script、表單、彈窗或頂層導航**；內嵌 CSP 限制資源至本機 Blob。這遵循 [iframe sandbox 與 srcdoc 的限制](https://developer.mozilla.org/en-US/docs/Web/API/HTMLIFrameElement/srcdoc)，不將不可信 HTML 直接放入工作區 DOM。OFF02 現會讀取既有 `notes-drafts` 並提供明確的離線編輯入口；清除閱讀副本不清除草稿。

實作依據：`scripts/api/publication-routes.mjs` 的 `/api/cms/offline-page`、`src/components/cms/offline-mirror.ts`、`src/components/cms/offline-api.ts`、`src/components/cms/offline-download.ts:33`、`src/components/cms/offline-store.ts:80`、`src/components/cms/offline-document.ts:22`、`notes/offline.tsx`。`scripts/notes-pwa.mjs` 將獨立閱讀入口的建置 JS 注入固定離線 HTML，版本與原 PWA 介面一起快取，不把私人內容編入 HTML。

## 驗收

```sh
rtk proxy npx --yes --package=node@24 -c 'rtk npm run notes:build'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-offline-reading.mjs'
```

隔離工作區與真實 IndexedDB／worker，覆蓋 Chromium、Firefox、WebKit iPad 模擬；網路代理切斷既有連線再離線重開。測試逐頁 opt-in、本機圖片解碼、原始 MDX、只搜尋已下載頁面、未選頁不可用、取消、模擬配額不足回滾、更新舊 revision、單頁移除及清除後提示。Chromium 另測不支援 MDX、清除全部與另一分頁下載競爭、保留草稿 sentinel 及刪除閱讀資料庫後重開。這些結果不能替代實體 iPad 的主畫面與憑證信任驗收。
