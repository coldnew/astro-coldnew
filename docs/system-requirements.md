# 系統套件需求

npm 套件由 `npm install` 安裝；下面是要另外裝在系統上的程式。除了「必要」那幾項，其他缺了只影響對應的功能。

## 必要

| 套件 | 用途 |
| --- | --- |
| Node.js 24 | 筆記伺服器、Blog 建置與所有腳本 |
| Git | 工作區版本、發布快照與部署 |
| Rust（`cargo`） | 第一次 `build`／`dev`／測試時，`scripts/publish/prepare-watermark.mjs` 從原始碼編譯公開圖片的浮水印工具（需要網路），之後沿用 `.generated/watermark/`，見[像素浮水印](./public-image-watermark.md) |
| [`rtk`](https://github.com/rtk-ai/rtk) | 浮水印工具以 `rtk proxy cargo install` 編譯；代理工具也用它執行指令（見 `AGENTS.md`） |

## 依功能

| 套件 | 用途 | 缺少時 |
| --- | --- | --- |
| `ffmpeg` | 把 iPhone 的 .mov 與大於 10 MB 的 mp4 轉成 1080p H.264 mp4（`scripts/content/video-transcode.mjs`） | 保留原檔，不轉檔 |
| `sips`（macOS 內建） | HEIC／HEIF 照片轉 JPEG（`scripts/content/heif-image.mjs`）；先試 sharp，失敗才用 sips | 非 macOS 上，sharp 內建的 libvips 不支援 HEVC 編碼的 HEIC，會回「此伺服器無法轉換 HEIC／HEIF」 |
| `lego` | 以 DuckDNS DNS-01 申請、續約 HTTPS 憑證（`scripts/notes-cert.sh`），見 [HTTPS](./notes-https.md) | 自行準備憑證 |
| `rg`（ripgrep）、`rsync` | 部署 Blog；`scripts/deploy.sh` 啟動時檢查 | 無法部署 |
| `python3`、`gcc`／`g++` | LeetCode 資料庫執行 Python、C、C++ 解答（`scripts/integrations/leetcode-runner.mjs`） | 該語言無法執行 |
| `rustc` 加 `wasm32-wasip1` target、`zig`、`wasmtime` | LeetCode 在 WebAssembly 沙箱編譯、執行 Rust（rustc）與 C／C++（zig） | 沙箱無法執行 |

開發與檢查另需：

- Playwright 瀏覽器：`npx playwright install chromium firefox webkit`（本機 Firefox 不能啟動時，檢查加 `TEST_BROWSER=chromium`）。

## 安裝

### macOS（Homebrew）

```sh
brew install node@24 git rtk ffmpeg lego ripgrep rsync python zig wasmtime
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup target add wasm32-wasip1
```

`gcc`／`g++` 由 Xcode Command Line Tools 提供（`xcode-select --install`）；`sips` 已內建。

### Debian／Ubuntu

```sh
sudo apt install git ffmpeg lego ripgrep rsync python3 build-essential curl
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
rustup target add wasm32-wasip1
curl https://wasmtime.dev/install.sh -sSf | bash
```

- Node.js 24：發行版的套件通常較舊，用 [nvm](https://github.com/nvm-sh/nvm) 或 [NodeSource](https://github.com/nodesource/distributions) 安裝。
- `rtk`：從 [rtk releases](https://github.com/rtk-ai/rtk/releases) 下載對應平台的 archive（CI 用 `.github/scripts/install-rtk.cjs` 下載固定版本並核對 SHA-256）。
- `zig`：從 [ziglang.org](https://ziglang.org/download/) 下載解壓並加入 `PATH`。
- 舊版發行版沒有 `lego` 套件時，從 [lego releases](https://github.com/go-acme/lego/releases) 下載。

### 確認

```sh
for t in node git cargo rtk ffmpeg lego rg rsync python3 gcc rustc zig wasmtime; do
  printf '%-9s %s\n' "$t" "$(command -v "$t" || echo 缺少)"
done
rustup target list --installed | grep wasm32-wasip1
```

## Docker

`Dockerfile.production` 的執行映像只裝 Git，影片不會轉檔、LeetCode 無法執行程式。需要時在 `apt-get install` 那一行加上對應套件。

已知問題：`blog-build` 階段執行 `npm run build`，但映像裡沒有 `rtk` 與 Rust，第一次編譯浮水印工具會失敗；要在該階段安裝兩者，或先把 `.generated/watermark/` 放進 build context。
