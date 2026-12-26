# 筆記 AI 助手重設計

狀態（2026-12-26）：除了語意檢索（241），下文的規劃都已完成。現在的入口是 `InlineAi.tsx`（區塊／選取）與 `ChatView.tsx`（對話）：對話逐字串流，存成 `workspace/chats/` 的 MDX（`/api/cms/chats`），模型清單由 `/api/cms/ai/models` 讀取，輸入 `@` 加入頁面，對話代理可用工具讀寫筆記。「已重現的故障」「現行互動的問題」「實作次序」描述的是已移除的舊 `AiAssistant.tsx`。互動原型見 [ai-assistant.html](prototypes/ai-assistant.html)，使用固定範例，不連線模型。

## 已實作（tasks 167–172）

- 頁首入口開啟本頁側邊對話，單區塊／選取入口顯示附近的小面板，原區塊保留標示。640px 以下使用全螢幕面板；來源、草稿可捲動，底部輸入區保持可見。
- 移除寫作任務下拉表單，直接輸入需求；快捷動作填入可調整的要求。⌘／Ctrl + Enter 送出，Enter 保留換行，中文組字不誤送。X／Twitter 是獨立模式，完整連結選取仍直接進入既有擷取／預覽工具，不要求模型認證。
- 每次對話固定初次送出的來源，顯示原文與已完成的問答。追問包含上一版建議（含手動編輯），失敗可用相同要求重試；未完成／取消的輪次不加入紀錄。新 run ID 隔離舊回應，捨棄、重新開始與關閉均可中止進行中的請求。
- 原文／草稿比較不改文件；接受才走既有 Yoopta 操作、autosave、單次 undo。整個 marked leaf 替換會明確保留第一段選取文字格式，避免 Firefox 合併相鄰文字時遺失粗體。跨格式選取以第一段格式插入，不聲稱能推斷新文字與每段舊格式的對應。
- 正文變更後鎖住舊建議與追問；全文可重新開始以使用新來源，選取失效需重新選取。不以文字搜尋猜測新位置。切頁／關閉清除本次對話，首版尚未持久保存聊天歷史。
- API 僅接受交替 user／assistant 的完整歷史，最多 10 輪、單段 user 4,000 字／assistant 40,000 字，來源 80,000 字，總輸入 120,000 字。超限要求重新開始，不靜默丟掉舊指令；不接受客戶端 system／tool 訊息。來源只附在第一則使用者訊息一次，服務端沿用設定的 system prompt 與端點，不自動切換模型。

## 已實作：連線狀態與錯誤分類（task 108）

伺服器判斷 provider 與設定完整度，官方缺金鑰不送出請求；本機服務可無金鑰。上游失敗以 code 分類（auth_failed、model_unavailable、request_rejected、rate_limited、upstream_error、timeout、network_error、invalid_response），最近結果綁定設定 revision。助手與設定共用同一狀態描述：設定錯誤需先修改設定，暫時錯誤可重試。尚未做模型清單探索；設定返回保留會話屬 110。

## 已實作：明確引用（tasks 173–177）

輸入 `@` 或按「@ 引用筆記」搜尋標題，預設只列目前工作區；勾選「包含其他工作區」後可加入其他工作區的筆記。搜尋框 Enter 加入第一筆，↓ 進入清單，清單支援方向鍵／Home／End，Esc 返回輸入。加入時讀取快照，最多 5 篇，可展開查看完整 MDX、開啟原筆記或在送出前移除。搜尋／預覽不呼叫模型。

請求只傳引用的 ID、路徑與 revision；伺服器重新讀取並核對版本、身份、垃圾桶狀態、重複來源與合計 80,000 字預算，拒絕客戶端偽造引用正文。模型的來源包含標題與 `page:ID`；這些是使用者明確選擇的唯讀資料，不授權編輯被引用文件，也不自動搜尋其他筆記或私人財務 JSON。

追問固定相同來源與版本，來源變更後拒絕生成並保留前版草稿；重新開始會清空引用，重新加入才使用最新內容。當次生成完成後，引用的原快照仍可用於檢視與接受該版建議，不會在套用時悄悄重新產生。選取修改的原文比較仍只有原選取，其他文件不會混入替換範圍；接受操作只修改當前筆記。取消來源讀取／切換模式／關閉不會讓遲到的快照加入會話。

