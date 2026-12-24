# Git tag 與分版 changelog 計畫

以推送到 `master` 的完整版本建立 annotated Git tag，`v0.1.0` 是第一個基準。後續一般 commit 先累積到 `Unreleased`，選定發版時才建立下一個 tag。Git tag 表示軟體來源版本；筆記 revision、儲存 requestId 與公開部署仍各自獨立。

REL01–REL04 已完成：版本準備、共用 build-info、CI、首次切版，以及「設定 › 關於」唯讀顯示版本與更新紀錄。正式 tag 從 `v0.1.0`（2026-11-18）起，最新為 `v1.4.0`（2026-12-22）；完整清單以 `git tag --sort=-v:refname` 與 GitHub Releases 為準。REL05（任務完成的發版評估工具）尚未實作，目前由代理依本文件評估並記錄於 `docs/tasks.md`。

## 目前狀態

（2026-12-23 核對；發版後更新本段，或以 `git tag --sort=-v:refname | head -1` 確認。）

- 最新正式版本為 `v1.4.0`，指向 `chore(release): v1.4.0`（`316e29a8`）；`package.json`／`package-lock.json` 根版本為 `1.4.0`。
- GitHub Release：`v1.1.0`、`v1.2.0`、`v1.3.0` 與 `v1.4.0` 已發布（各含 `blog-vX.Y.Z.tar.gz`、`notes-ui-vX.Y.Z.tar.gz` 與 `release-manifest.json`）。`v1.0.1` 以前的 tag 因 release job 的上傳錯誤（見下方「發版注意事項」）沒有 Release，未補建。
- `CHANGELOG.md` 的 `Unreleased` 已累積新功能（理財等），下一版為 minor `v1.5.0`；若發版前只有相容修復才是 patch `v1.4.1`。
- 首次 `v0.1.0` 的範圍界定（截至 INC06 的 `0299802`）保留在 git 歷史與 `docs/tasks.md`，不再於此重複。

## 版本規則

| 變更 | 版本範例 | 說明 |
| --- | --- | --- |
| 第一個基準（已發布） | `v0.1.0` | 首次發版的能力基線與 metadata |
| 修復與相容性維護（patch） | `v1.4.1` | 不引入需要使用者改變操作的新能力 |
| 新功能（minor） | `v1.5.0` | 相容的新能力 |
| 不相容變更（major） | `v2.0.0` | 在 changelog 明確列出相容性與必要遷移；1.0 之前的 0.x 時期，不相容變更只升 minor |

第一階段只支援正式 `vMAJOR.MINOR.PATCH`，不引入浮動 `latest`／`v0` tag 或預發版通道。已發布的 tag 不移動、不覆寫；修正已發布內容使用新版本。一般文件修改可留在 `Unreleased`，不需要每個 commit 都發版。

## Changelog 的唯一維護來源

根目錄 [CHANGELOG.md](../CHANGELOG.md) 是人工審閱的正式文字來源，使用繁體中文，頂端保留 `Unreleased`。各版本依需要列出「新增、改善、修復、相容性／遷移、已知限制」；沒有內容的分類不必保留。

Conventional Commits 與 Git diff 只用來產生候選清單，不直接把所有 commit 訊息當成使用者更新說明。首次 v0.1.0 採整理過的能力基線，不重新列出 repository 歷年所有變更，也不把待辦寫成完成。發布時填入實際發布日期（UTC），保留 tag／compare 連結，並重新開啟空的 `Unreleased`。

GitHub Release 使用該版本同一段文字；未來若在筆記工作區顯示更新紀錄，也由這份文字產生唯讀索引，不能另維護第二份容易分歧的說明。Blog 文章、私人筆記正文／標題、聊天與金鑰不從本機工作區匯入 release notes。

## 每項任務完成時的發版判斷

代理完成任務時主動執行，未來由 REL05 工具提供同樣結果：

1. 以任務 ID、已完成的來源 SHA 與上一個正式 tag 確認範圍，合併尚未發布的其他已完成變更；不能只看最後一個 commit 的類型或任務 checkbox。
2. 純規劃／文件／內部重構且沒有需要交付的行為改變，通常不發版；相容修復建議 patch，新功能建議 minor，不相容變更建議 major。同時有多種變更時採需要的較高版本，並說明相容性。
3. 檢查 changelog、測試、來源乾淨程度與發布前置任務；有缺項就標記「建議發版，待就緒」，不把尚未完成的能力納入。版本號以上一個正式 tag 為基準遞增，不跳號。
4. 在 tasks 的驗收紀錄保留「tag 決策、理由、候選版本／待辦」，有使用者可見變更則更新 Unreleased。評估同一 task／SHA 不重複加入紀錄；已發版的變更不再次列入。
5. 需要發版且條件就緒時接續正式發版流程；評估本身不偷偷建立或推送 tag，也不觸發網站部署。

