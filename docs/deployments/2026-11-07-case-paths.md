# GitHub Pages：修復大小寫路徑 404

- 部署 commit：2215da5cae0f9e613ed84074643398e968bc9bc6
- 原始碼 commit：bbfd48e1e486b255f7eb1c2fd4320cc60f989faf（乾淨 worktree，dirty=false）
- Pages workflow：https://github.com/coldnew/coldnew.github.io/actions/runs/42358156598（success）
- 驗證的部署 Git tree：415f13de09fde07b27f92e69d2bfc413644c9fa7

## 根因

正式站 canonical URL 使用小寫，但 macOS 不分大小寫的 checkout 讓 git status／git add -A 保留了 10 個歷史大寫路徑。dist 與本機檔案存在檢查通過，不代表 Git commit 的路徑正確。GitHub Pages 依大小寫解析，因而新小寫網址 404、舊大小寫網址 200。修正前完整檢查 142 篇，10 篇失敗，均與 Git tree 大小寫差異吻合。

## 修正

新增 stage-static-output.mjs，直接按 artifact 的精確路徑與 blob 建立暫存 Git index，驗證 tree 後以 Git index lock 原子替換；不用 git add -A 猜測大小寫變更。部署 checkout 必須乾淨，失敗不覆寫既有 index。舊 case-only 文章入口保留為與 canonical 文章同內容、含正確 canonical 的相容 HTML；沒有依賴讀者端 JS 轉址，也沒有改 MDX、公開快照或發布新的草稿。相容入口在 Git tree 中可同時存在，因此不要求 macOS 檔案系統存放兩個只差大小寫的資料夾。

verify-static 改為列出真正目錄項目並精確比對全部公開路徑，不再只依賴 existsSync。隔離 Git 測試覆蓋 ignorecase、舊入口、移除過時產物、重複部署冪等與不合法產物不損毀 index。9 個相關單元測試、變更檔案 Biome、shell syntax 及完整 verify:release 通過。

## 受影響文章

- /blog/android-things-學習筆記-gpio-輸出控制/
- /blog/android-things-學習筆記-rpi3-設定/
- /blog/android-things-學習筆記-前言/
- /blog/unknown-perls-from-the-clojure-standard-library-筆記/
- /blog/使用-clojure-和-javafx-webview-打造桌面程式/
- /blog/使用-clojure-擷取台灣銀行牌告匯率/
- /blog/使用-codox-與-circleci-建立-clojure-專案的文檔/
- /blog/在-emacs-下使用-verify-url-檢查不存在的-url/
- /blog/在-emacs-中使用-easypg-加密文章/
- /blog/用-clojure-寫-javafx-的-hello-world/

## 部署與線上驗收

建置前後公開文章仍為 142，來源只使用 active 公開快照。推送前直接檢查 staged Git tree 的 142 個文章路徑、858 個附件引用及 10 個相容入口，完整索引共 1,868 個檔案；一般 push，未 force push。

Pages success 且線上 build-info 對應 bbfd48e1 後，逐一請求全部 142 個 canonical URL 及 10 個舊大小寫入口，152 個全部 HTTP 200。瀏覽器核對 JavaFX Hello World 正文／圖片／canonical、390px 與 hydration、舊 abbrlink 的 query/hash；四篇歷史草稿仍 404。原始掃描結果保存在忽略的 agent-screenshots/github-public-routes-before.json／after.json。

本地 dist／4325 預覽已同步同一份部署產物。此修正只補強現有部署流程，PUB01–PUB12 的自動部署功能仍未實作。
