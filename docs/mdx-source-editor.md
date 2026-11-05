# MDX 原始碼編輯器選型

## 決定

以 CodeMirror 6 取代私人筆記「MDX 原始碼／分割預覽」的 textarea。現成套件負責文字編輯、歷史、搜尋取代、選取、縮排、配對、折疊及補全；專案只接上保存、目錄、元件片段與 MDX 檢查。文章的 MDX 字串是唯一來源，編輯器不經 AST 重印或 HTML 轉換。

| 方案 | 調查結果與本輪取捨 |
| --- | --- |
| CodeMirror 6 | 採用成熟的編輯引擎與 Markdown／JSX 語言擴充；適合原始碼、中文輸入與窄螢幕，可直接保存未知元件與動態 props。 |
| MDXEditor | 有現成 Lexical 視覺編輯及 JSX descriptor，但需要為既有自訂元件／ESM／不支援節點補 adapter，且文件說明初始載入可能 normalize Markdown。本輪不以全面重序列化取代原始碼。 |
| Monaco + @mdx-js/monaco | 能提供 MDX IntelliSense，但該整合發布版本 0.1.0 的文件仍有相容性限制、需要獨立 worker；本輪的寫作與手機需求不需要完整 IDE。 |
| @markdownspace/mdx-codemirror-lang | 以實際 ESM／巢狀 JSX 試解析時在合法內容產生多個錯誤節點，未採用、不留在依賴中。 |

本輪替換原始碼模式；既有 Yoopta 視覺模式仍使用原本的無損 MDX adapter。若要全面替換視覺模式，需要另外通過既有文章與全部元件的往返驗收。

## MDX 契約

- Markdown／JSX 著色採 CodeMirror 現成語言套件；程式碼 fence 按需載入語言。
- 檢查使用專案既有 parseKnowledge（remark-mdx／MDX 3），只解析，不執行 import、export 或運算式。
- import/export、動態 props、未知 JSX、自訂元件、註解直接保留。載入不觸發 onChange 或重新儲存。
- 使用者本人的交易進入 CodeMirror history；外部載入、Yoopta 修改、復原與切頁建立新的原始碼歷史，避免撤銷回其他文件。
- 不提供完整 TypeScript IntelliSense 或執行程式碼。元件補全是可編輯片段，正式預覽仍由既有伺服器 MDX pipeline 產生。
- 無效 MDX 保留在編輯器／既有復原草稿，顯示錯誤位置並沿用禁止覆寫有效磁碟內容的規則。

## 來源

- [CodeMirror 官方範例](https://codemirror.net/examples/)
- [CodeMirror 混合語言](https://codemirror.net/examples/mixed-language/)
- [MDXEditor JSX](https://mdxeditor.dev/editor/docs/jsx)
- [MDXEditor 原始碼與差異模式](https://mdxeditor.dev/editor/docs/diff-source)
- [MDXEditor API（initialMarkdownNormalize）](https://github.com/mdx-editor/editor/blob/main/src/MDXEditor.tsx)
- [MDX 官方格式與錯誤](https://mdxjs.com/docs/troubleshooting-mdx/)
