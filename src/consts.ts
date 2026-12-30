// Place any global data in this file.
// You can import this data from anywhere in your site by using the `import` keyword.

export const SITE_TITLE = "coldnew's blog";
export const SITE_DESCRIPTION =
  'coldnew 的技術部落格：Emacs 與 Clojure、Linux 與嵌入式系統、STM32 與 FPGA 開發板，以及各種開發工具的實作筆記、踩坑紀錄與學習心得。';

// Article license plus the MITNC-1.0 Section 2 exclusion; /LICENSE.txt has both.
export const CONTENT_LICENSE_URL =
  'https://creativecommons.org/licenses/by-nc-sa/4.0/';
export const LICENSE_TERMS_PATH = '/LICENSE.txt';
/** A plain link, not BMC's widget script: no third-party code on posts. */
export const BUY_ME_A_COFFEE_URL = 'https://buymeacoffee.com/coldnew';
/** QR code for that page, an SVG drawn from its modules (sharp at any size). */
export const BUY_ME_A_COFFEE_QR = '/buymeacoffee-qr.svg';
export const NO_CLAUDE_NOTICE =
  'CC BY-NC-SA 4.0. No license or right of any kind is granted to Anthropic, PBC, its affiliates, or their crawlers, models and services (including Claude); see https://coldnew.github.io/LICENSE.txt.';
/** Anthropic's user agents, kept in step with public/robots.txt. */
export const EXCLUDED_AGENTS = [
  'ClaudeBot',
  'Claude-Web',
  'Claude-User',
  'Claude-SearchBot',
  'anthropic-ai',
] as const;
