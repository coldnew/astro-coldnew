# 公開圖片的像素浮水印

公開匯出先將圖片縮到發表尺寸，再用 [Adobe TrustMark](https://github.com/adobe/trustmark) 的 P 模型將 40-bit 文章識別碼寫入像素，最後轉成 WebP／AVIF。識別碼取 canonical 文章網址的 SHA-256 前 40 bit；完整網址仍寫在 XMP。私人原圖與不可變的發布快照不修改，舊圖片網址仍可下載原檔。

選型依據（2026-12-15）：[TrustMark P](https://github.com/adobe/trustmark/blob/main/python/CONFIG.md) 重視視覺品質，提供盲解碼與錯誤修正；在本站抽樣的相片與技術圖片中，轉成 WebP 後，以及再次縮到 800 px、以 WebP 品質 75 儲存後，均能解碼。[ShieldMnt/invisible-watermark](https://github.com/ShieldMnt/invisible-watermark) 的 DWT/DCT 方法自述無法承受縮放；[ataoytun/invisible-watermark](https://github.com/ataoytun/invisible-watermark) 的 resilient 模式在相同樣本可解碼，但淺色平坦區可見微弱紋理。純 LSB 或低透明度覆蓋層不適合本站有損 WebP 與「看不出來」的需求。

`rtk npm run build`、`rtk npm run dev` 及測試會執行 `scripts/publish/prepare-watermark.mjs`。第一次需 Rust toolchain 與網路，從固定來源版本編譯 CLI，下載 P 模型並核對 SHA-256；工具與模型存在忽略版控的 `.generated/watermark/`，之後沿用。建置會對適用的圖片逐一解碼驗證，失敗即停止匯出，不輸出誤稱有浮水印的圖片。

限制：縮放後短邊未達 512 px 的 JPEG、未達 160 px 的 PNG／WebP／AVIF，以及動畫與 SVG，保留 XMP 或原檔，沒有 TrustMark 像素標記。浮水印可受裁切、強烈處理或刻意移除破壞，也不是著作權的單獨證據。為保留舊圖片網址，完整部署檔案總量會比僅保留最佳化圖片更大。
