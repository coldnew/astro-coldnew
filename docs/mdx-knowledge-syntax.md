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

## 階段（歷史規劃，已完成）

- 30：本文件與任務規劃。
- 31：AST adapter、保留原文、局部來源區塊與有效性檢查。
- 32：正式網站 Markdown alerts，維持 JSX／Mermaid／page links。
- 33：Yoopta Callout／Mermaid／來源區塊與文件連結，移除整篇 regex 禁用。
- 34：現有文章、混合文件、auto-save、reload、undo／redo 與 production 驗收。

後續：Tabs／Cards 完整巢狀編輯、動態 props 局部表單，以及公開內容的 OKF 匯出。

## 原生圖片

獨立的 `![替代文字](相對網址 "提示文字")` 投影為原生 Yoopta Image。未修改時保留原始網址編碼、title、空白及原文；瀏覽器用的私人附件 API 網址不寫回文件。貼上、拖放與 `/image` 上傳都在視覺模式完成。

使用說明、縮放或對齊後，MDX 使用明確元件：

```mdx
<NoteImage src="assets/photo.png" alt="替代文字" title="提示文字" caption="圖片說明" width="65" align="center" />
```

`width` 為 10–100 的百分比，`align` 為 left／center／right。筆記預覽與公開 Blog 共用渲染元件，維持原比例、不裁切。一般 Markdown 文件支援圖片網址與替代／提示文字；版面設定僅提供給 MDX，避免寫入不相容語法。

既有純靜態 `div.grid > div` 圖片群組可顯示並個別編輯圖片，外層 JSX、標籤與未修改圖片保留原文；目前不提供群組標籤、欄位結構或順序的視覺編輯。混合文字與圖片、reference images、動態 props 及未知 JSX 保留來源，不猜測或執行任意元件。

## 程式碼編輯

一般 code fence 使用直接輸入的高亮編輯區，語言模組按需載入。語法顏色、換行與複製狀態不寫回 MDX，未知語言保持純文字。Mermaid 仍使用原本的 diagram 編輯與預覽。

未修改時保留原始 fence／metadata／換行。語言變更只替換 opening fence 的語言 token，body、title 與其餘 metadata 不重印；正文編輯沿用 fence 碰撞保護，必要時增加 fence 長度。新建 Code 與既有文件使用相同編輯區。

## 原生列表與連結

列表項目投影為 BulletedList／NumberedList／TodoList，meta.depth 對應巢狀層級，checked 與 listStart 保留勾選／起始編號；同項多段落以編輯區內的段落分隔呈現。Session 保存原始列表群組與各項語意 fingerprint，沒有變更時整個群組原文往返，編輯後才以巢狀 MD AST 重建相鄰列表。原生新增、刪除、縮排與轉換回段落都使用同一個 serializer。

Inline link 與 reference link 都投影為 Yoopta Link；參照連結額外保留 identifier／label 與原定義網址。只改文字時保留參照；改網址後轉成明確 inline link，不改寫共用定義。定義本身保持原文並收合在 metadata 控制中。程式碼裡的連結語法仍是程式碼；未支援的複雜列表項目保留來源。

## AI 局部修改

AI 結果先留在瀏覽器草稿，不會自動寫入／發布。選取快照保存 block ID、Slate range、原始文字與整頁內容版本；右鍵與浮動工具列只送出該範圍。套用時比對最新序列化內容、目前版本與選取字串，避免游標移動或非同步結果覆寫新內容。局部文字取代使用 Slate 的 withoutNormalizing 與 insertText，區塊插入才使用 Yoopta batchOperations；兩者沿用原生歷史。

插入的純文字先經 MDX escaping；直接修改 rich text 時，序列化也會保護行首 import／export，避免一般段落意外成為 MDX module。使用者明確編寫的 raw MDX／imports 區塊仍保留原文。跨區塊 range、圖片、程式碼、未知元件只提供新增結果，不做破壞性正文取代。

## X 貼文快照

`XPostCard` 是全域 MDX 元件，不必逐篇 import。靜態字串屬性為 `author`、`handle`（含 @）、`timestamp`、`sourceUrl`（https 的 X／Twitter status URL）、`fetchedAt`（ISO 抓取時間），子內容為抓取的原文。Yoopta 將這個受限契約投影成唯讀貼文卡片，可重複、刪除及 undo／redo；未修改時保留來源。動態屬性或複雜子元件保留 MDX 來源，避免遺失內容。AI 整理另外插入在卡片下方，不混入原文。

```mdx
<XPostCard author="jack" handle="@jack" timestamp="2006-03-21" sourceUrl="https://x.com/jack/status/20" fetchedAt="2026-11-05T00:00:00.000Z">

just setting up my twttr

</XPostCard>
```

卡片不執行上游 HTML／script、不依賴第三方 widget；發布快照保存本文，因此靜態匯出與私人編輯可讀到相同內容。

## 圖片並排

使用全域 `ImageGrid` 與 `ImageGridItem`，不必 import 或記住 Tailwind／Bootstrap 排版 class。內部保留一般 Markdown 圖片，也可放 `NoteImage` 以使用 caption／width／align。

```mdx
<ImageGrid columns="2">

  <ImageGridItem title="麵包板連線">

![麵包板連線](./images/breadboard.png)

  </ImageGridItem>

  <ImageGridItem title="電路連接">

<NoteImage src="./images/schematic.png" alt="電路圖" caption="完整電路" />

  </ImageGridItem>

</ImageGrid>
```

