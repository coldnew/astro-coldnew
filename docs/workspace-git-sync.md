# 工作區 Git 遠端同步

Git 同步以整個 repository 為範圍。面板只列出允許的筆記來源，不代表 push 只會傳送該清單；其他已提交程式碼也在 repository 歷史中。儲存筆記、建立提交、同步 repository、公開快照與部署維持各自獨立。

## 本機上游記錄

`workspace-git-remote.mjs` 只比較本機 HEAD 與 tracking ref，不連線或自動 fetch。它區分尚無提交、分離 HEAD、未設定上游、缺少 tracking object、相同、領先、落後與分歧。讀取期間分支、HEAD 或 tracking object 改變時拒絕混合結果。

## 遠端操作預覽

`workspace-git-remote-plans.mjs` 提供 prepare／check／cancel／list；`workspace-git-remote-fetch.mjs` 提供明確 fetch 與核對結果。開啟面板不會自動建立預覽。API 使用 `/api/workspace/git/remote/prepare`、`check`、`cancel`、`fetch`、`recover-fetch`，以及 GET `plans`；dev API 亦沿用 `/api/cms` 對應路由。push／pull 尚無執行入口。

每份預覽固定以下資料：

- 操作種類 `fetch`／`push`／`pull`、工作 ID、時間、整個 repo 範圍。
- 本機分支 ref 與 HEAD、明確的上游 remote、tracking ref 與遠端目標分支。
- 上游本機版本與雙方提交數。
- 有效 Git 設定、解析後的實際傳輸位置、index、全 repo porcelain 狀態的雜湊。
- 可供使用者閱讀的目的位置；URL 的 userinfo、query、fragment 不存入工作紀錄。SSH scp 形式不保留使用者名稱。

兩次相同來源核對後，預覽以完整 JSON 原子寫入 `<git-dir>/notes-remote-operations/<uuid>.json`。此為操作恢復紀錄，不是筆記來源，不納入 Git。目錄權限 0700、檔案 0600，拒絕 symlink／硬連結與超大紀錄。有效設定與原始 URL 只存雜湊，不把憑證複製進紀錄。預覽完整 payload 有 token 校驗；取消可重複呼叫，藉既有 OS writer lock 協調。回應遺失後可列出既有紀錄，重新啟動 worker 不會執行或重送任何遠端操作。

`check` 重新核對原預覽；分支、HEAD、上游、設定、index 或全 repo 變更狀態不同時拒絕。工作樹雜湊反映 Git 變更清單，不承諾凍結未提交內容的每個 byte；push 的來源會是固定 HEAD，不包含未提交草稿。pull 必須整個 repo 的 index／工作樹乾淨，包括未追蹤檔案；不自動 stash、清除、reset、rebase 或合併。ignored 衍生資料遵循 Git 規則。

缺少 tracking object 時只能準備 fetch。push 拒絕已知落後，pull 拒絕本機獨有提交；雙方分歧需要使用者在 Git 中解決。多個傳輸位置、helper 傳輸、分離 HEAD、未設定遠端上游、本機分支上游與未完成的 Git 操作目前均拒絕準備。

## 明確取得遠端記錄

Git 面板提供「預覽取得遠端記錄」，先呈現實際位置、指定上游、固定本機分支與 HEAD。只有點選「確認取得遠端記錄」才開始傳輸。取消預覽不連線；開啟／重新整理面板與重讀紀錄均只有 GET。回應遺失時不重送，透過紀錄重讀或「核對這次取得結果」處理。

執行會在同一 OS writer lock 內核對原預覽，將 `applying`、時間與 worker process group 原子持久化後，才執行 Git。只將指定遠端分支取到 `refs/notes-remote/<工作 ID>`，明確停用 tags、prune、prune-tags、submodule 遞迴、FETCH_HEAD 寫入、自動 maintenance 與 config refmap。使用確認過的傳輸位置，不把 remote group／mirror 設定帶入更新範圍；拒絕再次 insteadOf 改寫的地址。臨時 ref 不建立含有傳輸網址的 reflog。

完整物件與獨立 ref 是本次 fetch 的恢復證據；確認後才以 CAS 更新原上游 tracking ref。只允許 `refs/remotes/` 範圍，拒絕 tracking symref，且 `update-ref --no-deref` 不會沿連結修改本機分支。若其他程序已修改 tracking ref，記為 `needs-review`，保留已取得版本並避免覆寫。獨立 ref 暫時保留以供核對；後續需補操作紀錄／證據 ref 的明確清理機制。

成功與失敗都保存結果，重複成功確認只回傳原結果，不重新 fetch。傳輸失敗不自動重試。中斷後的恢復只讀取本機證據、不重新連線，完整 work group 仍存在時拒絕恢復；沒有完整 ref 證據則記為失敗，要求明確準備新工作。有未核對的 applying 工作時，其他 fetch 不會開始。已開始工作不能用「取消預覽」抹除紀錄。

fetch 不修改筆記、HEAD 或 index，可在有草稿／未提交內容時執行；它不代表已拉取內容或已推送。Git 的行為依據：[git-fetch 的 refspec、空 refmap 與範圍控制](https://git-scm.com/docs/git-fetch)。

## 後續執行階段（尚未完成）

預覽不代表取得遠端的新證據，也不代表操作成功。GIT04b–d 還需要：

1. fetch 已接入協調鎖、持久 applying／結果與 worker 群組；push／pull 需接同一工作生命週期，並處理遠端結果與本機內容切換。
2. push 使用固定 OID 與目標 ref、不使用 force；明確驗證遠端實際版本，處理遠端已接受但回應遺失，不自動重送。
3. fetch 已限定指定上游且排除擴大範圍的設定；需補紀錄／證據 ref 清理，保留尚待核對工作的證據。
4. pull 前保護所有瀏覽器草稿與整個 repo 的 index／工作樹，只接受快轉，完成後從 MDX 重讀索引與筆記，保留選取文件身分。
5. fetch 的面板預覽、確認、重讀、恢復已接入；push／pull 待接入同樣清楚的流程。重載或開面板不自動 POST。
6. 以隔離 bare repo、真實失敗與程序中斷，以及 Chromium／Firefox 驗證全部流程；不操作真人遠端。
