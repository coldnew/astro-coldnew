/**
 * Home-screen icons from notes/icons/*.svg (1024px, full-bleed, as Apple's
 * app icon template). Run after editing a source: node scripts/notes-icons.mjs
 * - apple-touch-icon: opaque square; iOS applies its own corner mask.
 * - icon-192/512 and the tab .svg: rounded corners for browsers and splash.
 * - icon-maskable-512: the square itself; the artwork stays inside the 80%
 *   safe circle (checked below).
 */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const out = 'notes/public';
const BACKGROUND = '<rect width="1024" height="1024"';
const mask = (size) =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.225}"/></svg>`
  );
for (const [source, prefix] of [
  ['notes', ''],
  ['finance', 'finance-'],
  ['diary', 'diary-'],
  ['app', 'app-'],
]) {
  const svg = await readFile(`notes/icons/${source}.svg`, 'utf8');
  assert(
    svg.includes(BACKGROUND),
    `${source}.svg needs a full-bleed background`
  );
  const render = (size) =>
    sharp(Buffer.from(svg), { density: 288 }).resize(size, size);
  await render(180)
    .flatten()
    .png()
    .toFile(`${out}/${prefix}apple-touch-icon.png`);
  await render(512)
    .flatten()
    .png()
    .toFile(`${out}/${prefix}icon-maskable-512.png`);
  for (const size of [192, 512])
    await render(size)
      .composite([{ input: mask(size), blend: 'dest-in' }])
      .png()
      .toFile(`${out}/${prefix}icon-${size}.png`);
  await writeFile(
    `${out}/${prefix}icon.svg`,
    svg.replace(BACKGROUND, `${BACKGROUND} rx="230"`)
  );
  // Artwork (everything that is not background) within the maskable safe circle.
  const art = await sharp(
    Buffer.from(svg.replace(/<rect width="1024" height="1024"[^>]*\/>/, ''))
  )
    .resize(256, 256)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++)
      if (art.data[(y * 256 + x) * 4 + 3] > 16)
        assert(
          Math.hypot(x - 127.5, y - 127.5) <= 256 * 0.4,
          `${source}: artwork outside the safe zone`
        );
}
