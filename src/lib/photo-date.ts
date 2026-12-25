/**
 * The day a photo was taken (`YYYY-MM-DD`), from its EXIF DateTimeOriginal.
 * Works on JPEG and HEIC: both carry the same TIFF block after "Exif\0\0".
 */
export function photoTakenDay(bytes: ArrayBuffer): string | undefined {
  const data = new Uint8Array(bytes);
  // "Exif\0\0", then a TIFF header ("II*\0" or "MM\0*").
  for (let at = 0; at + 14 < data.length; at++) {
    if (
      data[at] !== 0x45 ||
      data[at + 1] !== 0x78 ||
      data[at + 2] !== 0x69 ||
      data[at + 3] !== 0x66 ||
      data[at + 4] !== 0 ||
      data[at + 5] !== 0
    )
      continue;
    const day = tiffTakenDay(new DataView(bytes, at + 6));
    if (day) return day;
  }
  return undefined;
}

function tiffTakenDay(view: DataView): string | undefined {
  try {
    const order = view.getUint16(0);
    if (order !== 0x4949 && order !== 0x4d4d) return undefined;
    const little = order === 0x4949;
    const u16 = (at: number) => view.getUint16(at, little);
    const u32 = (at: number) => view.getUint32(at, little);
    if (u16(2) !== 42) return undefined;
    /** The value offset of `tag` in the IFD at `ifd`. */
    const find = (ifd: number, tag: number) => {
      const count = u16(ifd);
      for (let i = 0; i < count; i++) {
        const entry = ifd + 2 + i * 12;
        if (u16(entry) === tag) return u32(entry + 8);
      }
      return undefined;
    };
    const exif = find(u32(4), 0x8769);
    const taken = exif === undefined ? undefined : find(exif, 0x9003);
    if (taken === undefined) return undefined;
    const text = String.fromCharCode(
      ...new Uint8Array(view.buffer, view.byteOffset + taken, 10)
    );
    const match = /^(\d{4}):(\d{2}):(\d{2})$/.exec(text);
    return match && match[1] !== '0000'
      ? `${match[1]}-${match[2]}-${match[3]}`
      : undefined;
  } catch {
    return undefined;
  }
}
