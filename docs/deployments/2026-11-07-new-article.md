# GitHub Pages 部署：Blog 系統的重寫與思考

- 網站／文章：https://coldnew.github.io/blog/blog-系統的重寫與思考/
- 部署 repo／分支：coldnew/coldnew.github.io，master
- 部署 commit：4dca570d6002e997f533aad89ed50d053a940c65
- 原始碼 commit：f58a22536a4fa6904c15fb983325f31d3a429167
- Pages workflow：https://github.com/coldnew/coldnew.github.io/actions/runs/42357440195（success）

使用者在工作區建立／更新公開版本後，發現 GitHub 未更新。盤點確認 UI 只建立本機公開快照，尚無自動部署；本次依指示完成手動部署，並另外建立 PUB01–PUB12 設計完整流程。

僅提交 active manifest 選定的新文章快照與一個雜湊圖片資產，未將其他未提交筆記／財務／聊天／服務開發變更納入。公開文章從 141 增為 142，原有四篇草稿保持排除。包含已提交的省略「未分類」修正，舊分類網址仍可轉址。盤古之白等規劃未實作，不宣稱此次部署已有功能。

乾淨 detached worktree 建置，build-info dirty=false；完整 verify:release 通過，303 個精確舊網址轉址、17 分類、草稿 HTML／XML／JSON／Pagefind 排除。新文章另驗證實際圖片載入、分類省略、390px 排版與 hydration。同步前核對遠端 master 一致，同步後確認 733 個 _astro JS 引用存在，以一般 push 部署，未 force push。

Pages workflow success 後，線上 build-info 已對應 f58a2253。本機 dist／4325 預覽同步為同一份部署產物。正式站瀏覽器驗收包含新文章與附圖、手機排版、無 hydration error、無「未分類」，四篇歷史草稿 404。
