import { expect, test } from 'vitest';
import {
  uploadedCarouselElement,
  uploadedImageElement,
  writeImage,
} from './image-model';
import { loadMdx, saveMdx } from './mdx-adapter';
import { noteImageUrl } from './page-context';

test('standalone images become native Image blocks and keep original spelling, title and surrounding source', () => {
  const source =
    'Before\r\n\r\n![a \\[label\\]](<folder/a b.png> "keep title")\r\n\r\n<Unknown x={data} />\r\n';
  const { value, session } = loadMdx(source);
  const image = Object.values(value).find((block) => block.type === 'Image');
  expect(image).toBeDefined();
  expect((image?.value[0] as any).props.src).toBe('folder/a b.png');
  expect(saveMdx(value, session)).toBe(source);
  (image?.value[0] as any).props.alt = 'Updated [description]';
  const changed = saveMdx(value, session);
  expect(changed).toContain('<Unknown x={data} />\r\n');
  const loaded = loadMdx(changed);
  const props = (
    Object.values(loaded.value).find((block) => block.type === 'Image')
      ?.value[0] as any
  ).props;
  expect(props.alt).toBe('Updated [description]');
  expect(props.title).toBe('keep title');
  expect(props.src).toBe('folder/a b.png');
});

test('caption, width and alignment survive MDX save/reload without persisting browser API URLs', () => {
  const { value, session } = loadMdx('![image](%E5%9C%96/a.png "title")\n');
  const props = (Object.values(value)[0].value[0] as any).props;
  expect(noteImageUrl(props.src, 'folder/page.mdx')).toContain(
    '/api/workspace/assets'
  );
  Object.assign(props, {
    width: 55,
    align: 'right',
    caption: 'A "quote" & <tag>\nNew line',
  });
  const result = saveMdx(value, session);
  expect(result).toContain('<NoteImage');
  expect(result).not.toContain('/api/');
  const again = loadMdx(result);
  expect(Object.values(again.value)[0].type).toBe('Image');
  const restored = (Object.values(again.value)[0].value[0] as any).props;
  expect(restored.src).toBe('%E5%9C%96/a.png');
  expect(restored.caption).toBe('A "quote" & <tag>\nNew line');
  expect(restored.width).toBe(55);
  expect(restored.align).toBe('right');
  expect(saveMdx(again.value, again.session)).toBe(result);
});

test('mixed images, reference images, shadowed components and dynamic image props remain lossless local source', () => {
  for (const source of [
    'Text ![image](a.png) after\n',
    '![ref][pic]\n\n[pic]: a.png\n',
    '<NoteImage src={dynamic} />\n',
    '<NoteImage src="a.png" unknown="keep" />\n',
    'import { NoteImage } from "custom";\n\n<NoteImage src="a.png" />\n',
  ]) {
    const { value, session } = loadMdx(source);
    expect(Object.values(value).some((block) => block.type === 'Image')).toBe(
      false
    );
    expect(saveMdx(value, session)).toBe(source);
  }
});

test('Markdown compatibility keeps images as Markdown and refuses unsupported layout instead of silently dropping it', () => {
  const { value, session } = loadMdx('![alt](a.png)\n', 'md');
  (Object.values(value)[0].value[0] as any).props.alt = 'changed';
  expect(saveMdx(value, session)).toBe('![changed](a.png)\n');
  (Object.values(value)[0].value[0] as any).props.width = 50;
  expect(() => saveMdx(value, session)).toThrow('requires MDX');
});

test('static image columns preserve wrappers and labels while editing only the selected image', () => {
  const source =
    '<div className="grid md:grid-cols-2 gap-6"><div>\n\n**First**\n\n![one](one.png "keep")\n\n</div><div>\n\n**Second**\n\n![two](two.png)\n\n</div></div>\n';
  const { value, session } = loadMdx(source);
  const block = Object.values(value)[0];
  expect(block.type).toBe('ImageGallery');
  expect(saveMdx(value, session)).toBe(source);
  const root = block.value[0] as any;
  root.children[1].children[0].props.src = 'changed.png';
  const result = saveMdx(value, session);
  expect(result).toBe(source.replace('two.png', 'changed.png'));
  root.children[1].children[0].props.caption = 'Second caption';
  expect(saveMdx(value, session)).toContain('caption="Second caption"');
  expect(saveMdx(value, session)).toContain('![one](one.png "keep")');
  for (const unsafe of [
    '<div className={dynamic}><div>![x](a.png)</div></div>',
    '<div className="grid"><div onClick={action}>![x](a.png)</div></div>',
  ]) {
    const parsed = loadMdx(unsafe);
    expect(Object.values(parsed.value)[0].type).toBe('KnowledgeSource');
    expect(saveMdx(parsed.value, parsed.session)).toBe(unsafe);
  }
});

test('a literal HTML line break occupies whitespace rather than a source card and preserves its spelling', () => {
  const source = 'Before\n\n<br />\n\nAfter\n';
  const { value, session } = loadMdx(source);
  expect(Object.values(value).map((block) => block.type)).toEqual([
    'Paragraph',
    'Paragraph',
    'Paragraph',
  ]);
  expect(saveMdx(value, session)).toBe(source);
});