每次完成任務交接前，依 [notes-https.md](./notes-https.md) 重啟 notes server（HTTPS 443，並以 `NOTES_ALSO_HTTP_PORT=4321` 保留 HTTP）並核對 `/app` 與 `/api/workspace/pages`。runtime／前端建置輸入有修改時，先以 Node 24 重建 notes，再重啟；只有文件變更則沿用既有 bundle。這項日常更新不代表建立軟體版本或公開部署。

## 建置版本資訊

共用版本解析函式供 Astro、notes build 與發布檢查使用：

- 正式版必須同時符合：HEAD 正好是指定版本的 annotated tag、工作樹乾淨、tag 版本與 package／lockfile 根套件版本相符。只能使用 exact tag，不以「最近一個 tag」把後續開發 build 誤標成正式版。
- 未標記 commit 為 development build，包含來源版本與短 SHA；dirty build 明確標示 dirty。缺少 Git metadata 時標成未知開發版本，不能假裝是正式版；release job 則直接失敗。
- 產生 `version`、`tag`、`commit`、`dirty`、`builtAt`、`channel`；延續既有 `deployId`。不輸出絕對路徑、環境變數或私人資料。
- `dist/build-info.json` 與 `dist-notes/build-info.json` 各自對應該次建置。正式發布兩份產物須來自同一來源 commit 與 tag；notes server／「關於」可唯讀顯示其資產 build 資訊。
- 發布流程從同一 tag 的乾淨 checkout 安裝 lockfile 相依套件、驗證及建置，保存 artifact 與來源 SHA 對應。記錄建置時間不等於承諾跨時間的產物 bytes 完全相同。

## 首次與後續發版流程

1. 重新取得遠端 `master` 與 tags，選定確切來源 SHA。使用獨立且乾淨的 checkout／worktree 準備版本，不暫存、清除或順手納入使用者未提交的工作；若遠端有新 commit，重新確認範圍。
2. 依版本規則決定版本（例如 `1.2.0`）；以 `release:prepare` 同步 package.json、package-lock.json 根版本，定稿 changelog、填入實際日期並建立 `chore(release): vX.Y.Z` commit。若準備工具本身也需提交，這些變更必須先進入發版來源。
3. 對該 commit 執行 Node 24 的單元測試、型別／lint／格式、notes build，以及本版相關瀏覽器驗收；公開 Blog 產物另外走既有 publication／static 檢查。記錄任何不穩定測試與重跑，不將失敗自動當成通過。先前含未提交修改的工作樹驗收不能直接作為乾淨發版候選的證明，必須對候選 SHA 重新驗證。
4. 建立指向該確切 commit 的 annotated `vX.Y.Z` tag；再以乾淨的 tag checkout 驗證版本解析及建置。發版準備驗證與 tag 建置檢查分開，避免「尚無 tag 就不能完成準備」的循環。
5. 檢查遠端可 fast-forward 且該 tag 尚不存在，使用單次 atomic push 同時更新來源 repository 的 `master` 與指定 tag。只推送這個 tag，不使用 `--tags`、force push 或自動移動 tag。atomic push 不受支援就停止並回報，不偷偷改成兩次無關推送。
6. tag CI checkout tag 的完整歷史，核對格式、annotated tag、版本一致、來源屬於遠端 `master` 歷史，再執行驗證與建置。一般 master CI 不建立 tag，也不自行增加版本號。
7. tag CI 成功後建立同名 GitHub Release，從 changelog 擷取單一版本文字與核對過的產物。以 tag＋來源 SHA 做重入核對：已存在且一致就回報，不重寫；名稱或 SHA 不一致就失敗。失敗時修復／重跑工作，不把已推送 tag 改指向另一 commit。
8. 公開 Blog 部署仍是獨立操作。建立 tag、GitHub Release 或推送來源 `master` 都不自動呼叫 `deploy.sh`，也不發布私人筆記。

發布準備工具已提供 `rtk npm run release:prepare -- X.Y.Z --source FULL_SHA --date YYYY-MM-DD --notes FILE`，預設只輸出來源 SHA 與 unified diff；加入 `--write` 才修改三個版本檔。具體用法與拒絕條件見 [REL01 工具說明](./release-tooling.md)。命令不 commit、建立 tag、push 或部署，推送仍是獨立發布步驟。

