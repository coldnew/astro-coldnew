# Yoopta 前端與 MDX 儲存：可行性研究

研究日期：2026-11-04。歷史研究：adapter 已實作於 `src/components/cms/mdx-adapter.ts`，以下「查證與現況」描述當時狀態（例如 `src/content/blog` 已移除，`UNSUPPORTED_SYNTAX_PATTERNS` 已不存在）。

## 結論

可採用 Yoopta 作為主要寫作介面、MDX 作為唯一持久化正文來源、Astro 作為正式渲染與靜態發布管線。需要建立專案自己的 MDX AST adapter 與元件登錄機制。Yoopta JSON 是編輯期間的投影／可重建快取，不另存為第二份正文。

專案定義的特殊語法與元件，可逐一提供完整視覺編輯；任意 JavaScript／JSX 仍需原始碼保留區塊。可保留所有合法 MDX，不代表能自動產生任意程式的視覺化編輯介面。

## 查證與現況

- 安裝版本為 @yoopta/editor、@yoopta/exports 6.0.5。
- CmsApp 的 loadIntoEditor 使用 yooptaMarkdown.deserialize；onEditorChange 使用 serialize，會從整份 Yoopta value 重新產生 Markdown。
- 本機 @yoopta/exports/dist/index.js 可確認輸入經 marked 轉成 HTML，再交給 HTML importer。這條路徑不具備完整 MDX 語法樹及原始碼保存能力。
- 目前 UNSUPPORTED_SYNTAX_PATTERNS 以正規表示式掃描全文，連 fenced code 中的花括號也可能造成誤判；遇到特殊語法禁止整篇視覺編輯。
- src/mdx-components.tsx 已有 Callout、Card/Cards、Tabs/Tab、CodeBlockTabs、Installation、AutoTypeTable 等正式 renderer；尚未建立相應的 CMS 編輯 adapter。
- 盤點 src/content/blog 的 38 篇 MDX：全數可由 remark-parse + remark-mdx 解析；0 個 ESM 節點；26 個 expression 節點均為註解；5 個 Mermaid fenced blocks。JSX 名稱統計：br 3、div 24、iframe 1、video 1、source 1。此統計包含私人筆記，沒有寫入或公開其內容。
- 以記憶體 fixture 驗證巢狀 Callout/Tabs、文字與 expression props、spread props、ESM、cpp code fence metadata 均可辨識，並可依 position 取回原始片段。這是 parser 層驗證，尚未證明完整 Yoopta 往返。

## 建議資料流

```text
MDX 檔案 + revision
  → 分離 frontmatter／原始正文
  → MDX AST + 原始碼範圍
  → 專案 adapter／元件 registry
  ↔ Yoopta 區塊、inline nodes、屬性表單
  → 保留未變更原文，序列化已修改節點
  → 重新解析與驗證 MDX
  → 既有 revision／原子儲存服務
  → Astro 正式預覽／靜態建置
```

frontmatter 維持 metadata 管線並保留未知欄位。編輯器不以正式產物 HTML 反推 MDX，也不使用 HTML 作為儲存中介格式。

## 元件 registry

每個可編輯元件需定義：

1. 元件名稱與可識別的 MDX AST 形狀；識別時考慮 import binding／別名，不能只比對名稱。
2. props schema、預設值、欄位編輯器與可接受的 literal expression。
3. children 模型：無 children、文字／inline、巢狀區塊或具名 slots。
4. MDX → Yoopta 與 Yoopta → MDX adapter。
5. 編輯 renderer、正式 renderer 對應與插入選單。
6. 未知 props／動態 props 的保留策略，以及 round-trip fixtures。

schema 與資料語意可共用；編輯 renderer 包含 selection、contentEditable、工具列等 Yoopta 行為，通常不能直接用正式 React component 取代。共用純呈現外殼即可。登錄資料需區分共用 schema、CMS editor 與網站 renderer 入口，避免將 CMS 與 Yoopta 打包進公開網站。

## 支援策略

