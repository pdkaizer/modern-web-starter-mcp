// =============================================================================
// BUILD DATA
//
// Generates the server's data from the two source repos, so the MCP server
// stays in step with them instead of drifting:
//
//   data/conventions.md   ← web-starter/CLAUDE.md
//   data/tokens.json      ← web-starter/css/tokens.css
//   data/docs/*.md        ← web-starter-docs/*.html (main content as Markdown)
//   data/docs/index.json  ← list of docs pages
//   template/             ← web-starter at HEAD, minus the demo-site files and
//                           gallery images (see withoutGalleryImages)
//
// Source folders default to siblings of this repo. Override with
//   STARTER_DIR=/path/to/web-starter DOCS_DIR=/path/to/web-starter-docs
// OUT_DIR=/path writes data/ and template/ there instead of this repo (for tests).
//
// Everything is built in a staging folder first, and data/ and template/ are
// replaced only once every check has passed. If anything fails (AGENTS.md and
// CLAUDE.md differ after their first three lines, tokens.css has changed shape,
// a docs page has no <main>, a gallery edit matches nothing, a page carries
// analytics), the old data/ and template/ stay exactly as they were.
//
// Run after the starter or docs change:  npm run build:data
// The output is committed, so installing the package never needs the source repos.
// No dependencies: Node built-ins and git only.
// =============================================================================

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync, mkdtempSync, cpSync, renameSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decode, htmlToMarkdown } from './docs-markdown.mjs';
import { assistantNotesMismatch } from './assistant-notes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const STARTER = resolve(process.env.STARTER_DIR ?? join(root, '..', 'web-starter'));
const DOCS = resolve(process.env.DOCS_DIR ?? join(root, '..', 'web-starter-docs'));
const OUT = resolve(process.env.OUT_DIR ?? root);

// Build into a staging folder beside the output (same disk, so the final
// swap is a rename), and remove it however the script ends.
mkdirSync(OUT, { recursive: true });
const STAGE = mkdtempSync(join(OUT, '.build-data-'));
process.on('exit', () => rmSync(STAGE, { recursive: true, force: true }));
const DATA = join(STAGE, 'data');
const TEMPLATE = join(STAGE, 'template');

for (const [name, dir] of [['STARTER_DIR', STARTER], ['DOCS_DIR', DOCS]]) {
  if (!existsSync(dir)) {
    console.error(`${name} not found: ${dir}`);
    process.exit(1);
  }
}

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' }).trim();
const starterCommit = git(STARTER, 'rev-parse', '--short', 'HEAD');
const docsCommit = git(DOCS, 'rev-parse', '--short', 'HEAD');

// Read from git HEAD, not the working tree, so uncommitted edits never leak in.
const show = (dir, path) => execFileSync('git', ['-C', dir, 'show', `HEAD:${path}`], { encoding: 'utf8' });

// CLAUDE.md and AGENTS.md must say the same thing after their headers, or one set of
// assistants gets out-of-date conventions.
const notesMismatch = assistantNotesMismatch(show(STARTER, 'CLAUDE.md'), show(STARTER, 'AGENTS.md'));
if (notesMismatch) {
  console.error(`web-starter: AGENTS.md no longer matches CLAUDE.md after the first three lines. First difference, line ${notesMismatch.line}:`);
  console.error(`  CLAUDE.md: ${notesMismatch.claude}`);
  console.error(`  AGENTS.md: ${notesMismatch.agents}`);
  console.error('Make the same change in both files in web-starter, commit, and run this again.');
  process.exit(1);
}

mkdirSync(join(DATA, 'docs'), { recursive: true });

// ── Conventions ───────────────────────────────────────────────────────────────
writeFileSync(join(DATA, 'conventions.md'), show(STARTER, 'CLAUDE.md'));

// ── Tokens ────────────────────────────────────────────────────────────────────
const tokensCss = show(STARTER, 'css/tokens.css');

