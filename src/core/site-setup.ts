// Site setup: turns the starter template into the reader's own site.
//
// Given the site name and main navigation items, it rewrites the template's
// HTML so that:
//   - index.html is the reader's home page and pages/<slug>.html is one page per
//     nav item, each with the site name, nav and footer filled in;
//   - the starter's showcase and demo layouts move to pages/examples/ (with their
//     links rewritten), as reference material the reader can delete.
//
// Pure: takes and returns file contents, no file access, so the hosted server can
// reuse it. create-project.ts does the copying and writing.

import { posix } from 'node:path';

export const LAYOUTS = ['basic', 'article', 'landing', 'sidebar'] as const;
export type Layout = (typeof LAYOUTS)[number];

export interface NavItemInput {
  label: string;
  layout?: Layout;
}

export interface LogoImage {
  /** Path from the site root, e.g. images/logo.svg */
  src: string;
  width: number;
  height: number;
}

export interface SiteLogo {
  light: LogoImage;
  /** A version for dark mode, shown instead of `light` there */
  dark?: LogoImage;
  /** The logo already shows the name: show it alone, with the name as screen-reader text */
  includesName?: boolean;
}

export interface SiteOptions {
  siteName: string;
  tagline?: string;
  navItems: NavItemInput[];
  /** A logo for the nav on the reader's pages; without one the nav shows the name */
  logo?: SiteLogo;
  /** Year for the footer copyright; defaults to the current year. */
  year?: number;
}

export interface SitePage {
  label: string;
  slug: string;
  path: string; // e.g. pages/about.html
  layout: Layout;
}

export interface SiteFiles {
  /** Files to write: path → contents. */
  write: Map<string, string>;
  /** Template files that were moved (old path → new path) and must be removed. */
  moved: Map<string, string>;
  pages: SitePage[];
}

const EXAMPLES_DIR = 'pages/examples';
const MAX_NAV_ITEMS = 8;

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const slugify = (label: string) =>
  label.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Checks the options and works out each page's file. Throws with a readable message. */
export function planPages(options: SiteOptions): SitePage[] {
  const siteName = options.siteName.trim();
  if (!siteName) throw new Error('Give the site a name.');

  // Home is always index.html, so a "Home" item is dropped rather than duplicated.
  const items = options.navItems
    .map((i) => ({ label: i.label.trim(), layout: i.layout ?? 'basic' }))
    .filter((i) => i.label && !/^home$/i.test(i.label));
  if (items.length === 0) throw new Error('Give at least one navigation item besides Home, for example About or Contact.');
  if (items.length > MAX_NAV_ITEMS) throw new Error(`Give at most ${MAX_NAV_ITEMS} navigation items; a longer nav is hard to use on small screens.`);

  const seen = new Map<string, string>();
  return items.map(({ label, layout }) => {
    if (!LAYOUTS.includes(layout as Layout)) throw new Error(`Unknown layout "${layout}" for "${label}". Use one of: ${LAYOUTS.join(', ')}.`);
    const slug = slugify(label);
    if (!slug) throw new Error(`"${label}" has no letters or numbers to name its file. Use a label like "About".`);
    if (slug === 'index' || slug === 'examples') throw new Error(`"${label}" can't be used as a page name: pages/${slug} is reserved.`);
    if (seen.has(slug)) throw new Error(`"${label}" and "${seen.get(slug)}" would both be pages/${slug}.html. Give them different names.`);
    seen.set(slug, label);
    return { label, slug, path: `pages/${slug}.html`, layout: layout as Layout };
  });
}

/**
 * Builds the reader's site from the template's HTML files.
 * `template` maps each HTML file's path (index.html, pages/*.html) to its contents.
 */
