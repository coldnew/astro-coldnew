/**
 * Receipt photos are kept small: a receipt only needs to stay legible, not
 * keep a 12-megapixel original. Long side ≤ 1600 px, JPEG quality 0.7
 * (usually 150–350 KB).
 */
export const RECEIPT_MAX_SIDE = 1600;
export const RECEIPT_QUALITY = 0.7;

/** The longest side after shrinking: never enlarges. */
export const fitSide = (
  width: number,
  height: number,
  max = RECEIPT_MAX_SIDE
) => Math.min(1, max / Math.max(width, height));

/** A JPEG copy of an image, shrunk to the receipt size, and its data URL. */
export async function shrinkPhoto(file: File) {
  const bitmap = await createImageBitmap(file);
  const scale = fitSide(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (context) {
    // JPEG has no transparency: a screenshot's clear parts become white.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) =>
    canvas.toBlob(done, 'image/jpeg', RECEIPT_QUALITY)
  );
  if (!blob) throw new Error('無法讀取這張照片');
  const name = `${file.name.replace(/\.[^.]*$/, '') || '收據'}.jpg`;
  const url = await new Promise<string>((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
  return { file: new File([blob], name, { type: 'image/jpeg' }), url };
}

/**
 * What to upload as a receipt: a shrunk JPEG for photos, unless that is not
 * smaller; PDFs, GIFs and images the browser cannot read go as they are.
 */
export async function receiptFile(file: File) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const { file: small } = await shrinkPhoto(file);
    return small.size < file.size ? small : file;
  } catch {
    return file;
  }
}
