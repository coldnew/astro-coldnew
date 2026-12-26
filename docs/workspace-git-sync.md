# 工作區 Git 遠端同步

Git 同步以整個 repository 為範圍。面板只列出允許的筆記來源，不代表 push 只會傳送該清單；其他已提交程式碼也在 repository 歷史中。儲存筆記、建立提交、同步 repository、公開快照與部署維持各自獨立。

## 本機上游記錄

`workspace-git-remote.mjs` 只比較本機 HEAD 與 tracking ref，不連線或自動 fetch。它區分尚無提交、分離 HEAD、未設定上游、缺少 tracking object、相同、領先、落後與分歧。讀取期間分支、HEAD 或 tracking object 改變時拒絕混合結果。

## 遠端操作預覽

`workspace-git-remote-plans.mjs` 提供 prepare／check／cancel／list；fetch 與 push 分別提供明確執行與結果核對。開啟面板不會自動建立預覽。API 使用 `/api/workspace/git/remote/prepare`、`check`、`cancel`、`fetch`、`recover-fetch`、`push`、`recover-push`、`review-push`、`pull`、`recover-pull`，以及 GET `plans`；dev API 亦沿用 `/api/cms` 對應路由。pull 以快轉方式執行，見下文。

每份預覽固定以下資料：

- 操作種類 `fetch`／`push`／`pull`、工作 ID、時間、整個 repo 範圍。
- 本機分支 ref 與 HEAD、明確的上游 remote、tracking ref 與遠端目標分支。
- 上游本機版本與雙方提交數。
- 有效 Git 設定、解析後的實際傳輸位置、index、全 repo porcelain 狀態的雜湊。
- 可供使用者閱讀的目的位置；URL 的 userinfo、query、fragment 不存入工作紀錄。SSH scp 形式不保留使用者名稱。

兩次相同來源核對後，預覽以完整 JSON 原子寫入 `<git-dir>/notes-remote-operations/<uuid>.json`。此為操作恢復紀錄，不是筆記來源，不納入 Git。目錄權限 0700、檔案 0600，拒絕 symlink／硬連結與超大紀錄。有效設定與原始 URL 只存雜湊，不把憑證複製進紀錄。預覽完整 payload 有 token 校驗；取消可重複呼叫，藉既有 OS writer lock 協調。回應遺失後可列出既有紀錄，重新啟動 worker 不會執行或重送任何遠端操作。

`check` 重新核對原預覽；分支、HEAD、上游、設定、index 或全 repo 變更狀態不同時拒絕。工作樹雜湊反映 Git 變更清單，不承諾凍結未提交內容的每個 byte；push 的來源會是固定 HEAD，不包含未提交草稿。pull 必須整個 repo 的 index／工作樹乾淨，包括未追蹤檔案；不自動 stash、清除、reset、rebase 或合併。ignored 衍生資料遵循 Git 規則。

pull 需要 tracking object 且拒絕本機獨有提交；雙方分歧需要使用者在 Git 中解決。push 的實際位置可能與 fetch URL 不同，因此不使用 fetch tracking cache 的領先／落後直接判定能否推送；確認執行時會連線檢查真正目的分支。多個傳輸位置、helper 傳輸、分離 HEAD、未設定遠端上游、本機分支上游與未完成的 Git 操作目前均拒絕準備。

## 明確取得遠端記錄

Git 面板提供「預覽取得遠端記錄」，先呈現實際位置、指定上游、固定本機分支與 HEAD。只有點選「確認取得遠端記錄」才開始傳輸。取消預覽不連線；開啟／重新整理面板與重讀紀錄均只有 GET。回應遺失時不重送，透過紀錄重讀或「核對這次取得結果」處理。

執行會在同一 OS writer lock 內核對原預覽，將 `applying`、時間與 worker process group 原子持久化後，才執行 Git。只將指定遠端分支取到 `refs/notes-remote/<工作 ID>`，明確停用 tags、prune、prune-tags、submodule 遞迴、FETCH_HEAD 寫入、自動 maintenance 與 config refmap。使用確認過的傳輸位置，不把 remote group／mirror 設定帶入更新範圍；拒絕再次 insteadOf 改寫的地址。臨時 ref 不建立含有傳輸網址的 reflog。