export function buildSite(template: Map<string, string>, options: SiteOptions): SiteFiles {
  const pages = planPages(options);
  const siteName = options.siteName.trim();
  const tagline = options.tagline?.trim() || '';
  const year = options.year ?? new Date().getFullYear();
  const name = escapeHtml(siteName);

  const source = (path: string) => {
    const html = template.get(path);
    if (html === undefined) throw new Error(`The template has no ${path}.`);
    return html;
  };

  // Every template page moves to pages/examples/.
  const moved = new Map<string, string>();
  for (const path of template.keys()) {
    moved.set(path, path === 'index.html' ? `${EXAMPLES_DIR}/index.html` : `${EXAMPLES_DIR}/${posix.basename(path)}`);
  }

  const write = new Map<string, string>();
  const footerCopy = (html: string) => replaceOnce(html, /&copy; \d{4} Modern Web Starter\./, `&copy; ${year} ${name}.`, 'footer copyright');

  // ── The reader's pages ──────────────────────────────────────────────────────
  const navFor = (from: string) => [
    { label: 'Home', href: rel(from, 'index.html') },
    ...pages.map((p) => ({ label: p.label, href: rel(from, p.path) })),
  ];
  const ownPage = (html: string, from: string, head: HeadInfo) => {
    let out = setHead(html, head);
    out = setLogo(out, name, from, options.logo);
    out = setNav(out, navFor(from));
    out = setFooterLinks(out, navFor(from));
    return footerCopy(out);
  };

  // Home: the template's home page shell, with a simple hero and a card per page.
  {
    let html = relink(source('index.html'), 'index.html', 'index.html', moved);
    html = removeLightbox(html);
    html = replaceMain(html, homeMain(name, tagline, pages));
    write.set('index.html', ownPage(html, 'index.html', {
      title: siteName,
      description: tagline || `${siteName} home page.`,
      url: 'https://example.com/',
      type: 'website',
    }));
  }

  // One page per nav item.
  for (const page of pages) {
    const description = `${page.label} — ${siteName}.`;
    let html: string;
    if (page.layout === 'basic') {
      html = relink(source('pages/sidebar.html'), 'pages/sidebar.html', page.path, moved);
      html = replaceMain(html, basicMain(escapeHtml(page.label)));
    } else {
      // A copy of the demo layout, with its demo content, to edit.
      html = relink(source(`pages/${page.layout}.html`), `pages/${page.layout}.html`, page.path, moved);
    }
    write.set(page.path, ownPage(html, page.path, {
      title: `${page.label} — ${siteName}`,
      description,
      url: `https://example.com/${page.path}`,
      type: page.layout === 'article' ? 'article' : 'website',
    }));
  }

  // ── The examples ────────────────────────────────────────────────────────────
  for (const [from, to] of moved) {
    let html = relink(source(from), from, to, moved);
    // The examples' own nav gets a way back to the reader's site.
    if (NAV_LIST.test(html)) {
      html = html.replace(NAV_LIST, (_, open: string, body: string, close: string) =>
        `${open}\n            <li><a href="${rel(to, 'index.html')}" class="site-nav__link">← ${name}</a></li>${body}${close}`);
    }
    // Their "Home" is now the showcase, not the reader's home page.
    html = html.replace(/(class="site-(?:nav|footer)__link">)Home</g, '$1Showcase<');
    if (/&copy; \d{4} Modern Web Starter\./.test(html)) html = footerCopy(html);
    write.set(to, html);
  }

  return { write, moved, pages };
}

// ── Main content for generated pages ──────────────────────────────────────────

function homeMain(name: string, tagline: string, pages: SitePage[]): string {
  const [first, second] = pages;
  const actions = [
    `          <a href="${first.path}" class="btn btn--primary btn--lg">${escapeHtml(first.label)}</a>`,
    ...(second ? [`          <a href="${second.path}" class="btn btn--secondary btn--lg">${escapeHtml(second.label)}</a>`] : []),
  ].join('\n');
  const cards = pages.map((p) => `
          <div class="card card--interactive" role="listitem">
            <div class="card__body">
              <h3 class="card__title"><a href="${p.path}" class="card__link">${escapeHtml(p.label)}</a></h3>
              <p class="card__excerpt">A sentence about what visitors will find on this page.</p>
            </div>
          </div>`).join('\n');
  return `  <main class="site-main" id="main">

    <section class="hero">
      <div class="container">
        <h1 class="hero__title">${name}</h1>
        <p class="hero__subtitle">${tagline ? escapeHtml(tagline) : 'Say what this site is about in a sentence or two.'}</p>
        <div class="hero__actions">
${actions}
        </div>
      </div>
    </section>

    <section class="section" aria-labelledby="explore-title">
      <div class="container">
        <header class="section__header">
          <h2 class="section__title" id="explore-title">Explore</h2>
        </header>
        <div class="grid grid--3" role="list">
${cards}
        </div>
      </div>
    </section>

  </main>`;
}