尚未完成：逐字串流、語意檢索、source mode 範圍映射、多區塊替換、設定返回保留會話、跨頁持久歷史、受限 Markdown 結構化修改與自主工具決策。108 已完成，109–114 保留未完成，不能以本批對話驗收視為全部 agent 功能完成。真正模型可用性仍需設定有效服務後測試。

## 結論

AI 應是文件編輯能力：在選取位置修改，在游標位置續寫，需要討論時才打開本頁對話。Yoopta 負責互動與區塊操作，MDX 是唯一正文來源；接受建議才修改筆記，發布仍走既有明確快照流程。

先修連線診斷與選取套用，再接串流與結構化結果。不要再擴充現在「挑任務 → 等待 → 複製到末尾」的表單，也不必換掉 Yoopta 或改變 MDX 儲存。

## 已重現的故障

透過正在執行的伺服器與瀏覽器檢查，沒有讀取或輸出任何金鑰：

| 項目 | 證據／結果 | 影響 |
| --- | --- | --- |
| 已啟用不等於可使用 | 指向 api.openai.com 的 Chat Completions 端點、enabled=true、hasApiKey=false | 官方服務未取得認證 |
| 真實請求失敗 | 現有 `/api/workspace/ai/test` 回傳 502，錯誤內為上游 HTTP 401 | 不是 Yoopta 無法連接；請求抵達服務後認證失敗 |
| 介面錯誤判斷 ready | `AiAssistant.tsx` 只檢查 enabled 與 model | 缺少必要認證時「產生草稿」仍可按 |
| 模型未驗證 | 模型是手動字串；沒有 model discovery 或測試狀態 | 尚不能確認設定名稱可由該端點使用，不能把 401 歸因於模型不存在 |
| 異常資訊太籠統 | 多種上游失敗都變成同一句「請檢查模型、金鑰與服務設定」 | 使用者不知道該修哪個設定 |

修正程式無法替使用者建立 API 認證。要實際生成，仍需在伺服器設定配置有效 API 金鑰，或改用使用者指定的本機／gateway 服務；不自行改端點或取得其他應用程式的登入憑證。

## 現行互動的問題

| 問題 | 程式證據 | 建議 |
| --- | --- | --- |
| 全文助手把表單塞進正文上方 | 全頁模式沒有 portal／固定面板；實際 1440px 畫面佔 760×249px | 全文討論固定於側邊；局部修改貼近選取處 |
| 常用操作太多步 | 任務藏在 select，選完還要按「產生草稿」 | 直接顯示改寫、精簡、翻譯、摘要，點選即開始；自訂輸入一直可見 |
| 不能追問 | 結果是 textarea，沒有對話／重新調整流程 | 結果可輸入「再短一點」「保留技術名詞」；產生新建議版本 |
| 沒有串流 | `ai-service.mjs` 使用 stream=false，等完整 JSON 才顯示 | 逐段顯示草稿、停止、重試，辨識等待首字與生成中 |
| 跨區塊無法完整取代 | `AiTarget` 只有單一 blockId 與 Slate range | 用區塊 ID 序列與首尾位置表示選取，不只取滑鼠結束的區塊 |
| 原始碼選取未接入 AI | 頁首入口把 aiTarget 清空；局部入口依賴 visual Slate | CodeMirror Selection 與 Yoopta 共用目標契約，清楚標記來源範圍 |
| 改別處也使建議失效 | apply 與 stale guard 比較整份 markdown | 目標範圍與相關上下文分別驗證，不再把整頁版本當成唯一判準 |
| Markdown 失去結構 | `aiTextToMdx` escape heading／list／fence；取代使用 insertText | 改寫文字與新增結構分開輸出；標題、清單、程式碼走既有 parser／adapter |
| 自訂元件欠缺工具契約 | prompt 禁止 JSX，只有 Twitter 特例 | 用明確工具建立已知元件，保留未知 MDX 原文 |
| 設定來回丟失流程 | 開啟設定時先關閉／卸載助手 | 保留當前指令、範圍與草稿；設定關閉後回到原處並更新連線狀態 |
| 貼文匯入被混入模型任務 | Twitter 藏於寫作任務 select | 連結選單直接「轉成貼文卡片」，不要求啟用模型 |

## 三種主要操作

### 選取處就地編輯

選取文字或多個區塊 → 按 AI／快捷鍵 → 小面板出現在選取附近。保留原選取的視覺標記，面板接管焦點時不可丟失目標。

