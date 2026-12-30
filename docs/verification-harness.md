# 撰寫筆記工作區驗收

新驗收先用 `scripts/lib/notes-harness.mjs`；不要另複製暫存目錄、選埠、server 啟動、輪詢與清理。`scripts/verify` 裡多數檢查已改用它，`verify-all.mjs` 依 `scripts/lib/verify-manifest.mjs` 的清單執行。

## 執行

```bash
rtk proxy npx --yes --package=node@24 -c 'rtk npm run notes:build'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-multi-browser.mjs'
```

每個 harness 複製一份已完成的 `dist-notes` 到自己的暫存資產目錄，以 `NOTES_ASSET_DIR` 啟動測試 server；一般 server 未設定時仍使用 `dist-notes`。Vite build 與快照複製共用 OS 鎖：複製不會取得半套產物，已啟動的驗收不受後續重建影響。協調檔只含鎖狀態，位於系統暫存區，不含筆記；程序被終止後由 OS 釋放，不刪除 PID 鎖來猜測持有者。

## 範例

```js
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { withNotesHarness, endOfParagraph, waitSaved } from '../lib/notes-harness.mjs';

await withNotesHarness({ prefix: 'notes-my-check-' }, async (fixture) => {
  const { post } = await fixture.api('page', {
    frontmatter: { title: 'Synthetic fixture', workspaceId: 'personal' },
    markdown: 'Test paragraph.\n',
  });
  const browser = await fixture.launch(chromium);
  const page = await browser.newPage();
  await page.goto(`${fixture.origin}/app?workspace=personal&path=${encodeURIComponent(post.path)}`);
  await endOfParagraph(page, 'Test paragraph.');
  await page.keyboard.insertText(' Added.');
  await waitSaved(page);
  const saved = await fixture.saved(post.id, (value) => value.markdown.includes('Added.'));
  assert(saved.markdown.includes('Added.'));
});
```

`layout: 'legacy'` 可保留舊扁平 fixture；預設為 `workspace-title`。server 使用 port 0，從啟動結果取得實際網址，避免先找空埠再綁定的競態。`fixture.api()` 有請求逾時與非成功狀態檢查，`fixture.saved()` 以穩定頁面 ID 等待磁碟版本。`waitSaved()` 僅等待瀏覽器確認狀態，兩者用途不同。

只用 `fixture.launch()` 或 `fixture.ownBrowser()` 登記瀏覽器。成功、例外、啟動失敗及 SIGINT／SIGTERM 都會關閉瀏覽器、終止自己的 server 程序群組並刪除工作區與資產快照；關閉有逾時與 SIGKILL 後備，不對其他 notes server 執行廣域 kill。SIGKILL 不能由父程序捕捉，不宣稱能處理被強制殺死的整個驗收控制程序。

Slate 會非同步追蹤 DOM 選取。先用 `endOfParagraph()` 等選取穩定，再暫停 Playwright clock；不要在凍結動畫時鐘後才點選游標。`openSlash()` 假設游標已位於允許開啟選單的位置；它不替使用者選擇段落。需要額外本機假模型時，用外層 `try/finally` 管理，不接付費 provider。

## 清理與失敗驗證

```bash
rtk proxy npx --yes --package=node@24 -c 'rtk proxy vitest run scripts/lib/notes-harness.test.ts'
```

測試涵蓋成功、故意拋錯、啟動逾時、SIGINT、重複關閉，以及快照等候 build gate 和來源產物改寫後仍不變。任何清理失敗都應讓檢查失敗，不能吞掉後繼續宣稱成功。

斷線驗收使用 `fixture.networkProxy()`：它只代理 fixture 的 loopback server，離線時會切斷既有 TCP／SSE，重新連線前拒絕請求。只設定 Playwright offline 不能證明已切斷既有 SSE；驗收須斷言離線期間 DOM 沒有收到新內容。

`fixture.restart()` 終止目前的 server 程序群組後，以相同 port、暫存根目錄與資產快照啟動新程序；供持久收據與瀏覽器原 origin 的重啟驗收使用。只在 fixture 就緒且沒有清理中的時候呼叫，等待完成後再進行請求。