完整物件與獨立 ref 是本次 fetch 的恢復證據；確認後才以 CAS 更新原上游 tracking ref。只允許 `refs/remotes/` 範圍，拒絕 tracking symref，且 `update-ref --no-deref` 不會沿連結修改本機分支。若其他程序已修改 tracking ref，記為 `needs-review`，保留已取得版本並避免覆寫。獨立 ref 暫時保留以供核對；後續需補操作紀錄／證據 ref 的明確清理機制。

成功與失敗都保存結果，重複成功確認只回傳原結果，不重新 fetch。傳輸失敗不自動重試。中斷後的恢復只讀取本機證據、不重新連線，完整 work group 仍存在時拒絕恢復；沒有完整 ref 證據則記為失敗，要求明確準備新工作。有未核對的 applying 工作時，其他 fetch 不會開始。已開始工作不能用「取消預覽」抹除紀錄。

fetch 不修改筆記、HEAD 或 index，可在有草稿／未提交內容時執行；它不代表已拉取內容或已推送。Git 的行為依據：[git-fetch 的 refspec、空 refmap 與範圍控制](https://git-scm.com/docs/git-fetch)。

## 明確推送與遠端證據

fetch／push 共用 `GitRemoteControls` 的預覽、取消、紀錄重讀及結果呈現。推送預覽指出固定提交、真正 push URL 與遠端分支，並明確說明傳送整個 repository 的已提交歷史（包含私人筆記與清單外程式碼）；不會自動儲存草稿、建立提交、公開筆記或部署 Blog。

`applyRemotePush` 在協調鎖內重驗預覽，持久記錄 `applying`／`observing` 與 worker group，再連線讀取指定遠端分支。目的版本必須是本機已知、且為固定提交的原始祖先；停用 replace object、commit-graph cache 與 lazy fetch，存在舊 info/grafts 時不採用其祖先關係。缺少遠端分支不猜測重建。只有驗證通過後才記錄 `sending` 並推送固定 OID 至單一 ref。

不使用 `--force` 或 `+` refspec；以帶明確舊 OID 的 lease 僅做遠端 CAS。因為該舊 OID 已先證明是新提交的原始祖先，CAS 相符只可能執行已證明的快轉；遠端在觀察後更新或刪除，lease 會拒絕，不會改為重建或覆寫分支。禁止無明確版本的 lease。另停用 mirror、follow-tags 與 submodule 遞迴，不受 config 的 wildcard push refspec 擴大範圍。

命令返回後再次連線讀取遠端，只有遠端指向固定提交或有本機可證明包含該提交的歷史時才記成功。CLI 返回成功、HEAD 或本機 tracking object 都不是遠端成功證據。若遠端新增版本尚不在本機，保留 `needs-review`，可明確 fetch 後再核對；不會隱式下載或合併。不會以推送目的覆寫 fetch tracking cache，兩個位置不同時尤其必須分開看待；因此上方本機上游比較需要另行 fetch 才更新。

回應遺失或 sender 中斷後，`recoverRemotePush` 先核對整個原 worker group 已停止，再明確連線觀察遠端，完全不執行 Git push。遠端拒絕／仍為舊版本／已知不含本次提交會顯示未完成，未知歷史、無法連線與設定改變則保留待確認。重讀紀錄只用 GET、不連線遠端；成功重複確認只回傳原結果，不重送。未核對的 applying 工作會阻擋新工作，待確認推送會阻擋另一份推送，仍允許明確 fetch 取得核對資料。

若原目的長期不可用或設定已變更，可按「結束追蹤並保留未確認紀錄」。`reviewRemotePush` 要求明確 acknowledge、原群組停止且工作為 needs-review；只寫 reviewed 與時間，不連線、不刪證據、不宣稱成功。這讓使用者保留不確定性並繼續工作，而不是手動刪除 journal 才能解除阻擋。

推送規則依據：[git-push 的明確 refspec、快轉檢查與選項](https://git-scm.com/docs/git-push)。

## pull 的來源切換保護（第一步，歷史）

`workspace-transition.mjs` 先建立工作區目錄模式筆記的來源保護。（當時尚未執行快轉；現在的快轉 pull 見下文，介面是「確認快轉到候選版本」。）它沿用 `.workspace-writer.sqlite` 的 OS 鎖，另以 `.workspace-transition.json` 原子持久化工作 ID、token、canonical root、開始時間與真正 worker group；不存筆記正文或憑證。標記與暫存檔不納入 Git。

`runWorkspaceTransition` 要求目前程序屬於宣告的獨立群組，先寫標記，再執行來源切換；擁有者的獨立驗證函式必須明確證明完成，才會重新核對相同標記並解除保護。失敗、例外或程序中斷都留下標記。未知版本／欄位、損壞、超大、symlink 或 hardlink 紀錄都不會被忽略或刪除。

正常筆記 store 在任何自動改名恢復前先檢查標記。程序存活時由 OS 鎖阻擋；父程序停止後即使鎖已釋放，持久標記仍阻擋讀取、儲存與改名，避免把半完成的檔案狀態當成正常來源。`recoverWorkspaceTransition` 不重跑原 apply，只允許另一個已核對群組在原完整群組停止後明確驗證來源；驗證未通過，標記繼續保留。不能因逾時、父 PID 消失或 SQLite 鎖釋放，就推定切換已完成。

SSE 原始碼讀取與所有本機 workspace store 實例共用來源排程，普通讀寫不會互相製造不必要的 busy 錯誤。切換中或待核對時，watcher 保留事件批次並延後讀取，解除保護後才傳送完整來源的 revision；關閉／重開訂閱也不會送出舊批次。Git 狀態與工作紀錄路由不需要讀筆記 store，因此來源待核對時仍可供後續恢復介面使用。

## 快轉候選預覽（GIT04d2）

拉取預覽 API 以本機已取得的上游提交為候選，記錄兩端提交與 tree ID、完整變更路徑、blob ID，以及變更前後的筆記 ID 和來源雜湊。重新核對會重算候選與 ignored 筆記的雜湊，任何差異都需要重新準備。這一步只寫預覽紀錄，沒有遠端連線或 checkout。

候選核對拒絕路徑碰撞、runtime 檔案變更、重複筆記 ID、候選變更中的特殊檔案與非 YAML frontmatter。筆記正文以原始 bytes 計算雜湊。單次最多列出 1,000 個變更、核對 50,000 個 tree 檔案，筆記個別最多 512 KiB，讀取批次最多 16 MiB。超出上限時拒絕建立不完整的預覽。工作區 Git 面板可展開路徑清單、重新核對與取消預覽。明確確認後由獨立 worker 持鎖重新核對，再將分支快轉到候選版本。

## 快轉、恢復與草稿

快轉與筆記、附件、財務、聊天、設定、Git 提交和公開快照的伺服器寫入共用來源鎖。快轉拒絕未提交或未追蹤的內容、待核對提交與需要 checkout 轉換的路徑。結束前核對分支、index、Git 鎖、變更檔案與刪除路徑。其他工具直接對 repo 寫入不受伺服器鎖協調。

中斷後由另一個 worker 核對原程序群組已停止，再辨識完整原版或候選版。若狀態介於兩者之間，保留切換標記與紀錄供人工核對。恢復不重新執行 checkout。

面板有待確認儲存或未存草稿時停用快轉確認。快轉後依筆記 ID 重載，其他分頁沿用來源變更與草稿保護。筆記被刪除或移出工作區時，可保留草稿並另存為私人筆記。遠端紀錄清理與首次遠端／分支建立另列 GIT05、GIT06。

## 清理遠端工作紀錄

在 Git 面板選取已結案的工作紀錄，先預覽，再確認移除。若有 fetch 證據，預覽會列出 ref 與提交 ID。清理會重新核對紀錄、程序狀態及證據 ref，任何變更都需要重新預覽。取消清理不移除紀錄，執行中的工作或仍待核對的證據會保留。

## 首次設定遠端與上游

Git 面板的「遠端與上游設定」可先預覽並登記遠端。若目標分支已存在，展開「取得遠端記錄」中的「指定遠端與分支」，取得該分支的本機記錄後，再預覽並確認設定上游。

若要首次傳送到空遠端，使用「建立遠端分支」。預覽顯示固定的本機提交、遠端位置與目標分支。確認時只有仍不存在的分支可以建立。建立成功後可取得該分支，再設定上游。HTTPS 登入資訊留在 Git 憑證管理。
