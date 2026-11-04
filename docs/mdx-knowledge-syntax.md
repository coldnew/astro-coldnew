# MDX 知識語法契約（第一階段）

MDX 是唯一持久化正文來源，Yoopta value 是編輯投影。採用選定的 Markdown 擴充與既有 JSX，不宣稱為嚴格 OKF，不導入 OpenKnowledge 的 CRDT 或服務。

## 支援範圍

- 使用 AST 辨識語法；程式碼中的花括號不視為 MDX expression。
- Markdown alerts：NOTE／TIP／IMPORTANT／WARNING／CAUTION，可加標題；與既有 JSX Callout 共用語意，儲存時保留原語法。
- Mermaid：保留 mermaid fence，編輯 diagram source 並提供預覽，不儲存 SVG。
- 文件連結：延續 `[標題](page:ID)`，保留公開檢查與穩定 ID；不引入模糊的 wiki title resolver。
- 未支援的 JSX、imports、expressions、註解與複雜結構使用局部來源區塊，其餘段落繼續視覺編輯。
- 未知 props、動態 props 與未知巢狀結構先保留完整父區塊。

## 儲存契約

1. 未編輯往返逐字一致，包含空白、CRLF 與 code metadata。
2. 修改單一區塊，其他原文與分隔空白保留；不經 HTML 反推整份 MDX。
3. 排序、複製保留來源；選取與預覽不算正文變更。
4. 序列化後重新解析；非法 MDX 保留在編輯器，暫停自動儲存直到修復，不覆寫最後有效版本。
5. 沿用 frontmatter、revision、原子儲存與衝突處理；status 不取代 published。
6. 原文映射屬於 editor session；來源重新載入才重建。打字時不重新 setEditorValue，以保留 selection 與 undo。

## 階段

- 30：本文件與任務規劃。
- 31：AST adapter、保留原文、局部來源區塊與有效性檢查。
- 32：正式網站 Markdown alerts，維持 JSX／Mermaid／page links。
- 33：Yoopta Callout／Mermaid／來源區塊與文件連結，移除整篇 regex 禁用。
- 34：現有文章、混合文件、auto-save、reload、undo／redo 與 production 驗收。

後續：Tabs／Cards 完整巢狀編輯、動態 props 局部表單，以及公開內容的 OKF 匯出。
