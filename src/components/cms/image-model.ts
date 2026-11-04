import { printKnowledge } from '../../lib/knowledge-syntax';

export function imageProps(src = '', alt = '', title = '') {
  return {
    id: null,
    src,
    alt,
    title,
    srcSet: null,
    bgColor: null,
    fit: null,
    sizes: { width: 0, height: 0 },
  };
}

/** Only a standalone image or our literal image component is reversible. */
export function readImage(node: any, allowJsx: boolean) {
  if (
    node.type === 'paragraph' &&
    node.children.length === 1 &&
    node.children[0].type === 'image'
  ) {
    const image = node.children[0];
    return imageProps(image.url, image.alt || '', image.title || '');
  }
  if (
    !allowJsx ||
    node.type !== 'mdxJsxFlowElement' ||
    node.name !== 'NoteImage' ||
    node.children.length
  )
    return null;
  const values: Record<string, string> = {};
  for (const attribute of node.attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      !['src', 'alt', 'title', 'caption', 'width', 'align'].includes(
        attribute.name
      ) ||
      typeof attribute.value !== 'string'
    )
      return null;
    values[attribute.name] = attribute.value;
  }
  if (
    !values.src ||
    (values.align && !['left', 'center', 'right'].includes(values.align))
  )
    return null;
  const width = values.width === undefined ? undefined : Number(values.width);
  if (
    width !== undefined &&
    (!Number.isFinite(width) || width < 10 || width > 100)
  )
    return null;
  return {
    ...imageProps(values.src, values.alt, values.title),
    ...(values.caption ? { caption: values.caption } : {}),
    ...(width === undefined ? {} : { width }),
    ...(values.align ? { align: values.align } : {}),
  };
}

export function writeImage(props: Record<string, any>, format: 'md' | 'mdx') {
  const {
    src = '',
    alt = '',
    title = '',
    caption = '',
    width,
    align = 'center',
  } = props;
  const advanced = Boolean(
    caption || width !== undefined || align !== 'center'
  );
  if (!advanced)
    return printKnowledge([
      {
        type: 'paragraph',
        children: [{ type: 'image', url: src, alt, title: title || null }],
      },
    ]).trimEnd();
  if (format === 'md') throw new Error('Image layout requires MDX');
  if (
    width !== undefined &&
    (!Number.isFinite(width) || width < 10 || width > 100)
  )
    throw new Error('Invalid image width');
  if (!['left', 'center', 'right'].includes(align))
    throw new Error('Invalid image alignment');
  const quoteAttribute = (value: unknown) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/\r/g, '&#13;')
      .replace(/\n/g, '&#10;');
  const attributes = Object.entries({
    src,
    alt,
    ...(title ? { title } : {}),
    ...(caption ? { caption } : {}),
    ...(width === undefined ? {} : { width }),
    ...(align === 'center' ? {} : { align }),
  });
  return `<NoteImage ${attributes.map(([key, value]) => `${key}="${quoteAttribute(value)}"`).join(' ')} />`;
}