- 主輸入框：「想怎麼修改？」；常用操作為「改善文字」「精簡」「翻譯」「摘要」。
- 顯示「選取 2 個區塊」，可展開查看原文；不用每次閱讀一長段系統說明。
- 串流草稿顯示於獨立建議區，不直接變動文件／自動儲存／寫入 undo。
- 完成後主要操作為「取代選取」，次要為「插入下方」「再試一次」「捨棄」。
- 「再短一點」以原始指令＋上一版建議＋新要求繼續，不把整份 workspace 傳送。
- 接受後是一個歷史步驟；捨棄、取消、切頁、關閉均不修改正文。
- 手機使用底部 sheet，保留正文定位；開鍵盤時輸入框與接受／停止操作仍可見。

續寫使用游標位置與前文，不要求先選取；只在空白區塊啟用 Space 入口，不攔截一般文字空白、中文組字或 code input。快捷鍵需可調整，先檢查既有瀏覽器／系統快捷鍵衝突。

### 本頁對話

頁首 AI 開啟固定右側面板。只處理「問這篇筆記」「產生大綱」「找出缺漏」等較長討論，不把面板插進正文。

- 上方顯示狀態與上下文 chip：「本頁」「目前選取」「另選文件」。
- 預設只用當前頁面；加入其他筆記必須透過明確文件選擇，不自動掃描全部私人 workspace。
- 回答可參考頁面標題與穩定文件 ID，避免捏造引用；需要修改時產生獨立建議卡，仍要接受才套用。
- 「加入筆記」要有明確插入位置，預設當前區塊下方；沒有游標時顯示末尾，不靜默猜測。
- 首版保留目前頁面的對話／未接受草稿，切頁隔離。跨文件檢索、網頁搜尋與自主多步 agent 留待後續，不作為修復前置。

### 連結轉元件

選取 X 網址或具名連結 → 直接「轉成貼文卡片」→ 預覽 → 接受。擷取原文、下載頭像、建卡片是既有確定性工具，無模型也能用。

AI 中輸入「把這個網址轉成貼文卡片」時，可呼叫同一工具；整理摘要才另外呼叫模型。未來 ImageGrid、Callout 等也用型別化工具，不讓模型任意生成可執行 JSX。

## 連線設定與錯誤

設定要區分服務連線、模型與可用狀態：

1. 選擇 OpenAI 官方／相容 API／本機服務。保留既有完整 endpoint 設定的相容讀取，不靜默重寫。
2. 依服務決定是否需要金鑰：官方缺金鑰立即顯示原因；本機服務可無金鑰。
3. 能列模型就從服務載入；不支援模型清單的服務仍可手動填寫，標記尚未驗證。列出模型不代表一定支援文字生成，實際測試仍有必要。
4. 「儲存並測試」提供明確結果。測試結果綁定設定 revision、時間；設定變更即失效，不將前一次成功永久視為在線。
5. 助手顯示「未設定」「尚未測試」「可使用／上次測試成功」「認證失敗」「服務暫時無法連接」；每次執行仍處理真實失敗。

錯誤以結構化 code 傳送，例如 `missing_credentials`、`auth_failed`、`model_unavailable`、`rate_limited`、`timeout`、`network_error`、`cancelled`。對應「開啟設定」「改模型」「稍後重試」等動作；不直接把上游 body／金鑰送回前端。

現在寫死的 `store`、`max_completion_tokens` 不是所有相容 API 都支援。由 provider adapter 決定參數與串流解析，不自動重試可能已執行的生成請求、不硬切換模型。首版先做現有 Chat Completions 契約；Responses 或其他協定透過同一 adapter 介面逐步加入。

## 工程結構

保留現有 content store、MDX adapter、發布 snapshot。把集中於 CmsApp 的 AI 選取／請求／套用拆為：

| 模組 | 責任 |
| --- | --- |
| `ai-provider` | 設定驗證、模型清單、連線測試、provider request／stream normalizer |
| `ai-session` | 指令／追問／草稿版本、runId、取消、失效回應隔離 |
| `ai-target` | Yoopta 多區塊／CodeMirror 選取／游標的穩定範圍與 fingerprint |
| `ai-context` | 將改寫目標與唯讀上下文分開，預算過大時讓使用者縮小範圍 |
| `ai-proposal` | 純文字修訂、Markdown 區塊建議、工具產物與原文比較 |
| `ai-apply` | 驗證目標、單次 undo 的 patch、保留未修改 MDX、接受後走既有 autosave |
| `ai-tools` | X 擷取／已知元件的型別化輸入輸出，服務端驗證，不接受任意程式碼 |

