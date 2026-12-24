// @ts-check
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { ContentError } from '../content/content-errors.mjs';

const LEETCODE_GRAPHQL_ENDPOINT = 'https://leetcode.com/graphql';

const QUESTION_DATA_QUERY = `
query questionData($titleSlug: String!) {
  question(titleSlug: $titleSlug) {
    questionId
    questionFrontendId
    title
    titleSlug
    difficulty
    topicTags {
      name
      slug
    }
    content
    codeSnippets {
      lang
      langSlug
      code
    }
  }
}
`;

const DAILY_QUESTION_QUERY = `
query questionOfToday {
  activeDailyCodingChallengeQuestion {
    date
    link
    question {
      questionId
      questionFrontendId
      title
      titleSlug
      difficulty
      topicTags {
        name
        slug
      }
      content
      codeSnippets {
        lang
        langSlug
        code
      }
    }
  }
}
`;

/**
 * Extracts a normalized LeetCode titleSlug from a URL or raw slug string.
 *
 * Supported formats:
 * - https://leetcode.com/problems/two-sum/
 * - https://leetcode.com/problems/two-sum/description/
 * - https://leetcode.cn/problems/two-sum/
 * - http://leetcode.com/problems/3sum
 * - leetcode.com/problems/two-sum
 * - two-sum
 *
 * @param {unknown} input
 */
export function extractLeetCodeSlug(input) {
  if (typeof input !== 'string') {
    throw new ContentError('無效的 LeetCode 題目網址或代稱', 400);
  }
  const trimmed = input.trim();
  if (!trimmed) {
    throw new ContentError('請輸入 LeetCode 題目網址或代稱', 400);
  }

  // Check if it's a URL or contains /problems/
  const problemMatch = trimmed.match(
    /(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)?leetcode\.(?:com|cn)\/problems\/([a-zA-Z0-9-]+)/i
  );
  if (problemMatch?.[1]) {
    return problemMatch[1].toLowerCase();
  }

  // Check if someone pasted a path starting with /problems/
  const pathMatch = trimmed.match(/^\/?problems\/([a-zA-Z0-9-]+)/i);
  if (pathMatch?.[1]) {
    return pathMatch[1].toLowerCase();
  }

  // Check if it's a raw slug (e.g. 'two-sum', '3sum', 'median-of-two-sorted-arrays')
  if (/^[a-zA-Z0-9-]+$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }

  throw new ContentError('無效的 LeetCode 題目網址或代稱', 400);
}

/**
 * Converts LeetCode problem description HTML to clean Markdown.
 *
 * @param {unknown} html
 */
export async function htmlToMarkdown(html) {
  if (!html || typeof html !== 'string') return '';
  const file = await unified()
    .use(rehypeParse, { fragment: true })
    .use(rehypeRemark)
    .use(remarkGfm)
    .use(remarkStringify)
    .process(html);
  return String(file).trim();
}

/**
 * @typedef {{ lang: string, langSlug: string, code: string }} CodeSnippet
 * @typedef {{
 *   lcId: string,
 *   title: string,
 *   titleSlug: string,
 *   difficulty: string,
 *   tags: string[],
 *   markdown: string,
 *   codeSnippets: CodeSnippet[],
 *   url: string,
 * }} LeetCodeQuestion
 */

/**
 * Creates a LeetCode service for fetching question data.
 *
 * @param {{ fetchImpl?: typeof fetch, endpoint?: string, timeoutMs?: number }} [options]
 */