function basicMain(label: string): string {
  return `  <main class="site-main" id="main">

    <div class="page-header">
      <div class="container--narrow">
        <h1 class="page-header__title">${label}</h1>
        <p class="page-header__lead">Introduce this page in a sentence or two.</p>
      </div>
    </div>

    <section class="section">
      <div class="container--narrow prose">
        <p>Write the content for this page here.</p>
      </div>
    </section>

  </main>`;
}

// ── HTML edits ────────────────────────────────────────────────────────────────
// Each edit must find what it expects in the template, or it throws, so a change
// in the starter shows up in the tests instead of as a half-edited page.

const NAV_LIST = /(<ul class="site-nav__links"[^>]*>)([\s\S]*?)(\n[ \t]*<\/ul>)/;
const FOOTER_LINKS = /(<nav class="site-footer__links"[^>]*>)[\s\S]*?(\n[ \t]*<\/nav>)/;

function replaceOnce(html: string, find: RegExp, replace: string | ((...m: string[]) => string), what: string): string {
  const global = new RegExp(find.source, find.flags.includes('g') ? find.flags : find.flags + 'g');
  const count = (html.match(global) ?? []).length;
  if (count !== 1) throw new Error(`Site setup: expected one ${what} in the template page, found ${count}.`);
  return html.replace(find, replace as string);
}

interface HeadInfo { title: string; description: string; url: string; type: 'website' | 'article' }

function setHead(html: string, head: HeadInfo): string {
  const title = escapeHtml(head.title);
  const description = escapeHtml(head.description);
  let out = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, '<title>');
  out = replaceOnce(out, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${description}">`, 'meta description');
  out = replaceOnce(out, /<meta property="og:type" content="[^"]*">/, `<meta property="og:type" content="${head.type}">`, 'og:type');
  out = replaceOnce(out, /<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${head.url}">`, 'og:url');
  out = replaceOnce(out, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${title}">`, 'og:title');
  out = replaceOnce(out, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${description}">`, 'og:description');
  // The starter's share image is for modern-web-starter.com, not this site.
  return replaceOnce(out, /<meta property="og:image" content="[^"]*">/,
    '<!-- Add a share image: <meta property="og:image" content="https://your-domain/images/share.png"> -->', 'og:image');
}

/**
 * The nav logo: the name, or a logo image beside it (--with-mark), or the logo
 * alone with the name as screen-reader text (--mark-only). The image is
 * decorative either way, because the name is in the link.
 */
function setLogo(html: string, name: string, from: string, logo?: SiteLogo): string {
  const href = rel(from, 'index.html');
  return replaceOnce(html, /^([ \t]*)<a href="[^"]*" class="site-nav__logo">[^<]*<\/a>/m, (_, indent: string) => {
    if (!logo) return `${indent}<a href="${href}" class="site-nav__logo">${name}</a>`;
    const img = (image: LogoImage, variant?: 'light' | 'dark') =>
      `<img class="site-nav__mark${variant ? ` site-nav__mark--${variant}` : ''}" src="${rel(from, image.src)}" alt="" width="${image.width}" height="${image.height}">`;
    const lines = logo.dark ? [img(logo.light, 'light'), img(logo.dark, 'dark')] : [img(logo.light)];
    lines.push(logo.includesName ? `<span class="sr-only">${name}</span>` : name);
    const modifier = logo.includesName ? 'mark-only' : 'with-mark';
    return [`${indent}<a href="${href}" class="site-nav__logo site-nav__logo--${modifier}">`, ...lines.map((l) => `${indent}  ${l}`), `${indent}</a>`].join('\n');
  }, 'nav logo');
}

function setNav(html: string, items: { label: string; href: string }[]): string {
  const lis = items.map((i) => `\n            <li><a href="${i.href}" class="site-nav__link">${escapeHtml(i.label)}</a></li>`).join('');
  return replaceOnce(html, NAV_LIST, (_, open, _body, close) => `${open}${lis}${close}`, 'nav list');
}

function setFooterLinks(html: string, items: { label: string; href: string }[]): string {
  const links = items.map((i) => `\n          <a href="${i.href}" class="site-footer__link">${escapeHtml(i.label)}</a>`).join('');
  return replaceOnce(html, FOOTER_LINKS, (_, open, close) => `${open}${links}${close}`, 'footer links');
}

