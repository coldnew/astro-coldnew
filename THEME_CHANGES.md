# 新佈景主題改動說明

## 目標
重現 coldnew.github.io 舊部落格的極簡風格，使用現有的 Astro 組建。

## 創建的檔案

### 1. `src/layouts/SimpleBlogLayout.astro`
- 極簡風格的部落格列表頁面佈局
- 包含頂部導航（首頁、文章、關於）
- 文章卡片式排列
- 顯示標題、日期、分類/標籤、摘要
- 簡潔的頁尾（作者資訊、RSS、社群連結、CC 授權）

### 2. `src/layouts/SimpleBlogPost.astro`
- 極簡風格的文章頁面佈局
- 移除複雜的 Docs 側邊欄
- 保留純粹的閱讀體驗
- 包含返回文章列表連結

### 3. `src/styles/simple-blog.css`
- 自定義樣式表
- 優化字體、排版、代碼塊樣式
- 接近舊部落格的視覺風格

## 修改的檔案

### 1. `src/pages/index.astro`
- 改用 `SimpleBlogLayout`
- 自動獲取並排序文章列表
- 添加簡短的網站描述

### 2. `src/pages/blog/[...slug].astro`
- 改用 `SimpleBlogPost` 佈局
- 保持純粹的閱讀體驗

### 3. `src/content.config.ts`
- 添加 `tags` 和 `categories` 欄位到 blog schema
- 支援 org-mode 的標籤功能

## 風格特點

### 視覺設計
- **白色背景**：乾淨簡潔
- **黑色文字**：#333 為主色調
- **灰色輔助**：#666, #999 用於次要資訊
- **極簡邊框**：淺灰色邊框分隔區域

### 排版
- **字體**：系統字體優先（-apple-system, Noto Sans TC）
- **行高**：1.8 利於閱讀
- **字距**：適當留白

### 文章列表
- 標題粗體醒目
- 日期使用等寬字體（font-mono）
- 分類/標籤顯示在日期後
- 摘要簡潔明瞭
- 「閱讀全文」帶箭頭動畫

### 文章內容
- 最大寬度 42rem（約 672px）
- 標題層次分明
- 代碼塊灰色背景帶邊框
- 行內代碼小型灰色背景
- 引用文字左側粗線
- 表格簡潔邊框

## 使用方式

### 發布文章
在 frontmatter 中添加：
```yaml
---
title: 文章標題
description: 文章描述
date: '2026-03-07'
tags: ['tag1', 'tag2']
categories: ['分類']
published: true
---
```

### 切換回原佈局
如果要使用原来的 fumadocs 風格：
1. 修改 `src/pages/index.astro` 改回使用 `FluxLayout` 或 `HomeLayout`
2. 修改 `src/pages/blog/[...slug].astro` 改回使用 `BlogPost` 佈局

## 測試
已創建測試文章 `src/content/blog/test-new-theme.md` 用於驗證樣式

## 下一步優化建議

1. **添加搜尋功能**：整合 pagefind
2. **添加分頁**：文章列表分頁
3. **添加 RSS**：確保 RSS feed 正常運作
4. **優化移動端**：確保 RWD 正常
5. **添加 dark mode**：可選的深色主題
6. **添加閱讀時間**：顯示文章預計閱讀時間
7. **添加相關文章**：文章底部顯示相關內容