export function createLeetCodeService({
  fetchImpl = fetch,
  endpoint = LEETCODE_GRAPHQL_ENDPOINT,
  timeoutMs = 10000,
} = {}) {
  /**
   * @param {unknown} input
   * @returns {Promise<LeetCodeQuestion>}
   */
  async function fetchQuestion(input) {
    const titleSlug = extractLeetCodeSlug(input);
    const signal = AbortSignal.timeout(timeoutMs);

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'blog-leetcode-importer',
        },
        body: JSON.stringify({
          query: QUESTION_DATA_QUERY,
          variables: { titleSlug },
        }),
        signal,
      });
    } catch (err) {
      if (
        /** @type {Error} */ (err).name === 'AbortError' ||
        /** @type {Error} */ (err).name === 'TimeoutError'
      ) {
        throw new ContentError('連線至 LeetCode 逾時，請稍後重試。', 504);
      }
      throw new ContentError(
        '無法連線到 LeetCode，請檢查網路連線或稍後重試。',
        502
      );
    }

    if (!response.ok) {
      try {
        await response.body?.cancel?.();
      } catch {}
      if (response.status === 429 || response.status === 403) {
        throw new ContentError('LeetCode 存取受到頻率限制，請稍候重試。', 429);
      }
      throw new ContentError(`LeetCode 回應錯誤 (${response.status})。`, 502);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ContentError('無法解析 LeetCode 回傳資料。', 502);
    }

    const question = payload?.data?.question;
    if (!question) {
      throw new ContentError(
        '找不到此 LeetCode 題目，請確認題號或網址名稱是否正確。',
        404
      );
    }

    const markdown = await htmlToMarkdown(question.content || '');

    return {
      lcId: String(question.questionFrontendId || question.questionId || ''),
      title: question.title || '',
      titleSlug: question.titleSlug || titleSlug,
      difficulty: question.difficulty || 'Medium',
      tags: (question.topicTags || []).map(
        (/** @type {{ name: string }} */ tag) => tag.name
      ),
      markdown,
      codeSnippets: (question.codeSnippets || []).map(
        (
          /** @type {{ lang: string, langSlug: string, code: string }} */ snippet
        ) => ({
          lang: snippet.lang,
          langSlug: snippet.langSlug,
          code: snippet.code,
        })
      ),
      url: `https://leetcode.com/problems/${question.titleSlug || titleSlug}/`,
    };
  }

  async function fetchDailyProblem() {
    const signal = AbortSignal.timeout(timeoutMs);

    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'blog-leetcode-importer',
        },
        body: JSON.stringify({
          query: DAILY_QUESTION_QUERY,
        }),
        signal,
      });
    } catch (err) {
      if (
        /** @type {Error} */ (err).name === 'AbortError' ||
        /** @type {Error} */ (err).name === 'TimeoutError'
      ) {
        throw new ContentError('連線至 LeetCode 逾時，請稍後重試。', 504);
      }
      throw new ContentError(
        '無法連線到 LeetCode，請檢查網路連線或稍後重試。',
        502
      );
    }

    if (!response.ok) {
      try {
        await response.body?.cancel?.();
      } catch {}
      if (response.status === 429 || response.status === 403) {
        throw new ContentError('LeetCode 存取受到頻率限制，請稍候重試。', 429);
      }
      throw new ContentError(`LeetCode 回應錯誤 (${response.status})。`, 502);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ContentError('無法解析 LeetCode 回傳資料。', 502);
    }

    const daily = payload?.data?.activeDailyCodingChallengeQuestion;
    const question = daily?.question;
    if (!daily || !question) {
      throw new ContentError('找不到今日 LeetCode 每日一題資料。', 404);
    }

    const markdown = await htmlToMarkdown(question.content || '');

    return {
      date: daily.date || new Date().toISOString().slice(0, 10),
      link: daily.link
        ? `https://leetcode.com${daily.link}`
        : `https://leetcode.com/problems/${question.titleSlug}/`,
      question: {
        lcId: String(question.questionFrontendId || question.questionId || ''),
        title: question.title || '',
        titleSlug: question.titleSlug,
        difficulty: question.difficulty || 'Medium',
        tags: (question.topicTags || []).map(
          (/** @type {{ name: string }} */ tag) => tag.name
        ),
        markdown,
        codeSnippets: (question.codeSnippets || []).map(
          (
            /** @type {{ lang: string, langSlug: string, code: string }} */ snippet
          ) => ({
            lang: snippet.lang,
            langSlug: snippet.langSlug,
            code: snippet.code,
          })
        ),
        url: `https://leetcode.com/problems/${question.titleSlug}/`,
      },
    };
  }

  return {
    fetchQuestion,
    fetchDailyProblem,
  };
}