// tokens.css is split into sections by banner comments. Map each to a tier/mode.
const SECTIONS = [
  { match: /PRIMITIVE TOKENS/, tier: 'primitive', mode: 'all' },
  { match: /SEMANTIC TOKENS — LIGHT MODE/, tier: 'semantic', mode: 'light' },
  { match: /SEMANTIC TOKENS — DARK MODE/, tier: 'semantic', mode: 'dark' },
  { match: /LAYOUT TOKENS/, tier: 'layout', mode: 'all' },
];

const banner = /\/\*\s*-{20,}\s*\n\s*([^\n]+)[\s\S]*?-{20,}\s*\*\//g;
const banners = [...tokensCss.matchAll(banner)].map((m) => ({ title: m[1].trim(), start: m.index, end: m.index + m[0].length }));
if (banners.length < SECTIONS.length) {
  console.error(`tokens.css: expected ${SECTIONS.length} section banners, found ${banners.length}. Has the file's structure changed?`);
  process.exit(1);
}

const tokens = new Map(); // name → token
for (let i = 0; i < banners.length; i++) {
  const section = SECTIONS.find((s) => s.match.test(banners[i].title));
  if (!section) continue;
  const body = tokensCss.slice(banners[i].end, banners[i + 1]?.start ?? tokensCss.length);
  let group = null;
  for (const line of body.split('\n')) {
    const groupMatch = line.match(/^\s*\/\*\s*([^*]+?)\s*\*\/\s*$/);
    if (groupMatch) { group = groupMatch[1]; continue; }
    const decl = line.match(/^\s*(--[\w-]+)\s*:\s*([^;]+);\s*(?:\/\*\s*(.*?)\s*\*\/)?/);
    if (!decl) continue;
    const [, name, value, note] = decl;
    if (section.mode === 'dark') {
      const t = tokens.get(name);
      // The dark section repeats each override twice (OS preference + explicit
      // [data-theme="dark"]); the first occurrence is enough.
      if (t && t.dark === undefined) { t.dark = value.trim(); if (note) t.darkNote = note; }
      continue;
    }
    if (tokens.has(name)) continue;
    tokens.set(name, { name, tier: section.tier, group, value: value.trim(), ...(note ? { note } : {}) });
  }
}

// Resolve var() chains to final values, for each mode.
const resolveValue = (value, mode, seen = new Set()) =>
  value.replace(/var\((--[\w-]+)(?:\s*,\s*([^)]+))?\)/g, (whole, ref, fallback) => {
    const t = tokens.get(ref);
    if (!t || seen.has(ref)) return fallback ?? whole;
    const next = mode === 'dark' && t.dark !== undefined ? t.dark : t.value;
    return resolveValue(next, mode, new Set([...seen, ref]));
  });

const tokenList = [...tokens.values()].map((t) => {
  const out = { ...t, resolved: { light: resolveValue(t.value, 'light') } };
  if (t.dark !== undefined) out.resolved.dark = resolveValue(t.dark, 'dark');
  return out;
});

if (tokenList.length < 50) {
  console.error(`tokens.css: only ${tokenList.length} tokens parsed; expected well over 50.`);
  process.exit(1);
}

writeFileSync(join(DATA, 'tokens.json'), JSON.stringify({ source: `web-starter@${starterCommit}`, tokens: tokenList }, null, 2) + '\n');

// ── Docs ──────────────────────────────────────────────────────────────────────
const DOC_PAGES = ['index', 'layers', 'tokens', 'dark-mode', 'container-queries', 'logo-and-icons'];


const docsIndex = [];
for (const page of DOC_PAGES) {
  const html = show(DOCS, `${page}.html`);
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  if (!main) { console.error(`docs/${page}.html: no <main> element`); process.exit(1); }
  const title = decode((html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? page).trim());
  const description = decode(html.match(/<meta name="description" content="([^"]*)"/i)?.[1] ?? '');
  const url = `https://docs.modern-web-starter.com/${page === 'index' ? '' : page}`;
  writeFileSync(join(DATA, 'docs', `${page}.md`), `<!-- Source: ${url} (web-starter-docs@${docsCommit}) -->\n\n` + htmlToMarkdown(main[1]));
  docsIndex.push({ slug: page, title, description, url });
}
writeFileSync(join(DATA, 'docs', 'index.json'), JSON.stringify({ source: `web-starter-docs@${docsCommit}`, pages: docsIndex }, null, 2) + '\n');

