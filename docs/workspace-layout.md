# 工作區目錄與標題檔名

筆記來源現在依工作區放在不同目錄：

```text
workspace/pages/
  .layout.json
  .paths.json
  personal/
    我的私人筆記.mdx
  blog/
    我的文章.mdx
  _twitter/                 # 共用的已下載公開頭像
  _bookmarks/、_github/     # 書籤卡與 GitHub 卡片的已下載圖片
  <工作區>/.finance/        # 該工作區的帳本純文字檔（見 finance-storage）
```

其他工作區使用穩定的 workspace ID 作為目錄名。頁面階層仍使用 parentId，不隨資料夾層級或檔名改變。

檔名由標題產生：保留中文，英文字母轉小寫，空白與不適合檔案／URL 的字元轉為連字號，長標題限制檔名位元組數。同一工作區同名時增加 `-2`、`-3`；不同工作區可使用相同檔名。更改標題並儲存後會同步改名，UUID 只作為穩定頁面 ID，不再作為預設檔名。

頁面 ID 存在 MDX frontmatter。改名與工作區移轉保留 ID、parentId 的其他頁面引用、page: 連結及財務紀錄關聯。舊路徑保存在 `.paths.json`，書籤可以讀取目前路徑；歷史路徑不會分配給其他頁面。Blog 的公開 URL 由 publication 快照保存，不會跟著私人檔名改變。

移轉工作區透過頁面設定執行，會複製被引用的附件並檢查同名不同內容衝突。既有附件資料夾保持原名，避免因標題變更重寫所有引用；不會刪除其他筆記可能仍在使用的原附件。財務交易保留在原工作區，來源筆記連結仍可跨工作區解析。金鑰、財務索引與 finance JSON 的位置不變。

## 遷移與復原

```sh
rtk npm run notes:layout:check
# 停止筆記服務後執行：
rtk npm run notes:layout:migrate
```

遷移先建立暫存目錄，依原有工作區分配筆記與附件，補上原本的穩定 legacy ID，再驗證數量／身份，最後切換目錄。完整舊目錄保留在 `workspace/backups/pages-layout-*`。舊正文逐字保留，只有需要重定位的本機附件／筆記連結會修改 URL；來源沒有末尾換行也不會被補入換行。原有編輯時間保留，公開 manifest／快照與財務 JSON 不改寫。

`.layout.json` 選擇新版儲存方式；無此檔的舊目錄維持相容模式，直到明確遷移。標準 `notes:import` 會在匯入後使用新目錄方式。遷移可重跑，已遷移時只檢查。

改名使用 `.move.json` 復原紀錄，以路徑索引更新為提交點。中斷後會完成已提交移動，或保留來源並備份未提交目的檔；外部變更／缺少來源時停止，不覆蓋筆記。復原紀錄、暫存檔與備份不進 Git。`.layout.json`、`.paths.json` 和各工作區筆記／附件都應一起提交／還原。
