// Gallery: the starter's gallery and lightbox, built from the reader's own images.
//
// - imageSize() reads an image's display width and height from its bytes, so
//   every <img> gets width and height and the page doesn't jump while loading.
// - galleryMarkup() and LIGHTBOX build the same HTML as the starter's gallery.
// - galleryPage() and addNavLink() turn one of the reader's pages into a gallery
//   page and link it from the others.
//
// Pure: works on bytes and strings, no file access. add-gallery.ts does the
// copying and writing for the local server; the hosted server uses
// galleryMarkup() directly.

import { escapeHtml, relink } from './site-setup.js';

// ── Image sizes ───────────────────────────────────────────────────────────────

export const IMAGE_TYPES = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg'] as const;

export interface ImageSize { width: number; height: number }

/** Width and height as a browser displays the image (JPEG EXIF rotation included). */
export function imageSize(bytes: Uint8Array, name = 'image'): ImageSize {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = png(b) ?? gif(b) ?? jpeg(b) ?? webp(b) ?? avif(b) ?? svg(b);
  if (!size || !(size.width > 0 && size.height > 0)) {
    throw new Error(`Couldn't read the width and height of ${name}. Use a JPEG, PNG, GIF, WebP, AVIF or SVG file.`);
  }
  return { width: Math.round(size.width), height: Math.round(size.height) };
}

function png(b: Buffer): ImageSize | null {
  if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47 || b.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

function gif(b: Buffer): ImageSize | null {
  if (b.length < 10 || !/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return null;
  return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
}

function jpeg(b: Buffer): ImageSize | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  let orientation = 1;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const length = b.readUInt16BE(i + 2);
    if (marker === 0xe1 && b.toString('latin1', i + 4, i + 10) === 'Exif\0\0') {
      orientation = exifOrientation(b.subarray(i + 10, i + 2 + length)) ?? orientation;
    }
    // Start-of-frame markers carry the size (not DHT C4, JPG C8 or DAC CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = b.readUInt16BE(i + 5), width = b.readUInt16BE(i + 7);
      // Orientations 5–8 are rotated a quarter turn: the browser swaps width and height.
      return orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height };
    }
    i += 2 + length;
  }
  return null;
}

function exifOrientation(tiff: Buffer): number | null {
  if (tiff.length < 8) return null;
  const le = tiff.toString('latin1', 0, 2) === 'II';
  if (!le && tiff.toString('latin1', 0, 2) !== 'MM') return null;
  const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
  const u32 = (o: number) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return null;
  const count = u16(ifd);
  for (let e = 0; e < count; e++) {
    const o = ifd + 2 + e * 12;
    if (o + 12 > tiff.length) return null;
    if (u16(o) === 0x0112) return u16(o + 8);
  }
  return null;
}

