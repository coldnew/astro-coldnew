# iPad 與 Tailscale 的 HTTPS（SEC02）

筆記伺服器可直接使用 Node TLS，不需另裝反向代理。設定憑證後，`NOTES_PORT` 改為 HTTPS；可另開一個只轉址的 HTTP port。未設定 TLS 時維持原有 HTTP 行為。TLS 不取代 `NOTES_ALLOW_FROM`，兩個 listener 都沿用本機／指定 Tailscale 來源限制。

## 準備憑證

以下以 Mac、Tailscale 位址 `100.126.116.103`、HTTPS `8443`、原 HTTP `4321` 為例。請換成自己的實際位址與 port；憑證必須包含 iPad 連線時使用的 IP／名稱。若地址改變，需要重新簽發相符憑證。

安裝 [mkcert](https://github.com/FiloSottile/mkcert)，建立本機 CA 與憑證。以下指令會安裝本機信任；程式本身不會自動執行它們。

```sh
rtk proxy brew install mkcert
rtk proxy mkcert -install
NOTES_TLS_DIR="$HOME/Library/Application Support/blog-notes/tls"
rtk proxy mkdir -p "$NOTES_TLS_DIR"
rtk proxy chmod 700 "$NOTES_TLS_DIR"
rtk proxy mkcert -cert-file "$NOTES_TLS_DIR/cert.pem" -key-file "$NOTES_TLS_DIR/key.pem" localhost 127.0.0.1 ::1 100.126.116.103
rtk proxy chmod 600 "$NOTES_TLS_DIR/key.pem"
rtk proxy mkcert -CAROOT
```

最後一個指令顯示 CA 目錄。只將其中的 **`rootCA.pem`** 傳到自己的 iPad，安裝憑證描述檔；不要傳輸 `rootCA-key.pem` 或伺服器的 `key.pem`。憑證與私鑰放在上述 repo 外的目錄，不放入筆記附件或 Git。

依 [Apple 官方說明](https://support.apple.com/en-us/102390)，手動安裝的憑證不會自動取得 SSL 信任：在「設定 → 一般 → 關於本機 → 憑證信任設定」啟用該 root CA 的完整信任。記下安裝的 CA 名稱，日後不使用時可移除該描述檔。

## 免安裝憑證：DuckDNS + Let's Encrypt（目前使用）

`coldnew.duckdns.org` 指向 Tailscale 位址 `100.126.116.103`，只有 Tailscale 內的裝置連得到；Let's Encrypt 憑證 Safari 原生信任，iPhone／iPad 不需安裝任何描述檔。憑證以 DNS-01 驗證取得，不需對外開放 port。

1. 在 `.env`（不進 Git）放 `DUCKDNS_TOKEN=…`。
2. `rtk proxy brew install lego`，再執行 `scripts/notes-cert.sh` 取得憑證，存放於 `~/Library/Application Support/blog-notes/lego/certificates/`（repo 外）。
3. 以同一個行程啟動 HTTPS 443，並以 `NOTES_ALSO_HTTP_PORT=4321` 保留原 HTTP 網址（兩個行程共用同一工作區會互搶工作區鎖，出現「另一個程序正在更新筆記工作區」503）：

```sh
C="$HOME/Library/Application Support/blog-notes/lego/certificates"
rtk proxy env NOTES_ALLOW_FROM=100.64.0.0/10,192.168.100.0/22,192.168.64.0/24 NOTES_TLS_CERT="$C/coldnew.duckdns.org.crt" NOTES_TLS_KEY="$C/coldnew.duckdns.org.key" NOTES_ALSO_HTTP_PORT=4321 node --max-old-space-size=384 --max-semi-space-size=4 --import tsx scripts/notes-server.ts --host 0.0.0.0 --port 443
```

`--max-old-space-size=384` 讓 Node 及早回收記憶體，`--max-semi-space-size=4` 讓 V8 不替新物件預留上百 MB 用不到的空間（實測使用後 RSS 約 205→180 MB）：實際使用的資料約 80–200 MB，不設上限時暫時的垃圾會讓 RSS 衝到 800 MB 以上。開啟 `https://coldnew.duckdns.org/app`。macOS 允許一般使用者監聽 443。`~/Library/LaunchAgents/org.coldnew.notes-cert.plist` 每天 04:17 執行 `notes-cert.sh`，到期前 30 天內才會續期（紀錄在 `~/Library/Logs/notes-cert.log`）；伺服器每 12 小時重新讀取憑證，續期後不必重啟，讀取失敗則沿用目前憑證。HTTP 與 HTTPS 是不同 origin，裝置上的草稿不會自動搬移，切換前先確認舊網址已儲存。

## 啟動（mkcert 範例）

切換前，先確認各裝置原 HTTP 分頁的筆記已成功儲存。HTTP 與 HTTPS 屬於不同 origin，瀏覽器的 IndexedDB 草稿與介面設定不會自動搬移；不要把新網址沒有舊草稿誤認為草稿已同步。伺服器上的 MDX 與附件仍是同一份。

停止原伺服器後，在 repo 根目錄執行：

```sh
rtk npm run notes:build
NOTES_TLS_DIR="$HOME/Library/Application Support/blog-notes/tls"
rtk proxy env NOTES_HOST=0.0.0.0 NOTES_PORT=8443 NOTES_ALLOW_FROM=100.64.0.0/10 NOTES_TLS_CERT="$NOTES_TLS_DIR/cert.pem" NOTES_TLS_KEY="$NOTES_TLS_DIR/key.pem" NOTES_HTTP_PORT=4321 NOTES_HTTPS_ORIGIN=https://100.126.116.103:8443 npm run notes:start
```

直接開啟 `https://100.126.116.103:8443/app`。原 `http://100.126.116.103:4321/app` 只回 308 轉址，不提供筆記／API 回應；HTTP 的 POST 等寫入方法回 426，要求直接使用 HTTPS。轉址目的地固定使用設定值，不信任來訪 Host header，保留路徑與 query。

| 環境變數 | 用途 |
| --- | --- |
| `NOTES_TLS_CERT`／`NOTES_TLS_KEY` | PEM 憑證鏈與私鑰的路徑，必須同時設定。 |
| `NOTES_PORT` | 主 listener；有 TLS 時為 HTTPS，否則為 HTTP，預設 4324。 |
| `NOTES_HTTP_PORT` | 可選的 HTTP 轉址 listener，應與主 port 不同；未設定就不另開 HTTP。 |
| `NOTES_HTTPS_ORIGIN` | HTTP 轉址必填的 HTTPS origin，不能含帳密、路徑、query 或 hash。 |
| `NOTES_ALSO_HTTP_PORT` | 有 TLS 時，同一行程另開一個一般 HTTP port，提供完整筆記與 API（不轉址），用於保留舊網址。 |
| `NOTES_HOST`／`NOTES_ALLOW_FROM` | 監聽介面與允許的來源；HTTPS 和轉址均適用。 |

僅開 HTTPS 時，同時省略 `NOTES_HTTP_PORT` 與 `NOTES_HTTPS_ORIGIN`。憑證缺一、無法讀取、PEM 無效或 key 不相符，會停止啟動，不降回 HTTP。最低 TLS 1.2；使用 [Node 官方 HTTPS API](https://nodejs.org/api/https.html#httpscreateserveroptions-requestlistener)。除了 IP 來源限制，`scripts/notes-auth.mjs` 還有密碼與 Face ID（passkey）登入：登入後設 `notes_session` cookie（HttpOnly、SameSite=Lax、400 天，TLS 上加 `Secure`）。另有 iOS 捷徑用的權杖，以及 App 鎖定（1／5／15／30／60 分鐘，存在 `auth.json` 的 `lockMinutes`，離線時由 `src/components/cms/app-lock.ts` 處理）。

若需回到原 HTTP，停止 TLS 服務，以沒有上述四個 TLS／redirect 變數的環境重新啟動原 `NOTES_PORT`。可回原 origin 檢查尚未送出的草稿；不要用清除瀏覽資料作為遷移方式。HTTPS 轉址使用 no-store，沒有設定 HSTS。

## 驗證與實機待辦

```sh
rtk proxy npx vitest run scripts/notes-transport.test.ts scripts/allowed-clients.test.ts
rtk proxy node scripts/verify/verify-notes-https.mjs
rtk npx astro check
```

驗證腳本建立隔離工作區與一天有效的測試憑證，測試 Node 以該憑證作 CA 進行實際驗證的 TLS 連線、UI 資產、API、固定 origin 轉址及 HTTP 寫入拒絕；WebKit iPad 驗證 secure context、編輯、儲存與重載。WebKit 只對這份臨時憑證開啟 `ignoreHTTPSErrors`，不代表實機信任成功；腳本不安裝任何系統 CA、不改動目前服務，結束後清理憑證與筆記。

2026-11-14 本機紀錄：8 tests、上述 TLS／WebKit 驗證（含實際服務使用的 Node 24.14.0）、原 HTTP 的 iPad 鍵盤／直橫向／Split View／慢速開頁回歸通過；修改檔 Biome、Astro check 通過（0 errors、0 warnings、18 hints）。

在 iPad 直／橫向、Safari／主畫面入口實測：憑證沒有警告、能開啟筆記、編輯並儲存重載、圖片與事件更新正常；確認原 HTTP 只轉址，未允許的來源仍被拒絕。記錄實際 TLS 啟動與重新整理時間。主畫面捷徑若仍指向舊 HTTP origin，改從新 HTTPS 網址重新加入。

（歷史，2026-11）本步當時只交付可選 TLS 與驗證流程。現在 `https://coldnew.duckdns.org`（443）是日常入口，見上方啟動方式。

2026-11-15：PWA01b 的軟體已支援安全環境下自動註冊介面 worker，詳見 [PWA 範圍與更新](./notes-pwa.md)。（之後已改用 DuckDNS 的可信憑證走 HTTPS，見 SEC03。）

2026-12-25：VPN 從 ZeroTier 換成 Tailscale。Mac 的位址改為 `100.126.116.103`，`NOTES_ALLOW_FROM` 改允許 Tailscale 的 `100.64.0.0/10`；`coldnew.duckdns.org` 已改指向新位址（Face ID 登入需要這個網域）。