function replaceMain(html: string, main: string): string {
  return replaceOnce(html, /[ \t]*<main class="site-main" id="main">[\s\S]*?<\/main>/, main, '<main>');
}

function removeLightbox(html: string): string {
  return html.replace(/[ \t]*<!--[^>]*Lightbox[^>]*-->\s*/i, '').replace(/[ \t]*<dialog class="lightbox"[\s\S]*?<\/dialog>\n?/, '');
}

// ── Links ─────────────────────────────────────────────────────────────────────

/** Relative URL from one site file to another, e.g. rel('pages/a.html', 'index.html') → '../index.html'. */
function rel(from: string, to: string): string {
  return posix.relative(posix.dirname(from), to) || posix.basename(to);
}

/**
 * Rewrites a page's relative links (href, src and module imports) for its new
 * location, pointing links to moved pages at where they moved.
 */
export function relink(html: string, from: string, to: string, moved: Map<string, string>): string {
  const fix = (url: string) => {
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|\/|#)/i.test(url) || url === '') return url;
    const [, path, suffix] = url.match(/^([^?#]*)(.*)$/)!;
    if (!path) return url;
    const target = posix.normalize(posix.join(posix.dirname(from), path));
    return rel(to, moved.get(target) ?? target) + suffix;
  };
  return html
    .replace(/(\s(?:href|src)=")([^"]*)(")/g, (_, a, url, b) => a + fix(url) + b)
    .replace(/(\bimport\s+['"])([^'"]+)(['"])/g, (_, a, url, b) => a + fix(url) + b);
}

/** A Markdown section for the project's README, CLAUDE.md and AGENTS.md. */
export interface ProjectExtras {
  logo?: SiteLogo | null;
  icons?: { from: 'favicon' | 'logo' | 'monogram' | null; noSvg?: boolean };
  /** The secondary brand colour, normalised to #rrggbb */
  secondaryColor?: string;
}

export function projectNotes(siteName: string, pages: SitePage[], brandColor?: string, extras: ProjectExtras = {}): string {
  const { logo, icons, secondaryColor } = extras;
  const iconFiles = icons?.noSvg ? '`favicon.ico` and `apple-touch-icon.png`' : '`favicon.ico`, `favicon.svg` and `apple-touch-icon.png`';
  const iconSource = { favicon: 'made from your icon', logo: 'made from your logo', monogram: "a placeholder of the site's initials", none: "the starter's placeholder" }[icons?.from ?? 'none'];
  return `## This project: ${siteName.trim()}

Created from the Modern Web Starter.

- **Your pages:** \`index.html\` (home)${pages.map((p) => `, \`${p.path}\` (${p.label})`).join('')}.
  Add a page by copying one of these, then add it to the nav and footer on every page.
- **Examples:** \`pages/examples/\` holds the starter's showcase, demo layouts and component
  catalog (\`pages/examples/components.html\`). Copy markup from there rather than
  inventing new patterns. Delete the folder when you no longer need it.
- The file structure and conventions below describe the starter as a whole; the demo
  pages they mention are now in \`pages/examples/\`.
${brandColor ? `- **Brand colour:** the accent tokens use a \`--color-brand-*\` scale generated from ${brandColor}
  (see css/tokens.css), chosen so text and buttons meet WCAG AA. Where the conventions
  below say "amber" for accents, read "brand". Warnings still use the amber scale.
` : ''}${secondaryColor ? `- **Secondary colour:** the \`--accent-2-*\` tokens use a \`--color-brand-2-*\` scale generated from
  ${secondaryColor}, for eyebrows, labels, highlights and decoration. Links, buttons, focus rings and
  active states stay on the primary accent (see "Primary and secondary accent" below).
` : ''}- **Icons:** ${iconFiles} at the root are ${iconSource}. Replace them
  with your own, keeping the names; every page links to them.
${logo ? `- **Logo:** \`${logo.light.src}\`${logo.dark ? ` (and \`${logo.dark.src}\` in dark mode)` : ''} is in the nav on your pages
  (\`.site-nav__logo--${logo.includesName ? 'mark-only' : 'with-mark'}\`, see the Site logo entry in the component catalog).
  Copy the nav from an existing page when you add one.
` : ''}`;
}
