# Blog 留言（giscus）

公開文章頁已接好 giscus，留言儲存在 `coldnew/coldnew.github.io` 的 GitHub Discussions。讀者按「載入留言」後才會連到 giscus；發文需要 GitHub 帳號。討論以 `blog:<postId>` 對應文章，改標題或使用舊網址別名不會建立另一串留言。私人筆記和預覽不載入留言。

目前該公開 repository 尚未啟用 Discussions；完成下列 GitHub 設定前，靜態頁面不會顯示留言區：

1. 在 `coldnew/coldnew.github.io` 的 Settings → General → Features 啟用 Discussions，保留 `General` 分類。
2. 在 [giscus app](https://github.com/apps/giscus) 對這個公開 repository 安裝應用程式。
3. 在 [giscus.app](https://giscus.app/) 輸入 `coldnew/coldnew.github.io`、選 `General`，複製產生程式碼中的 `data-category-id`。
4. 建置公開網站時設定 `PUBLIC_GISCUS_CATEGORY_ID`，例如放在本機未追蹤的 `.env.production`。確認產生的文章頁有「載入留言」後，再另行部署。

`PUBLIC_GISCUS_CATEGORY_ID` 未設定時不渲染留言區，避免顯示無法使用的嵌入。留言資料在 GitHub Discussions，與 MDX、私人筆記及公開快照分開。
