# GitHub repository 卡片

在 Yoopta 新段落輸入 `/github`，選「GitHub 卡片」，貼上 `https://github.com/owner/repository` 並建立。這個操作不需要 AI 設定或 GitHub token；目前支援公開 repository 根網址，個人頁、issue、PR 與檔案網址請保留一般連結。

卡片擷取描述、星數、fork、主要語言、授權、封存狀態與作者頭像。這些是當次快照，文末顯示擷取日期；閱讀頁面不查詢即時星數。頭像下載為 WebP，保存在 `workspace/pages/_github/<sha256>.webp`，發布時複製到選定快照的附件。

卡片與 Twitter 共用右上角設定入口，對齊、寬度、「重新讀取 GitHub」與「更換 repo」都收在同一個選單。更換時保留原卡片直到新網址成功，失敗時保留原資料並提示原因。GitHub 免驗證 API 有讀取額度，遇到限制請稍後再試。頭像下載失敗會提示，文字卡片仍可使用。

兩種卡片共用外框、24px 頭像、字級、間距、深淺色與寬度。預設靠左、精簡寬度（最多 440px），可改置中、靠右、寬版（640px）或全寬；小螢幕自動縮到正文寬度。卡片上的 repository、stars、forks 都是一般連結，發布後不需要卡片 JavaScript、iframe 或遠端頭像請求。

MDX 最小形式如下；只有網址時只呈現連結資訊，不會在讀者開啟頁面時自動擷取：

```mdx
<GitHubCard url="https://github.com/withastro/astro" />
```

擷取後會保存完整的字面值屬性，例如下列示意資料：

```mdx
<GitHubCard url="https://github.com/example/repo" description="Repository description" stars="100" forks="5" language="TypeScript" license="MIT" fetchedAt="2026-11-10T00:00:00Z" align="center" width="wide" />
```

`avatar` 為本機附件路徑，`archived` 為布林屬性；數值屬性用字串寫入 MDX。未知屬性、運算式或子內容仍保留原始碼，不猜測轉換。未修改的受支援卡片也保留原始 MDX 格式。

儲存筆記只更新私人來源；既有公開卡片維持已選定快照，重新發布才會換成新版資料。此功能不建立私人 repo 存取憑證，也不將 AI 推測補成 GitHub 官方資訊。

驗證使用 `rtk npm run verify:github`，寫入範圍限臨時工作區。
