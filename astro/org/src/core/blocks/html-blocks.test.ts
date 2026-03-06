import { describe, expect, it } from 'vitest';
import { processHtmlBlocks, restoreHtmlBlocks } from './html-blocks';
import { createBlockContext } from './types';

describe('processHtmlBlocks', () => {
  it('should convert class to className and store in context', () => {
    const content = '#+HTML: <div class="test">content</div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('HTMLMARKER0');
    expect(context.htmlBlocks[0].html).toBe(
      '<div className="test">content</div>'
    );
  });

  it('should convert class in multi-line HTML', () => {
    const content = '#+HTML: <div class="not-prose grid">content</div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(context.htmlBlocks[0].html).toBe(
      '<div className="not-prose grid">content</div>'
    );
  });

  it('should handle multiple class attributes', () => {
    const content = '#+HTML: <div class="a" class="b">content</div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(context.htmlBlocks[0].html).toBe(
      '<div className="a" className="b">content</div>'
    );
  });

  it('should convert complex Tailwind classes to className', () => {
    const content =
      '#+HTML: <div class="not-prose grid grid-cols-1 md:grid-cols-2 gap-6 my-6"> <div>';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(context.htmlBlocks[0].html).toBe(
      '<div className="not-prose grid grid-cols-1 md:grid-cols-2 gap-6 my-6"><div>'
    );
  });

  it('should handle HTML with indented content after', () => {
    const content = `#+HTML: <div>
    *A*`;

    const context = createBlockContext();
    const result = processHtmlBlocks(content, context);

    expect(result).toBe('HTMLMARKER0\n    *A*');
  });

  it('should handle multiple #+HTML: lines', () => {
    const content = `#+HTML: <div class="a">
    *A*

#+HTML: </div>
    *B*`;

    const context = createBlockContext();
    const result = processHtmlBlocks(content, context);

    expect(result).toBe(`HTMLMARKER0
    *A*

HTMLMARKER1
    *B*`);
    expect(context.htmlBlocks[0].html).toBe('<div className="a">');
    expect(context.htmlBlocks[1].html).toBe('</div>');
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

    expect(context.htmlBlocks[0].html).toBe('<br />');
  });

  it('should handle #+JSX: and store in context', () => {
    const content = '#+JSX: {/* more */}';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('JSXMARKER0');
    expect(context.jsxBlocks[0].jsx).toBe('{/* more */}');
  });

  it('should handle #+JSX: with complex JSX', () => {
    const content = '#+JSX: <Component prop="value" />';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(context.jsxBlocks[0].jsx).toBe('<Component prop="value" />');
  });

  it('should handle empty #+JSX: lines', () => {
    const content = '#+JSX:';
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe('');
  });

  it('should handle mixed #+HTML: and #+JSX:', () => {
    const content = `#+HTML: <div class="test">
#+JSX: {/* comment */}
#+HTML: </div>`;
    const context = createBlockContext();

    const result = processHtmlBlocks(content, context);

    expect(result).toBe(`HTMLMARKER0
JSXMARKER0
HTMLMARKER1`);
    expect(context.htmlBlocks[0].html).toBe('<div className="test">');
    expect(context.jsxBlocks[0].jsx).toBe('{/* comment */}');
    expect(context.htmlBlocks[1].html).toBe('</div>');
  });
});

describe('restoreHtmlBlocks', () => {
  it('should restore HTML blocks from context', () => {
    const markdown = 'HTMLMARKER0';
    const context = createBlockContext();
    context.htmlBlocks.push({
      html: '<div className="test">content</div>',
      index: 0,
    });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div className="test">content</div>\n');
  });

  it('should restore JSX blocks from context', () => {
    const markdown = 'JSXMARKER0';
    const context = createBlockContext();
    context.jsxBlocks.push({ jsx: '{/* more */}', index: 0 });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('{/* more */}');
  });

  it('should restore mixed HTML and JSX blocks', () => {
    const markdown = 'HTMLMARKER0\nJSXMARKER0\nHTMLMARKER1';
    const context = createBlockContext();
    context.htmlBlocks.push({ html: '<div className="test">', index: 0 });
    context.jsxBlocks.push({ jsx: '{/* comment */}', index: 0 });
    context.htmlBlocks.push({ html: '</div>', index: 1 });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('<div className="test">\n\n{/* comment */}\n</div>\n');
  });

  it('should handle missing block gracefully', () => {
    const markdown = 'HTMLMARKER99';
    const context = createBlockContext();

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('\n');
  });

  it('should convert <!--more--> to {/* more */}', () => {
    const markdown = 'HTMLMARKER0';
    const context = createBlockContext();
    context.htmlBlocks.push({ html: '<!--more-->', index: 0 });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('{/*more*/}\n');
  });

  it('should convert <!-- more --> with spaces to {/* more */}', () => {
    const markdown = 'HTMLMARKER0';
    const context = createBlockContext();
    context.htmlBlocks.push({ html: '<!-- more -->', index: 0 });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('{/* more */}\n');
  });

  it('should convert <!--MORE--> case insensitive to {/*MORE*/}', () => {
    const markdown = 'HTMLMARKER0';
    const context = createBlockContext();
    context.htmlBlocks.push({ html: '<!--MORE-->', index: 0 });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('{/*MORE*/}\n');
  });

  it('should convert any HTML comment to JSX comment', () => {
    const markdown = 'HTMLMARKER0';
    const context = createBlockContext();
    context.htmlBlocks.push({ html: '<!-- This is a comment -->', index: 0 });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('{/* This is a comment */}\n');
  });

  it('should convert multiple HTML comments in a block', () => {
    const markdown = 'HTMLMARKER0';
    const context = createBlockContext();
    context.htmlBlocks.push({
      html: '<!-- comment 1 -->text<!-- comment 2 -->',
      index: 0,
    });

    const result = restoreHtmlBlocks(markdown, context);

    expect(result).toBe('{/* comment 1 */}text{/* comment 2 */}\n');
  });
});
