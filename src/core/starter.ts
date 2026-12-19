// The hosted alternative to create_project. get_starter returns a link to
// /starter.zip with the site's details in the URL; that endpoint builds the
// same project create_project would (see project-files.ts) and sends it as a
// zip. No logo or icon files: the hosted server can't read the reader's disk.
//
// No file access beyond reading the template from the package.

import { formatRatio } from './brand.js';
import { buildProjectFiles, type ProjectFiles } from './project-files.js';
import { siteSchema, type SiteInput } from './schemas.js';
import { slugify } from './site-setup.js';
import { zip } from './zip.js';

export const STARTER_PATH = '/starter.zip';

/** The details, as compact JSON in base64url, for the ?site= parameter. */
export function encodeSite(site: SiteInput): string {
  return Buffer.from(JSON.stringify(site), 'utf8').toString('base64url');
}

/** Reads and checks a ?site= parameter. Throws with a reason a person can act on. */
export function decodeSite(param: string | null): SiteInput {
  if (!param) throw new Error('Missing the site details. Ask your assistant for a new link with get_starter.');
  let json: unknown;
  try {
    json = JSON.parse(Buffer.from(param, 'base64url').toString('utf8'));
  } catch {
    throw new Error('The site details in this link are damaged. Ask your assistant for a new link with get_starter.');
  }
  const parsed = siteSchema.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`The site details in this link aren't valid (${issue.path.join('.') || 'site'}: ${issue.message}). Ask your assistant for a new link with get_starter.`);
  }
  return parsed.data;
}

export function starterUrl(origin: string, site: SiteInput): string {
  return `${origin}${STARTER_PATH}?site=${encodeSite(site)}`;
}

/** The folder the zip unpacks into, e.g. "harbour-and-pine". */
export function starterFolder(siteName: string): string {
  return slugify(siteName.replace(/&/g, ' and ')) || 'my-site';
}

/** Builds the project. Throws on details create_project would refuse (a clashing page name, an unusable colour or font). */
export function buildStarter(site: SiteInput): ProjectFiles {
  return buildProjectFiles(
    { siteName: site.siteName, tagline: site.tagline, navItems: site.navItems },
    { brandColor: site.brandColor, secondaryColor: site.secondaryColor, fonts: { heading: site.headingFont, body: site.bodyFont } },
  );
}

/** The project as a zip, every file inside one folder named after the site. */
export function starterZip(site: SiteInput, project = buildStarter(site)): Uint8Array {
  const folder = starterFolder(site.siteName);
  return zip(new Map([...project.files].map(([path, contents]) => [`${folder}/${path}`, contents])));
}

/**
 * What a new project holds, for the reply to create_project and get_starter:
 * its pages, brand and secondary colours, fonts and icons. logoLines go
 * before the icons, which may be made from the logo.
 */
export function describeProject(project: Omit<ProjectFiles, 'files'>, logoLines: string[] = []): string[] {
  const { brand, secondary, secondaryNote, fonts, icons } = project;
  const lowest = (b: NonNullable<typeof brand>) => formatRatio(Math.min(...[...b.light.checks, ...b.dark.checks].map((c) => c.ratio)));
  const brandLines = brand
    ? ['', `Brand colour ${brand.scale.brand} (css/tokens.css):`, ...brand.notes.map((n) => `  ${n}`),
      `  Lowest contrast of any accent text or button: ${lowest(brand)} (AA needs 4.5:1).`]
    : [];
  const secondaryLines = secondary
    ? ['', `Secondary colour ${secondary.scale.brand} (css/tokens.css, --accent-2-*): eyebrows, labels, highlights and decoration. Links and buttons stay on the ${brand ? 'brand colour' : "starter's amber"}.`,
      ...secondary.notes.map((n) => `  ${n}`),
      ...(secondaryNote ? [`  ${secondaryNote}`] : []),
      `  Lowest contrast of any secondary text: ${lowest(secondary)} (AA needs 4.5:1).`]
    : [];
  const fontLines = fonts ? ['', 'Fonts:', ...fonts.notes.map((n) => `  ${n}`)] : [];
  const iconFiles = icons.noSvg ? 'favicon.ico and apple-touch-icon.png' : 'favicon.ico, favicon.svg and apple-touch-icon.png';
  const iconLines = ['', `Icons (${iconFiles}):`,
    icons.from === 'favicon' ? '  Made from the icon file.'
      : icons.from === 'logo' ? '  Made from the logo.'
      : icons.from === 'monogram' ? `  A placeholder: "${icons.monogram!.letters}" on ${icons.monogram!.color}. Tell the user to replace the three files with their own icon when they have one.`
      : `  Couldn't make the icons (${icons.error}), so the starter's placeholder icons are still in place. Tell the user to replace them.`,
    ...(icons.noSvg ? ['  The icon file is not an SVG, so there is no favicon.svg; browsers use favicon.ico.'] : []),
  ];
  return [
    'Pages:',
    '  index.html — Home',
    ...project.pages.map((p) => `  ${p.path} — ${p.label}${p.layout === 'basic' ? '' : ` (copy of the ${p.layout} layout, with its demo content to replace)`}`),
    '',
    'pages/examples/ has the starter\'s showcase, demo layouts and component catalog for reference. Delete it when no longer needed.',
    ...brandLines,
    ...secondaryLines,
    ...fontLines,
    ...logoLines,
    ...iconLines,
  ];
}

/**
 * The end of the reply to create_project and get_starter: ask the assistant
 * to offer a preview, not just list a command, since assistants read a bare
 * "next steps" line as advice for the user and stop there.
 */
export function previewLines(folder: string): string[] {
  return [
    'Preview: offer to start a local server now so the user can see the site, and give them the address it prints. It keeps running, so start it in the background:',
    `  cd "${folder}" && npx serve .                 (needs Node.js; usually http://localhost:3000)`,
    `  cd "${folder}" && python3 -m http.server 8000  (no Node.js needed; http://localhost:8000)`,
    'In VS Code, the Live Preview extension works too. Don\'t suggest opening index.html straight from the folder: pages opened from disk can\'t load the site\'s JavaScript (ES modules need a web server), so the theme toggle and mobile menu wouldn\'t work.',
    '',
    'Then: replace the placeholder text on each page. CLAUDE.md documents every convention.',
  ];
}