function webp(b: Buffer): ImageSize | null {
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return null;
  const chunk = b.toString('latin1', 12, 16);
  if (chunk === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  return null;
}

function avif(b: Buffer): ImageSize | null {
  if (b.length < 16 || b.toString('latin1', 4, 8) !== 'ftyp' || !/avi[fs]/.test(b.toString('latin1', 8, 32))) return null;
  const at = b.indexOf('ispe', 0, 'latin1');
  if (at < 0 || at + 16 > b.length) return null;
  const size = { width: b.readUInt32BE(at + 8), height: b.readUInt32BE(at + 12) };
  // A quarter-turn rotation (irot angle 1 or 3) swaps what the browser shows.
  const irot = b.indexOf('irot', 0, 'latin1');
  return irot >= 0 && irot + 4 < b.length && (b[irot + 4] & 3) % 2 === 1 ? { width: size.height, height: size.width } : size;
}

function svg(b: Buffer): ImageSize | null {
  const text = b.toString('utf8', 0, Math.min(b.length, 8192));
  const tag = text.match(/<svg\b[^>]*>/i)?.[0];
  if (!tag) return null;
  const attr = (name: string) => tag.match(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i'))?.[1];
  const length = (v?: string) => (v && /^\s*[\d.]+\s*(px)?\s*$/.test(v) ? parseFloat(v) : null);
  const width = length(attr('width')), height = length(attr('height'));
  const box = attr('viewBox')?.trim().split(/[\s,]+/).map(Number);
  const boxSize = box && box.length === 4 && box[2] > 0 && box[3] > 0 ? { width: box[2], height: box[3] } : null;
  if (width && height) return { width, height };
  if (boxSize && width) return { width, height: (width * boxSize.height) / boxSize.width };
  if (boxSize && height) return { width: (height * boxSize.width) / boxSize.height, height };
  return boxSize;
}

// ── Alt text ──────────────────────────────────────────────────────────────────

export interface GalleryImage {
  /** URL of the image relative to the page, e.g. ../images/gallery/beach.jpg */
  src: string;
  width: number;
  height: number;
  /** What the image shows, for people who can't see it. Required unless decorative. */
  alt?: string;
  caption?: string;
  /** Purely decorative: alt="" and no description. Rare in a gallery. */
  decorative?: boolean;
}

/** Refuses missing or placeholder alt text; returns the alt to use. */
export function checkAlt(image: { alt?: string; decorative?: boolean }, name: string): string {
  if (image.decorative) return '';
  const alt = (image.alt ?? '').trim();
  const file = name.split('/').pop()!;
  if (!alt) {
    throw new Error(`${file} has no alt text. Describe what the image shows (ask the user to approve it), or mark it decorative if it adds nothing for someone who can't see it.`);
  }
  if (alt.toLowerCase() === file.toLowerCase() || alt.toLowerCase() === file.replace(/\.[^.]+$/, '').toLowerCase()
    || /^(image|img|photo|picture|pic|graphic|untitled|dsc|img_?\d+)[\s_-]*\d*$/i.test(alt)) {
    throw new Error(`"${alt}" for ${file} doesn't describe the image. Say what it shows, e.g. "Two hikers on a ridge at sunset".`);
  }
  if (alt.length > 250) throw new Error(`The alt text for ${file} is ${alt.length} characters. Keep it under 250 and put longer detail in the caption.`);
  return alt;
}

// ── Markup ────────────────────────────────────────────────────────────────────

export interface GalleryOptions { square?: boolean; indent?: string }

/** The gallery grid, as in the starter's gallery page. */
export function galleryMarkup(images: GalleryImage[], options: GalleryOptions = {}): string {
  if (images.length === 0) throw new Error('Give at least one image.');
  const i0 = options.indent ?? '';
  const items = images.map((image, n) => {
    const alt = checkAlt(image, image.src);
    const caption = image.caption?.trim();
    return [
      `${i0}    <li class="gallery__item" data-reveal data-reveal-delay="${(n % 3) * 80}">`,
      `${i0}      <figure class="gallery__figure">`,
      `${i0}        <a class="gallery__link" href="${escapeHtml(image.src)}" data-gallery-item>`,
      `${i0}          <img class="gallery__image" src="${escapeHtml(image.src)}" alt="${escapeHtml(alt)}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async">`,
      `${i0}        </a>`,
      ...(caption ? [`${i0}        <figcaption class="gallery__caption">${escapeHtml(caption)}</figcaption>`] : []),
      `${i0}      </figure>`,
      `${i0}    </li>`,
    ].join('\n');
  });
  return [
    `${i0}<div class="gallery${options.square ? ' gallery--square' : ''}" data-gallery>`,
    `${i0}  <ul class="gallery__grid" role="list">`,
    ...items,
    `${i0}  </ul>`,
    `${i0}</div>`,
  ].join('\n');
}

/** The lightbox dialog: once per page, after </main>. Matches the starter's. */
export const LIGHTBOX = `  <!-- Lightbox: opened by the gallery script; the close button comes first so it gets focus -->
  <dialog class="lightbox" aria-label="Image viewer" data-lightbox>
    <button type="button" class="lightbox__control lightbox__control--close" aria-label="Close image viewer" data-lightbox-close>
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
    </button>
    <button type="button" class="lightbox__control lightbox__control--prev" aria-label="Previous image" data-lightbox-prev>
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>
    <figure class="lightbox__figure">
      <img class="lightbox__image" alt="" data-lightbox-image>
      <figcaption class="lightbox__caption" aria-live="polite">
        <span data-lightbox-caption></span><span class="lightbox__counter" data-lightbox-counter></span>
      </figcaption>
    </figure>
    <button type="button" class="lightbox__control lightbox__control--next" aria-label="Next image" data-lightbox-next>
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M7.5 4.5L13 10l-5.5 5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    </button>
  </dialog>`;

// ── The gallery page ──────────────────────────────────────────────────────────

export interface GalleryPageOptions {
  /** Path of the new page in the site, e.g. pages/gallery.html */
  path: string;
  title: string;
  intro?: string;
  images: GalleryImage[];
  square?: boolean;
}

/**
 * Builds the gallery page from the reader's home page (index.html), so it has
 * their site name, nav, footer, fonts and head. Image src values must already
 * be relative to the new page.
 */
export function galleryPage(homeHtml: string, options: GalleryPageOptions): string {
  let html = relink(homeHtml, 'index.html', options.path, new Map());
  const main = /[ \t]*<main\b[^>]*\bid="main"[^>]*>[\s\S]*?<\/main>/;
  if (!main.test(html)) throw new Error('index.html has no <main id="main"> element to base the gallery page on.');
  const siteName = html.match(/class="site-nav__logo">([^<]*)</)?.[1];
  const title = escapeHtml(options.title);
  const pageTitle = siteName ? `${title} — ${siteName}` : title;

  html = html.replace(main, `  <main class="site-main" id="main">

    <div class="page-header">
      <div class="container">
        <h1 class="page-header__title">${title}</h1>${options.intro?.trim() ? `
        <p class="page-header__lead">${escapeHtml(options.intro.trim())}</p>` : ''}
      </div>
    </div>

    <div class="py-12">
      <div class="container">
${galleryMarkup(options.images, { square: options.square, indent: '        ' })}
      </div>
    </div>

  </main>`);
  if (!/<dialog class="lightbox"/.test(html)) html = html.replace('</main>', `</main>\n\n${LIGHTBOX}`);

  // Head: whatever the home page has, retitled for this page.
  const description = escapeHtml(options.intro?.trim() || `${options.title}${siteName ? ` — ${siteName}` : ''}.`);
  html = html.replace(/<title>[^<]*<\/title>/, `<title>${pageTitle}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${pageTitle}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:url" content="https?:\/\/[^/"]+\/)[^"]*(")/, `$1${options.path}$2`)
    .replace(/(<meta property="og:type" content=")[^"]*(")/, '$1website$2');
  return html;
}

/**
 * Adds a link to the page's main nav and footer links (if it has them and
 * doesn't already link there). Returns null when the page has no nav to add to.
 */
export function addNavLink(html: string, href: string, label: string): string | null {
  const nav = /(<ul class="site-nav__links"[^>]*>[\s\S]*?)(\n([ \t]*)<\/ul>)/;
  const m = html.match(nav);
  if (!m) return null;
  const linked = (block: string) => new RegExp(`href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(block);
  let out = html;
  if (!linked(m[1])) {
    const item = `${m[3]}  <li><a href="${href}" class="site-nav__link">${escapeHtml(label)}</a></li>`;
    out = out.replace(nav, `$1\n${item}$2`);
  }
  const footer = /(<nav class="site-footer__links"[^>]*>[\s\S]*?)(\n([ \t]*)<\/nav>)/;
  const f = out.match(footer);
  if (f && !linked(f[1])) {
    out = out.replace(footer, `$1\n${f[3]}  <a href="${href}" class="site-footer__link">${escapeHtml(label)}</a>$2`);
  }
  return out;
}
