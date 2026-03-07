import { describe, expect, it } from 'vitest';
import { processExampleBlocks, restoreExampleBlocks } from './example-blocks';
import { createBlockContext } from './types';

describe('processExampleBlocks', () => {
  it('should capture example block content', () => {
    const content = `#+BEGIN_EXAMPLE
git clone https://github.com/bootlin/training-materials/
#+END_EXAMPLE`;
    const context = createBlockContext();

    const result = processExampleBlocks(content, context);

    expect(result).toBe('EXAMPLEBLOCKMARKER0');
    expect(context.exampleBlocks[0].content).toBe(
      'git clone https://github.com/bootlin/training-materials/\n'
    );
  });

  it('should handle indented content', () => {
    const content = `#+BEGIN_EXAMPLE
  git clone https://github.com/bootlin/training-materials/
#+END_EXAMPLE`;
    const context = createBlockContext();

    const result = processExampleBlocks(content, context);

    expect(result).toBe('EXAMPLEBLOCKMARKER0');
    expect(context.exampleBlocks[0].content).toBe(
      '  git clone https://github.com/bootlin/training-materials/\n'
    );
  });

  it('should handle multiple example blocks', () => {
    const content = `#+BEGIN_EXAMPLE
first
#+END_EXAMPLE

#+BEGIN_EXAMPLE
second
#+END_EXAMPLE`;
    const context = createBlockContext();

    const result = processExampleBlocks(content, context);

    expect(result).toBe('EXAMPLEBLOCKMARKER0\n\nEXAMPLEBLOCKMARKER1');
    expect(context.exampleBlocks.length).toBe(2);
  });

  it('should handle case-insensitive markers', () => {
    const content = `#+begin_example
content
#+end_example`;
    const context = createBlockContext();

    const result = processExampleBlocks(content, context);

    expect(result).toBe('EXAMPLEBLOCKMARKER0');
  });
});

describe('restoreExampleBlocks', () => {
  it('should restore example block as fenced code', () => {
    const markdown = 'EXAMPLEBLOCKMARKER0';
    const context = createBlockContext();
    context.exampleBlocks.push({
      content: 'git clone https://github.com/bootlin/training-materials/\n',
    });

    const result = restoreExampleBlocks(markdown, context);

    expect(result).toBe(
      '\n```\ngit clone https://github.com/bootlin/training-materials/\n```\n'
    );
  });

  it('should strip common leading whitespace', () => {
    const markdown = 'EXAMPLEBLOCKMARKER0';
    const context = createBlockContext();
    context.exampleBlocks.push({
      content: '  line 1\n  line 2\n',
    });

    const result = restoreExampleBlocks(markdown, context);

    expect(result).toBe('\n```\nline 1\nline 2\n```\n');
  });

  it('should strip common indentation from command examples', () => {
    const markdown = 'EXAMPLEBLOCKMARKER0';
    const context = createBlockContext();
    context.exampleBlocks.push({
      content: '  coldnew@gentoo ~/training-materials $ make\n',
    });

    const result = restoreExampleBlocks(markdown, context);

    expect(result).toBe(
      '\n```\ncoldnew@gentoo ~/training-materials $ make\n```\n'
    );
  });

  it('should preserve special characters as-is', () => {
    const markdown = 'EXAMPLEBLOCKMARKER0';
    const context = createBlockContext();
    context.exampleBlocks.push({
      content: 'echo @user: ~/project\n',
    });

    const result = restoreExampleBlocks(markdown, context);

    expect(result).toBe('\n```\necho @user: ~/project\n```\n');
  });

  it('should handle missing block gracefully', () => {
    const markdown = 'EXAMPLEBLOCKMARKER99';
    const context = createBlockContext();

    const result = restoreExampleBlocks(markdown, context);

    expect(result).toBe('');
  });
});
