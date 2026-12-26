# 工作區 Git 面板

側欄「Git 版本與變更」檢視已儲存的來源，提供暫存區／工作樹差異、未追蹤文字預覽、單篇最近 30 筆提交，以及明確選檔後的本機提交。點提交可看該次差異；目前筆記也可先預覽，再確認還原正文與標題。fetch、push 與快轉 pull 見 [遠端同步](./workspace-git-sync.md)；Git 提交、私人還原與 Blog 發布、部署各自獨立。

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

命令使用明確 argv、literal pathspec、`GIT_OPTIONAL_LOCKS=0`，停用 pager、fsmonitor、外部 diff、textconv 及 signature 顯示。這些檢視動作在可信任的本機 repository 讀取資料，不變更 Git index、HEAD 或筆記來源。

## 精確選檔提交

1. 勾選來源，按「檢視本次提交」。此處選擇的是磁碟內容，經 Git 既有換行／clean filter 規則建立固定版本，不把同一檔案較舊的暫存內容當成磁碟最新內容。
2. 檢查完整清單與 diff，填寫提交訊息後按「確認提交這些檔案」。已選檔案的 index 更新為該提交版本；未選檔案原有的 staged 內容保留，來源檔案不被覆寫。
3. 只在伺服器確認 commit 後顯示成功。來源、分支、HEAD 或 index 在準備後變更時拒絕舊確認，請重新讀取並檢視。沒有自動 add-all、commit-all、push 或發布。

準備階段以 HEAD 為底建立只含選定差異的固定 tree。它會寫入 Git 物件與私有候選 index／收據，但不改目前 HEAD、index 或正文。真正套用以原分支版本做 compare-and-swap；提交使用 repo 的作者設定，不執行專案 hooks 或 GPG 簽署。Git 的 clean filters 依可信任 repo 原有規則執行，預覽與提交使用同一組已固定 blob。需要的 Git 作者設定須事先由使用者配置，不代填身分。

一次最多 100 個檔案，單檔上限 50 MiB、合計 100 MiB，文字 diff 仍受 512 KiB 限制。merge／rebase／未解決 index 或他程序的 Git 鎖存在時停止；分離 HEAD 需先切換分支。不存在的來源不會因確認期間意外遺失而被當成已同意刪除。

對筆記系統已記錄的未暫存改名，後端核對新檔、路徑索引與 HEAD 舊檔的相同 ID；只有確認舊檔已從磁碟移除，才將舊路徑刪除加入確認清單。改名舊路徑若已有別的來源不猜測覆寫。路徑索引、附件及其他來源仍需自行勾選並查看差異，不把整個 metadata 檔案的其他編輯暗中加入提交。部分檔案提交不是完整工作區備份。

## 提交中斷後

HEAD 切換與 index 確認是兩個步驟，不宣稱兩者是單一原子交易。私有收據與候選 index 位於該 worktree 的 Git metadata 下 `notes-workspace-operations/`；包含路徑、版本、訊息 hash 與狀態，不是 Blog 公開資料，也不在排除 `.git` 的工作區備份內。Git 自身的歷史與 metadata 應另外保存。

中斷後「待核對的 Git 提交」顯示候選 commit、目前 HEAD 及 index 狀態。重啟與重新讀取只報告，不自動續寫。按「核對並收尾此提交」：

- 分支已是準備的 commit、index 仍是原版本：核對完整候選 index 後收尾，不再建立 commit，保留未選 staged 工作及其後的新正文。
- 分支與 index 都是原版本：取消這次準備並釋放已驗證的本次鎖；不建立新 commit。
- HEAD／index 已有其他變動：停止，不套用舊 index。先人工核對，可明確選擇保留現況並停止追蹤；此動作不改 HEAD、index 或來源、不撤銷已存在提交，只保留 reviewed 收據並釋放確定屬於本次的鎖。他程序的鎖不刪除。

相同已確認要求再次抵達只回原 commit，不重複建立。尚未確認的要求不盲目重送。無法證明鎖歸屬、metadata 損毀或 repo 位置已變更時保留原檔，需停止相關 writer 後人工檢查，不能把所有 `.lock` 檔案直接刪除當作通用恢復。

