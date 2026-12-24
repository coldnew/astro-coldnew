import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { slug } from 'github-slugger';
import matter from 'gray-matter';
import { createContentStore } from '../content/content-store.mjs';
import {
  chooseTitlePath,
  pathRedirects,
  stringifyNote,
} from '../content/note-paths.mjs';
import { noteReferences } from '../content/note-references.mjs';
import { atomicJson } from '../publish/publication-store.mjs';

const hash = (value) => createHash('sha256').update(value).digest('hex');
const normalizeTitle = (value) =>
  value
    .toLowerCase()
    .normalize('NFC')
    .replace(/[\p{P}\p{Z}\s]/gu, '');
const route = (value) =>
  decodeURIComponent(value)
    .replace(/^https?:\/\/coldnew\.github\.io/i, '')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\/index(?:\.html)?$/, '')
    .replace(/\.html$/, '');

/** Import an already-converted MDX corpus. Never replaces existing notes or publishes. */
export async function importLegacyMdx({
  converted,
  assetsRoot,
  inventory,
  notesRoot,
  reportFile,
  apply = false,
}) {
  converted = await realpath(converted);
  assetsRoot = await realpath(assetsRoot);
  const records = JSON.parse(await readFile(inventory, 'utf8'));
  if (!Array.isArray(records) || !records.length)
    throw new Error('Missing source inventory');
  const store = createContentStore(notesRoot);
  let prior = { articles: [] };
  try {
    prior = JSON.parse(await readFile(reportFile, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const existing = await store.list();
  const occupied = new Map(
    existing.map((note) => [
      note.path.normalize('NFC').toLocaleLowerCase('en-US'),
      note.id,
    ])
  );
  for (const [old, entry] of Object.entries(
    (await pathRedirects(notesRoot)).redirects
  ))
    occupied.set(old.normalize('NFC').toLocaleLowerCase('en-US'), entry.id);
  const plans = [];
  const ids = new Set();
  for (const record of records) {
    if (
      !/^[0-9a-f]{1,8}$/.test(record.abbrlink) ||
      typeof record.title !== 'string' ||
      !record.title.trim() ||
      !/^[a-f0-9]{64}$/.test(record.sha256) ||
      ids.has(record.abbrlink) ||
      path.basename(record.file) !== record.file
    )
      throw new Error(`Invalid or duplicate source identity: ${record.file}`);
    ids.add(record.abbrlink);
    const input = await readFile(
      path.join(converted, record.file.replace(/\.org$/, '.mdx')),
      'utf8'
    );
    const parsed = matter(input);
    const found = existing.find(
      (note) =>
        note.id === `hexo-${record.abbrlink}` ||
        String(note.frontmatter.abbrlink) === record.abbrlink ||
        normalizeTitle(note.title) === normalizeTitle(record.title)
    );
    plans.push({
      record,
      input,
      parsed,
      existing: found,
      id: found?.id ?? `hexo-${record.abbrlink}`,
    });
  }
  const links = new Map();
  for (const plan of plans)
    for (const url of [
      `/${plan.record.abbrlink}/`,
      ...(plan.record.aliases || []),
    ]) {
      const key = route(url);
      if (links.has(key) && links.get(key) !== plan.id)
        throw new Error(`Ambiguous old URL: ${url}`);
      links.set(key, plan.id);
    }
  const assets = new Map();
  const output = [];
  for (const plan of plans) {
    if (plan.existing) {
      if (
        plan.id.startsWith('hexo-') &&
        plan.existing.frontmatter.legacySource?.sha256 !== plan.record.sha256
      )
        throw new Error(
          `Legacy source changed; review instead of replacing ${plan.existing.path}`
        );
      const previous = prior.articles.find(
        (entry) =>
          entry.pageId === plan.id && entry.sourceSha256 === plan.record.sha256
      );
      if (previous) {
        output.push(previous);
        continue;
      }
      output.push({
        source: plan.record.file,
        sourceSha256: plan.record.sha256,
        abbrlink: plan.record.abbrlink,
        pageId: plan.id,
        path: plan.existing.path,
        status: plan.id.startsWith('hexo-')
          ? 'already-imported'
          : 'existing-preserved',
        audit: plan.record.audit,
      });
      continue;
    }
    const rewrites = new Map();
    const references = noteReferences(plan.parsed.content).references;
    const captured = [];
    for (const reference of references) {
      const clean = reference.replace(/^file:/, '');
      if (clean.startsWith('*')) {
        rewrites.set(reference, `#${slug(clean.replace(/^\*+/, ''))}`);
        continue;
      }
      if (
        /^https?:\/\/coldnew\.github\.io\//i.test(clean) ||
        clean.startsWith('/')
      ) {
        if (
          !clean.includes('#') &&
          !clean.includes('?') &&
          links.has(route(clean))
        ) {
          rewrites.set(reference, `page:${links.get(route(clean))}`);
          continue;
        }
      }
      if (/^(?:[a-z]+:|\/\/|#)/i.test(clean)) continue;
      const match = /^([^?#]*)(.*)$/.exec(clean);
      const decoded = decodeURIComponent(match[1]);
      if (
        !decoded ||
        decoded.startsWith('/') ||
        decoded.includes('..') ||
        decoded.includes('\\')
      )
        throw new Error(`Unsafe legacy attachment: ${reference}`);
      const stem = plan.record.file.replace(/\.org$/, '');
      let file;
      // Some old links omitted their own post directory or used its outdated title.
      for (const candidate of [
        path.join(assetsRoot, decoded),
        path.join(assetsRoot, stem, decoded),
        path.join(assetsRoot, stem, path.basename(decoded)),
      ]) {
        try {
          if ((await stat(candidate)).isFile()) {
            file = await realpath(candidate);
            break;
          }
        } catch (error) {
          if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
        }
      }
      if (!file?.startsWith(`${assetsRoot}${path.sep}`))
        throw new Error(
          `Missing legacy attachment in ${plan.record.file}: ${reference}`
        );
      const bytes = await readFile(file);
      const digest = hash(bytes);
      const extension = path.extname(file).toLowerCase() || '.bin';
      const target = `blog/legacy-assets/${digest}${extension}`;
      assets.set(target, { file, digest, bytes: bytes.length });
      captured.push({
        source: path.relative(assetsRoot, file),
        path: target,
        sha256: digest,
        bytes: bytes.length,
      });
      rewrites.set(reference, `legacy-assets/${digest}${extension}${match[2]}`);
    }
    const markdown = noteReferences(
      plan.parsed.content,
      'mdx',
      (value) => rewrites.get(value) ?? value
    ).markdown;
    const frontmatter = {
      ...plan.parsed.data,
      id: plan.id,
      workspaceId: 'blog',
      published: false,
      title: plan.record.title,
      abbrlink: plan.record.abbrlink,
      ...(plan.record.updatedIso ? { updated: plan.record.updatedIso } : {}),
      category: plan.parsed.data.category ?? plan.parsed.data.categories,
      alias: [
        ...new Set([
          `/${plan.record.abbrlink}/`,
          ...(plan.record.aliases || []),
        ]),
      ],
      legacySource: {
        repository: 'coldnew/coldnew.github.io',
        file: `source/_posts/${plan.record.file}`,
        sha256: plan.record.sha256,
        url: `https://coldnew.github.io/${plan.record.abbrlink}/`,
      },
    };
    if (frontmatter.description === 'Generated from Org-mode')
      delete frontmatter.description;
    if (frontmatter.category === undefined) delete frontmatter.category;
    delete frontmatter.categories;
    plan.markdown = markdown;
    plan.frontmatter = frontmatter;
    plan.target = chooseTitlePath(
      'blog',
      frontmatter.title,
      '.mdx',
      occupied,
      plan.id
    );
    occupied.set(
      plan.target.normalize('NFC').toLocaleLowerCase('en-US'),
      plan.id
    );
    output.push({
      source: plan.record.file,
      sourceSha256: plan.record.sha256,
      convertedSha256: hash(plan.input),
      abbrlink: plan.record.abbrlink,
      pageId: plan.id,
      status: 'new',
      audit: plan.record.audit,
      assets: captured,
    });
  }
  if (apply) {
    // Assets precede notes; interrupted runs can safely reuse matching content-addressed files.
    for (const [target, asset] of assets) {
      const file = path.join(notesRoot, target);
      await mkdir(path.dirname(file), { recursive: true });
      try {
        const bytes = await readFile(asset.file);
        if (hash(bytes) !== asset.digest)
          throw new Error(`Source attachment changed: ${asset.file}`);
        await writeFile(file, bytes, { flag: 'wx' });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        if (hash(await readFile(file)) !== asset.digest)
          throw new Error(`Attachment conflict: ${target}`);
      }
    }
    for (const plan of plans.filter((plan) => !plan.existing)) {
      const file = path.join(notesRoot, plan.target);
      await mkdir(path.dirname(file), { recursive: true });
      // A migration owns IDs before writing cross-document links. Normal editing
      // intentionally generates fresh IDs, so import uses exclusive file creation.
      await writeFile(file, stringifyNote(plan.markdown, plan.frontmatter), {
        flag: 'wx',
      });
      const saved = await store.read(plan.target);
      const entry = output.find((entry) => entry.pageId === plan.id);
      entry.path = saved.path;
      entry.status = 'imported';
    }
    await atomicJson(reportFile, {
      version: 1,
      source: 'coldnew/coldnew.github.io/source/_posts',
      articles: output,
    });
  }
  return {
    sourceArticles: plans.length,
    newArticles: plans.filter((plan) => !plan.existing).length,
    preserved: plans.filter((plan) => plan.existing).length,
    assets: assets.size,
    assetBytes: [...assets.values()].reduce((sum, item) => sum + item.bytes, 0),
    apply,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const options = {};
  for (let index = 2; index < process.argv.length; index++) {
    const key = process.argv[index];
    if (key === '--apply') options.apply = true;
    else if (
      [
        '--converted',
        '--assets-root',
        '--inventory',
        '--notes-root',
        '--report-file',
      ].includes(key)
    )
      options[
        key.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
      ] = process.argv[++index];
    else throw new Error(`Unknown option: ${key}`);
  }
  console.log(await importLegacyMdx(options));
}
