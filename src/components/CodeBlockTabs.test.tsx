import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  CodeBlockTab,
  CodeBlockTabs,
  CodeBlockTabsList,
  CodeBlockTabsTrigger,
} from './CodeBlockTabs';

describe('CodeBlockTabs Component', () => {
  it('renders default tab attributes and markup correctly', () => {
    const html = renderToStaticMarkup(
      <CodeBlockTabs defaultValue="cpp">
        <CodeBlockTabsList>
          <CodeBlockTabsTrigger value="cpp">C++</CodeBlockTabsTrigger>
          <CodeBlockTabsTrigger value="python3">Python3</CodeBlockTabsTrigger>
        </CodeBlockTabsList>
        <CodeBlockTab value="cpp">
          <pre>vector&lt;int&gt; solution()</pre>
        </CodeBlockTab>
        <CodeBlockTab value="python3">
          <pre>def solution():</pre>
        </CodeBlockTab>
      </CodeBlockTabs>
    );

    // Container attributes
    expect(html).toContain('data-default-value="cpp"');
    expect(html).toContain('role="tablist"');

    // Trigger attributes for default tab
    expect(html).toContain('data-value="cpp"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain('data-state="active"');

    // Trigger attributes for non-default tab
    expect(html).toContain('data-value="python3"');
    expect(html).toContain('aria-selected="false"');
    expect(html).toContain('data-state="inactive"');

    // Tabpanel attributes
    expect(html).toContain('role="tabpanel"');
    // Active panel is not hidden
    expect(html).toContain(
      'data-value="cpp" data-orientation="horizontal" data-state="active"'
    );
    // Non-active panel is hidden
    expect(html).toContain(
      'data-value="python3" data-orientation="horizontal" data-state="inactive" hidden=""'
    );
  });
});
