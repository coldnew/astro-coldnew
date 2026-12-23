# 多連線同步延遲基線

這是本機與模擬環境的基線，尚未代表實體區網、原生背景分頁或 iPad 實機。保留 900 ms 自動儲存等待、150 ms 檔案事件批次與既有 revision、檢查點和可靠收據。

## 重跑

```bash
rtk proxy npx --yes --package=node@24 -c 'rtk npm run notes:build'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-sync-baseline.mjs --samples=10 --output=/tmp/notes-sync-baseline.json'
```

只使用暫存工作區與合成文件。七個情境各十次儲存；每次等前一筆確認與接收端更新後再輸入，這不是同時輸入的衝突壓力測試。既有 multi-browser 與假模型 AI 驗收另涵蓋非重疊合併與同段衝突。

## 量測定義與限制

- 寫入端以原生 `beforeinput`、編輯器 change、排程、request、解析完 response 與內容確認分段；接收端以 SSE dispatch、局部套用、DOM mutation 與兩次 rAF 的機會分段。rAF 不代表實體畫面已繪製。
- 每個瀏覽器只相減自己的時鐘。跨連線的輸入到 DOM 使用同一 Node 控制程序收到通知的時間，含橋接開銷，不能當成實體裝置校時後延遲。
- server 由 AsyncLocalStorage 隔離請求，分開記錄排隊、局部修改驗證、檢查點、正文序列化、寫入與收據。階段可能重疊，不能直接相加；save 不含 HTTP body 解析或 response JSON 序列化，write 也不等於單獨 fsync 成本。
- bytes 是 save request／response、後續 page／pages response body 與 SSE change JSON；不含 HTTP／TLS framing、初始資產、presence 或 heartbeat。後續 GET 從 request 起追蹤至 body 完成，避免將晚到回應漏算。多接收端的 SSE bytes 分別記錄。
- 限速使用 Chromium CDP；斷線使用代理切斷既有 socket，確認離線期間 DOM 未更新，再恢復連線。斷線情境包含儲存確認後刻意等待的 1,500 ms，不能和正常連線直接比較。
- synthetic-hidden 只覆寫可見性並派送事件，不模擬瀏覽器背景節流。iPad 使用 WebKit 裝置參數，不驗證硬體效能、休眠或中文輸入法。
- 紀錄只含數字、允許的原因、requestId 與 revision，不含正文、標題、路徑或金鑰。瀏覽器追蹤需本分頁以 `sessionStorage['notes:sync-timing']='1'` 啟用，上限 256 筆；未啟用時不收集。

下一項是 INC06 安全草稿續作。INC07 再以相同 fixture 比較精簡確認的雙向流量；INC08 依分段證據選擇優化，不能單憑 Node 準備時間縮短就宣稱端到端改善。

## 本次結果

原始資料見 [JSON 紀錄](./sync-latency-baseline.json)。七情境各十次，所有儲存均確認，未出現頁面例外。表中的跨連線延遲含控制程序通知開銷；三連線情境合併兩個接收端的樣本。中位數採排序後中央上位值，p95 採 nearest rank；十次只適合作為初始基線。

| 情境 | 輸入到遠端 DOM 中位數 / p95 (ms) | 輸入到確認中位數 (ms) | server save 中位數 (ms) | 全文 fallback |
| --- | ---: | ---: | ---: | ---: |
| small-two-clients | 1176.0 / 1202.2 | 993.9 | 54.6 | 0/10 |
| medium-two-clients | 1631.3 / 1739.7 | 1238.5 | 105.5 | 0/10 |
| large-three-clients | 2456.7 / 2804.5 | 1826.3 | 217.1 | 0/20 |
| limited-network-three-clients | 1508.7 / 1617.9 | 1571.4 | 104.4 | 0/20 |
| disconnected-reader | 3222.9 / 3576.5 | 1251.3 | 112.9 | 10/10 |
| synthetic-hidden-reader | 1533.2 / 1659.8 | 1253.5 | 105.6 | 0/10 |
| ipad-webkit-reader | 1574.3 / 1623.4 | 1248.9 | 116.8 | 0/10 |

500 段一般雙連線：局部請求中位數 436 bytes，確認回應 89,934 bytes，後續摘要 GET 共 1,512 bytes；缺少 delta 的斷線復原會另讀全文。正常連線各情境未出現全文 fallback；斷線復原 10/10 透過 reconcile 重新取得權威版本。這些順序輸入樣本的合併與衝突均為零，不代表並行修改不會衝突。

一般 500 段文件輸入到 request 中位數 1,075 ms，server save 105.504 ms，其中完整局部修改驗證 30.576 ms。等待與編輯器處理仍占可觀察延遲的大部分；確認回應全文則是明確流量成本。限速組使用不同瀏覽器組合，不能以它比 Firefox 組快就認定限速沒有成本。不同大小 fixture 也不是先前 INC04 的相同正文，不做跨報告直接加速比。

## 驗收

Node 24：完整 Vitest 190 files／1,072 tests 通過（`--maxWorkers=2`）；修改檔 Biome 通過；Astro check 0 errors／0 warnings、18 hints；notes build 通過。遷移後 multi-browser、source、假模型 ai-edit 通過；source／ai-edit 與資產重建同時執行仍通過。harness 單元測試涵蓋故意失敗、啟動逾時、SIGINT、關閉失敗、資產鎖與斷線代理。最終七情境量測正常退出，未殘留測試 server。
