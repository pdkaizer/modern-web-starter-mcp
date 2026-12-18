// Site icons: favicon.svg, favicon.ico and apple-touch-icon.png, made from the
// reader's own icon or logo, or from the site's initials in the brand colour.
//
// Takes and returns bytes; the only file it reads is the font in assets/fonts/.
// Rendering uses resvg (a native module), loaded only when icons are rendered,
// so starting the server never loads it.

import { createRequire } from 'node:module';
import { join } from 'node:path';
import { PACKAGE_ROOT } from './data.js';
import { contrast } from './brand.js';
import { escapeHtml } from './site-setup.js';

/** Image types resvg can draw inside an icon. */
export const ICON_SOURCE_TYPES = ['svg', 'png', 'jpg', 'jpeg', 'gif'] as const;

/** The starter's accent (--color-amber-500), for a monogram when there's no brand colour. */
export const DEFAULT_ICON_COLOR = '#d97706';

const MIME: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif' };

export interface IconSource {
  bytes: Uint8Array;
  /** File extension, lower case: one of ICON_SOURCE_TYPES */
  type: string;
}

export interface IconFiles {
  /** favicon.svg, or null when the source is a raster image (it then has no SVG version) */
  svg: string | null;
  ico: Buffer;
  appleTouch: Buffer;
}

/** "Northlight Studio" → "NS", "acme" → "A", "Café & Co" → "CC". At most two letters. */
export function initials(siteName: string): string {
  const words = siteName.normalize('NFKD').replace(/[̀-ͯ]/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  const letters = words.slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  return letters || '•';
}

const SYSTEM_FONTS = "system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

// The PNGs are drawn with a font shipped in the package (assets/fonts/), so
// they look the same everywhere, including on servers with no fonts at all.
const RASTER_FONT_FILE = join(PACKAGE_ROOT, 'assets', 'fonts', 'Inter-Bold-initials.ttf');
const RASTER_FONTS = `Inter, ${SYSTEM_FONTS}`;

/**
 * A monogram icon: the initials on a rounded square in the colour.
 * Text in an SVG favicon can't load web fonts, so it uses a system font stack;
 * the letters are white or near-black, whichever contrasts more.
 */
export function monogramSvg(siteName: string, color: string, { rounded = true, font = SYSTEM_FONTS } = {}): string {
  const letters = initials(siteName);
  const ink = contrast('#ffffff', color) >= contrast('#0d0d0d', color) ? '#ffffff' : '#0d0d0d';
  const size = letters.length > 1 ? 15 : 20;
  // Baseline so capitals sit in the middle (cap height is about 0.7em)
  const y = (16 + size * 0.35).toFixed(1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32"${rounded ? ' rx="7"' : ''} fill="${color}"/>
  <text x="16" y="${y}" fill="${ink}" font-family="${font}" font-size="${size}" font-weight="700" text-anchor="middle">${escapeHtml(letters)}</text>
</svg>
`;
}

/** The three icon files from the reader's image. It is centred in a square if it isn't one. */
export function iconsFromImage(source: IconSource): IconFiles {
  const type = source.type.toLowerCase();
  if (!(ICON_SOURCE_TYPES as readonly string[]).includes(type)) {
    throw new Error(`An icon can be made from ${ICON_SOURCE_TYPES.join(', ')} files, not .${type}.`);
  }
  const href = `data:${MIME[type]};base64,${Buffer.from(source.bytes).toString('base64')}`;
  const framed = (background?: string) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">${
    background ? `<rect width="100" height="100" fill="${background}"/>` : ''
  }<image href="${href}" xlink:href="${href}" width="100" height="100" preserveAspectRatio="xMidYMid meet"/></svg>`;
  return {
    svg: type === 'svg' ? Buffer.from(source.bytes).toString('utf8') : null,
    ico: ico(framed()),
    // iOS shows transparent parts of a touch icon as black, so give it a white background.
    appleTouch: render(framed('#ffffff'), 180),
  };
}

/** The three icon files for a monogram of the site's initials. */
export function iconsFromMonogram(siteName: string, color: string): IconFiles {
  // favicon.svg is drawn by the browser, so it uses the system fonts; the PNGs use the shipped one.
  const svg = monogramSvg(siteName, color);
  // iOS rounds touch icons itself, so that one has square corners.
  return {
    svg,
    ico: ico(monogramSvg(siteName, color, { font: RASTER_FONTS })),
    appleTouch: render(monogramSvg(siteName, color, { rounded: false, font: RASTER_FONTS }), 180),
  };
}

// ── Rendering ─────────────────────────────────────────────────────────────────

type ResvgClass = new (svg: string, options?: object) => { render(): { asPng(): Buffer } };
let resvg: ResvgClass | undefined;

function render(svg: string, size: number): Buffer {
  resvg ??= (createRequire(import.meta.url)('@resvg/resvg-js') as { Resvg: ResvgClass }).Resvg;
  return new resvg(svg, {
    fitTo: { mode: 'width', value: size },
    // MWS_NO_SYSTEM_FONTS=1 draws as a server with no fonts would (for tests).
    font: { fontFiles: [RASTER_FONT_FILE], loadSystemFonts: process.env.MWS_NO_SYSTEM_FONTS !== '1', defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
  }).render().asPng();
}

/** A .ico holding 16, 32 and 48px PNGs: a header, one entry per image, then the PNGs. */
function ico(svg: string): Buffer {
  const images = [16, 32, 48].map((size) => ({ size, data: render(svg, size) }));
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(0, 0); // reserved
  head.writeUInt16LE(1, 2); // type: icon
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    head.writeUInt8(size, entry); // width
    head.writeUInt8(size, entry + 1); // height
    head.writeUInt16LE(1, entry + 4); // colour planes
    head.writeUInt16LE(32, entry + 6); // bits per pixel
    head.writeUInt32LE(data.length, entry + 8);
    head.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((i) => i.data)]);
}
