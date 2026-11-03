import { describe, expect, it } from 'vitest';
import { extractHeadingsFromMarkdown, parseEntryContent } from './integration';

describe('extractHeadingsFromMarkdown', () => {
  it('should extract headings from markdown', () => {
    const markdown = `# Heading 1

Some content.

## Heading 2

More content.

### Heading 3`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([
      { depth: 1, slug: 'heading-1', text: 'Heading 1' },
      { depth: 2, slug: 'heading-2', text: 'Heading 2' },
      { depth: 3, slug: 'heading-3', text: 'Heading 3' },
    ]);
  });

  it('should return empty array for markdown without headings', () => {
    const markdown = `Some content without headings.

Just paragraphs here.`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([]);
  });

  it('should return empty array for empty markdown', () => {
    const result = extractHeadingsFromMarkdown('');

    expect(result).toEqual([]);
  });

  it('should skip # inside code blocks', () => {
    const markdown = `# Real Heading

\`\`\`sh
# -*- mode: sh -*-
# This is a comment
export LC_CTYPE="zh_TW.UTF-8"
\`\`\`

## Another Heading

\`\`\`javascript
// # This is also not a heading
const x = 1;
\`\`\`

### Third Heading`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([
      { depth: 1, slug: 'real-heading', text: 'Real Heading' },
      { depth: 2, slug: 'another-heading', text: 'Another Heading' },
      { depth: 3, slug: 'third-heading', text: 'Third Heading' },
    ]);
  });

  it('should handle multiple code blocks', () => {
    const markdown = `# Title

\`\`\`python
# Python comment
\`\`\`

## Section

\`\`\`ruby
# Ruby comment
\`\`\`

### Subsection`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toHaveLength(3);
    expect(result[0].text).toBe('Title');
    expect(result[1].text).toBe('Section');
    expect(result[2].text).toBe('Subsection');
  });

  it('should handle Chinese text in headings', () => {
    const markdown = `# 問題描述

## 解決手段

### 延伸閱讀`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([
      { depth: 1, slug: '問題描述', text: '問題描述' },
      { depth: 2, slug: '解決手段', text: '解決手段' },
      { depth: 3, slug: '延伸閱讀', text: '延伸閱讀' },
    ]);
  });

  it('should generate proper slugs', () => {
    const markdown = `# Hello World!

## What's New?

### Test & Demo`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result[0].slug).toBe('hello-world');
    expect(result[1].slug).toBe('whats-new');
    expect(result[2].slug).toBe('test-demo');
  });

  it('should use link text for linked headings', () => {
    const markdown = `# Resources

## [Transformer Explainer](https://poloclub.github.io/transformer-explainer/)

## [Rate Limiting 演算法視覺化](https://smudge.ai/blog/ratelimit-algorithms)`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([
      { depth: 1, slug: 'resources', text: 'Resources' },
      {
        depth: 2,
        slug: 'transformer-explainer',
        text: 'Transformer Explainer',
      },
      {
        depth: 2,
        slug: 'rate-limiting-演算法視覺化',
        text: 'Rate Limiting 演算法視覺化',
      },
    ]);
  });

  it('should make duplicate heading slugs unique', () => {
    const markdown = `# Section

## Example

## Example`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result.map((heading) => heading.slug)).toEqual([
      'section',
      'example',
      'example-1',
    ]);
  });

  it('should handle heading depth up to 6', () => {
    const markdown = `# H1
## H2
### H3
#### H4
##### H5
###### H6`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toHaveLength(6);
    expect(result.map((h) => h.depth)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('should handle code block with language specifier', () => {
    const markdown = `# Title

\`\`\`javascript
# not a heading
\`\`\`

## Section`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toHaveLength(2);
  });

  it('should handle unclosed code blocks gracefully', () => {
    const markdown = `# Title

\`\`\`javascript
# not a heading
## also not a heading

Still in code block`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([{ depth: 1, slug: 'title', text: 'Title' }]);
  });

  it('should handle mixed content correctly', () => {
    const markdown = `# Introduction

Welcome to the guide.

## Features

- Feature 1
- Feature 2

\`\`\`sh
# Configuration
export VAR="value"
\`\`\`

## Installation

Steps here.

### Step 1

Do this.

### Step 2

Do that.`;

    const result = extractHeadingsFromMarkdown(markdown);

    expect(result).toEqual([
      { depth: 1, slug: 'introduction', text: 'Introduction' },
      { depth: 2, slug: 'features', text: 'Features' },
      { depth: 2, slug: 'installation', text: 'Installation' },
      { depth: 3, slug: 'step-1', text: 'Step 1' },
      { depth: 3, slug: 'step-2', text: 'Step 2' },
    ]);
  });
});

describe('workspace frontmatter', () => {
  it('preserves YAML numbers, booleans, lists and unknown objects', () => {
    const result = parseEntryContent(`---
title: Note
order: 0
published: false
tags:
  - mdx
  - notes
alias:
  - /old-path
custom:
  nested: true
---
# Body
`);
    expect(result.frontmatter).toMatchObject({
      order: 0,
      published: false,
      tags: ['mdx', 'notes'],
      alias: ['/old-path'],
      custom: { nested: true },
    });
    expect(result.body).toContain('# Body');
  });
});
