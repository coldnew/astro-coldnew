# 編輯工作區排版與 AI 互動研究

## 瀏覽器觀察（2026-11-06）

以 ZeroTier 上實際 nxnative 筆記檢查 1200px 桌面與 390px 手機。兩張卡片目前為 440px 單欄；兩張之間有一段作者解說，不應自動越過該段合併。桌面 1440px 以下沒有常駐目錄，只有頂端圖示。全頁 AI 在正文前插入表單，選取 AI 卻是側邊浮窗，同一個工具有兩種空間行為。主問題是操作位置與上下文不穩定，而非單純顏色不夠像 Notion。

## 排版決策

使用 `<XPostGrid>` 包住恰好兩個 `<XPostCard>`。編輯與輸出共用元件及 CSS，依正文容器寬度達 620px 才並排；較窄欄位改為上下兩張，避免手機或側欄開啟時卡片過窄。不固定卡片高度，不截斷原文，連結與頭像保持可用。

Yoopta 以原生群組區塊呈現。個別卡片原文作為 slot 保存，更新一張卡片只 patch 其 source；未知或動態語法退回原始碼。既有卡片的排版面板提供「與下一張貼文並排」，只合併緊鄰卡片，支援拆開及復原。不自動搬動真實文章段落。

目錄在桌面右上角使用小型常駐欄，為正文保留右側空間；平板／手機改為頂端目錄按鈕，按鈕提示目前章節，展開可跳轉，保留 Esc、方向鍵與 aria-current。章節字級與縮排反映層級。

## AI：參考與採用方式

- [Notion 官方 AI FAQ](https://www.notion.com/help/notion-ai-faqs)：選取文字／區塊後 Edit with AI，結果可接受、捨棄或重試，也可指定上下文。
- [BlockNote AI](https://www.blocknotejs.org/docs/features/ai)：將模型建議與使用者接受／拒絕分開。
- [BlockNote 自訂 AI 指令](https://www.blocknotejs.org/docs/features/ai/custom-commands)：依選取狀態提供不同指令與允許的編輯操作。

這些互動可用於現有 Yoopta，不必為 AI 重換編輯器。先統一不推擠正文的側邊面板，直接顯示輸入框與快捷要求、清楚指出傳送範圍、保持可編輯草稿與明確套用；匯入貼文不要求先啟用模型。正式 OpenAI 端點缺少金鑰時應先提示設定，無金鑰的自架相容服務仍可使用。

完整的 inline suggestions、多區塊精確替換、串流、追問、結構化 MDX 產生與設定後保留工作階段仍依 docs/ai-assistant-design.md 的 108–114 分段完成。不可只換面板就宣稱已達 Notion AI 水準。
