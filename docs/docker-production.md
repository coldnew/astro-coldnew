# Docker 正式執行

`compose.production.yml` 與 `Dockerfile.production` 以 Node 24 建置三個分開的容器。既有 `Dockerfile`／`docker-compose.yml` 只是 Node 22 的開發預覽，不用於正式部署。

| 服務 | 映像 | 內容 | 資料 |
| --- | --- | --- | --- |
| `blog` | `nginxinc/nginx-unprivileged` | 公開靜態 Blog（`dist`），非 root、唯讀根目錄 | 無 |
| `notes` | `node:24-bookworm-slim` | 私人筆記工作區與 API | 唯一掛載 `/data`（`WORKSPACE_DIR=/data/workspace`） |
| `worker` | `mcr.microsoft.com/playwright:v1.59.1-noble`＋Node 24 | AI 的 repo checkout、`inspect_site` 瀏覽器、archify | 不掛載任何 volume，只有 2 GB `/tmp` tmpfs |

## 隔離

- `notes` 與 `worker` 經 `internal: true` 的 `agent` 網路（`172.31.240.0/24`）互通；`worker` 另有 `egress` 網路，僅供下載公開 HTTPS Git（工具本身拒絕本機／內網網址）。
- `notes` 以 `AGENT_WORKER_URL`／`AGENT_WORKER_TOKEN` 呼叫 worker；worker 除 `/health` 外都需同一個 token。worker 無法連線時，AI 工具回報「未執行」，不會回到 notes 內執行。
- worker 的 `inspect_site` 只能開啟 `http://notes:4321` 的 `/app`、`/preview`；`NOTES_ALLOW_FROM` 會自動加上 `agent` 網段。
- 所有服務 `cap_drop: ALL`、`no-new-privileges`、唯讀根檔案系統；worker 另限制記憶體與行程數。
- `.dockerignore` 排除 `workspace/`、`.env*`、`.git` 與產物；Blog 建置只透過 `publications` build context 取得已發布快照（`workspace/publications/blog`），不含私人頁面。`blog-build` 階段帶 Rust toolchain，第一次建置時編譯公開圖片的浮水印工具（需要網路），見[系統套件需求](./system-requirements.md)。

## 啟動

1. 從乾淨的 checkout 建置（工作區中未提交的修改會進入映像）：`git clone`／`git worktree add` 到指定 tag 或 commit。
2. `cp .env.production.example .env.production`，填入隨機 `AGENT_WORKER_TOKEN` 與 `NOTES_ALLOW_FROM`。要從 Tailscale 存取時把 `NOTES_BIND` 設為 `0.0.0.0`。
3. 既有筆記：把目前的 `workspace/` 複製進 volume，或以 `NOTES_DATA=/srv/notes-data` 指向含 `workspace/` 子目錄的主機路徑（擁有者需為 UID 1000）。
4. `docker compose -f compose.production.yml --env-file .env.production up -d --build`
5. 檢查：`docker compose -f compose.production.yml ps` 三個服務 healthy；`curl http://127.0.0.1:4321/api/workspace/pages`。

Linux 主機的 port 轉送保留來源 IP，`NOTES_ALLOW_FROM` 可直接比對 Tailscale 用戶端；Docker Desktop（macOS）會把來源改成閘道位址，需另外調整允許範圍。

## 金鑰

- `AGENT_WORKER_TOKEN` 只放在 `.env.production`（已在 `.gitignore`），由 compose 注入 notes 與 worker。
- AI 服務金鑰仍由 notes 設定頁寫入 `/data/workspace/server-settings.json`（0600），不進映像或 worker。

## 發布

容器中的 notes 設定 `NOTES_DEPLOY=0`：可儲存與選擇公開，但不執行 `scripts/deploy.sh`。公開部署維持主機上的獨立動作；更新 Blog 容器時，以最新的 `workspace/publications/blog` 重新建置 `blog`：

```sh
PUBLICATIONS_DIR=/srv/notes-data/workspace/publications/blog \
  docker compose -f compose.production.yml --env-file .env.production up -d --build blog
```

## 備份與還原

```sh
# 唯讀掛載 notes-data，於 BACKUP_DIR 產生 notes-data-<UTC>.tar.gz
docker compose -f compose.production.yml --env-file .env.production --profile backup run --rm backup
```

還原：停止 `notes`，將壓縮檔解到 volume 根目錄（內含 `workspace/`），再啟動。

```sh
docker compose -f compose.production.yml stop notes
docker run --rm -v blog-production_notes-data:/data -v "$PWD/backups:/backup:ro" busybox:1.37 \
  sh -c 'rm -rf /data/* && tar xzf /backup/notes-data-<UTC>.tar.gz -C /data'
docker compose -f compose.production.yml start notes
```

worker 沒有需要備份的資料；`/tmp` 中的 clone 快取在重啟後消失。