PWA／TLS 檢查可明確傳入 `tls: { cert, key }`，fixture 才會啟用 HTTPS；Node API／就緒檢查只信任該 cert 作為測試 CA，不關閉全域 TLS 驗證。憑證由呼叫端建立在獨立暫存區並負責清理；一般 fixture 仍清除繼承的 TLS 設定並使用 HTTP。

## 驗收清單與 verify-all

`verify:notes` 的步驟、順序與環境變數集中在 `scripts/lib/verify-manifest.mjs`。每一步只有三種資訊：要跑的 script（或 npm script）、環境變數覆寫（例如 `TEST_BROWSER=firefox`）與一個 `group` 標籤。`scripts/verify/verify-all.mjs` 先跑標為 `prerequisite` 的步驟（build），再依清單執行其餘步驟，最後印出每一步的 PASS／FAIL 與耗時；有失敗就以非零狀態結束。預設一次一步、第一個失敗就停止。`npm run verify:notes` 是 `--jobs 4 --keep-going`。

```bash
rtk proxy node scripts/verify/verify-all.mjs --list
rtk proxy node scripts/verify/verify-all.mjs --group database
rtk proxy node scripts/verify/verify-all.mjs --only firefox
rtk proxy node scripts/verify/verify-all.mjs --group writing --only annotations --skip-build
rtk proxy node scripts/verify/verify-all.mjs --jobs 4 --keep-going
```

- `--list` 只印出選到的步驟，不執行任何東西。
- `--jobs <n>` 同時跑 n 支檢查（build 仍先單獨跑完）。n > 1 時只印出失敗步驟的輸出（最後 200 行），通過的步驟只列在摘要。各檢查使用自己的暫存工作區與 port，可以並行；本機 Firefox 無法啟動時加 `TEST_BROWSER=chromium`。
- 清單中以 `alone(...)` 標記的步驟（`serial: true`）在平行的部分結束後才逐一單獨執行；用於在負載下會逾時的檢查（目前是 source、workspace-paths）。
- `--keep-going` 失敗後仍跑完其餘檢查並列出全部失敗；build 失敗時一律停止。在 GitHub Actions 中，失敗會輸出 `::error` annotation（CI 以 `--keep-going --retries 1` 一次一步執行）。
- `--retries <n>` 失敗的檢查最多再跑 n 次；重跑通過算通過，摘要標為 `FLKY`，在 GitHub Actions 中輸出 `::warning` annotation。build 步驟不重跑。CI 的 runner 比本機慢，偶發的時序失敗每次落在不同檢查，用這個區分偶發與穩定失敗；連重跑都失敗才是要修的。
- `--group <name>` 與 `--only <text>` 都可重複；同一選項的多個值是「任一符合」，兩個選項同時出現則須都符合。`--only` 比對整行指令，所以 `firefox` 可選出所有 Firefox 步驟。
- 目前的 group：build、writing、media、publication、ai、finance、storage、navigation、git、appearance、workflow、database、mobile。打錯 group 或篩不到任何步驟時以狀態 2 結束，不會靜默跑空清單。
- 篩選時仍會先跑標為 `prerequisite` 的 `npm run notes:build`，因為瀏覽器驗收讀的是 `dist-notes`；確定產物是新的才加 `--skip-build`。
- 原本開頭的 `npm run verify:cms` 在清單中展開為 `npm run notes:build` 與 `node scripts/verify/verify-cms-knowledge.mjs` 兩步，執行內容相同。

清單是 `verify:notes` 唯一的步驟來源：`package.json` 只呼叫 `scripts/verify/verify-all.mjs`。`scripts/lib/verify-manifest.test.ts` 檢查 npm script 確實呼叫 runner、清單開頭與 `verify:cms` 一致，以及每個 script 路徑存在。

新驗收加入清單時，挑最接近的既有 group；只有在現有標籤都說不通時才新增。同一支 script 要跑第二個瀏覽器，就再列一步並帶上該 script 讀取的環境變數，不要在 runner 裡寫特例。

```bash
rtk proxy npx vitest run scripts/lib/verify-manifest.test.ts
```

runner 的參數解析、步驟篩選與指令組合都是純函式，測試以假的 spawn 驗證順序、環境變數與遇錯即停，不會啟動瀏覽器。
