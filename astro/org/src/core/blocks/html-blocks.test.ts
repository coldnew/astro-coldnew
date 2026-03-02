import { describe, expect, it } from 'vitest';
import { processHtmlBlocks, restoreHtmlBlocks } from './html-blocks';
import { createBlockContext } from './types';

describe('processHtmlBlocks', () => {
  it('should convert class to className', () => {
    const content = '#+HTML: <div class="test">content</div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('<div className="test">content</div>');
  });

  it('should convert class in multi-line HTML', () => {
    const content = '#+HTML: <div class="not-prose grid">content</div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('<div className="not-prose grid">content</div>');
  });

  it('should handle multiple class attributes', () => {
    const content = '#+HTML: <div class="a" class="b">content</div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('<div className="a" className="b">content</div>');
  });

  it('should handle HTML with indented content after', () => {
    const content = `#+HTML: <div>
    *A*`;

    const result = processHtmlBlocks(content, createBlockContext());

    expect(result).toBe('<div>\n    *A*');
  });

  it('should handle multiple #+HTML: lines', () => {
    const content = `#+HTML: <div class="a">
    *A*

#+HTML: </div>
    *B*`;

    const result = processHtmlBlocks(content, createBlockContext());

    expect(result).toBe(`<div className="a">
    *A*

</div>
    *B*`);
  });

  it('should handle empty #+HTML: lines', () => {
    const content = '#+HTML:';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('');
  });

  it('should handle #+HTML: with only whitespace', () => {
    const content = '#+HTML:   ';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('');
  });

  it('should convert <br> to <br />', () => {
    const content = '#+HTML: <br>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('<br />');
  });
});

describe('restoreHtmlBlocks', () => {
  it('should add newline after closing tag followed by bold text', () => {
    const markdown = '<div>\n**A**</div>';
    const context = createBlockContext();

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div>\n**A**</div>');
  });

  it('should add newline after closing tag followed by heading', () => {
    const markdown = '<div>\n### Heading</div>';
    const context = createBlockContext();

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div>\n### Heading</div>');
  });

  it('should add newline after closing tag followed by code', () => {
    const markdown = '<div>\n`code`</div>';
    const context = createBlockContext();

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div>\n`code`</div>');
  });

  it('should not add newline when not followed by special content', () => {
    const markdown = '<div>text</div>';
    const context = createBlockContext();

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div>text</div>');
  });

  it('should handle nested closing tags', () => {
    const markdown = '<div>\n <div>\n**A**\n</div>\n</div>';
    const context = createBlockContext();

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div>\n <div>\n**A**\n</div>\n</div>');
  });
});