// ── Template for create_project ───────────────────────────────────────────────
// Exactly what is committed at HEAD (git archive), minus the files that only
// exist to deploy modern-web-starter.com.
const DEMO_SITE_ONLY = ['site', 'netlify.toml'];

const tmp = join(STAGE, 'template-work');
mkdirSync(tmp);
execFileSync('sh', ['-c', `git -C "${STARTER}" archive HEAD | tar -x -C "${tmp}"`]);
for (const p of DEMO_SITE_ONLY) rmSync(join(tmp, p), { recursive: true, force: true });

// Drop the README section that explains the demo-site files.
const readmePath = join(tmp, 'README.md');
const readme = readFileSync(readmePath, 'utf8');
const demoSection = /\n## The demo site[\s\S]*?\n---\n/;
if (demoSection.test(readme)) writeFileSync(readmePath, readme.replace(demoSection, '\n'));

withoutGalleryImages(tmp);
checkAnalytics(tmp);

renameSync(tmp, TEMPLATE);

// npm leaves .gitignore files out of published packages, so store it without
// the dot; create_project renames it back.
const dotGitignore = join(TEMPLATE, '.gitignore');
if (existsSync(dotGitignore)) {
  cpSync(dotGitignore, join(TEMPLATE, 'gitignore'));
  rmSync(dotGitignore);
}

