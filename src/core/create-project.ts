// create_project: copies the starter template into a new folder and turns it
// into the reader's site (see site-setup.ts).
// LOCAL ONLY: it writes to the reader's disk, so the hosted server never
// registers it (see createServer's fileAccess option).

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { TEMPLATE_DIR } from './data.js';
import { buildSite, projectNotes, type SiteOptions, type SitePage } from './site-setup.js';
import { applyBrandToTokensCss, applyFontLink, applyFontsToTokensCss, brandTokens, planFonts, type BrandTokens, type FontOptions, type FontPlan } from './brand.js';

export interface BrandOptions {
  brandColor?: string;
  fonts?: FontOptions;
}

export interface CreateProjectResult {
  directory: string;
  files: string[];
  pages: SitePage[];
  brand: BrandTokens | null;
  fonts: FontPlan | null;
}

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

  // Work everything out from the template first, so bad details (a clashing page
  // name, an unusable colour or font) never leave a half-made project.
  const html = new Map<string, string>();
  for (const f of ['index.html', ...readdirSync(join(TEMPLATE_DIR, 'pages')).filter((f) => f.endsWith('.html')).map((f) => `pages/${f}`)]) {
    html.set(f, readFileSync(join(TEMPLATE_DIR, f), 'utf8'));
  }
  const built = buildSite(html, site);

  const brand = brandOptions.brandColor ? brandTokens(brandOptions.brandColor) : null;
  const hasFonts = Boolean(brandOptions.fonts?.heading || brandOptions.fonts?.body);
  const fonts = hasFonts ? planFonts(brandOptions.fonts!) : null;
  let tokensCss = readFileSync(join(TEMPLATE_DIR, 'css', 'tokens.css'), 'utf8');
  if (brand) tokensCss = applyBrandToTokensCss(tokensCss, brand);
  if (fonts) {
    tokensCss = applyFontsToTokensCss(tokensCss, fonts);
    for (const [path, contents] of built.write) built.write.set(path, applyFontLink(contents, fonts));
  }

  // Now write: the template, then the reader's pages and tokens over it.
  cpSync(TEMPLATE_DIR, directory, { recursive: true, errorOnExist: true, force: false });
  // Stored without the dot because npm drops .gitignore files from packages.
  const gitignore = join(directory, 'gitignore');
  if (existsSync(gitignore)) renameSync(gitignore, join(directory, '.gitignore'));

  for (const from of built.moved.keys()) rmSync(join(directory, from));
  for (const [path, contents] of built.write) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), contents);
  }
  writeFileSync(join(directory, 'css', 'tokens.css'), tokensCss);

  // Tell the reader (and their assistant) how the project is laid out.
  const notes = projectNotes(site.siteName, built.pages, brand?.scale.brand);
  for (const doc of ['README.md', 'CLAUDE.md', 'AGENTS.md']) {
    const path = join(directory, doc);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const heading = text.match(/^# .*\n/m);
    writeFileSync(path, heading ? text.replace(heading[0], `${heading[0]}\n${notes}\n`) : `${notes}\n${text}`);
  }

  return { directory, files: listFiles(directory).map((f) => relative(directory, f)).sort(), pages: built.pages, brand, fonts };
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
