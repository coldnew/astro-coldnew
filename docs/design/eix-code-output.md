# eix 終端輸出與 Blog 雙主題方案

建議這篇採明確的 `eix` fenced block，使用現有 Shiki 共用高亮管線解析可辨識的輸出欄位，再用深淺兩套配色呈現。不要把舊 `<font>` HTML 放回文章，也不要在所有 `text` 區塊自動猜測這是 eix。若將來需要忠實保留任意終端程式的原始顏色，再另行支援 ANSI 紀錄。

## 舊站實際如何上色

檢查來源：

- 舊 repo `source/_posts/修正-emacs-在-x11-下不能使用中文輸入法的問題.org` 的 commit `e5cc82a239fab5732e610c041a5f76ceb3ad5c9a`，提交說明為 `colorize console result from HTML code`。
- 同篇在本專案初期的 Org 版本 `e85dc17f95582a7584b1edabc820de927e062cc1` 仍是純文字。
- 舊部署 `7da0c9cec23cfe56ce7a7e23d3e6513e7013f3aa:576cfa12/index.html` 的實際輸出。
- 目前 `src/lib/code-highlighter.ts`、`code-decoration.ts`、`astro/mdx/src/rehype-shiki.ts` 與編輯器的雙色 token 使用方式。

2020 年修改後的 Org 有兩份輸出：`begin_src text :exports none` 保存純文字，另外用 `begin_export html` 放入帶固定顏色的 `pre/font/span/b`。舊 HTML 可直接看到套件綠字、版本綠底、安裝版本藍字、時間橘字及 USE flags 紫字。**不是 Emacs 的 eix grammar，也不是舊 CLJS helper 動態產生。** 無法只靠這些 HTML 證明當時用了哪一個 ANSI→HTML 工具，因此不指定它的產生工具。

目前 MDX 的 eix 區塊是 `text`，保留了文字卻沒有原 HTML 的顏色資訊。另有 Ultra96 Vitis 文章使用相同形式的彩色輸出，可作第二份回歸樣本。

[深淺背景實際對照](./eix-legacy-color-comparison.html) 僅擷取舊輸出的 pre，不載入舊站腳本、廣告或樣式。淺色背景下原本的灰白字幾乎看不見，亮綠也過於刺眼。

## 選項與取捨

| 做法 | 適用情境 | 限制 |
| --- | --- | --- |
| 明確 `eix` fence + 語意高亮（本篇建議） | 現有純文字、持續編輯的技術文章 | 可辨識結構；無法推回原本搜尋命中、最佳版本等只有原色彩才包含的資訊 |
| ANSI fence／附件 + 專用 parser | 新抓取、仍含 SGR 色碼的終端紀錄 | 需處理 16／256／truecolor、重設與背景；任意 RGB 沒有可保證的淺色映射 |
| 搬回舊固定色 HTML | 只求某一套背景的外觀相似 | 編輯困難、雙主題對比差，與目前 MDX 純文字及複製流程不一致 |

這不是要精確重建每個舊色碼：例如舊 HTML 中 font-util 名稱與前兩個套件的顏色不同，純文字沒有記錄造成該差異的原因。語意 grammar 應說明自己的閱讀配色，不把猜測當作原始套件狀態。

## 建議 MDX

````mdx
```eix
[I] media-fonts/font-adobe-100dpi
    Available versions:  1.0.3-r1 {X nls}
    Installed versions:  1.0.3-r1(09時47分42秒 西元2020年02月08日)(X nls)
    Homepage:            https://www.x.org/wiki/
    Description:         X.Org Adobe bitmap fonts
```
````

這篇只需將相應 text fence 改成 eix；正文文字、時間格式、空白、URL 和輸出內容不因高亮重寫。不要執行 eix、安裝 Gentoo 套件或重新抓目前套件狀態，這是歷史紀錄。也不把另一份舊 HTML 的英語時間換進目前中文時間文字。

## 語意與配色

- 狀態標記：保留 `[I]` 等原文字，使用有對比的前景／低彩度底色；不只靠色彩區別。
- 套件路徑、欄位名稱、版本、括號內時間、USE flags、一般說明分開標記。
- 行首欄位有 context，不要讓 Description 的一般單字也誤判為 flag 或版本。
- 未辨識的行保持純文字，不丟棄、重新排版或翻譯。
- 淺色採較深的綠／藍／紫／棕；深色採較亮的相同色系。以兩套背景實際驗證對比，不直接搬用螢光綠與灰白，也不整塊套 invert 濾鏡。
- 前景、背景、粗體都需要同時對應兩套主題；尤其 badge 不能只切字色。

加入現有共用的 grammar／token 層，讓 Yoopta CodeEditor、私人預覽及靜態 Blog 共用規則。`eix` 要排除程式語言彩虹括號，因為這裡的 `[I]`、`{X nls}` 是輸出資料。沿用 Shiki 雙主題的 CSS variables，不回寫色彩 HTML，不在瀏覽器掃描 innerHTML 後再改內容。

Homepage URL 第一階段維持可複製文字；若要可點選連結，另外做可存取的 terminal link renderer，避免在 textarea 高亮層偷換 DOM 或影響游標／選取。

## Blog light/dark 需要一起處理

現在 Blog 的 layout 固定 `class="light"`，部分 drawer／文字仍是固定色；有雙色 Shiki token，不代表整站已有完整深色主題。

1. 主題偏好為系統／淺／深，在 head 的首次繪製前決定 root class，避免閃白；沒有 JS 時仍以合理預設顯示。
2. 共用頁面、卡片／程式碼底色、前景、次要文字、邊框、連結、按鈕與焦點色。把固定黑白從導覽和文章樣式移到 tokens。
3. 程式碼與終端輸出跟隨同一個主題狀態，並保留可讀的 code surface。不能只改 `.dark` 下的 token 顏色，卻仍用淺色背景。
4. 若另提供「原始終端配色」，使用明確的固定深色 surface 作保真選項，不能宣稱任意 ANSI truecolor 都可無損轉成淺色。

## 實作順序與驗收

1. 實作 eix grammar／語意 token 與雙色配色，先處理這篇及 Ultra96 Vitis 樣本。
2. 不更動前後文本、空白與複製內容；測試中文與英語時間、無 USE flags、多版本、未知行、惡意 HTML 字串與超長行。
3. 編輯器切換後 caret／overlay 對齊、純文字複製；私人預覽與靜態輸出色彩一致。
4. 驗證 390／1440px、深淺模式的前景＋背景實際對比，以及不靠顏色也可辨識的狀態。
5. 再處理整站主題選擇、無閃白及其餘內容元件。未經另一次發布，不改公開快照；草稿與私人工作區仍不公開。

初次研究提交未變更文章與 runtime。2026-11-07 經使用者要求後已實作明確 eix fence、共用雙主題 token 與 Blog 外觀偏好，更新兩篇既有公開文章的本地快照；另恢復 COSCUP 2013 的左右資源按鈕，使用可在 Yoopta 編輯的 LinkButtons。三篇文章的原始網址保持不變，未部署 GitHub。驗證紀錄見 docs/tasks.md；ANSI 為條件式後續工作。

參考：[Shiki 雙主題](https://shiki.style/guide/dual-themes)、[eix 上游](https://github.com/vaeth/eix)。
