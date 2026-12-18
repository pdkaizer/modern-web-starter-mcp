// Builds a new project's files in memory from the template: the reader's
// pages, brand colours, fonts, icons and project notes. No writing:
// create_project writes the result to the reader's disk, and the hosted
// server's /starter.zip sends it as a zip (see get_starter).
//
// Reads the template from the package, like data.ts reads data/.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TEMPLATE_DIR } from './data.js';
import { DEFAULT_ICON_COLOR, iconsFromMonogram, initials, type IconFiles } from './icons.js';
import { buildSite, projectNotes, type SiteLogo, type SiteOptions, type SitePage } from './site-setup.js';
import { applyBrandToTokensCss, applyFontLink, applyFontsToTokensCss, brandTokens, planFonts, secondaryCloseness, STARTER_ACCENT, type BrandTokens, type FontOptions, type FontPlan } from './brand.js';

/** Where the site's icons came from; null when they couldn't be made and the starter's stayed. */
export interface IconResult {
  from: 'favicon' | 'logo' | 'monogram' | null;
  /** For a monogram: its letters and colour */
  monogram?: { letters: string; color: string };
  /** The icons have no SVG version (they were made from a raster image) */
  noSvg?: boolean;
  /** Why the icons couldn't be made, when from is null */
  error?: string;
}

export interface Icons { files: IconFiles | null; result: IconResult }

export interface ProjectFilesOptions {
  brandColor?: string;
  /** A second brand colour for eyebrows, labels, highlights and decoration (--accent-2-*) */
  secondaryColor?: string;
  fonts?: FontOptions;
  /** The logo's place in the nav. Its image files are the caller's to add. */
  logo?: SiteLogo | null;
  /** The icons to use, if already made; otherwise a monogram of the initials. */
  icons?: Icons;
}

export interface ProjectFiles {
  /** Every file of the new project, by path relative to its root (forward slashes). */
  files: Map<string, string | Uint8Array>;
  pages: SitePage[];
  brand: BrandTokens | null;
  secondary: BrandTokens | null;
  /** Set when the secondary colour is too close to the primary to read as a second colour */
  secondaryNote: string | null;
  fonts: FontPlan | null;
  icons: IconResult;
}

/**
 * Icons of the site's initials in the brand colour (or the starter's amber).
 * If rendering fails (resvg can't load here), the starter's placeholders stay.
 */
export function monogramIcons(siteName: string, brandColor?: string): Icons {
  const color = brandColor ?? DEFAULT_ICON_COLOR;
  try {
    const files = iconsFromMonogram(siteName, color);
    return { files, result: { from: 'monogram', monogram: { letters: initials(siteName), color }, ...(files.svg ? {} : { noSvg: true }) } };
  } catch (error) {
    return { files: null, result: { from: null, error: (error as Error).message } };
  }
}

/** Every template file, by relative path. gitignore is stored without its dot because npm drops .gitignore files. */
function readTemplate(dir = TEMPLATE_DIR, prefix = ''): Map<string, Uint8Array> {
  const files = new Map<string, Uint8Array>();
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${prefix}${entry.name}`;
    if (entry.isDirectory()) {
      for (const [p, bytes] of readTemplate(join(dir, entry.name), `${path}/`)) files.set(p, bytes);
    } else {
      files.set(path === 'gitignore' ? '.gitignore' : path, readFileSync(join(dir, entry.name)));
    }
  }
  return files;
}

const text = (file: string | Uint8Array) => (typeof file === 'string' ? file : Buffer.from(file).toString('utf8'));

/**
 * Works out the whole project. Throws on bad details (a clashing page name,
 * an unusable colour or font) before anything is written anywhere.
 */
export function buildProjectFiles(site: SiteOptions, options: ProjectFilesOptions = {}): ProjectFiles {
  const files: Map<string, string | Uint8Array> = readTemplate();

  const html = new Map<string, string>();
  for (const path of files.keys()) {
    if (path === 'index.html' || /^pages\/[^/]+\.html$/.test(path)) html.set(path, text(files.get(path)!));
  }
  const built = buildSite(html, { ...site, logo: options.logo ?? undefined });

  const brand = options.brandColor ? brandTokens(options.brandColor) : null;
  const hasFonts = Boolean(options.fonts?.heading || options.fonts?.body);
  const fonts = hasFonts ? planFonts(options.fonts!) : null;
  let tokensCss = text(files.get('css/tokens.css')!);
  if (brand) tokensCss = applyBrandToTokensCss(tokensCss, brand);
  const secondary = options.secondaryColor ? brandTokens(options.secondaryColor, 'secondary') : null;
  if (secondary) tokensCss = applyBrandToTokensCss(tokensCss, secondary);
  const secondaryNote = secondary ? secondaryCloseness(brand?.scale.brand ?? STARTER_ACCENT, secondary.scale.brand) : null;
  if (fonts) {
    tokensCss = applyFontsToTokensCss(tokensCss, fonts);
    for (const [path, contents] of built.write) built.write.set(path, applyFontLink(contents, fonts));
  }

  // The icons replace the starter's placeholders.
  const icons = options.icons ?? monogramIcons(site.siteName, brand?.scale.brand);
  if (icons.files && !icons.files.svg) {
    // A raster icon has no SVG version: drop its link, so browsers use favicon.ico.
    for (const [path, contents] of built.write) {
      built.write.set(path, contents
        .replace(/^[ \t]*<link rel="icon" href="[^"]*favicon\.svg" type="image\/svg\+xml">\n/m, '')
        .replace('replace favicon.ico, favicon.svg and apple-touch-icon.png', 'replace favicon.ico and apple-touch-icon.png'));
    }
  }

  // The reader's pages and tokens over the template.
  for (const from of built.moved.keys()) files.delete(from);
  for (const [path, contents] of built.write) files.set(path, contents);
  files.set('css/tokens.css', tokensCss);
  if (icons.files) {
    files.set('favicon.ico', icons.files.ico);
    files.set('apple-touch-icon.png', icons.files.appleTouch);
    if (icons.files.svg) files.set('favicon.svg', icons.files.svg);
    else files.delete('favicon.svg');
  }

  // Tell the reader (and their assistant) how the project is laid out.
  const notes = projectNotes(site.siteName, built.pages, brand?.scale.brand, { logo: options.logo, icons: icons.result, secondaryColor: secondary?.scale.brand });
  for (const doc of ['README.md', 'CLAUDE.md', 'AGENTS.md']) {
    const file = files.get(doc);
    if (file === undefined) continue;
    const contents = text(file);
    const heading = contents.match(/^# .*\n/m);
    files.set(doc, heading ? contents.replace(heading[0], `${heading[0]}\n${notes}\n`) : `${notes}\n${contents}`);
  }

  return { files, pages: built.pages, brand, secondary, secondaryNote, fonts, icons: icons.result };
}
