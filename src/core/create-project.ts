// create_project: copies the starter template into a new folder and turns it
// into the reader's site (see site-setup.ts).
// LOCAL ONLY: it writes to the reader's disk, so the hosted server never
// registers it (see createServer's fileAccess option).

import { constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, relative } from 'node:path';
import { TEMPLATE_DIR } from './data.js';
import { IMAGE_TYPES, imageSize } from './gallery.js';
import { ICON_SOURCE_TYPES, iconsFromImage } from './icons.js';
import { type LogoImage, type SiteLogo, type SiteOptions, type SitePage } from './site-setup.js';
import { brandTokens, type BrandTokens, type FontOptions, type FontPlan } from './brand.js';
import { buildProjectFiles, monogramIcons, type IconResult, type Icons } from './project-files.js';

export type { IconResult } from './project-files.js';

export interface LogoInput {
  /** Absolute path of the logo file */
  source: string;
  /** Absolute path of a version for dark mode */
  darkSource?: string;
  /** The logo already shows the site name (a wordmark) */
  includesName?: boolean;
}

export interface BrandOptions {
  brandColor?: string;
  /** A second brand colour for eyebrows, labels, highlights and decoration (--accent-2-*) */
  secondaryColor?: string;
  fonts?: FontOptions;
  logo?: LogoInput;
  /** Absolute path of a square icon file for the favicon */
  favicon?: string;
}

export interface CreateProjectResult {
  directory: string;
  files: string[];
  pages: SitePage[];
  brand: BrandTokens | null;
  secondary: BrandTokens | null;
  /** Set when the secondary colour is too close to the primary to read as a second colour */
  secondaryNote: string | null;
  fonts: FontPlan | null;
  logo: SiteLogo | null;
  icons: IconResult;
}

// A logo this close to square can double as the favicon.
const SQUARE = { min: 0.8, max: 1.25 };

export function createProject(directory: string, site: SiteOptions, brandOptions: BrandOptions = {}): CreateProjectResult {
  if (!isAbsolute(directory)) {
    throw new Error(`"${directory}" is not an absolute path. Give the full path of the new project folder.`);
  }
  if (existsSync(directory)) {
    if (!statSync(directory).isDirectory()) throw new Error(`"${directory}" exists and is a file.`);
    if (readdirSync(directory).length > 0) {
      throw new Error(`"${directory}" already exists and isn't empty. Choose a new folder so nothing is overwritten.`);
    }
  }

  // Work everything out first, so bad details (a clashing page name, an
  // unusable colour or font) never leave a half-made project.
  const logoFiles = planLogo(brandOptions.logo);
  const logo = logoFiles && { light: logoFiles.light.image, dark: logoFiles.dark?.image, includesName: brandOptions.logo?.includesName };
  const brandColor = brandOptions.brandColor ? brandTokens(brandOptions.brandColor).scale.brand : undefined;
  const icons = makeIcons(site.siteName, brandOptions, logoFiles, brandColor);
  const project = buildProjectFiles(site, { ...brandOptions, logo, icons });

  // Now write.
  mkdirSync(directory, { recursive: true });
  for (const [path, contents] of project.files) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), contents, { flag: 'wx' });
  }
  for (const file of [logoFiles?.light, logoFiles?.dark]) {
    if (file) copyFileSync(file.source, join(directory, file.image.src), constants.COPYFILE_EXCL);
  }

  const { files: _files, ...result } = project;
  return { directory, files: listFiles(directory).map((f) => relative(directory, f)).sort(), ...result, logo };
}

interface LogoFile { source: string; type: string; image: LogoImage }

/** Checks the logo files and works out where they go: images/logo.<ext> and images/logo-dark.<ext>. */
function planLogo(input?: LogoInput): { light: LogoFile; dark?: LogoFile } | null {
  if (!input) return null;
  const plan = (source: string, name: string): LogoFile => {
    if (!isAbsolute(source)) throw new Error(`"${source}" is not an absolute path. Give the full path of the logo file.`);
    if (!existsSync(source) || !statSync(source).isFile()) throw new Error(`The logo file ${source} doesn't exist.`);
    const type = extname(source).slice(1).toLowerCase();
    if (!(IMAGE_TYPES as readonly string[]).includes(type)) throw new Error(`${basename(source)} isn't a web image. Use ${IMAGE_TYPES.join(', ')}.`);
    const size = imageSize(readFileSync(source), basename(source));
    return { source, type, image: { src: `images/${name}.${type}`, ...size } };
  };
  return { light: plan(input.source, 'logo'), dark: input.darkSource ? plan(input.darkSource, 'logo-dark') : undefined };
}

/**
 * The site's icons, from the first of: the favicon file, a square logo, or a
 * monogram of the initials in the brand colour (or the starter's amber).
 * A favicon file that can't be used is an error; if rendering itself fails
 * (resvg can't load on this computer), the starter's placeholders stay.
 */
function makeIcons(siteName: string, options: BrandOptions, logo: ReturnType<typeof planLogo>, brandColor?: string): Icons {
  let source: { bytes: Uint8Array; type: string } | null = null;
  let from: 'favicon' | 'logo' = 'favicon';
  if (options.favicon) {
    const path = options.favicon;
    if (!isAbsolute(path)) throw new Error(`"${path}" is not an absolute path. Give the full path of the favicon file.`);
    if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`The favicon file ${path} doesn't exist.`);
    const type = extname(path).slice(1).toLowerCase();
    if (!(ICON_SOURCE_TYPES as readonly string[]).includes(type)) throw new Error(`${basename(path)} can't be made into a favicon. Use ${ICON_SOURCE_TYPES.join(', ')}.`);
    source = { bytes: readFileSync(path), type };
    from = 'favicon';
  } else if (logo && (ICON_SOURCE_TYPES as readonly string[]).includes(logo.light.type)) {
    const ratio = logo.light.image.width / logo.light.image.height;
    if (ratio >= SQUARE.min && ratio <= SQUARE.max) {
      source = { bytes: readFileSync(logo.light.source), type: logo.light.type };
      from = 'logo';
    }
  }
  if (!source) return monogramIcons(siteName, brandColor);
  try {
    const files = iconsFromImage(source);
    return { files, result: { from, ...(files.svg ? {} : { noSvg: true }) } };
  } catch (error) {
    return { files: null, result: { from: null, error: (error as Error).message } };
  }
}

/**
 * What create_project copies, for its tool description, read from the template
 * so it stays right whenever the template is regenerated.
 * e.g. "index.html, AGENTS.md, …, .gitignore, and the css/, js/ and pages/ folders"
 */
export function describeTemplate(): string {
  const entries = readdirSync(TEMPLATE_DIR, { withFileTypes: true });
  const name = (n: string) => (n === 'gitignore' ? '.gitignore' : n);
  const files = entries.filter((e) => !e.isDirectory()).map((e) => name(e.name))
    .sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.replace(/^\./, '').localeCompare(b.replace(/^\./, ''))));
  const folders = entries.filter((e) => e.isDirectory()).map((e) => `${e.name}/`).sort();
  const list = (items: string[]) =>
    items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  return folders.length ? `${files.join(', ')}, and the ${list(folders)} folders` : list(files);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? listFiles(p) : [p];
  });
}
