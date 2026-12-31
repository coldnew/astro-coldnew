import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const publicNames = [
  'notes-offline.html',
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
  'diary-icon.svg',
  'diary-apple-touch-icon.png',
  'diary-icon-192.png',
  'diary-icon-512.png',
  'diary-icon-maskable-512.png',
  'companion-icon.svg',
  'companion-apple-touch-icon.png',
  'companion-icon-192.png',
  'companion-icon-512.png',
  'companion-icon-maskable-512.png',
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
        source: worker,
      });
      this.emitFile({
        type: 'asset',
        fileName: 'notes-shell.json',
        source: JSON.stringify(manifest),
      });
    },
  };
}