| 類型 | 編輯方式 | 持久化 |
| --- | --- | --- |
| 段落、標題、清單、inline marks、連結、圖片 | 原生 Yoopta 區塊／inline adapter | 原有 Markdown 語法 |
| Code fence | 程式碼編輯，保留語言、meta、原文 | 原有 fence 與 metadata |
| Mermaid | 原始 diagram 文字 + 圖形預覽 | mermaid fence，不存 SVG |
| Callout、Cards | 自訂 plugin、props 表單與巢狀正文 | 原有 JSX 元件 |
| Tabs、CodeBlockTabs | 巢狀區塊／slot 模型，獨立驗證移動與撤銷 | 現有 Tabs/Tab 等語法 |
| 自閉合、資料驅動元件 | props 表單 + 預覽 | JSX 與原有 props |
| 未知元件、動態表達式、ESM／HTML 結構 | 原始碼區塊，可移動、複製、切換局部來源編輯 | 原始片段保留 |
| MDX 註解、excerpt 標記 | 編輯器內可見的標記或受保護節點 | 保留原始位置與內容 |

字串、boolean、number、JSON-like array/object literal 可建立表單；使用 AST 分析辨識，不能 eval。函式、spread、變數引用保留來源；初版以整個相關元件為保留邊界，避免只重寫已知 props 而丟失其餘語意。後續可支援指定欄位的混合編輯。

尚無 adapter 的內容不應讓整篇唯讀。若某個區塊包含未知巢狀結構，先保留其完整父區塊，其餘文章仍可編輯。語法暫時不合法時顯示來源診斷，不把解析失敗的內容當成空白正文回寫。

## 保留原文的要求

- 未編輯即載入／儲存，正文 byte-for-byte 不變。
- 修改一個段落，不重印整份文件；保留其他節點、空白、註解、imports、code meta、未知 props。
- adapter 保留原始片段與編輯節點的映射；編輯後重新解析／重建映射，不沿用失效的 offset。
- 巢狀節點變更時，從最小可安全序列化的邊界輸出；未改 children 與 attributes 仍需保留。原始碼範圍與分隔空白需要一併建模。
- 預設值不應在載入時大量補寫，UI 選取、展開與預覽狀態不應觸發正文儲存。
- 不在載入時重建整份編輯器；打字操作需保有選取與 undo/redo，外部修改仍走 revision 衝突機制。
- 視覺與來源模式是同一份文件的兩種操作介面；切換使用明確的同步邊界，不能同時寫入兩份獨立正文。

## 建議實作階段

1. adapter 基礎與原始碼保留區塊：先證明混合 MDX 可載入、編輯一般段落並安全儲存。
2. 一般 Markdown adapter：尤其是 inline links、page:ID、相對附件、巢狀清單、表格與 code meta；不能假設目前匯出器已完整涵蓋。
3. registry 與第一個 Callout：props、children、來源切換和正式渲染一致。
4. Mermaid：保留來源，支援預覽錯誤狀態。
5. Cards／Tabs／CodeBlockTabs：驗證多層巢狀、slot 順序、移動、貼上與 undo/redo。可利用官方 plugin 的 UI／操作能力，但 MDX adapter 仍由專案控制。
6. 其餘現有元件與預設進入視覺模式；移除整篇 regex 禁用，保留逐節點來源編輯。

階段 1 未證明資料保留之前，不將視覺編輯設為所有現有文章的預設入口。

## 驗收條件

- 38 篇現有文章：載入後不編輯，正文完全不變。
- 混有未知 JSX／imports／comments 的文件，修改普通段落後其餘來源不變。
- 每個 adapter 驗證 MDX → editor → MDX 的語意一致，再通過既有 Astro compiler。
- 元件增刪、巢狀編輯、複製貼上、拖曳、undo/redo、自動儲存／reload 往返一致。
- code 中的花括號不再誤判為 MDX expression；相對附件路徑與 page:ID 不因預覽改寫。
- 非法來源可復原；解析失敗不自動清空，revision 衝突不覆寫外部內容。
- 公開 build 保持靜態、不帶 CMS／Yoopta runtime，既有私密內容與導覽／版面驗證繼續通過。

## 官方參考

- [Yoopta Plugins](https://docs.yoopta.dev/core/plugins)：custom elements、node types、parsers、事件與擴充。
- [Yoopta Tabs](https://docs.yoopta.dev/plugins/tabs)：巢狀結構與自訂 renderer；文件中也有尚待完成的命令，需以安裝版本實測，不能假設功能完整。
- [MDX 語法](https://mdxjs.com/docs/what-is-mdx/)：JSX、ESM 與任意 expressions。
- [remark-mdx](https://mdxjs.com/packages/remark-mdx/)：解析／序列化 MDX AST，與執行／渲染分離。
