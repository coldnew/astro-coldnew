import type { MDXComponents } from 'mdx/types';
import type { HTMLAttributes } from 'react';
import mdxComponents from '../mdx-components';

type HeadingProps = HTMLAttributes<HTMLHeadingElement>;

/** Put legacy Markdown H1 sections below the article's page title. */
export function articleMdxComponents(shiftHeadings: boolean): MDXComponents {
  if (!shiftHeadings) return mdxComponents;
  return {
    ...mdxComponents,
    h1: (props: HeadingProps) => <h2 {...props} />,
    h2: (props: HeadingProps) => <h3 {...props} />,
    h3: (props: HeadingProps) => <h4 {...props} />,
    h4: (props: HeadingProps) => <h5 {...props} />,
    h5: (props: HeadingProps) => <h6 {...props} />,
  };
}
