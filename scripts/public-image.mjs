import sharp from 'sharp';

const SITE = 'https://coldnew.github.io';
const xml = (value) =>
  value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&apos;',
      })[char]
  );

/** Derive a smaller public image without changing the immutable source. */
export async function publicImage(bytes, extension, articleUrl) {
  if (!['.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif'].includes(extension))
    return { bytes, extension };
  let metadata;
  try {
    metadata = await sharp(bytes).metadata();
  } catch {
    // Existing snapshots may contain opaque files with an image extension.
    return { bytes, extension };
  }
  if ((metadata.pages ?? 1) > 1 && extension !== '.gif')
    return { bytes, extension };
  const source = new URL(articleUrl, SITE).href;
  const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">coldnew's blog</rdf:li></rdf:Alt></dc:rights><dc:source>${xml(source)}</dc:source></rdf:Description></rdf:RDF></x:xmpmeta>`;
  if (extension === '.gif') {
    const output = await sharp(bytes, { animated: true })
      .resize({
        width: 1280,
        height: 1280,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82, effort: 4 })
      .withXmp(xmp)
      .toBuffer();
    return output.length < bytes.length
      ? { bytes: output, extension: '.webp' }
      : { bytes, extension };
  }
  const image = sharp(bytes).resize({
    width: 2560,
    height: 2560,
    fit: 'inside',
    withoutEnlargement: true,
  });
  // shortcut: XMP is removable metadata, use a pixel watermark only if durable attribution is required.
  const output = await (extension === '.png'
    ? image.webp({ lossless: true })
    : extension === '.jpg' || extension === '.jpeg'
      ? image.webp({ quality: 82 })
      : extension === '.webp'
        ? image.webp({ lossless: true })
        : image.avif({ lossless: true })
  )
    .withXmp(xmp)
    .toBuffer();
  return {
    bytes: output,
    extension: extension === '.avif' ? '.avif' : '.webp',
  };
}