每項 Git 工作由獨立程序群組執行，單一命令預設 10 秒、整項工作 120 秒上限；超時停止整個群組，包含 Git 與 clean filter。API 程序停止不等於工作已停止。提交收據記錄工作群組，核對與停止追蹤會先查作業系統的實際程序狀態；仍有可執行程序時拒絕收尾，不能僅以舊 PID、收據或逾時推定安全。程序狀態無法辨識時也保留鎖，不自動重送提交。

## 還原目前筆記

1. 開啟目前筆記的 Git 歷史，選擇提交，按「檢視還原預覽」。其他來源檔案的差異檢視不提供此按鈕。
2. 核對正文差異、前後標題、歷史路徑及附件清單。只還原正文與標題；目前 ID、工作區、階層、未知屬性與選定的公開快照保持目前狀態。改名依一般儲存流程同步頁面連結文字，次要更新失敗仍由連結核對紀錄處理。
3. 按「確認還原正文與標題」。先強制建立目前內容的私人檢查點，再用目前 revision 及唯一 requestId 儲存；不執行 checkout，不修改 Git HEAD 或 index。若要復原，可從版本紀錄取回檢查點。

預覽只讀取已證明屬於目前筆記的最近 30 筆 Git 歷史，沿用當時路徑；不是任意 commit／任意檔案入口。歷史 ID 不同、不是一般 blob、UTF-8 無效或 frontmatter 不能安全當 YAML 讀取時拒絕。舊版本沒有 ID 會明示歷史鏈依據。Git 無法判定的大幅改寫加改名不猜測來源，需先人工整理歷史。

明確的頁面連結在預覽就對應穩定 ID；媒體參照保留原始 MDX 格式，依舊路徑轉成工作區根路徑。附件使用目前磁碟 bytes，不恢復歷史附件內容。預覽與確認都核對雜湊，遺失、連結檔案或變動時停止；最多 200 個、單檔 50 MiB、合計 100 MiB。自訂元件的動態運算式原樣保留且不執行，動態路徑需人工核對。

伺服器最多保留 32 份待確認預覽、有效 10 分鐘，重啟後重新檢視。未存草稿、儲存中、衝突、鎖定或垃圾桶狀態不能還原。確認後不自動重送；回覆遺失或結果未確認時，關閉面板並重讀筆記核對。磁碟可能已成功更新，不能以網路錯誤推論尚未儲存；後來的新草稿不被舊還原結果強制替換。

## 隔離驗證

```sh
rtk npm run verify:git
rtk npm run verify:git-commit
rtk npm run verify:git-restore
```

驗證使用臨時 repository 與合成筆記，核對中文路徑、改名歷史與舊提交、staged／worktree、未追蹤 MDX、敏感檔案排除、390px／深色、Escape、讀取失敗與明確重試；結束後比較 index、HEAD 與來源 bytes，並確認瀏覽器沒有發送寫入要求。模型測試另涵蓋非 Git／unborn、越界／連結／二進位／過大檔案、身分不符、不可執行的 frontmatter 與歷史範圍。

提交演練則僅在臨時 repo 執行明確提交：檢查過期來源拒絕、未選 staged 程式碼保留、真正唯讀 refs 目錄造成失敗、重啟零自動 POST、明確取消後再提交、未知 MDX 原樣保留與可見確認。核心另驗證 HEAD／index 過期、改名／刪除、相同要求去重、真正 SIGKILL 後的收尾、外部 ref 改動後停止追蹤，以及 HEAD reflog。它不操作真人分支或遠端。

Git ref compare-and-swap 與候選 commit 的底層介面可參考 [git-update-ref](https://git-scm.com/docs/git-update-ref) 與 [git-commit-tree](https://git-scm.com/docs/git-commit-tree)；index 的兩階段協調與保護則由本專案收據及隔離驗證負責，沒有把 Git 文件當作跨檔原子性保證。

還原演練使用合成的已發布文章：核對改名歷史、實際磁碟過期、明確鍵盤確認、檢查點與未知屬性、未知 MDX、附件映射、公開 manifest bytes 不變、HEAD／index 不變、寫入後回覆遺失且重載零自動重送，以及鎖定／未存草稿保護。Chromium／Firefox 含 390px 深色；模型另涵蓋真實 checkpoint EACCES、遺失／連結附件、重啟與雙擊。
