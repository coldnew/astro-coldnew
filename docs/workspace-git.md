# 工作區 Git 面板

側欄「Git 版本與變更」檢視已儲存的來源。這一步提供唯讀狀態、暫存區／工作樹差異、未追蹤文字預覽與單篇最近 30 筆提交；點提交可看該次差異。它不提交、還原、push、pull、初始化 repository 或部署 Blog，這些操作依 SYS06 後續步驟實作。

檢視是讀取當下的結果，外部修改後請按「重新讀取 Git 狀態」。編輯器尚未儲存、正在儲存或有衝突時會另行提示；磁碟差異不包含該份草稿，Git 面板不清除或重設草稿。

## 資料範圍

工作區來源依完整備份的同一分類：pages、chats、history、finance、operations、backups 與 workspaces.json。只有 Git 實際列出的非忽略變更才會出現，不使用 force-add，也不把忽略中的歷史自動加入 Git。

公開快照目錄只有在同一個 Git repository 時納入；使用另一個 repository、尚不存在或無法讀取時明示未納入，不混合兩邊的狀態。程式碼、server-settings.json、任何子目錄中的 `.env`／`.env.*`、衍生 data 與 writer SQLite、暫存檔均不在面板範圍。這不等於正文與對話已被去識別化，私人來源仍含使用者寫入的私人內容。

未使用 Git 的來源會顯示明確錯誤，不執行 git init。尚無第一筆 commit 的 repository 仍能查看未追蹤來源。暫存區與工作樹分開：同一檔案可以同時有兩種差異，不能把暫存區版本當成磁碟最新版本。

## 單篇歷史與路徑

目前筆記依磁碟 YAML 的 ID 核對身分，不呼叫可能清理移動日誌的 store 復原流程。身分／路徑不符、來源遺失或超過核對上限時停止，請先重新載入目前筆記。面板不執行 MDX、frontmatter 的 JavaScript engine 或提交訊息內的 HTML。

歷史以 Git 的 `--follow` 追蹤已提交改名，每筆保留當時路徑，因此可以查看改名前的提交。舊 `src/content/blog/` 來源只能透過目前筆記已證明的歷史鏈讀取，不能作為任意檔案檢視入口；更早的歷史超出允許來源時會明示停止。尚未提交的改名不保證已有 Git 歷史連結，穩定筆記 ID 與 Git 的 rename 判定是不同機制。

## 有界讀取

Git 命令有 10 秒與 512 KiB 輸出上限，未追蹤文字預覽也限制 512 KiB；二進位附件只顯示提示。不追蹤 symlink 或 hardlink 讀取其他位置。超過上限回可見錯誤，不把不完整輸出當成空狀態。

命令使用明確 argv、literal pathspec、`GIT_OPTIONAL_LOCKS=0`，停用 pager、fsmonitor、外部 diff、textconv 及 signature 顯示。面板在可信任的本機 repository 讀取資料，不變更 Git index、HEAD 或筆記來源。

## 隔離驗證

```sh
rtk npm run verify:git
```

驗證使用臨時 repository 與合成筆記，核對中文路徑、改名歷史與舊提交、staged／worktree、未追蹤 MDX、敏感檔案排除、390px／深色、Escape、讀取失敗與明確重試；結束後比較 index、HEAD 與來源 bytes，並確認瀏覽器沒有發送寫入要求。模型測試另涵蓋非 Git／unborn、越界／連結／二進位／過大檔案、身分不符、不可執行的 frontmatter 與歷史範圍。