建議請求契約分開 `target` 與 `context`：

```ts
type AiRun = {
  runId: string;
  pageId: string;
  intent: 'rewrite' | 'continue' | 'ask' | 'generate';
  instruction: string;
  target: {
    mode: 'visual' | 'source';
    blockIds?: string[];
    start?: { blockId: string; path: number[]; offset: number };
    end?: { blockId: string; path: number[]; offset: number };
    sourceRange?: { from: number; to: number };
    fingerprint: string;
  };
  context: { pageIds: string[]; excerpt: string };
};
```

這是契約草案，不讓前端宣告的 fingerprint 直接授權任意伺服器寫入。產生 API 不寫正文；接受時，編輯器重新驗證目標並用既有版本控制儲存。

串流使用 `start → delta → finish` 或 `error` 事件；每個事件帶 runId。SSE 可用 POST＋fetch ReadableStream，不必為了 SSE 改成 URL query 傳正文。停止會中止上游；舊 run 的遲到結果不能覆蓋新草稿。斷線保留部分草稿並明確標示未完成，首版不允許把它當作完整建議直接套用。

目標定位先支援穩定 block ID＋首尾位置及原始內容 fingerprint；source mode 用 CodeMirror change mapping。其他區塊的修改不必使目標失效；目標移動仍需核對內容。首版若無法可靠判斷重疊，就保留草稿並要求重新選取，不以相同文字搜尋後猜測替換位置。目標已改、刪除或未知 MDX 元件時禁止盲目套用。

一般改寫保留文字格式；結構變更先經受限 Markdown AST 驗證與原有 adapter，再產生區塊 patch。工具產物由既有 serializer 建立 XPostCard／ImageGrid 等已知元件。未知 JSX、ESM 與動態 props 原文保持；不得把整頁交給模型重寫。不得把生成中的文字逐字直接插進 Slate，再期待 undo 能安全還原。

伺服器設定先沿用私人 JSON。對話／草稿首版按頁面隔離；需要持久化時放在 `workspace/.ai/`，與正文與公開 snapshot 分開，不因為 AI 重構引入多人同步或更換文件資料庫。

## 實作次序與驗收

1. **修復可用性**：結構化狀態、官方缺認證攔截、錯誤分類、設定來回保留操作。缺金鑰不出現假的 ready；本機無金鑰仍可工作。
2. **就地操作**：取代任務下拉表單為輸入＋快捷動作；固定目標與來源預覽；游標插入、單／多區塊修改。接受一次 undo，取消零寫入。
3. **串流與追問**：run lifecycle、停止、retry、新版本建議；第一段輸出即顯示，不等整段完成；驗證取消競態與手機鍵盤。
4. **結構與原始碼**：Markdown 結構化結果、MDX 相容性、CodeMirror 選取和位移映射；修改其他段落不誤判目標失效。
5. **本頁對話與工具**：側欄對話、明確上下文來源；Twitter 入口獨立且共用既有擷取工具；首版不做全 workspace 自主 agent。

每一小步更新 `docs/tasks.md` 並獨立 commit。使用假 provider 驗證 401／403／404 model／429／500／timeout／malformed stream；測試未接受／中止／失敗不寫入、未知 MDX 原文、相鄰區塊、歷史、切頁、設定 revision、手機觸控及 Firefox／Chromium。真正模型連線留在使用者指定服務配置後驗收，不以 mock 通過宣稱真實連線已恢復。

## 參考來源

- [Notion AI inline 官方說明](https://www.notion.com/help/notion-ai-faqs)：選取文字／區塊操作、生成、接受／捨棄／重試；本設計採用這個互動原則，不承諾複製其全部 agent 功能。
- [Yoopta 官方專案](https://github.com/yoopta-editor/Yoopta-Editor)：headless editor 與插件／toolbar／slash menu 為整合基礎；本專案使用 6.0.5。官方 Yoo AI 是另外的 app builder，不能當成現有筆記 AI 的即插即用修復。
- [OpenAI 認證文件](https://developers.openai.com/api/reference/overview)：服務端認證與密鑰邊界。
- [OpenAI 模型清單](https://developers.openai.com/api/reference/resources/models/methods/list)：從目標服務確認可見模型，模型 ID 不由編輯器顯示名稱推定。