`columns` 預設為 2，可用 1–4 的字串或數字；可用寬度不超過 600px 時改成單欄，圖片維持原比例。標題不是章節 heading，不會污染目錄。左右順序即為手機上下順序。

Yoopta 將靜態 `ImageGrid` 投影成圖片群組，圖片可使用現有替換、caption、尺寸與 undo／redo；修改單張圖片時，只改那個原始碼位置，其他圖片、標題、JSX props 都保留。動態 columns／title、任意未知子內容仍保留完整 MDX 原文，不會猜測或刪除。完整新增／移除欄位可由 MDX 原始碼與片段補全操作。

本輪遷移 GPIO 文章的兩張線路圖；其餘程式碼左右對照仍保留原本結構。既有 div 圖片群組依舊可讀，不會在載入時自動遷移。


### X 貼文的頭像與連結

匯入的 `XPostCard` 可帶 `avatar="/blog/_twitter/<sha256>.webp"`，此路徑由伺服器下載產生，不是遠端熱連結。發布時會複製進不可變附件並改寫為公開資源路徑。正文的具名連結以標準 Markdown `[文字](<https://example.com>)` 保存，Yoopta 讀取時保留目標網址與文字範圍。原文中的完整網址、@提及與 hashtag 會自動呈現連結；不允許 javascript 等可執行協定。

頭像來源沿用 [Vercel react-tweet 的公開 syndication 擷取方式](https://github.com/vercel/react-tweet/blob/main/packages/react-tweet/src/api/fetch-tweet.ts)，僅接受對應貼文及作者的 pbs.twimg.com/profile_images 圖片或 abs.twimg.com 的固定預設頭像；不跟隨重新導向，限制下載大小與影像像素。來源不可用時保留原文及首字頭像，閱讀和建置不重新抓取。


## 影片嵌入

```mdx
<VideoEmbed
  url="https://www.youtube.com/watch?v=NWnbgwFU1Xg"
  title="Connecting C++ Tools to AI Agents Using the Model Context Protocol (MCP)"
  caption="演講來源與筆記對照"
/>
```

首版支援 YouTube 的 watch、youtu.be、embed／shorts URL；`?t=90`、`?t=1m30s` 或 `?start=90` 保留起始時間。標題用於播放器無障礙名稱，說明選填。一般影片連結不會自動變成播放器。

編輯器、私人正式預覽與靜態文章共用最大 640px、16:9 的播放器；窄畫面保留至少 200px 高度，避免控制列被擠壓。採用 YouTube 的 privacy-enhanced embed 網域、lazy loading 與 strict-origin-when-cross-origin referrer，不啟用 autoplay，也不載入額外播放器 API script。提供原始 YouTube 來源連結；影片播放仍依賴外部服務及作者的嵌入權限。

Yoopta 可使用 `/video`／`/youtube`／`/iframe` 新增影片，並編輯網址、標題與說明。預設先保護區塊選取；按「啟用影片互動」後操作播放器，用右上角按鈕結束互動。設定需要按「套用影片設定」才修改 MDX，無效網址不覆蓋原文；刪除與設定支援原有 undo／redo。MDX 模式提供 VideoEmbed 補全與插入片段。

已知靜態 YouTube iframe 在載入 Yoopta 時可顯示為影片，未修改仍逐字保留原文；修改設定後改存 VideoEmbed。編譯相容 plugin 讓未遷移的私人／公開舊來源也使用共用呈現，無須重寫公開快照。未知 iframe、srcDoc、動態 JSX props 與含 ESM 的文件不強行轉換；本元件不是通用任意網頁 iframe。

參考：[YouTube 嵌入與 privacy-enhanced mode](https://support.google.com/youtube/answer/171780?hl=en)、[播放器參數與尺寸](https://developers.google.com/youtube/player_parameters)。


### 貼文卡片對齊與寬度

每張 XPostCard 可獨立設定排版，位置與內文閱讀方向分開：

```mdx
<XPostCard align="center" width="compact" author="作者" handle="@author" timestamp="2026-11-06" sourceUrl="https://x.com/author/status/12345" fetchedAt="2026-11-06T00:00:00Z">

貼文原文與 [原有連結](https://example.com)。

</XPostCard>
```

`align` 為 `left`／`center`／`right`；`width` 為 `compact`（上限 440px）、`wide`（上限 640px）、`full`（填滿目前欄寬）。未指定時仍為緊湊靠左，所有尺寸在手機都不超出可用寬度。

Yoopta 卡片作者列右側的「貼文卡片排版」開啟設定，選擇對齊與寬度即套用，可一次 undo／redo。只修改該元件開頭的排版屬性，正文、連結格式、頭像及擷取時間不重建；重新載入、私人預覽與靜態輸出使用相同設定。


### 圖片大小控制

圖片設定面板先顯示排版：三種對齊、25／50／75／100% 快捷尺寸、10–100 的自訂百分比與原有滑桿。數字輸入在 Enter 或「套用寬度」後套用，無效數值不寫入筆記。兩側拖曳把手仍可直接調整大小，圖片保持原比例。

例如 `<NoteImage src="assets/diagram.png" alt="架構圖" width="50" align="right" />`。百分比相對目前文章欄位或 ImageGridItem 的寬度；「原始尺寸」移除 width，保留 align。一般 Markdown 圖片調整排版後會使用 NoteImage，其他段落與未修改的群組圖片保留原文。純 .md 維持原有圖片語法，不顯示 MDX 排版控制。
