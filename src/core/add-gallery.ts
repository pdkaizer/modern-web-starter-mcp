// add_gallery: builds a gallery page in an existing project from the reader's
// own images (see gallery.ts for the markup).
// LOCAL ONLY: it reads the reader's images and writes to their project, so the
// hosted server never registers it (see createServer's fileAccess option).

import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, isAbsolute, join } from 'node:path';
import { addNavLink, checkAlt, galleryPage, IMAGE_TYPES, imageSize, type GalleryImage } from './gallery.js';
import { slugify } from './site-setup.js';

export interface AddGalleryImage {
  /** Absolute path of the image on this computer */
  source: string;
  alt?: string;
  caption?: string;
  decorative?: boolean;
}

export interface AddGalleryOptions {
  images: AddGalleryImage[];
  title?: string;
  navLabel?: string;
  intro?: string;
  square?: boolean;
}

export interface AddGalleryResult {
  page: string;
  images: { source: string; file: string; width: number; height: number; bytes: number }[];
  linkedFrom: string[];
  notLinkedFrom: string[];
}

const MAX_IMAGES = 100;
const LARGE_IMAGE = 1_000_000; // bytes; worth resizing for the web

export function addGallery(projectDir: string, options: AddGalleryOptions): AddGalleryResult {
  // ── Check everything before writing anything ──
  if (!isAbsolute(projectDir)) throw new Error(`"${projectDir}" is not an absolute path. Give the full path of the project folder.`);
  for (const f of ['index.html', 'js/main.js', 'css/components.css']) {
    if (!existsSync(join(projectDir, f))) throw new Error(`${projectDir} doesn't look like a Modern Web Starter project: it has no ${f}.`);
  }
  if (!readFileSync(join(projectDir, 'js/main.js'), 'utf8').includes('data-lightbox')
    || !readFileSync(join(projectDir, 'css/components.css'), 'utf8').includes('.gallery__grid')) {
    throw new Error("This project's starter files don't include the gallery component (css/components.css and js/main.js). Copy them from a newer Modern Web Starter project first.");
  }

  const title = options.title?.trim() || 'Gallery';
  const slug = slugify(title);
  if (!slug || slug === 'index' || slug === 'examples') throw new Error(`"${title}" can't be used as the gallery page's name. Try "Gallery" or "Photos".`);
  const page = `pages/${slug}.html`;
  if (existsSync(join(projectDir, page))) throw new Error(`${page} already exists. Choose another title so nothing is overwritten.`);

  if (options.images.length === 0) throw new Error('Give at least one image.');
  if (options.images.length > MAX_IMAGES) throw new Error(`Give at most ${MAX_IMAGES} images per gallery page.`);

  const galleryDir = join(projectDir, 'images', 'gallery');
  const taken = new Set(existsSync(galleryDir) ? readdirSync(galleryDir).map((f) => f.toLowerCase()) : []);
  const planned = options.images.map((image) => {
    if (!isAbsolute(image.source)) throw new Error(`"${image.source}" is not an absolute path.`);
    if (!existsSync(image.source) || !statSync(image.source).isFile()) throw new Error(`${image.source} doesn't exist.`);
    const ext = extname(image.source).slice(1).toLowerCase();
    if (!(IMAGE_TYPES as readonly string[]).includes(ext)) {
      throw new Error(`${basename(image.source)} isn't a web image. Use ${IMAGE_TYPES.join(', ')}.`);
    }
    const alt = checkAlt(image, image.source);
    const bytes = readFileSync(image.source);
    const size = imageSize(bytes, basename(image.source));
    // A web-safe, unique file name: "Beach Day 1.JPG" → beach-day-1.jpg
    const stem = slugify(basename(image.source, extname(image.source))) || 'image';
    let file = `${stem}.${ext}`;
    for (let n = 2; taken.has(file); n++) file = `${stem}-${n}.${ext}`;
    taken.add(file);
    return { image, alt, size, file, bytes: bytes.length };
  });

  const home = readFileSync(join(projectDir, 'index.html'), 'utf8');
  const label = options.navLabel?.trim() || title;
  const images: GalleryImage[] = planned.map((p) => ({
    src: `../images/gallery/${p.file}`, width: p.size.width, height: p.size.height,
    alt: p.alt, decorative: p.image.decorative, caption: p.image.caption,
  }));
  let galleryHtml = galleryPage(home, { path: page, title, intro: options.intro, images, square: options.square });
  galleryHtml = addNavLink(galleryHtml, `${slug}.html`, label) ?? galleryHtml;

  // The reader's own pages: index.html and pages/*.html (not pages/examples/).
  const ownPages = ['index.html', ...readdirSync(join(projectDir, 'pages'), { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith('.html')).map((e) => `pages/${e.name}`)];
  const updates = new Map<string, string>();
  const notLinkedFrom: string[] = [];
  for (const p of ownPages) {
    const html = readFileSync(join(projectDir, p), 'utf8');
    const updated = addNavLink(html, p === 'index.html' ? page : `${slug}.html`, label);
    if (updated === null) notLinkedFrom.push(p);
    else if (updated !== html) updates.set(p, updated);
  }

  // ── Write ──
  mkdirSync(galleryDir, { recursive: true });
  for (const p of planned) copyFileSync(p.image.source, join(galleryDir, p.file), constants.COPYFILE_EXCL);
  writeFileSync(join(projectDir, page), galleryHtml, { flag: 'wx' });
  for (const [p, html] of updates) writeFileSync(join(projectDir, p), html);

  return {
    page,
    images: planned.map((p) => ({ source: p.image.source, file: `images/gallery/${p.file}`, ...p.size, bytes: p.bytes })),
    linkedFrom: [page, ...updates.keys()],
    notLinkedFrom,
  };
}

export const isLargeImage = (bytes: number) => bytes > LARGE_IMAGE;
