# GitHub Pages 部署：COSCUP 按鈕與 eix 雙主題

- 網站：https://coldnew.github.io/
- 部署 repo／分支：coldnew/coldnew.github.io，master
- 部署 commit：40aca2e2ed317986378f725a3e3d4fa13356796b
- 原始碼 commit：0a617066868677ee6f65438faee055c7bd4191ef
- Pages workflow：https://github.com/coldnew/coldnew.github.io/actions/runs/42354738438（success）

使用乾淨的 detached worktree 建置；build-info.json 的 dirty 為 false。只使用已提交程式碼與既有 141 篇公開快照，未將未提交的私人筆記、帳務、聊天或文章編輯帶入部署。保留既有 URLs，沒有新增發布草稿。包含先前尚未部署的分類／系列整併與移除主題頁，以及此次 COSCUP LinkButtons、eix 高亮與 Blog 外觀選擇。

發布前執行完整 verify:release，以及 verify-eix-talk；驗證導覽 hydration、RWD、TOC、圖組、302 個精確舊網址轉址（Chromium／Firefox）、草稿未進入 HTML／XML／JSON／Pagefind、按鈕排列與 eix 深淺對比。發現外觀選單相鄰文字節點經 HTML 壓縮後造成 hydration 錯誤，已改為獨立 span 並增加 pageerror 回歸檢查，重新建置後完整通過。

同步靜態結果前核對部署 repo 乾淨且與 origin/master 同步；同步後驗證 732 個 _astro JS 引用皆存在，使用一般 push，未 force push。Pages workflow success 後，線上 build-info 對應上述 source commit；Chromium 驗證 COSCUP 兩個按鈕、390px 上下排列、外觀切換、eix semantic tokens、無 hydration error、categories 200、topics 404、四篇草稿 404。本地 dist 與 4325 預覽已同步為實際部署產物。