// ── Gallery images ────────────────────────────────────────────────────────────
// The starter's gallery illustrations are demo content for modern-web-starter.com.
// New projects get no gallery page and no gallery images: the examples that show
// the gallery, lightbox and cards use images/placeholder.svg instead, and the
// links to pages/gallery.html are removed. (add_gallery will build a gallery page
// from the user's own images.)
//
// Each edit must match at least once, so a change in the starter fails the build
// here instead of quietly leaving a broken link in every new project.
function withoutGalleryImages(dir) {
  rmSync(join(dir, 'images', 'gallery'), { recursive: true, force: true });
  rmSync(join(dir, 'pages', 'gallery.html'), { force: true });

  const PAGES = ['index.html', ...readdirSync(join(dir, 'pages')).filter((f) => f.endsWith('.html')).map((f) => `pages/${f}`)];
  const DOCS = ['README.md', 'CLAUDE.md', 'AGENTS.md'];
  const edits = [
    // Nav and footer links to the gallery page
    { files: PAGES, find: /^[ \t]*<li><a href="(?:pages\/)?gallery\.html" class="site-nav__link">Gallery<\/a><\/li>\n/gm, replace: '' },
    { files: PAGES, find: /^[ \t]*<a href="(?:pages\/)?gallery\.html" class="site-footer__link">Gallery<\/a>\n/gm, replace: '' },
    // Home page showcase
    { files: ['index.html'], find: /^[ \t]*<p[^>]*><a href="pages\/gallery\.html">See the full gallery page<\/a><\/p>\n/gm, replace: '' },
    // Component catalog: the card example and "Used on" mentions
    { files: ['pages/components.html'], find: /<a href="gallery\.html" class="card__link">Landscapes<\/a>/g, replace: '<a href="#" class="card__link">Your gallery</a>' },
    { files: ['pages/components.html'], find: /Twelve illustrations showing the gallery component\./g, replace: 'Link this card to a gallery of your own images.' },
    { files: ['pages/components.html'], find: /<span class="text-xs text-tertiary">12 images<\/span>/g, replace: '<span class="text-xs text-tertiary">Your images</span>' },
    { files: ['pages/components.html'], find: /<a href="gallery\.html">Gallery<\/a>, /g, replace: '' },
    { files: ['pages/components.html'], find: /, <a href="gallery\.html">Gallery<\/a>/g, replace: '' },
    { files: ['pages/components.html'], find: /copy it from this page or gallery\.html\./g, replace: 'copy it from this page.' },
    // Images: the placeholder, with honest alt text and captions
    { files: PAGES, find: /((?:\.\.\/)?images\/)gallery\/[\w-]+\.(?:svg|png|jpe?g|webp|avif)/g, replace: '$1placeholder.svg' },
    { files: PAGES, find: /(<img class="gallery__image" src="[^"]*placeholder\.svg" alt=")[^"]*"/g, replace: '$1Placeholder image"' },
    { files: PAGES, find: /(<figcaption class="gallery__caption">)[^<]*(<\/figcaption>)/g, replace: '$1Image caption$2' },
    // Docs: file trees and the README's layouts list and table
    { files: DOCS, find: /^│   ├── gallery\.html[^\n]*\n/gm, replace: '' },
    { files: ['README.md'], find: /^\| `pages\/gallery\.html` \|[^\n]*\n/gm, replace: '' },
    { files: ['README.md'], find: /full-width\/dashboard, gallery, component catalog/g, replace: 'full-width/dashboard, component catalog' },
  ];

  const text = new Map();
  const read = (f) => text.get(f) ?? readFileSync(join(dir, f), 'utf8');
  for (const { files, find, replace } of edits) {
    let matched = 0;
    for (const f of files) {
      const before = read(f);
      const after = before.replace(find, replace);
      if (after !== before) { matched++; text.set(f, after); }
    }
    if (!matched) {
      console.error(`Gallery images: ${find} matched nothing in ${files.join(', ')}. Has the starter changed?`);
      process.exit(1);
    }
  }
  for (const [f, s] of text) writeFileSync(join(dir, f), s);

  // Nothing a reader opens may still point at the gallery page or its images.
  for (const f of [...PAGES, ...DOCS]) {
    const left = read(f).split('\n').filter((l) => /gallery\.html|images\/gallery\//.test(l));
    if (left.length) {
      console.error(`Gallery images: ${f} still refers to the gallery page or images:\n  ${left.map((l) => l.trim()).join('\n  ')}`);
      process.exit(1);
    }
  }
}

// ── Analytics ─────────────────────────────────────────────────────────────────
// The starter adds modern-web-starter.com's analytics on the official site only
// (site/build.mjs), and each page has a placeholder comment where a reader can
// paste their own script. A new project must never report its visitors to
// someone else's analytics, so the build fails if a page loads an analytics
// script, or is missing the placeholder comment.
function checkAnalytics(dir) {
  const pages = ['index.html', ...readdirSync(join(dir, 'pages')).filter((f) => f.endsWith('.html')).map((f) => `pages/${f}`)];
  const PLACEHOLDER = '<!-- Analytics: paste your analytics script here, on every page. -->';
  const TRACKERS = /plausible|googletagmanager|google-analytics|gtag\(|usefathom|umami|matomo|cloudflareinsights|clarity\.ms|hotjar/i;
  for (const f of pages) {
    const html = readFileSync(join(dir, f), 'utf8');
    const tracker = html.match(TRACKERS);
    if (tracker) {
      console.error(`Analytics: ${f} contains "${tracker[0]}". New projects must not carry the starter's analytics.`);
      process.exit(1);
    }
    if (!html.includes(PLACEHOLDER)) {
      console.error(`Analytics: ${f} is missing the placeholder comment ${PLACEHOLDER}`);
      process.exit(1);
    }
  }
}

// ── Swap in ───────────────────────────────────────────────────────────────────
// Every check has passed: replace data/ and template/ with the new ones.
for (const name of ['data', 'template']) {
  const target = join(OUT, name);
  if (existsSync(target)) renameSync(target, join(STAGE, `old-${name}`));
  renameSync(join(STAGE, name), target);
}

console.log(`Built data from web-starter@${starterCommit} and web-starter-docs@${docsCommit}:`);
console.log(`  ${tokenList.length} tokens, ${docsIndex.length} docs pages, template from git HEAD (minus ${DEMO_SITE_ONLY.join(', ')} and the gallery images; no analytics)`);
