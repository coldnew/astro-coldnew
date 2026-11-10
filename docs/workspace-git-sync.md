# 工作區 Git 遠端同步

Git 同步以整個 repository 為範圍。面板只列出允許的筆記來源，不代表 push 只會傳送該清單；其他已提交程式碼也在 repository 歷史中。儲存筆記、建立提交、同步 repository、公開快照與部署維持各自獨立。

## 本機上游記錄

`workspace-git-remote.mjs` 只比較本機 HEAD 與 tracking ref，不連線或自動 fetch。它區分尚無提交、分離 HEAD、未設定上游、缺少 tracking object、相同、領先、落後與分歧。讀取期間分支、HEAD 或 tracking object 改變時拒絕混合結果。

## 遠端操作預覽

`workspace-git-remote-plans.mjs` 目前提供 prepare／check／cancel／list，尚未提供執行網路操作的入口。開啟面板不會自動建立預覽。API 使用 `/api/workspace/git/remote/prepare`、`check`、`cancel`，以及 GET `plans`；dev API 亦沿用 `/api/cms` 對應路由。

每份預覽固定以下資料：

- 操作種類 `fetch`／`push`／`pull`、工作 ID、時間、整個 repo 範圍。
- 本機分支 ref 與 HEAD、明確的上游 remote、tracking ref 與遠端目標分支。
- 上游本機版本與雙方提交數。
- 有效 Git 設定、解析後的實際傳輸位置、index、全 repo porcelain 狀態的雜湊。
- 可供使用者閱讀的目的位置；URL 的 userinfo、query、fragment 不存入工作紀錄。SSH scp 形式不保留使用者名稱。

兩次相同來源核對後，預覽以完整 JSON 原子寫入 `<git-dir>/notes-remote-operations/<uuid>.json`。此為操作恢復紀錄，不是筆記來源，不納入 Git。目錄權限 0700、檔案 0600，拒絕 symlink／硬連結與超大紀錄。有效設定與原始 URL 只存雜湊，不把憑證複製進紀錄。預覽完整 payload 有 token 校驗；取消可重複呼叫，藉既有 OS writer lock 協調。回應遺失後可列出既有紀錄，重新啟動 worker 不會執行或重送任何遠端操作。

`check` 重新核對原預覽；分支、HEAD、上游、設定、index 或全 repo 變更狀態不同時拒絕。工作樹雜湊反映 Git 變更清單，不承諾凍結未提交內容的每個 byte；push 的來源會是固定 HEAD，不包含未提交草稿。pull 必須整個 repo 的 index／工作樹乾淨，包括未追蹤檔案；不自動 stash、清除、reset、rebase 或合併。ignored 衍生資料遵循 Git 規則。

缺少 tracking object 時只能準備 fetch。push 拒絕已知落後，pull 拒絕本機獨有提交；雙方分歧需要使用者在 Git 中解決。多個傳輸位置、helper 傳輸、分離 HEAD、未設定遠端上游、本機分支上游與未完成的 Git 操作目前均拒絕準備。

## 後續執行階段（尚未完成）

預覽不代表取得遠端的新證據，也不代表操作成功。GIT04b–d 還需要：

1. 在同一協調鎖內重新核對預覽，持久記錄 applying／結果與 worker 群組，再啟動網路操作。
2. push 使用固定 OID 與目標 ref、不使用 force；明確驗證遠端實際版本，處理遠端已接受但回應遺失，不自動重送。
3. fetch 只取得明確上游；Git 設定的其他 refspec、prune、mirror 與 submodule 行為不能擴大預覽範圍。
4. pull 前保護所有瀏覽器草稿與整個 repo 的 index／工作樹，只接受快轉，完成後從 MDX 重讀索引與筆記，保留選取文件身分。
5. 在 Git 面板加入明確預覽、確認、重讀與結果恢復；重載或開面板不自動 POST。
6. 以隔離 bare repo、真實失敗與程序中斷，以及 Chromium／Firefox 驗證全部流程；不操作真人遠端。
