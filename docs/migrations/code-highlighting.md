# 舊站程式碼高亮回遷

舊站由 Emacs／htmlize 產生程式碼色彩，主題的 ClojureScript 再處理終端提示符與目錄樹。新系統以 Shiki grammar 加上共用 token 規則取代，編輯器、私人預覽、靜態發布使用相同語言別名與語意色彩；不需啟動 Emacs 或載入舊站腳本。

## 已支援

- 程式語言的彩虹括號（包含 Clojure、ClojureScript、Emacs Lisp、newLISP、C、JavaScript 等）。字串、註解、正規表示式內的括號不參與配對。
- `FIX:`、`FIXME:`、`BUG:`、`HACK:`、`TODO:`、`NOTE:`、`DONE:` 標記；延續舊站在字串中也標記的行為。
- Shell 主機／路徑／root 提示符、`user=>` 與 `user>` REPL 提示符。普通 `text` fence 也能辨識舊文章的提示符。
- 舊文章的 QML、Verilog、Tcl、LaTeX、設定檔及自訂 `u`、`snippet`、`mail` grammar。`org` 只提供程式碼範例高亮，不是文件格式或編輯整合。
- `tree` fence 的目錄、可執行檔、連結與目標路徑色彩。

一般語言保留 GitHub 深淺主題，特殊語意沿用舊站色彩方向，淺色版本加深以維持可讀性。未知語言保持純文字，編輯器超過 100,000 字元的區塊也退回純文字。

## MDX 寫法

````mdx
```clojure
(def data [1 {:name "test"}]) ; TODO: check
```

```console
coldnew@host ~/project $ npm run build
root@host:/tmp # ls
```

```clojure-repl
user=> (+ 1 2)
3
```

```tree blue="1,2" green="3" link-blue="4"
.
├── src
├── run.sh
└── current -> src
```
````

目錄樹行號從 1 開始，可用逗號或範圍（例如 `blue="1,3-5"`）。`blue`、`green`、`red` 分別為藍、綠、紅；`link-blue` 將連結名稱設為青色、目標設為藍色；`link-plain` 保留目標原色。沒有 metadata 的 `tree` 中，結尾為 `/` 的路徑自動顯示為藍色。`title="filename"` 可繼續與上述 metadata 並用。

原始內容與高亮 token 的文字完全一致，複製按鈕保留完整範例（包含提示符與輸出），不會把色彩 HTML 寫回 MDX。這裡沒有移植舊站禁止選取提示符的行為，避免滑鼠選取與複製按鈕得到不同內容。

## 一次性轉換與相容性

`rtk proxy node --import tsx scripts/migrations/migrate-code-highlighting.ts` 預覽變動；加 `--apply` 才寫入。已轉換 18 篇文章的 23 個目錄樹，把舊 `<b>`／`<g>`／`<r>`／`<lb>`／`<lw>` 尾端標記移至 fence metadata，紀錄在 [code-highlighting.json](./code-highlighting.json)。重跑為零變更，不重匯入或覆蓋已編輯文章；frontmatter、ID、附件與其餘正文保持原樣。多個／非尾端標記視為不明語法，保留原文。

既有公開快照不重寫，渲染層會相容解讀舊目錄樹標記。新匯入文章仍為私人筆記；本次沒有發布或部署文章。

## 驗證

- `src/lib/code-highlighter.test.ts`：所有 grammar 載入、逐字保留、彩虹括號排除字串／註解、提示符、標記、目錄樹與靜態雙色 token。
- `rtk proxy node scripts/verify/verify-code-highlighting.mjs`：隔離工作區，Chromium／Firefox 編輯器與私人預覽；深淺主題與背景、複製原文、390／768／1440px、開啟後正文不變。
- `rtk proxy node --import tsx scripts/migrations/verify-legacy-mdx.ts`：107 篇匯入文的編輯往返／真實私人預覽、751 份附件校驗。
- Astro 型別檢查、Vitest、lint、筆記前端建置與靜態建置。

## 研究來源

舊 repo 的 `emacs/init.el`、`emacs/night-coldnew-theme.el`；`coldnew/hexo-theme-next` 固定版本 `39b3941172fd504f1afbbb288ed2f7cbcbc3d0e7` 的 `utils/src/cljs/blog/color_prompt.cljs` 與 `color_tree.cljs`。另檢視 [舊站 JLine 文章](https://coldnew.github.io/a8484432/) 的實際輸出。

新實作依據 Shiki 官方的 [載入語言](https://shiki.style/guide/load-lang)、[transformers](https://shiki.style/guide/transformers)、[主題色彩](https://shiki.style/guide/theme-colors) API；沒有引入額外高亮套件。
