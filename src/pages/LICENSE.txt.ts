import { readFile } from 'node:fs/promises';

/**
 * The site's license terms, built from the repository LICENSE so there is
 * one source. At the deploy repository's root, GitHub also detects it.
 */
export async function GET() {
  const license = await readFile(
    new URL('../../LICENSE', import.meta.url),
    'utf8'
  );
  const notice = `coldnew's blog — https://coldnew.github.io/

Article text and images: CC BY-NC-SA 4.0
(https://creativecommons.org/licenses/by-nc-sa/4.0/), except where noted,
and subject to the NO CLAUDE EXCLUSION in Section 2 below: no license or
right of any kind is granted to any Excluded Party defined there.

Code snippets in articles, and the site's own code: MITNC-1.0, in full below.

----------------------------------------------------------------------

`;
  return new Response(notice + license, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
