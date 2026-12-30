import {
  type ImageCarouselVariant,
  imageCarouselVariant,
} from '../../lib/image-carousel';
import { isVideoSrc } from '../../lib/image-files';
import { printKnowledge } from '../../lib/knowledge-syntax';
import { getImageAlt } from './post-values';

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

/** The editor's image element for an uploaded file, alt text from its name. */
export function uploadedImageElement(
  image: { url: string; fileName: string },
  id: string
) {
  return {
    id,
    type: 'image',
    children: [{ text: '' }],
    props: {
      ...imageProps(image.url, getImageAlt(image.fileName)),
      nodeType: 'void',
    },
  };
}

/**
 * The carousel element for several uploads at once: two side by side, more
 * as a carousel, so they don't become a long column.
 */
export function uploadedCarouselElement(
  images: { url: string; fileName: string }[],
  id: () => string
) {
  return {
    id: id(),
    type: 'image-carousel',
    props: { variant: images.length === 2 ? 'side-by-side' : 'basic' },
    children: images.map((image) => uploadedImageElement(image, id())),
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
      ![
        'src',
        'alt',
        'title',
        'caption',
        'credit',
        'creditUrl',
        'width',
        'align',
      ].includes(attribute.name)
    )
      return null;
    const expression = attribute.value?.value;
    if (
      typeof attribute.value !== 'string' &&
      !(
        typeof expression === 'string' &&
        (/^(['"])[^\\]*\1$/.test(expression) ||
          (attribute.name === 'width' && /^\d+(?:\.\d+)?$/.test(expression)))
      )
    )
      return null;
    const raw =
      typeof attribute.value === 'string' ? attribute.value : expression;
    if (raw === null) return null;
    values[attribute.name] = String(raw)
      .trim()
      .replace(/^['"]|['"]$/g, '');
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
    ...(values.credit ? { credit: values.credit } : {}),
    ...(values.creditUrl ? { creditUrl: values.creditUrl } : {}),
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
    credit = '',
    creditUrl = '',
    width,
    align = 'center',
  } = props;
  const advanced = Boolean(
    caption ||
      credit ||
      creditUrl ||
      width !== undefined ||
      align !== 'center' ||
      // Markdown image syntax would render a video as a broken <img>.
      (format === 'mdx' && isVideoSrc(src))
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
    ...(credit ? { credit } : {}),
    ...(creditUrl ? { creditUrl } : {}),
    ...(width === undefined ? {} : { width }),
    ...(align === 'center' ? {} : { align }),
  });
  return `<NoteImage ${attributes.map(([key, value]) => `${key}="${quoteAttribute(value)}"`).join(' ')} />`;
}

/** Conservatively support the existing static two-column image layout. */
export function readImageGallery(node: any, raw: string, allowJsx: boolean) {
  if (
    !allowJsx ||
    node.type !== 'mdxJsxFlowElement' ||
    !['div', 'ImageGrid'].includes(node.name) ||
    node.children.length < 1
  )
    return null;
  const component = node.name === 'ImageGrid';
  let columns = 2;
  let className = '';
  for (const attribute of node.attributes) {
    if (attribute.type !== 'mdxJsxAttribute') return null;
    if (component) {
      if (attribute.name !== 'columns') return null;
      const value =
        typeof attribute.value === 'string'
          ? attribute.value
          : attribute.value?.type === 'mdxJsxAttributeValueExpression'
            ? attribute.value.value.trim()
            : '';
      if (!/^[1-4]$/.test(value)) return null;
      columns = Number(value);
    } else {
      if (attribute.name !== 'className' || typeof attribute.value !== 'string')
        return null;
      className = attribute.value;
    }
  }
  if (!component && !className.split(/\s+/).includes('grid')) return null;
  const slots: {
    start: number;
    end: number;
    cellStart: number;
    cellEnd: number;
    props: Record<string, any>;
  }[] = [];
  const cells: { label: string; images: Record<string, any>[] }[] = [];
  const plain = (node: any): string | null => {
    if (node.type === 'text' || node.type === 'inlineCode') return node.value;
    if (['strong', 'emphasis', 'delete'].includes(node.type)) {
      const children = node.children.map(plain);
      return children.includes(null) ? null : children.join('');
    }
    return null;
  };
  const offset = node.position?.start.offset ?? 0;
  for (const cell of node.children) {
    if (
      cell.type !== 'mdxJsxFlowElement' ||
      cell.name !== (component ? 'ImageGridItem' : 'div') ||
      cell.attributes.some(
        (attribute: any) =>
          !component ||
          attribute.type !== 'mdxJsxAttribute' ||
          attribute.name !== 'title' ||
          typeof attribute.value !== 'string'
      )
    )
      return null;
    const labels: string[] = component
        ? cell.attributes.map((attribute: any) => attribute.value)
        : [],
      images: Record<string, any>[] = [];
    for (const child of cell.children) {
      const props = readImage(child, true);
      if (props) {
        const index = slots.length;
        slots.push({
          start: child.position.start.offset - offset,
          end: child.position.end.offset - offset,
          props,
          cellStart: cell.position.start.offset - offset,
          cellEnd: cell.position.end.offset - offset,
        });
        images.push({ ...props, gallerySlot: index });
      } else if (child.type === 'paragraph' && !images.length) {
        const text = child.children.map(plain);
        if (text.includes(null)) return null;
        labels.push(text.join(''));
      } else return null;
    }
    if (!images.length) return null;
    cells.push({ label: labels.join('\n'), images });
  }
  return {
    source: raw,
    columns: component
      ? columns
      : /(?:^|\s)(?:md:)?grid-cols-2(?:\s|$)/.test(className)
        ? 2
        : 1,
    slots,
    cells,
  };
}

export function writeImageGallery(root: any, format: 'md' | 'mdx') {
  const { source, slots } = root.props;
  const images = root.children.flatMap((cell: any) => cell.children);
  const indexes = images.map((image: any) => image.props.gallerySlot);
  if (
    indexes.some(
      (slot: number, index: number) =>
        !Number.isInteger(slot) ||
        !slots[slot] ||
        (index > 0 && slot <= indexes[index - 1])
    )
  )
    throw new Error('Preserve image group order; edit layout in source mode');
  if (!images.length) return '';
  const semantic = (props: Record<string, any>) =>
    JSON.stringify(
      [
        'src',
        'alt',
        'title',
        'caption',
        'credit',
        'creditUrl',
        'width',
        'align',
      ].map((field) => props[field] ?? '')
    );
  const remaining = new Set(indexes);
  const patches: { start: number; end: number; text: string }[] = [];
  const removedCells = new Set<number>();
  for (let index = 0; index < slots.length; index++) {
    const slot = slots[index];
    if (!remaining.has(index)) {
      const keepCell = slots.some(
        (other: any, i: number) =>
          other.cellStart === slot.cellStart && remaining.has(i)
      );
      if (keepCell)
        patches.push({ start: slot.start, end: slot.end, text: '' });
      else if (!removedCells.has(slot.cellStart)) {
        removedCells.add(slot.cellStart);
        patches.push({ start: slot.cellStart, end: slot.cellEnd, text: '' });
      }
    } else {
      const props = images.find(
        (image: any) => image.props.gallerySlot === index
      ).props;
      if (semantic(props) !== semantic(slot.props))
        patches.push({
          start: slot.start,
          end: slot.end,
          text: writeImage(props, format),
        });
    }
  }
  let output = source;
  for (const patch of patches.sort((a, b) => b.start - a.start))
    output =
      output.slice(0, patch.start) + patch.text + output.slice(patch.end);
  return output;
}

/** `<ImageCarousel>` holding nothing but images; anything else stays source. */
export function readImageCarousel(node: any, allowJsx: boolean) {
  if (
    !allowJsx ||
    node.type !== 'mdxJsxFlowElement' ||
    node.name !== 'ImageCarousel' ||
    !Array.isArray(node.attributes) ||
    !node.children.length
  )
    return null;
  let variant: ImageCarouselVariant = 'basic';
  let sawVariant = false;
  for (const attribute of node.attributes) {
    if (
      attribute.type !== 'mdxJsxAttribute' ||
      attribute.name !== 'variant' ||
      typeof attribute.value !== 'string' ||
      sawVariant
    )
      return null;
    const parsed = imageCarouselVariant(attribute.value);
    if (!parsed) return null;
    variant = parsed;
    sawVariant = true;
  }
  const images = node.children.map((child: any) => readImage(child, true));
  return images.includes(null)
    ? null
    : { images: images as Record<string, any>[], variant };
}

export function writeImageCarousel(
  images: Record<string, any>[],
  format: 'md' | 'mdx',
  variant: ImageCarouselVariant = 'basic'
) {
  if (format === 'md') throw new Error('Image carousel requires MDX');
  if (!images.length) return '';
  const attribute = variant === 'basic' ? '' : ` variant="${variant}"`;
  return [
    `<ImageCarousel${attribute}>`,
    ...images.map((image) => writeImage(image, format)),
    '</ImageCarousel>',
  ].join('\n\n');
}
