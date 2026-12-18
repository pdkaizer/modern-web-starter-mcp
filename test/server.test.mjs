// End-to-end tests: a real MCP client talks to the server, in memory and over
// stdio. Run with `npm test` (builds first).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative as relativePath } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/core/server.js';

async function connect({ fileAccess }) {
  const server = createServer({ fileAccess });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

const text = (result) => result.content.map((c) => c.text).join('\n');

// The details create_project needs besides the folder
const SITE = { siteName: 'Test Site', navItems: [{ label: 'About' }] };

test('local server has all tools; hosted server has no file tools', async () => {
  const local = await connect({ fileAccess: true });
  const hosted = await connect({ fileAccess: false });
  const names = async (c) => (await c.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(await names(local), ['add_gallery', 'brand_tokens', 'check_css', 'create_project', 'find_token', 'gallery_markup', 'read_docs']);
  assert.deepEqual(await names(hosted), ['brand_tokens', 'check_css', 'find_token', 'gallery_markup', 'get_starter', 'read_docs']);
});

test('resources: conventions, tokens and every docs page', async () => {
  const client = await connect({ fileAccess: false });
  const uris = (await client.listResources()).resources.map((r) => r.uri);
  for (const uri of ['conventions', 'tokens', 'docs/index', 'docs/layers', 'docs/tokens', 'docs/dark-mode', 'docs/container-queries']) {
    assert.ok(uris.includes(`modern-web-starter://${uri}`), `missing resource ${uri}`);
  }
  const conventions = await client.readResource({ uri: 'modern-web-starter://conventions' });
  assert.match(conventions.contents[0].text, /@layer reset, tokens, base, components, utilities/);
  const tokens = JSON.parse((await client.readResource({ uri: 'modern-web-starter://tokens' })).contents[0].text);
  assert.ok(tokens.tokens.length > 100);
});

test('read_docs returns the conventions and docs pages', async () => {
  const client = await connect({ fileAccess: false });
  assert.match(text(await client.callTool({ name: 'read_docs', arguments: { page: 'conventions' } })), /accent-fg/);
  assert.match(text(await client.callTool({ name: 'read_docs', arguments: { page: 'layers' } })), /# Cascade Layers/);
  assert.match(text(await client.callTool({ name: 'read_docs', arguments: { page: 'logo-and-icons' } })), /# Logo and Icons[\s\S]*site-nav__logo--mark-only[\s\S]*apple-touch-icon\.png/);
});

test('find_token: by purpose, by name and by colour', async () => {
  const client = await connect({ fileAccess: false });
  const find = async (query) => text(await client.callTool({ name: 'find_token', arguments: { query } }));
  assert.match((await find('subtle border')).split('\n')[0], /^--border-subtle /);
  assert.match((await find('accent')), /--accent-fg/);
  assert.match((await find('page background')).split('\n')[0], /^--surface-page /);
  assert.match((await find('#9a3412')), /--accent-fg/);
  assert.match((await find('accent-default')), /Decorative only/);
  assert.match((await find('color-gray-600')), /Colour primitive/);
  assert.match((await find('zzzz-nothing')), /No token matches/);
  assert.match((await find('error')), /--status-error-fg/);
  assert.match((await find('modal backdrop')).split('\n')[0], /^--surface-scrim /);
});

test('check_css: clean component CSS passes', async () => {
  const client = await connect({ fileAccess: false });
  const css = `@layer components {
  .pricing-card {
    --pricing-card-padding: var(--space-6);
    padding: var(--pricing-card-padding);
    background-color: var(--surface-raised);
    border: 1px solid var(--border-subtle);
    color: var(--text-primary);
  }
  .pricing-card__price { color: var(--accent-fg); }
}`;
  assert.match(text(await client.callTool({ name: 'check_css', arguments: { css, filename: 'components.css' } })), /^No problems found/);
});

test('check_css: flags every rule it covers', async () => {
  const client = await connect({ fileAccess: false });
  const css = `.loose { color: red; }
@layer widgets { .a { color: var(--text-primary); } }
@layer utilities {
  .b { color: #ff0000; background: var(--color-gray-100) !important; }
  .c { color: var(--accent-default); outline: none; }
  .d.d { padding: 0; }
  #app .e { padding: 0; }
  [data-theme="dark"] .f { color: var(--text-primary); }
}`;
  const out = text(await client.callTool({ name: 'check_css', arguments: { css, filename: 'components.css' } }));
  for (const rule of ['outside-layer', 'unknown-layer', 'wrong-layer', 'hardcoded-colour', 'primitive-token', 'no-important', 'accent-default-text', 'outline-removed', 'specificity-hack', 'dark-mode-coverage']) {
    assert.match(out, new RegExp(`\\[${rule}\\]`), `expected ${rule} in:\n${out}`);
  }
  assert.match(out, /line 1 /);
});

test('check_css: allowed patterns are not flagged', async () => {
  const client = await connect({ fileAccess: false });
  const css = `@layer reset {
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: 0.01ms !important; }
  }
}
@layer base {
  input:focus { outline: none; border-color: var(--accent-fg); box-shadow: 0 0 0 3px var(--focus-ring); }
  a[href^="http"]::after { content: "{ ↗ }"; }
}
@layer components {
  @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) .pill { color: var(--text-primary); } }
  [data-theme="dark"] .pill { color: var(--text-primary); }
}`;
  assert.match(text(await client.callTool({ name: 'check_css', arguments: { css } })), /^No problems found/);
});

test('check_css: the starter\'s .os-dark theme-toggle pattern counts as OS dark-mode coverage', async () => {
  const client = await connect({ fileAccess: false });
  // As in the starter's components.css: js/main.js sets .os-dark on <html> when the OS is dark.
  const css = `@layer components {
  .theme-toggle__sun { display: none; }
  [data-theme="dark"] .theme-toggle__sun,
  .os-dark:not([data-theme="light"]) .theme-toggle__sun { display: block; }
}`;
  assert.match(text(await client.callTool({ name: 'check_css', arguments: { css, filename: 'components.css' } })), /^No problems found/);
});

test('create_project description names everything it copies', async () => {
  const client = await connect({ fileAccess: true });
  const tool = (await client.listTools()).tools.find((t) => t.name === 'create_project');
  for (const entry of readdirSync('template', { withFileTypes: true })) {
    const name = entry.name === 'gitignore' ? '.gitignore' : entry.isDirectory() ? `${entry.name}/` : entry.name;
    assert.ok(tool.description.includes(name), `description should mention ${name}:\n${tool.description}`);
  }
});

test('create_project copies the template without demo-site files, and never overwrites', async () => {
  const client = await connect({ fileAccess: true });
  const base = mkdtempSync(join(tmpdir(), 'mws-test-'));
  try {
    const dir = join(base, 'my-site');
    const ok = await client.callTool({ name: 'create_project', arguments: { directory: dir, ...SITE } });
    assert.ok(!ok.isError, text(ok));
    for (const f of ['index.html', 'CLAUDE.md', 'AGENTS.md', 'README.md', 'LICENSE.md', '.gitignore', 'css/main.css', 'css/tokens.css', 'js/main.js', 'pages/about.html', 'pages/examples/landing.html', 'pages/examples/components.html', 'images/placeholder.svg']) {
      assert.ok(existsSync(join(dir, f)), `missing ${f}`);
    }
    assert.ok(!existsSync(join(dir, 'site')), 'site/ should not be copied');
    assert.ok(!existsSync(join(dir, 'netlify.toml')), 'netlify.toml should not be copied');
    assert.ok(!existsSync(join(dir, 'gitignore')), 'gitignore should be renamed to .gitignore');
    assert.doesNotMatch(readFileSync(join(dir, 'README.md'), 'utf8'), /## The demo site/);
    assert.match(readFileSync(join(dir, 'LICENSE.md'), 'utf8'), /O'Saasy License/, 'new projects carry the starter licence');

    const again = await client.callTool({ name: 'create_project', arguments: { directory: dir, ...SITE } });
    assert.ok(again.isError);
    assert.match(text(again), /isn't empty/);

    const relative = await client.callTool({ name: 'create_project', arguments: { directory: 'my-site', ...SITE } });
    assert.ok(relative.isError);
    assert.match(text(relative), /not an absolute path/);

    const file = join(base, 'a-file');
    writeFileSync(file, 'x');
    const onFile = await client.callTool({ name: 'create_project', arguments: { directory: file, ...SITE } });
    assert.ok(onFile.isError);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

// Every file in a folder, as paths relative to it
const filesIn = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => relativePath(dir, join(e.parentPath ?? e.path, e.name)));

test('a new project is complete, generic and has no gallery demo images', async () => {
  const client = await connect({ fileAccess: true });
  const base = mkdtempSync(join(tmpdir(), 'mws-test-'));
  try {
    const dir = join(base, 'site');
    const result = await client.callTool({ name: 'create_project', arguments: { directory: dir, ...SITE } });
    assert.ok(!result.isError, text(result));
    const files = filesIn(dir);

    // The gallery illustrations are demo content: new projects get the placeholder instead.
    assert.ok(!files.some((f) => f.startsWith(join('images', 'gallery'))), 'images/gallery/ should not be copied');
    assert.ok(!files.some((f) => f.endsWith('gallery.html')), 'no gallery page should be copied');

    // Nothing points to the starter's author, apart from the licence holder.
    for (const f of files.filter((f) => /\.(html|css|js|md|svg)$/.test(f) && f !== 'LICENSE.md')) {
      const contents = readFileSync(join(dir, f), 'utf8');
      assert.doesNotMatch(contents, /Peter Kaizer|pdkaizer|Design Bytes/i, `${f} names the starter's author`);
      assert.doesNotMatch(contents, /plausible/i, `${f} reports visitors to the starter's analytics`);
      if (f.endsWith('.html')) assert.ok(contents.includes('<!-- Analytics: paste your analytics script here, on every page. -->'), `${f} is missing the analytics placeholder`);
    }
    assert.match(readFileSync(join(dir, 'LICENSE.md'), 'utf8'), /Copyright © \d{4}, Design Bytes Media\./);

    // Every local link, image, script and stylesheet resolves, including #anchors on other pages.
    const problems = [];
    for (const page of files.filter((f) => f.endsWith('.html'))) {
      const html = readFileSync(join(dir, page), 'utf8');
      for (const [, url] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
        if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
        const [path, hash] = url.split('#');
        const target = path ? join(dirname(join(dir, page)), path) : join(dir, page);
        if (!existsSync(target)) { problems.push(`${page}: ${url} does not exist`); continue; }
        if (hash && target.endsWith('.html') && !readFileSync(target, 'utf8').includes(`id="${hash}"`)) {
          problems.push(`${page}: ${url} has no #${hash}`);
        }
      }
    }
    assert.deepEqual(problems, []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

const read = (dir, f) => readFileSync(join(dir, f), 'utf8');
const navLabels = (html) => [...html.match(/<ul class="site-nav__links"[^>]*>([\s\S]*?)<\/ul>/)[1].matchAll(/>([^<]+)<\/a>/g)].map((m) => m[1]);
const navHrefs = (html) => [...html.match(/<ul class="site-nav__links"[^>]*>([\s\S]*?)<\/ul>/)[1].matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

test('create_project builds the reader\'s site: their name, their nav, a page per item', async () => {
  const client = await connect({ fileAccess: true });
  const base = mkdtempSync(join(tmpdir(), 'mws-test-'));
  try {
    const dir = join(base, 'acme');
    const result = await client.callTool({ name: 'create_project', arguments: {
      directory: dir, siteName: 'Acme & Co', tagline: 'Design for <small> teams.',
      navItems: [{ label: 'Home' }, { label: 'About us' }, { label: 'Services', layout: 'landing' }, { label: 'Journal', layout: 'article' }, { label: 'Café' }],
    } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /pages\/about-us\.html — About us/);
    assert.match(text(result), /pages\/services\.html — Services \(copy of the landing layout/);

    // Home is added once (the "Home" item is dropped), then the items in order.
    for (const page of ['index.html', 'pages/about-us.html', 'pages/services.html', 'pages/journal.html', 'pages/cafe.html']) {
      const html = read(dir, page);
      assert.deepEqual(navLabels(html), ['Home', 'About us', 'Services', 'Journal', 'Café'], page);
      assert.deepEqual(navHrefs(html), page === 'index.html'
        ? ['index.html', 'pages/about-us.html', 'pages/services.html', 'pages/journal.html', 'pages/cafe.html']
        : ['../index.html', 'about-us.html', 'services.html', 'journal.html', 'cafe.html'], page);
      // The name is escaped, and in the logo, title and footer.
      assert.match(html, /class="site-nav__logo">Acme &amp; Co<\/a>/, page);
      assert.match(html, /<title>[^<]*Acme &amp; Co<\/title>/, page);
      assert.match(html, new RegExp(`&copy; ${new Date().getFullYear()} Acme &amp; Co\\.`), page);
      assert.doesNotMatch(html, /modern-web-OG-image/, `${page} should not use the starter's share image`);
      assert.doesNotMatch(html, /Modern Web Starter/, `${page} should not mention the starter`);
    }
    assert.match(read(dir, 'index.html'), /<p class="hero__subtitle">Design for &lt;small&gt; teams\.<\/p>/);
    assert.match(read(dir, 'pages/about-us.html'), /<h1 class="page-header__title">About us<\/h1>/);
    assert.match(read(dir, 'pages/journal.html'), /import '\.\.\/js\/main\.js'/, 'the article layout keeps its script');
    assert.match(read(dir, 'pages/services.html'), /class="accordion"/, 'the landing layout keeps its demo content');

    // The demos moved to pages/examples/, with a way back to the reader's site.
    for (const f of ['index.html', 'landing.html', 'article.html', 'sidebar.html', 'full-width.html', 'components.html']) {
      assert.ok(existsSync(join(dir, 'pages', 'examples', f)), `missing pages/examples/${f}`);
    }
    for (const f of ['landing.html', 'article.html', 'sidebar.html', 'components.html']) assert.ok(!existsSync(join(dir, 'pages', f)), `pages/${f} should have moved`);
    const example = read(dir, 'pages/examples/landing.html');
    assert.deepEqual(navLabels(example).slice(0, 3), ['← Acme &amp; Co', 'Showcase', 'Landing']);
    assert.match(example, /href="\.\.\/\.\.\/css\/main\.css"/);

    // The project's docs explain the layout to the reader and their assistant.
    for (const doc of ['README.md', 'CLAUDE.md', 'AGENTS.md']) {
      assert.match(read(dir, doc), /## This project: Acme & Co[\s\S]*pages\/examples\//, doc);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project refuses unusable site details and writes nothing', async () => {
  const client = await connect({ fileAccess: true });
  const base = mkdtempSync(join(tmpdir(), 'mws-test-'));
  try {
    const dir = join(base, 'site');
    const attempt = async (navItems, siteName = 'Site') => client.callTool({ name: 'create_project', arguments: { directory: dir, siteName, navItems } });
    const cases = [
      [[{ label: 'About' }, { label: 'about' }], /would both be pages\/about\.html/],
      [[{ label: 'Examples' }], /reserved/],
      [[{ label: '★★★' }], /no letters or numbers/],
      [[{ label: 'Home' }], /at least one navigation item besides Home/],
    ];
    for (const [navItems, message] of cases) {
      const result = await attempt(navItems);
      assert.ok(result.isError, `expected an error for ${JSON.stringify(navItems)}`);
      assert.match(text(result), message);
      assert.ok(!existsSync(dir), 'nothing should be written when the details are refused');
    }
    // Schema limits: no items, too many items, an unknown layout, an empty name
    for (const args of [{ navItems: [] }, { navItems: Array.from({ length: 9 }, (_, i) => ({ label: `Page ${i}` })) }, { navItems: [{ label: 'A', layout: 'gallery' }] }, { navItems: [{ label: 'A' }], siteName: '  ' }]) {
      const result = await client.callTool({ name: 'create_project', arguments: { directory: dir, siteName: 'Site', ...args } });
      assert.ok(result.isError, JSON.stringify(args));
      assert.ok(!existsSync(dir));
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project tells the assistant to ask for the site details', async () => {
  const client = await connect({ fileAccess: true });
  const tool = (await client.listTools()).tools.find((t) => t.name === 'create_project');
  assert.match(tool.description, /ask the user for the site's name and its main navigation items/);
  assert.deepEqual(tool.inputSchema.required.sort(), ['directory', 'navItems', 'siteName']);
});

test('brand_tokens returns edits for an existing project, on the hosted server too', async () => {
  const client = await connect({ fileAccess: false });
  const call = (args) => client.callTool({ name: 'brand_tokens', arguments: args });
  const out = text(await call({ brandColor: '#ffd400', bodyFont: { family: 'Inter' } }));
  assert.match(out, /Brand colour #ffd400/);
  assert.match(out, /has only 1\.\d:1 against the page/);
  assert.match(out, /--color-brand-200:\s+#ffd400;/);
  assert.match(out, /In BOTH dark-mode blocks/);
  assert.match(out, /--accent-fg:\s+var\(--color-brand-\d+\);/);
  assert.match(out, /--font-sans:\s+'Inter', system-ui, sans-serif;/);
  assert.match(out, /fonts\.googleapis\.com\/css2\?family=Instrument\+Serif/);
  assert.doesNotMatch(out, /✗/);
  assert.ok((await call({})).isError, 'needs at least one option');
  assert.ok((await call({ brandColor: 'blue' })).isError, 'rejects a colour that is not hex');
});

test('create_project applies a brand colour and fonts, or writes nothing', async () => {
  const client = await connect({ fileAccess: true });
  const base = mkdtempSync(join(tmpdir(), 'mws-test-'));
  try {
    const dir = join(base, 'branded');
    const result = await client.callTool({ name: 'create_project', arguments: {
      ...SITE, directory: dir, brandColor: '#2563eb', headingFont: { family: 'Fraunces' }, bodyFont: { family: 'Inter' },
    } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /Brand colour #2563eb[\s\S]*Lowest contrast of any accent text or button: \d+(\.\d)?:1/);
    const tokens = read(dir, 'css/tokens.css');
    assert.match(tokens, /--color-brand-600:\s+#2563eb;/);
    assert.match(tokens, /--accent-fg:\s+var\(--color-brand-/);
    assert.match(tokens, /--font-serif: 'Fraunces'/);
    for (const f of filesIn(dir).filter((f) => f.endsWith('.html'))) {
      assert.match(read(dir, f), /family=Fraunces&family=Inter:wght@400;500;600;700/, `${f} should load the brand fonts`);
    }
    assert.match(read(dir, 'CLAUDE.md'), /Brand colour:\*\* the accent tokens use a `--color-brand-\*` scale generated from #2563eb/);

    // Without brand options, tokens.css is the starter's.
    const plain = join(base, 'plain');
    await client.callTool({ name: 'create_project', arguments: { ...SITE, directory: plain } });
    assert.equal(read(plain, 'css/tokens.css'), readFileSync('template/css/tokens.css', 'utf8'));

    // An unusable font name is refused before anything is written.
    const bad = join(base, 'bad');
    const refused = await client.callTool({ name: 'create_project', arguments: { ...SITE, directory: bad, bodyFont: { family: 'Inter; color: red' } } });
    assert.ok(refused.isError);
    assert.ok(!existsSync(bad), 'nothing should be written');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('add-component prompt includes the conventions', async () => {
  const client = await connect({ fileAccess: false });
  const prompt = await client.getPrompt({ name: 'add-component', arguments: { name: 'pricing-card', purpose: 'Show a plan and price' } });
  const body = prompt.messages[0].content.text;
  assert.match(body, /\.pricing-card__element/);
  assert.match(body, /@layer reset, tokens, base, components, utilities/);
});

test('the stdio entry point works as an npm bin', async () => {
  const transport = new StdioClientTransport({ command: process.execPath, args: ['dist/entry/stdio.js'], stderr: 'ignore' });
  const client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(transport);
  try {
    assert.equal(client.getServerVersion().name, 'modern-web-starter');
    assert.match(client.getInstructions(), /Modern Web Starter/);
    const tools = (await client.listTools()).tools.map((t) => t.name);
    assert.ok(tools.includes('create_project'));
  } finally {
    await client.close();
  }
});