要不要發版先跑 `rtk npm run release:check`（REL05）：依上一個 tag 之後的 Conventional Commits（`feat` → minor、`fix`／`perf` → patch、`!` 或 `BREAKING CHANGE` → major，0.x 降為 minor；`docs`／`test`／`ci`／`chore` 不發版）建議版本，列出理由，並在 Unreleased 缺項目或有項目卻無可發版 commit 時提醒。只讀不寫：同一個 SHA 重跑結果相同，不建立 tag、push 或部署。

## 工作拆分與驗收

| 任務 | 交付與驗收 |
| --- | --- |
| REL01 版本與 changelog 準備 | 共用版本規則與解析、package／lockfile 同步、changelog 擷取及準備命令；exact tag／開發／dirty／無 Git 狀態有測試；重複版本、未定稿文字、非法版本、髒工作樹、過期來源或缺版本段落須拒絕；只修改明確檔案 |
| REL02 建置資訊與 master／tag CI | Astro／notes 共用 build-info，兩份正式產物核對同版同 SHA；修正舊 astro 分支觸發與 Node 22，對齊 Node 24 並準備 rtk；master／PR 驗證，tag 執行來源與版本檢查、建置及 Release；不得觸發網站部署；驗證歷史查核與工作重跑 |
| REL03 v0.1.0 正式切版（已完成） | 納入截至 INC06 的 commit 與已完成 REL01／REL02；乾淨來源通過驗證後建立 tag、atomic push 至 master＋指定 tag、建立 Release；查核遠端 peeled tag SHA 等於指定發版 commit |
| REL04 介面版本與更新紀錄（已完成） | 工作區唯讀顯示目前版本／commit 與各版 changelog；使用同一 build-info 與 CHANGELOG 產生資料，不另寫一份內容；離線可讀，開發版不能冒充正式版 |
| REL05 任務完成的發版評估 | 根據任務／SHA、相對正式 tag 的累積變更與驗收，輸出不發版／patch／minor／major、理由、候選版本與缺項；重入不重複記錄，不把未完成或已發版任務納入；評估不隱含 tag、push 或部署 |

REL01–REL04 已依序完成；REL05 尚未實作，會沿用 REL01 的共用版本規則。工具完成前，代理依上述規則評估並記錄。實作時優先沿用既有 build-info，不另外導入一套自動發版服務。

## 發版注意事項（v1.1.0 的經驗）

- **Changelog 只寫在 `Unreleased`。** 新條目要插入 `## Unreleased` 與下一個 `## vX.Y.Z` 之間；以「某條既有條目之後」為錨點插入，容易落到已發布版本的段落裡（v1.1.0 準備時發現 14 條被插在 v1.0.1 下）。發版前以 `git show vPREV:CHANGELOG.md` 核對已發布段落未被改動。
- **候選驗證要與 CI 相同。** `verify:release`（`verify-static` 等）需要工作區來源；乾淨 checkout 沒有 `workspace/`，比照 CI 設定 `WORKSPACE_DIR`、`PUBLICATION_DIR` 到暫存目錄、`STATIC_CORPUS=committed-fixtures`、`BLOG_IMPORT_ROOT=fixtures/blog`，先 `notes:import`、`build`、`notes:build` 再跑。lint 與 `format:check` 也要對候選 SHA 執行。
- **只在乾淨 worktree 準備，不碰使用中的工作目錄。** 使用者未提交的 `package.json`、`CHANGELOG.md` 修改不能進入發版 commit；發版 commit 以部分暫存建立，工作目錄的未提交內容另外保留（`Unreleased` 下的未提交條目維持在新的 `Unreleased`）。
- **Release 上傳。** `uploads.github.com` 的上傳要送 `Content-Type: application/octet-stream` 並接受 JSON（`Accept: application/vnd.github+json`）；要求 `application/octet-stream` 回應會得到 415。只有下載資產才用 binary Accept。（`c0f335b6` 修正前，所有 tag 的 release job 都停在空草稿。）
- **補建某版的 Release。** tag 的程式不能改，若 release job 因 publisher 本身的錯誤失敗：以 `gh run download <run> -n release-<sha>` 取得該 tag CI 驗證並保存的產物，在乾淨的 tag checkout 中執行已修正的 `scripts/publish/release-ci.mjs publish vX.Y.Z <產物目錄>`（`GITHUB_REPOSITORY`、`GITHUB_TOKEN` 由 `gh auth token` 提供）。publisher 仍會核對 annotated tag、commit、master 歷史、changelog 段落與 checksum，並沿用既有草稿；不要重新建置產物。
- **網站部署與 tag 分開。** `npm run deploy` 從目前工作目錄建置；工作目錄有未提交且影響公開網站的修改時，先比對兩種建置的差異再由使用者決定（v1.1.0 部署時只有一篇文章的互動圖寬度不同）。