test('an image carousel loads as one block, saves its images in order and edits one image', () => {
  const source =
    'Before\n\n<ImageCarousel>\n\n![one](one.png)\n\n![two](two.png "t")\n\n</ImageCarousel>\n\nAfter\n';
  const { value, session } = loadMdx(source);
  const carousel = Object.values(value).find(
    (block) => block.type === 'ImageCarousel'
  );
  expect(carousel).toBeDefined();
  const images = (carousel?.value[0] as any).children;
  expect(images.map((image: any) => image.props.src)).toEqual([
    'one.png',
    'two.png',
  ]);
  expect(saveMdx(value, session)).toBe(source);
  images[1].props.caption = 'Second';
  const saved = saveMdx(value, session);
  expect(saved).toContain('<ImageCarousel>\n\n![one](one.png)\n\n<NoteImage');
  expect(saved).toContain('caption="Second"');
  const again = loadMdx(saved);
  expect(
    Object.values(again.value).find((block) => block.type === 'ImageCarousel')
  ).toBeDefined();
});

test('carousel variants round-trip while legacy and unknown variants stay safe', () => {
  for (const variant of ['coverflow', 'thumbnails', 'side-by-side']) {
    const source = `<ImageCarousel variant="${variant}">\n\n![one](one.png)\n\n![two](two.png)\n\n</ImageCarousel>\n`;
    const loaded = loadMdx(source);
    const block = Object.values(loaded.value).find(
      (candidate) => candidate.type === 'ImageCarousel'
    );
    expect((block?.value[0] as any)?.props?.variant).toBe(variant);
    expect(saveMdx(loaded.value, loaded.session)).toBe(source);

    const images = (block?.value[0] as any).children;
    images[1].props.alt = 'second image';
    const saved = saveMdx(loaded.value, loaded.session);
    expect(saved).toContain(`<ImageCarousel variant="${variant}">`);
    expect(saved.indexOf('one.png')).toBeLessThan(saved.indexOf('two.png'));
    expect(saved).toContain('![second image](two.png)');
    expect(
      (
        Object.values(loadMdx(saved).value).find(
          (candidate) => candidate.type === 'ImageCarousel'
        )?.value[0] as any
      )?.props?.variant
    ).toBe(variant);
  }

  const legacy = loadMdx(
    '<ImageCarousel>\n\n![one](one.png)\n\n</ImageCarousel>\n'
  );
  const legacyBlock = Object.values(legacy.value).find(
    (candidate) => candidate.type === 'ImageCarousel'
  );
  expect((legacyBlock?.value[0] as any)?.props?.variant).toBe('basic');
  expect(saveMdx(legacy.value, legacy.session)).toBe(
    '<ImageCarousel>\n\n![one](one.png)\n\n</ImageCarousel>\n'
  );

  const unsupported =
    '<ImageCarousel variant="unknown">\n\n![one](one.png)\n\n</ImageCarousel>\n';
  const unknown = loadMdx(unsupported);
  expect(
    Object.values(unknown.value).some(
      (candidate) => candidate.type === 'ImageCarousel'
    )
  ).toBe(false);
  expect(saveMdx(unknown.value, unknown.session)).toBe(unsupported);
});

test('a carousel with anything but images stays editable source', () => {
  const { value } = loadMdx(
    '<ImageCarousel>\n\ntext\n\n![one](one.png)\n\n</ImageCarousel>\n'
  );
  expect(
    Object.values(value).some((block) => block.type === 'ImageCarousel')
  ).toBe(false);
});

test('side-by-side images render as a static row, not a carousel', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { createElement } = await import('react');
  const { ImageCarousel } = await import('../ImageCarousel');
  const html = renderToStaticMarkup(
    createElement(ImageCarousel, { variant: 'side-by-side' }, 'x')
  );
  expect(html).toContain('data-variant="side-by-side"');
  expect(html).not.toContain('data-carousel');
  expect(html).not.toContain('note-carousel-arrow');
});

test('a video slide is written as NoteImage in MDX, never as a markdown image', () => {
  expect(writeImage({ src: 'clip.mp4', alt: '海' }, 'mdx')).toBe(
    '<NoteImage src="clip.mp4" alt="海" />'
  );
  expect(writeImage({ src: 'a.png', alt: '' }, 'mdx')).toBe('![](a.png)');
});

test('uploadedImageElement makes a void image with alt text from the file name', () => {
  const element = uploadedImageElement(
    { url: '/a/my-trip_photo.jpg', fileName: 'my-trip_photo.jpg' },
    'x1'
  );
  expect(element).toMatchObject({
    id: 'x1',
    type: 'image',
    children: [{ text: '' }],
    props: {
      src: '/a/my-trip_photo.jpg',
      alt: 'my trip photo',
      nodeType: 'void',
    },
  });
});

test('several uploads become one carousel: two side by side, more as a carousel', () => {
  let n = 0;
  const id = () => `id${n++}`;
  const image = { url: '/a.png', fileName: 'a.png' };
  const two = uploadedCarouselElement([image, image], id);
  expect(two).toMatchObject({
    id: 'id0',
    type: 'image-carousel',
    props: { variant: 'side-by-side' },
  });
  expect(two.children.map((child) => child.id)).toEqual(['id1', 'id2']);
  expect(uploadedCarouselElement([image, image, image], id).props.variant).toBe(
    'basic'
  );
});
