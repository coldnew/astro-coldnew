# REL02 共用建置資訊與 Release CI

Astro 與 notes 都由 REL01 的 exact version 解析器產生 `build-info.json`，包含 version、sourceVersion、tag、commit、dirty、builtAt、channel；延續 Blog 的 deployId。正式版需乾淨 HEAD 正好是匹配 package／lock 的 annotated tag，未標記、dirty、缺 Git 都明確為 development。兩次建置的 builtAt 可以不同，來源 commit／tag／version 必須相同。啟動與結束時重新核對來源識別，正式建置中若變成 dirty 則失敗。

notes server 的 `/build-info.json` 回傳所服務 bundle 的資訊，使用 no-cache；不從目前 server 啟動時間猜版本。這份 JSON 不含絕對路徑、環境變數或私人筆記，且不擴大 PWA 的 UI cache 白名單。工作區版本 UI 留給 REL04。

## Workflow

`.github/workflows/ci.yml` 監看 master push、對 master 的 PR 與 `v*` tag；tag 格式另由程式嚴格驗證。所有 job 使用 Node 24，透過無 shell bootstrap 安裝固定 rtk 0.30.1，依平台核對官方 archive（linux-x64 musl、darwin-arm64）的固定 SHA-256，再將所有 CLI 明確交由 rtk 執行。下載來源與摘要見 `.github/scripts/install-rtk.cjs`；更新 rtk 必須同步重新核對版本與摘要。

Blog 建置與靜態驗收先以 `notes:import`（`BLOG_IMPORT_ROOT=fixtures/blog`）從已提交的 `fixtures/blog` 建立 runner.temp 下的隔離工作區／公開快照，兩步使用相同路徑；不讀取開發者未追蹤的 workspace。舊網址驗收明確設定 `STATIC_CORPUS=committed-fixtures`，要求文章短碼／文章別名／分類／tag 四類轉址與 taxonomy 實際導航，並回報未包含的歷史文章數；未設定時仍使用完整舊站的嚴格別名與歧義驗收，不自動因缺資料跳過。新匯入的四份未發布草稿仍逐一驗證 manifest／正文產物／路由／全文索引皆不外洩；只有明確 fixture 模式容許沒有歷史撤稿收據，完整語料模式仍要求撤稿紀錄。正式 artifact 仍只包含經公開篩選的 dist。

- 一般 CI 只有 contents:read，`ci` job（Ubuntu）執行 lockfile 安裝、lint、format、型別、全單元測試、兩份建置及靜態網站驗收，負責把關發版。另有 `browser` job（macOS）以 `verify-all.mjs --keep-going` 跑 notes 與 PWA／離線瀏覽器回歸，失敗以 annotation 標出但不阻擋發版。PR 不持有 release write token。
- tag checkout 使用完整歷史，先核對 exact annotated tag、版本／changelog 與來源屬於 origin/master 歷史。嚴格 `RELEASE_TAG` 傳入建置，不符合就失敗；不使用最近 tag 推測正式版。
- tag 建置完成後，核對兩份 build-info，封裝 Blog 與 notes UI 壓縮檔。manifest 記錄 commit、tag object SHA、版本、原始 changelog 文字、兩份建置資訊、大小與 SHA-256。只封裝 dist／dist-notes，不打包工作區、設定、金鑰或 publications 原始資料。
- manifest 與壓縮檔作為 GitHub Actions artifact 保留 30 天。獨立 release job 必須等待 CI 成功，只有此 job 取得 contents:write，下載同一次 run／SHA 的產物後再次核對 checksum 及壓縮檔內的 build-info。
- 發布前透過 GitHub API 重新核對遠端 annotated tag object／peeled commit，並核對該 commit 仍在遠端 master 歷史。不存在的 tag 直接拒絕；不允許 GitHub Release API 順便建立 tag。

## 重跑與失敗

Release 名稱、tag、target_commitish 與 changelog 必須完全一致。先建立 draft，依序上傳 manifest／兩份已核對資產，再次核對遠端來源後才公開。現有資產逐一下載核對原 manifest 的大小與 SHA-256，不覆寫、不刪除；未知、重複、不符或缺少正式資產均拒絕。

已發布且一致的 Release 重跑只驗證並回報，不修改說明或重傳資產。全流程重新建置的時間／壓縮 bytes 可能不同；此時仍核對先前 Release 自己的 manifest 與原資產，不能拿重建時間差當理由覆寫正式檔案。

部分上傳失敗會留下 draft。使用 GitHub 的「重跑失敗 job」沿用原 CI artifact 可續傳；如果完整重建後原 draft 還缺資產、而新 bytes 不符合原 manifest，會保留 draft 並拒絕混用，應恢復原 artifact 後重跑。API 權限、網路或 tag 變動也直接失敗，不自動移動 tag 或降級為直接發布。發布 Release 的 API 呼叫後若回應遺失，再跑會驗證已公開的同一份資料。

工具不 fetch、commit、tag、push master、更新 Pages repository 或呼叫 deploy.sh。正式推送 tag 與 GitHub 線上跑 CI／Release 仍是 REL03 的步驟；本機驗證不等於 GitHub 已執行成功。

## 檢查命令

乾淨 tag checkout、完整 master 歷史且已完成兩份建置後：

```sh
rtk proxy node scripts/publish/release-ci.mjs source v0.1.0
rtk proxy node scripts/publish/release-ci.mjs package v0.1.0 /tmp/blog-release-artifacts
```

`publish` 子命令會實際寫入 GitHub Release，只由已授權的 tag CI 使用，並要求 GITHUB_REPOSITORY／GITHUB_TOKEN。本機測試使用暫存 Git repository 與模擬 API，覆蓋正常／重跑／續傳／遠端變動／不符／checksum，沒有實際建立 Release。

實作依據：`scripts/lib/build-info.mjs:5`、`scripts/lib/release-artifacts.mjs`、`scripts/lib/github-release.mjs`、`scripts/publish/release-ci.mjs`。API 行為依 [GitHub Releases 文件](https://docs.github.com/en/rest/releases/releases) 與 [Release assets 文件](https://docs.github.com/en/rest/releases/assets)；rtk 安裝來源依 [官方安裝說明](https://www.rtk-ai.app/docs/getting-started/installation/)。
