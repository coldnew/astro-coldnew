# 陪伴（Companion）規劃

可以聊天的虛擬伴侶，而且可以有好幾位，各有自己的外觀、聲音、個性與模型（像 Grok companions 那樣挑角色、自訂）。點子參考 [Live2D-Virtual-Girlfriend](https://github.com/chinokikiss/Live2D-Virtual-Girlfriend)：即時對話、表情、觸摸互動、長期記憶、主動搭話。我們不沿用它的角色、Live2D 模型或程式碼，只取想法，做成我們工作區的第四個 App。

## 原則

- **聊天在手機，細修在網頁。** 介面是 notes 的網頁 UI，跑在原生 App 裡（`app://notes/companion`）；需要硬體的部分（語音辨識、觸覺回饋）走原生 bridge。編輯器（外觀、聲音、模型、角色設定）手機也能用，但寬螢幕才是主要場地：預覽在左、表單在右；聊天頁在寬螢幕會多一欄當天的對話紀錄。
- **檔案是資料。** 每位伴侶一個資料夾 `workspace/companion/<id>/`：
  - `profile.md`：frontmatter 是名字、外觀（`look`）、聲音（`voice`）、模型（`model`，空白用私人 AI 預設）；內文是角色設定。第一次使用寫出「若葉」（`wakaba/`）。
  - `avatar.vrm`（選用）：使用者自備的 3D 角色，和 `profile.md` 放在一起。
  - `memory.md`：一行一件記住的事（`- YYYY-MM-DD 事情`），可以手改、刪掉。
  - `summary.md`：離開最近對話的摘要，可以手改。旁邊的 `summary-through.txt` 只記已併入摘要的位置。
  - `YYYY-MM-DD.mdx`：那一天的對話，一天一檔，跟日記一樣以日為單位（換日時間同日記）；格式是 chat-store 的 `<Message>` MDX。
  - 跟著工作區備份，永遠不發布。
- **只用私人模型。** 跟日記的 AI 一樣走 `use: 'finance'`（本機或私人端點），對話不送雲端。每位伴侶可以選同一台私人伺服器上的另一個模型（`/models` 列出來），不能指向別的端點。
- **AI 失敗不擋畫面。** 離線或模型掛了，角色照樣在、會眨眼，台詞說明原因。
- **渲染器可替換。** 角色元件只吃 `emotion`、`mouth`、`gaze`、`appearance`、`onTouch`；SVG 版先做（髮型、髮色、瞳色、膚色、衣服、配件可換），three.js（VRM）版也用同一組 props。由 `look.renderer` 選擇渲染器。
- **不用 Live2D Cubism。** Cubism Core 是專有授權、需另簽約才能散佈；3D 使用 three.js + VRM（`@pixiv/three-vrm`，MIT）。

## 協定

`GET /api/companion` → `{ ready, defaultModel, today, tts, companions: [{ id, name, model, look, voice, persona }] }`

`GET /api/companion/day?id=<id>&day=YYYY-MM-DD`（不帶 day 是今天）→ `{ chat, days, memories }`

`GET /api/companion/avatar?id=<id>` → 該伴侶的 `avatar.vrm`，僅經工作區 API 串流傳送。拒絕符號連結、錯誤的 GLB 檔頭與超過 64 MiB 的檔案。

`GET /api/companion/models` → `{ models }`（私人 AI 伺服器上的模型）

`GET/POST /api/companion/tts` → `{ url, refAudio }`。空白網址關閉自訂語音。網址只能是本機或內網。`POST /api/companion/speech` `{ text }` 由筆記伺服器向該端點要聲音（GPT-SoVITS 欄位：`text`、`text_lang`、`ref_audio_path`），回傳音訊。

`POST /api/companion/say` `{ companionId, text? | touch?: 'head'|'face'|'body' }` → `{ chat, emotion, intensity, memories }`，通話時可另帶 `action`（`nod`／`tilt`／`wave`）。`intensity` 是 0–1，由回覆文字在本機判斷。

`POST /api/companion/save` `{ id?, name, model, look, voice, persona }` → `{ companion }`（沒有 id 是新增；記憶與對話不動）

送給模型的歷史是今天與前一個有聊天的日子，最多 20 則。之後以 COMP32 的對話摘要補上離開這段窗口的內容。

模型回覆的格式（寫在系統提示裡）：

```
[shy] 麻糬好可愛！[記住：養了一隻貓叫麻糬]
```

- 開頭一個表情標籤：`neutral happy sad angry surprised shy thinking`。有認得的標籤就用標籤；缺少或不認得時，用回覆文字在本機猜一個，猜不到仍是 neutral。「不喜歡」「別難過」這類否定不算那個表情。這一步不呼叫模型。
- 表情強度 `intensity` 也在本機判斷：neutral 是 0；有驚嘆或「太」「非常」「真的」這類字是 1；其餘有表情的句子是 0.7。SVG 與 VRM 都依這個強弱畫臉。
- `[記住：…]` 追加到 `memory.md`；最近 60 行放進每次的 `<memory>`。
- 通話回覆最後可加 `[動作：點頭|歪頭|揮手]`，跟表情分開；沒有動作就維持待機輕晃。
- 標籤不會出現在台詞或語音裡。

## 任務

- [x] COMP01 伺服器：`scripts/ai/companion.mjs`（persona、memory、chat、回覆解析）與 `/api/companion` 路由；`workspace/companion` 納入備份。
- [x] COMP02 App 外殼：`/companion` 頁面、App 裡的本機路由、啟動器圖示「陪伴」、自己的 icon。
- [x] COMP03 SVG 角色：眨眼、呼吸、視線跟手指、七種表情、嘴型；點頭髮／臉／身體是觸摸互動。
- [x] COMP04 聲音：用系統語音（`speechSynthesis`，zh-TW）念台詞，嘴巴跟著動；可靜音（記在本機）。
- [x] COMP05 串流回覆：私人模型以串流回覆，伺服器用 NDJSON（`{delta}`…`{done}`）轉給頁面，傳訊息和通話的台詞都逐字出現（標籤即使寫到一半也不顯示）。App 裡 WebKit 會把 `app://` 回應整段收完才交給頁面，所以 `LocalWeb.swift` 另外逐行轉送（`X-Stream-Relay` → `app-stream` 事件）。舊伺服器回整段 JSON 時照樣能用。
- [x] COMP31 邊收邊念：通話時每收完一句（。！？…）就先念，語音排隊（`speak(…, {queue: true})` 不會 cancel 前一句），掛斷或靜音一次停掉全部。
- [x] COMP06 語音輸入：通話畫面的麥克風按鈕「按住說話」，放開就送出聽到的話；一按下她就停止說話（barge-in）。App 用原生 `SFSpeechRecognizer`（zh-TW，`Listener.swift`，bridge `listenStart`／`listenStop`），瀏覽器用 Web Speech API，兩者都沒有就不顯示按鈕。權限被拒、沒有麥克風、沒聽到都會在字幕處說明。
- [x] COMP07 記憶管理：編輯伴侶畫面的「記得的事」可以忘記某一行或新增一行（`POST /api/companion/memory` 整份寫回 `memory.md`）。
- [x] COMP08 主動搭話：打開陪伴時依時段（早安／午安／下午／晚上／深夜）與上次聊天問候（初次見面、隔幾天、好久不見、同一天隔三小時以上「又見面了」）；三小時內維持她上一句。本機產生、不呼叫 AI、不存進對話，離線也能用（`companion-greeting.ts`）。
- [x] COMP20 本機通知：App 裡編輯伴侶的「每天找你聊天」，選一位伴侶與時間（預設 21:00），每天由她傳一則本機通知（bridge `checkIn`，`ios/App/Reminders.swift` 的 `CheckIn`，不需要推播伺服器）；點通知打開她的對話，她先開口關心你今天過得如何（`checkin` 觸發，這一句不顯示在對話裡）。同一台裝置一次一位伴侶；關掉就移除通知。App 開著時也會顯示橫幅。
- [x] COMP09 和工作區連動：編輯伴侶裡「讓伴侶看昨天和今天的日記」，預設關閉、所有伴侶共用（`companion/consent.json`）。打開後，她收到每個日記工作區昨天與今天的整理（沒有整理就用開頭 300 字）和還沒勾的待辦（`daily.digest`），放在 `<user_diary>`，要她自然提起、不要逐條念。只讀；日記讀不到時照常回覆。
- [x] COMP10 three.js 角色：先儲存伴侶，再把自己有權使用的 VRM（例如 VRoid 匯出的單一檔案，含貼圖）放在 `workspace/companion/<id>/avatar.vrm`。編輯伴侶時選「角色類型」→「3D 角色（VRM）」並儲存（`look.renderer: vrm`）。只在預覽與通話載入，聊天頭像沿用 SVG。支援頭部轉向、觸摸、表情與 `aa/ih/ou` 嘴型，實際效果取決於模型提供的 blendshape。檔案、模組或 WebGL 失敗時顯示 2D 插畫。
- [x] COMP11 原生語音：App 用 `AVSpeechSynthesizer`（`voices`、`speak`、`speakStop`），瀏覽器用 Web Speech。編輯器可試聽裝置上的中文語音，識別碼存進 `profile.md` 的 `voice.name`。換裝置找不到時用預設中文語音。通話逐句排隊，打斷、靜音或掛斷時停止，嘴型仍用合成節奏。
- [x] COMP11b 後續：允許選用私人自訂 TTS 端點（例如本機 GPT-SoVITS），依實際音量驅動嘴型。
- [x] COMP13 鍵盤開著時角色被推出畫面（Carryseed 實測）：App 釘在 `visualViewport` 的範圍，鍵盤出現時舞台縮小、臉與台詞都在。
- [x] COMP14 多位伴侶：每位一個資料夾；從聊天列表換人或「新伴侶」；記得上次選的。
- [x] COMP15 編輯器：名字、模型（私人伺服器上的）、髮型、配件、四種顏色、音高與語速（可試聽）、角色設定，即時預覽。
- [x] COMP16 一天一檔：`<id>/YYYY-MM-DD.mdx`；對話串先載入今天，「較早的對話」再往前一天一天載入。
- [x] COMP17 更多外觀：SVG「服裝款式」可選 V 領上衣、連帽上衣或水手服，搭配衣服顏色，寫入 `profile.md` 的 `look.outfit`。舊檔預設 V 領上衣。場景沿用 COMP27。表情強度見 COMP38；分層 PNG 留作其他方向。
- [x] COMP18 好感度與關係：依聊過的天數分四級（初識 0–2、熟悉 3–9、親近 10–29、親密 30+，`src/lib/companion-bond.mjs`），每級一句語氣說明加進她的設定；對話標題下顯示「♥ 熟悉 · 聊過 N 天」。從對話檔的日期算出來，不另外存（原本打算存 `profile.md`，改成從檔案推得，編輯儲存時不會互相蓋掉）。
- [x] COMP19 刪除伴侶：編輯畫面「刪除伴侶」→ 確認後整個資料夾移到 `companion/.trash/<id>-<時間>`，搬回來就還原（`POST /api/companion/delete`）。
- [x] COMP21 通訊軟體模式：第一個畫面是所有伴侶的聊天列表（頭像、名字、最後一句、時間，最新的在上）；點進去是安靜的文字對話串（泡泡、日期分隔、正在輸入…），不念出聲、只有小頭像，省網路與記憶體。
- [x] COMP22 通話：對話串右上角的電話鍵打給她，才顯示整張臉、聲音、觸摸與計時；掛斷回到對話串，這通電話摺成一個「通話 · N 分鐘」項目，點開看內容。通話中的訊息在 MDX 標 `via="call"`，聊天列表最後一句是通話時顯示電話圖示。
- [x] COMP23 依模式回覆：傳訊息時要她簡短、像聊天、可用表情符號；通話時要口語、不用符號或條列（會被念出來）。
- [x] COMP24 寬螢幕：聊天列表在左、對話串在右（≥900px）。
- [x] COMP25 個性範本（參考 WaifuAI）：編輯器「角色設定」上方有溫柔、傲嬌、元氣、讀書夥伴、沉穩姊姊，點一下填入（名字自動帶入），之後可自由改。
- [x] COMP26 開場建議（參考 WaifuAI）：今天還沒聊時，對話串在問候下方列出「問問我今天過得怎樣」「我們來玩二選一吧」「陪我專心一下」「說說你最近的事」，點一下就送出。
- [x] COMP27 場景（參考 WaifuAI）：聊到某個地方或時刻，她可在回覆最後加 `[場景：夕陽]`（房間、海邊、夕陽、夜晚、星空、雨天、咖啡廳、公園、櫻花、雪地），通話畫面的舞台換成那個背景；標籤不念、不顯示，每位伴侶記得上次的場景（本機）。
- [x] COMP28 關於我（參考 WaifuAI）：所有伴侶共用的 `companion/me.md`（編輯伴侶畫面「關於我（所有伴侶共用）」，跟著儲存），以 `<about_user>` 給模型；各自的 memory.md 仍分開。編輯器的「她實際收到的內容」顯示 persona、規則、關於我、記憶與時間（`GET /api/companion/prompt`）。
- [x] COMP29 她回覆時可以繼續打字：送出的訊息排隊顯示「待送出」，她回完一句再依序送；換伴侶或連不到伺服器時清掉佇列。（她主動傳一句移到 COMP20 一起做。）
- [x] COMP30 讀書模式：送出「陪我專心一下」後開始 25 分鐘計時（對話框上方「專心中 · mm:ss」，可「結束」；存在本機，重開也接得上）。時間到時她會收到「25 分鐘到了」並提醒你休息。
- [x] COMP12 觸覺與待機動作：通話中碰她時 iPhone 輕震一下（App 的 `haptic`，瀏覽器沒有）；她每 6–12 秒隨機往左或右輕輕歪一下身體，加上原本的眨眼與呼吸，不再一動也不動；系統設定「減少動態效果」時不播。

## 接下來（參考 WaifuAI，尚未做）

COMP25–28 已從 WaifuAI 拿過個性範本、開場建議、場景和「關於我」。下面是還值得學、而且符合現有原則的部分：只用私人模型、檔案留在伴侶資料夾、不用 Live2D。收斂期間先規劃，等你說再做。順序依對現況缺口的大小：先補長對話記憶，再讓通話時的身體和聲音跟上。

不拿：內建 Live2D 角色庫、TikTok／雲端語音、自拍與畫圖、動漫電台、雲端 API 金鑰、模型掛掉時改用本機假對話。

- [x] COMP32 對話摘要：每位伴侶一份可手改的摘要（`workspace/companion/<id>/summary.md`）。送給模型的仍是今天與前一個有聊天的日子、最多 20 則，加上這份摘要；有對話離開這個窗口時，用私人模型把離開的內容壓進摘要。摘要失敗不擋回覆。編輯器可看、可改。
- [x] COMP33 表情和動作分開：回覆可另帶一個動作標籤（例如點頭、歪頭、揮手），跟七種表情分開。通話畫面的 SVG 與 VRM 都做得到的小動作；標籤不念、不顯示。沒有動作就維持現在的待機輕晃。驗收：回覆解析單元測試；verify-companion 通話時看得到動作。
- [x] COMP34 嘴型跟真實聲音：自訂語音已用音量張嘴。這項把嘴型再分成開合與至少一種嘴型（沿用 VRM 的 aa／ih／ou 或 SVG 對應），裝置語音仍可用合成節奏。不引入 Live2D。驗收：嘴型單元測試；有真實音訊時再聽一次（目前沒有本機 GPT-SoVITS）。
- [x] COMP35 下一句先合成：自訂語音在播這一句時先向端點要下一句，句與句之間不再空等。裝置語音維持現在的逐句排隊。掛斷、靜音、打斷時取消還沒播的預載。驗收：companion-speech 單元測試（第二句在第一句結束前就開始要）；假 TTS 的 verify-companion。
- [x] COMP36 安靜時主動開口：通話中對方一陣子沒說話，她可以自己講一句。預設關閉；可設延遲、連續上限。打開陪伴時的問候（COMP08）和每天通知（COMP20）維持不變。驗收：預設關閉；打開後安靜超過延遲她會開口，連續次數到上限就停。
- [x] COMP37 表情標籤漏了就本地猜：模型沒給或給了不認得的表情時，用回覆文字在本機猜一個七種表情之一，猜不到仍是 neutral。這一步不呼叫模型、不拖住回覆。驗收：companion 單元測試（有標籤用標籤、沒標籤時依文字、猜不到是 neutral；「不喜歡」「別難過」不算那個表情）。
- [x] COMP38 表情強度：回覆文字決定臉的強弱，不呼叫模型。驚嘆或加強語氣是完整表情，平常句子比較淡，平常臉是 0。SVG 與 VRM 都吃這個值。驗收：companion 單元測試（太好了是 1、嘿嘿是 0.7、沒標籤是 0）；verify-companion 通話摸頭後看得到完整強度，安靜開口後看得到較淡的強度。

## 驗證

- `scripts/ai/companion.test.ts`：回覆解析、外觀過濾、每位伴侶的檔案、一天一檔與跨日歷史、觸摸、各自的模型、失敗保留原話、不能跳出資料夾、對話摘要手改與失敗仍回覆、安靜開口設定與 quiet 觸發、表情標籤漏了就本地猜、表情強度。
- `src/components/cms/companion/companion-speech.test.ts`：句子切點、音量張嘴、頻率分成 aa／ih／ou、第二句在第一句結束前就開始要、停止時取消還沒播的預載。
- `scripts/verify/verify-companion.mjs`（Chromium iPhone 模擬、Firefox）：啟動器進入、未設定提示、對話與表情、觸摸、記憶寫檔、當天 MDX、對話紀錄、新伴侶（髮型、服裝、模型）與切換、語音選擇、離線提示、VRM 延遲載入、預覽、觸摸與 2D 備援、對話摘要可改且出現在她實際收到的內容、通話時看得到動作與嘴型、自訂語音下一句在第一句回來前就開始要、安靜開口預設關閉、打開後延遲開口且到上限就停、安靜開口仍會念出來、看得到嘴型與歪頭、傳訊息的回覆不念出聲、通話表情強度、按住說話後的回覆仍會念、看得到害羞與完整強度和嘴型、關閉聲音會停語音、重新開啟聲音後下一句仍會念、戳臉頰看得到揮手、開心、較淡強度和嘴型且仍會念、戳臉頰後關閉聲音會停語音、重新開啟後下一句仍會念、拍肩膀仍會念、看得到害羞與較淡強度和嘴型、拍肩膀後關閉聲音會停語音、重新開啟後下一句仍會念、掛斷會停語音、VRM 通話摸頭後畫布強度為 1、看得到點頭與嘴型，且兩句都念完；關閉聲音會停語音，重新開啟後下一句仍會念；戳臉頰看得到畫布揮手、開心、較淡強度和嘴型且仍會念；拍肩膀仍會念、看得到畫布害羞與較淡強度和嘴型；拍肩膀後關閉聲音會停語音，重新開啟後下一句仍會念；按住說話後看得到畫布害羞、完整強度和嘴型且仍會念，關閉聲音會停語音，重新開啟後下一句仍會念，掛斷會停語音；安靜開口後畫布強度為 0.7、看得到歪頭與嘴型，且仍會念出來，掛斷會停語音。測試角色由 `scripts/lib/companion-vrm-fixture.mjs` 在記憶體建立。
