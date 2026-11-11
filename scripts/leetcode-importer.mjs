import { dayString } from '../src/lib/date-mention.js';
import { ContentError } from './content-errors.mjs';

/**
 * Service to import LeetCode questions into a workspace's Problem database.
 */
export function createLeetCodeImporter({
  store,
  leetcode,
  now = () => new Date(),
}) {
  async function importQuestion({
    workspaceId,
    url,
    targetDatabaseId,
    status = '未開始',
    preferredLang = 'C++',
  }) {
    if (!workspaceId) {
      throw new ContentError('必須指定工作區 (workspaceId)', 400);
    }
    if (!url) {
      throw new ContentError('請輸入 LeetCode 題目網址或代稱', 400);
    }

    // 1. Fetch question from LeetCode
    const question = await leetcode.fetchQuestion(url);

    // 2. Find target database
    const allPages = await store.list();
    const wsPages = allPages.filter(
      (p) => p.workspaceId === workspaceId && !p.deletedAt
    );

    let dbPage;
    if (targetDatabaseId) {
      dbPage = wsPages.find(
        (p) => p.id === targetDatabaseId && p.frontmatter.database
      );
      if (!dbPage) {
        throw new ContentError('指定的資料庫不存在於此工作區', 404);
      }
    } else {
      // Auto-detect problem database in this workspace
      dbPage = wsPages.find(
        (p) =>
          p.frontmatter.database &&
          ((p.frontmatter.database.properties || []).some(
            (prop) => prop.name === '題號' || prop.name === 'lcId'
          ) ||
            p.title.includes('LeetCode') ||
            p.title.includes('題庫'))
      );
    }

    if (!dbPage) {
      throw new ContentError(
        '在此工作區中找不到題庫資料庫，請先套用 LeetCode 藍圖或建立資料庫',
        404
      );
    }

    const dbSchema = dbPage.frontmatter.database;

    // 3. Check for existing question in this database (prevent duplicate)
    const existingRows = wsPages.filter(
      (p) => p.frontmatter.parentId === dbPage.id
    );
    const existing = existingRows.find(
      (r) =>
        r.frontmatter.properties?.題號 === question.lcId ||
        r.title === `LC-${question.lcId} ${question.title}` ||
        r.title.startsWith(`LC-${question.lcId} `)
    );

    if (existing) {
      return {
        post: existing,
        question,
        targetDatabase: dbPage,
        alreadyExisted: true,
      };
    }

    // 4. Resolve row template
    let tplPage;
    if (dbSchema.rowTemplate) {
      tplPage = wsPages.find((p) => p.id === dbSchema.rowTemplate);
    }

    // 5. Select code snippet
    const snippet =
      question.codeSnippets.find(
        (s) =>
          s.lang.toLowerCase() === preferredLang.toLowerCase() ||
          s.langSlug.toLowerCase() === preferredLang.toLowerCase()
      ) ||
      question.codeSnippets.find((s) => s.lang === 'C++') ||
      question.codeSnippets[0];

    const snippetCode = snippet ? snippet.code : '// 最佳解法';
    const langFence = snippet
      ? snippet.langSlug === 'python3'
        ? 'python'
        : snippet.langSlug === 'cpp'
          ? 'cpp'
          : snippet.langSlug
      : 'cpp';

    // 6. Build markdown body
    let markdown = '';
    if (tplPage?.markdown) {
      markdown = tplPage.markdown;
      // Replace <TemplateValue name="content" />
      markdown = markdown.replace(
        /<TemplateValue\s+name=["']content["']\s*\/>/g,
        question.markdown
      );
      // Insert code snippet if there's a cpp/code fence with // 最佳解法
      if (markdown.includes('// 最佳解法') && snippet?.code) {
        markdown = markdown.replace('// 最佳解法', snippet.code.trim());
      }
    } else {
      markdown = `## 題目描述\n\n${question.markdown}\n\n## 解題思路\n\n- **核心概念**：\n- **邊界條件**：\n\n## 複雜度分析\n\n- 時間複雜度：$O(n)$\n- 空間複雜度：$O(1)$\n\n## 程式碼實作\n\n\`\`\`${langFence}\n${snippetCode}\n\`\`\`\n\n## 測試案例驗證\n\n- 範例 1：\n`;
    }

    // 7. Calculate title
    let title = `LC-${question.lcId} ${question.title}`;
    if (tplPage?.frontmatter?.templateTitle) {
      title = tplPage.frontmatter.templateTitle
        .replace(/\{lcId\}/g, question.lcId)
        .replace(/\{title\}/g, question.title);
    }

    // 8. Calculate properties
    const today = now();
    const nextReview = new Date(today);
    nextReview.setDate(today.getDate() + 1);

    const properties = {};
    for (const prop of dbSchema.properties || []) {
      if (prop.name === '題號') properties.題號 = question.lcId;
      else if (prop.name === '難度') properties.難度 = question.difficulty;
      else if (prop.name === '狀態') properties.狀態 = status;
      else if (prop.name === '分類') {
        properties.分類 = question.tags;
      } else if (prop.name === '語言') {
        const availableLangs = question.codeSnippets
          .map((s) => s.lang)
          .filter(Boolean);
        properties.語言 = availableLangs.length ? availableLangs : ['C++'];
      } else if (prop.name === '網址') {
        properties.網址 = question.url;
      } else if (prop.name === '上次練習') {
        properties.上次練習 = dayString(today);
      } else if (prop.name === '下次複習') {
        properties.下次複習 = dayString(nextReview);
      }
    }

    // 9. Save note
    const saved = await store.save({
      frontmatter: {
        title,
        workspaceId,
        parentId: dbPage.id,
        published: false,
        ...(Object.keys(properties).length ? { properties } : {}),
      },
      markdown,
    });

    return {
      post: saved,
      question,
      targetDatabase: dbPage,
      alreadyExisted: false,
    };
  }

  return {
    importQuestion,
  };
}
