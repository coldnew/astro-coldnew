# REL01 版本與 changelog 工具

此工具準備發版 metadata，不代表已發版。使用 Node 24 與 rtk；先將工具本身提交，再從指定來源建立乾淨 checkout，保留使用中的工作區與未提交修改。

## 預覽與寫入

1. 取得乾淨候選 checkout 的完整 HEAD SHA：`rtk git rev-parse HEAD`。
2. 在 checkout 外準備 UTF-8 定稿說明，例如 `/tmp/blog-release-notes.md`。人工整合 Unreleased、首版基準與已知限制；工具不從私人筆記或 commit 訊息自動組合說明。內容需有條列，可使用 `###` 分類，不含 `##` 版本標題、TODO／TBD、空 checkbox 等草稿標記。正常「本機草稿」等產品用語可以保留。標記檢查不能取代人工審閱；tag／compare 連結也應在定稿說明中核對。
3. 指定實際 UTC 發布日期與來源 SHA，先檢查輸出的 unified diff：

```sh
rtk npm run release:prepare -- 0.1.0 --source FULL_SHA --date YYYY-MM-DD --notes /tmp/blog-release-notes.md
```

4. 用同一組參數加入 `--write` 才寫入：

```sh
rtk npm run release:prepare -- 0.1.0 --source FULL_SHA --date YYYY-MM-DD --notes /tmp/blog-release-notes.md --write
rtk git diff -- package.json package-lock.json CHANGELOG.md
```

只有 `package.json` 版本、`package-lock.json` 的兩個根版本與 `CHANGELOG.md` 會更新，相依套件版本不變。定稿文字取代 Unreleased，以及首版唯一已知的 `v0.1.0` 基準草稿區；較早正式版本原文保留，重新開啟空 Unreleased。輸入定稿說明須完整涵蓋這次要交付的內容，預覽時特別檢查移除的文字。

預覽與寫入都拒絕 tracked／untracked 髒來源、版本不一致、非法版本、過期或縮寫 SHA、既有 tag、倒退版本、重複或不明的目標 changelog 區段、非法日期及未定稿說明。第一個版本固定為 `0.1.0`。檢查僅使用本機 refs，不自動 fetch；REL03 必須另行取得最新遠端 refs 後再準備候選。

寫入由 Git 目錄內的 exclusive lock 協調，逐檔暫存並 rename；一般寫入失敗會嘗試還原本次已改的檔案，不覆寫其他程序後續修改。程序被強制終止或斷電不保證三檔 transaction；請檢查 diff，處理殘留 lock／暫存檔，再從乾淨來源重做，不直接重跑髒工作樹。

## 共用版本解析與正式 tag 核對

`resolveBuildVersion` 回傳 `version`、`sourceVersion`、`tag`、`commit`、`dirty`、`builtAt`、`channel`，可延續呼叫端提供的 `deployId`。只在乾淨 HEAD 正好有與 package／lock 一致的 annotated tag 時標示 release。後續 commit、lightweight tag、dirty 或無 Git metadata 都標示 development；無 Git 時 commit／dirty 為 null，版本帶 unknown，不假裝乾淨。

版本準備 commit 驗證後，建立 annotated tag 是 REL03 的獨立步驟。對乾淨 tag checkout 執行：

```sh
rtk npm run release:prepare -- --check-tag v0.1.0
```

此命令同時核對 exact annotated tag、版本一致與該版本 changelog 的有效日期／定稿說明。缺 Git 或不符合即非零退出。Astro／notes build-info 與 CI 已由 [REL02](./release-ci.md) 接入共用解析器；網站部署仍是獨立操作。

實作依據：`scripts/lib/release-version.mjs:46`、`scripts/lib/release-changelog.mjs:47`、`scripts/publish/release-prepare.mjs:25`。測試使用暫存 Git repository，包含實際 CLI 預覽／寫入／tag 驗證，不操作來源 repository 的 tags。
