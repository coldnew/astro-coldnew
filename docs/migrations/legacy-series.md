# 原始 Org 分類系列恢復

來源直接讀取舊 repo source/_posts 的每一個 #+CATEGORIES:，以 docs/migrations/legacy-articles.json 的 ID／檔名對應目前 MDX，並檢查現有 category 完全包含原值。分類並未遺失；缺的是系列登記與明確 series metadata。之前只補入口並未解決完整系列恢復。

共 16 個原始分類群組，新增 43 篇 MDX 的 series／seriesOrder／seriesLabel。registry 包含單篇群組，避免目前只有一篇的分類被漏掉；加上既有 Coding Agent 系列，共 17 個可見系列。下表「原始篇數」僅計算此舊 repo 的來源篇數；例如 emacs 系列還有本專案原有文章。

| 原始 CATEGORIES | 系列路徑 | 原始篇數 |
| --- | --- | --- |
| Android Things 學習筆記 (Raspberry Pi 3) | /series/android-things/ | 3 |
| 演講筆記 | /series/tech-talk-note/ | 1 |
| DE2-115 開發紀錄 | /series/de2-115/ | 4 |
| Librem 5 Dev-Kit 開發紀錄 | /series/librem-5-dev-kit/ | 3 |
| 程式練習 | /series/pratice/ | 1 |
| SPS IPC DRIVES 2017 紀錄 | /series/sps-ipc-drives-2017-紀錄/ | 1 |
| STM32F746 Discovery 開發紀錄 | /series/stm32f746g-disco/ | 1 |
| TinyFPGA BX 開發紀錄 | /series/tinyfpga-bx/ | 2 |
| Ultra96 開發紀錄 | /series/ultra96/ | 7 |
| UltraZed-EG PCIe Carrier Card 開發紀錄 | /series/ultrazed-3eg-pciecc/ | 5 |
| i.MX6SoloX SabreSD 學習筆記 | /series/imx6sx-sabresd/ | 1 |
| stm32-nucleo 開發紀錄 | /series/stm32-nucleo/ | 2 |
| webOS OSE 研究筆記 | /series/webos-ose/ | 5 |
| zybo board 開發記錄 | /series/zybo-board/ | 8 |
| 灣區日報閱讀筆記 | /series/wanqu-note/ | 1 |
| emacs 套件介紹 | /series/emacs-packages/ | 1 |

保留已有 series 和指定順序；沒有指定順序的新增文章依原始建立時間排列，以穩定 ID 作同時日期的次序。這是整理順序，不聲稱作者原本已指定章節編號。只改必要 frontmatter，正文、原始 category、日期與 URL 不變。單篇群組也保留入口；分類頁列出相關系列。

只更新已有公開快照的文章；不呼叫任何未公開文章的 publish，published:false／draft:true 不會因此公開。目前仍為 141 篇公開文章，四篇原始草稿維持不公開。程式也沒有加入 Org 文件 runtime／轉換器，只做此次 metadata 讀取。

對照資料：src/data/legacy-series.json 與 docs/migrations/legacy-series.json 記錄原始 Org 檔名、ID、分類、系列及實際修改欄位。

重跑工具（預設只檢查）：

```sh
rtk proxy node scripts/migrations/restore-legacy-series.mjs
rtk proxy node scripts/migrations/restore-legacy-series.mjs --apply
rtk proxy node --import tsx scripts/migrations/verify-legacy-series.ts
```

第二次執行為零 MDX 修改與零發布。驗證遍歷所有原始分類、公開文章系列欄位、系列頁、每篇前後篇順序；瀏覽器檢查 Ultra96、ZYBO、DE2-115、webOS OSE、Librem 5、TinyFPGA、i.MX6 的文章數及 390／1440px。另執行完整 release 檢查與草稿排除。

## 分類整合閱讀順序

依使用者回饋，取消獨立系列總覽，分類成為唯一文章群組頁。series／seriesOrder 只作章節順序與前後篇資料，分類頁直接列出有序章節，同篇不再重複出現在第二份列表；其他文章維持分類列表。原本已指定閱讀群組但沒有 category 的章節，顯示上繼承該既有群組的分類，明確 category 則優先，MDX metadata 不因此重寫。

主選單、抽屜統計與快捷搜尋移除系列入口；章節側欄與前後篇導覽回到分類頁，文章不再同時顯示兩個實質相同的群組連結。舊 /series/ 轉址 /categories/，每個 /series/<slug>/ 轉址對應分類，既有文章 URL、章節順序及草稿狀態不變。此次僅更新本地預覽，不自動部署 GitHub。
