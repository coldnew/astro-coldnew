import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const splashSpecs = [
  ['iphone-440-956-3', 1320, 2868],
  ['iphone-402-874-3', 1206, 2622],
  ['iphone-430-932-3', 1290, 2796],
  ['iphone-393-852-3', 1179, 2556],
  ['iphone-390-844-3', 1170, 2532],
  ['iphone-375-667-2', 750, 1334],
  ['ipad-834-1194-2', 1668, 2388],
  ['ipad-1024-1366-2', 2048, 2732],
];

const publicNames = [
  'notes-offline.html',
  'manifest.webmanifest',
  'finance.webmanifest',
  'icon.svg',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'finance-icon.svg',
  'finance-apple-touch-icon.png',
  'finance-icon-192.png',
  'finance-icon-512.png',
  'finance-icon-maskable-512.png',
  'diary.webmanifest',
  'diary-icon.svg',
  'diary-apple-touch-icon.png',
  'diary-icon-192.png',
  'diary-icon-512.png',
  'diary-icon-maskable-512.png',
  'app.webmanifest',
  'app-icon.svg',
  'app-apple-touch-icon.png',
  'app-icon-192.png',
  'app-icon-512.png',
  'app-icon-maskable-512.png',
];
const uiAsset = (file) =>
  /^assets\/[a-zA-Z0-9_.-]+\.(?:js|css|wasm|png|svg|woff2?|ttf|otf)$/.test(
    file
  );

export function notesShellManifest(bundle, publicFiles, workerSource) {
  if (Object.keys(publicFiles).some((file) => !publicNames.includes(file)))
    throw new Error('Unexpected notes shell public file');
  const assets = Object.keys(bundle).filter(uiAsset).sort();
  const entry = Object.values(bundle).find(
    (item) => item.type === 'chunk' && item.isEntry && item.name === 'app'
  );
  if (!entry) throw new Error('Notes PWA requires an app entry');
  const allowed = [
    ...assets.map((file) => `/${file}`),
    ...Object.keys(publicFiles).map((file) => `/${file}`),
  ].sort();
  const precache = allowed;
  const digest = createHash('sha256').update(workerSource);
  digest.update(JSON.stringify({ assets: allowed, precache }));
  for (const file of assets)
    digest.update(file).update(bundle[file].code ?? bundle[file].source);
  for (const [file, source] of Object.entries(publicFiles).sort())
    digest.update(file).update(source);
  return {
    version: digest.digest('hex').slice(0, 24),
    assets: allowed,
    // Keep the old editor's lazy chunks available until its tabs close, even
    // after a server build removes their hashed files.
    precache,
  };
}

/** @returns {import('vite').Plugin} */
export function notesPwaPlugin() {
  return {
    name: 'notes-pwa-shell',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_options, bundle) {
      const worker = await readFile(
        new URL('../notes/service-worker.js', import.meta.url),
        'utf8'
      );
      const files = Object.fromEntries(
        await Promise.all(
          publicNames.map(async (file) => [
            file,
            await readFile(new URL(`../notes/public/${file}`, import.meta.url)),
          ])
        )
      );
      const offline = Object.values(bundle).find(
        (item) =>
          item.type === 'chunk' && item.isEntry && item.name === 'offline'
      );
      if (!offline)
        throw new Error('Notes PWA requires an offline reader entry');
      files['notes-offline.html'] = Buffer.from(
        files['notes-offline.html']
          .toString()
          .replace(
            '<!-- OFFLINE_READER -->',
            `<script type="module" src="/${offline.fileName}"></script>`
          )
      );
      this.emitFile({
        type: 'asset',
        fileName: 'notes-offline.html',
        source: files['notes-offline.html'],
      });
      const manifest = notesShellManifest(bundle, files, worker);
      this.emitFile({
        type: 'asset',
        fileName: 'notes-sw.js',
        source: `self.NOTES_SHELL = ${JSON.stringify(manifest)};\n${worker}`,
      });
      this.emitFile({
        type: 'asset',
        fileName: 'notes-shell.json',
        source: JSON.stringify(manifest),
      });
      // Emit iOS apple-touch-startup-image screens outside the SW precache so
      // SpringBoard caches them natively without inflating the service worker.
      const iconBuffer = files['icon-192.png'];
      await Promise.all(
        splashSpecs.flatMap(([name, width, height]) =>
          [
            ['light', '#ffffff'],
            ['dark', '#191919'],
          ].map(async ([mode, background]) => {
            const source = await sharp({
              create: { width, height, channels: 4, background },
            })
              .composite([{ input: iconBuffer, gravity: 'center' }])
              .png({ compressionLevel: 9 })
              .toBuffer();
            this.emitFile({
              type: 'asset',
              fileName: `splash-${name}-${mode}.png`,
              source,
            });
          })
        )
      );
    },
  };
}
