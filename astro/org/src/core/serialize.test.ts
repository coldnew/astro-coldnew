import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convertOrgToMdx } from './serialize';

describe('serialize (Org → MDX)', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'org-include-test-'));
  });

  afterEach(() => {
    // Clean up temp directory
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
  it('should convert basic Org content to MDX', async () => {
    const orgContent = `* Hello World

This is a test paragraph.

- List item 1
- List item 2

#+begin_src javascript
console.log('hello');
#+end_src

Some *bold* and /italic/ text.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`# Hello World

This is a test paragraph.

* List item 1
* List item 2

\`\`\`javascript
console.log('hello');
\`\`\`

Some **bold** and *italic* text.`);
  });

  it('should extract TITLE keyword', async () => {
    const orgContent = `#+TITLE: Test Document

Some content.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test Document\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe('Some content.');
  });

  it('should include multiple keywords in frontmatter', async () => {
    const orgContent = `#+TITLE: Test Document
#+AUTHOR: Test Author
#+DESCRIPTION: Test Description

Some content.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test Document\nauthor: Test Author\ndescription: Test Description\n---\n\n'
    );
    expect(result.markdown).toBe('Some content.');
  });

  it('should convert Org headings to Markdown', async () => {
    const orgContent = `* Level 1
** Level 2
*** Level 3

Content under headings.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`# Level 1

## Level 2

### Level 3

Content under headings.`);
  });

  it('should convert Org lists to Markdown', async () => {
    const orgContent = `- Item 1
- Item 2
  - Nested item
- Item 3`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`* Item 1
* Item 2
  * Nested item
* Item 3`);
  });

  it('should preserve code blocks', async () => {
    const orgContent = `#+begin_src javascript
function test() {
  console.log('hello');
}
#+end_src`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`\`\`\`javascript
function test() {
  console.log('hello');
}
\`\`\``);
  });

  it('should convert Org tables to Markdown', async () => {
    const orgContent = `| Name | Age |
|------|-----|
| Alice | 25 |
| Bob | 30 |`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`| Name  | Age |
| ----- | --- |
| Alice | 25  |
| Bob   | 30  |`);
  });

  it('should convert links', async () => {
    const orgContent = `[[https://example.com][Example Link]]`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe('[Example Link](https://example.com)');
  });

  it('should handle TODO keywords', async () => {
    const orgContent = `* TODO Task 1
* DONE Task 2
* Task 3`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`# TODO Task 1

# DONE Task 2

# Task 3`);
  });

  it('should convert Org math expressions to LaTeX', async () => {
    const orgContent = `Some math: $E = mc^2$ and display $$int_0^1 x dx$$`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(
      'Some math: $E = mc^2$ and display $int\\_0^1 x dx$'
    );
  });

  it('should convert Org callout blocks to Fumadocs Callouts', async () => {
    const orgContent = `#+begin_note
This is a note.
#+end_note

#+begin_warning
This is a warning.
#+end_warning`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`<Callout type="note">
This is a note.
</Callout>

<Callout type="warning">
This is a warning.
</Callout>`);
  });

  it('should handle empty content', async () => {
    const orgContent = '';

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe('');
  });

  it('should handle malformed Org syntax gracefully', async () => {
    const orgContent = `* Unclosed heading

Some text without proper structure.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toBe(
      '---\ntitle: Test\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`# Unclosed heading

Some text without proper structure.`);
  });

  it('should process #INCLUDE directives for Org files', async () => {
    // Create an included file
    const includedContent = `* Included Heading

This is included content.`;
    const includedPath = path.join(tempDir, 'included.org');
    fs.writeFileSync(includedPath, includedContent);

    // Create main file with include
    const mainContent = `* Main Document

#+INCLUDE: "included.org"

End of main document.`;

    const result = await convertOrgToMdx(mainContent, 'main', {
      basePath: tempDir,
    });

    expect(result.frontmatter).toBe(
      '---\ntitle: Main\ndescription: Generated from Org-mode\n---\n\n'
    );
    expect(result.markdown).toBe(`# Main Document

# Included Heading

This is included content.

End of main document.`);
  });

  it('should handle missing include files gracefully', async () => {
    const mainContent = `* Main Document

#+INCLUDE: "missing.org"

End of main document.`;

    const result = await convertOrgToMdx(mainContent, 'main', {
      basePath: tempDir,
    });

    expect(result.markdown).toContain(
      '<!-- Include file not found: missing.org -->'
    );
  });

  it('should prevent circular includes', async () => {
    // Create file A that includes file B
    const fileAContent = `* File A

#+INCLUDE: "fileB.org"

End A.`;
    const fileAPath = path.join(tempDir, 'fileA.org');
    fs.writeFileSync(fileAPath, fileAContent);

    // Create file B that includes file A
    const fileBContent = `* File B

#+INCLUDE: "fileA.org"

End B.`;
    const fileBPath = path.join(tempDir, 'fileB.org');
    fs.writeFileSync(fileBPath, fileBContent);

    const result = await convertOrgToMdx(fileAContent, 'fileA', {
      basePath: tempDir,
    });

    expect(result.markdown).toContain(
      '<!-- Circular include skipped: fileB.org -->'
    );
  });

  it('should extract single ALIAS keyword in frontmatter', async () => {
    const orgContent = `#+TITLE: Test Document
#+ALIAS: blog/2024/old-post

Some content.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toContain('alias:');
    expect(result.frontmatter).toContain('blog/2024/old-post');
  });

  it('should extract multiple ALIAS keywords as array in frontmatter', async () => {
    const orgContent = `#+TITLE: Test Document
#+ALIAS: blog/2024/old-post
#+ALIAS: blog/old-post

Some content.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toContain('alias:');
    expect(result.frontmatter).toContain('blog/2024/old-post');
    expect(result.frontmatter).toContain('blog/old-post');
  });

  it('should include alias in frontmatter with tags', async () => {
    const orgContent = `#+TITLE: Test Document
#+ALIAS: blog/2023/old-post
#+ALIAS: blog/2024/new-post
#+TAGS: emacs linux

Some content.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.frontmatter).toContain('alias:');
    expect(result.frontmatter).toContain('blog/2023/old-post');
    expect(result.frontmatter).toContain('blog/2024/new-post');
    expect(result.frontmatter).toContain('tags:');
    expect(result.frontmatter).toContain('emacs');
  });

  it('should expand link abbreviations', async () => {
    const orgContent = `#+LINK: kiro https://kiro.dev/
#+LINK: kiro-cli https://kiro.dev/cli/
#+TITLE: Test Link Abbreviations

I use [[kiro][kiro]] and [[kiro-cli][kiro-cli]] for development.

You can also check [[kiro:docs][the docs]].

Links without descriptions: [[kiro]] and [[kiro-cli]].`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.markdown).toContain('[kiro](https://kiro.dev/)');
    expect(result.markdown).toContain('[kiro-cli](https://kiro.dev/cli/)');
    expect(result.markdown).toContain('[the docs](https://kiro.dev/docs)');
    // Links without descriptions should use the abbreviation key as text
    expect(result.markdown).toMatch(
      /Links without descriptions: \[kiro\]\(https:\/\/kiro\.dev\/\) and \[kiro-cli\]\(https:\/\/kiro\.dev\/cli\/\)/
    );
  });

  it('should convert fixed-width lines (:) to code blocks', async () => {
    const orgContent = `#+TITLE: Fixed-width Test

Some text before.

: coldnew@gentoo ~ $ unzip androidthings_rpi3_devpreview_3.zip

More text after.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.markdown).toContain('```');
    expect(result.markdown).not.toContain('```text');
    expect(result.markdown).toContain(
      'coldnew@gentoo ~ $ unzip androidthings_rpi3_devpreview_3.zip'
    );
    expect(result.markdown).toContain('Some text before.');
    expect(result.markdown).toContain('More text after.');
  });

  it('should not generate frontmatter when no keywords specified', async () => {
    const orgContent = `Just some content without any keywords.

Another paragraph.`;

    const result = await convertOrgToMdx(orgContent, 'test');

    expect(result.markdown).not.toContain('---');
    expect(result.markdown).toContain(
      'Just some content without any keywords.'
    );
    expect(result.markdown).toContain('Another paragraph.');
  });
});
