// Logo and icons in create_project, through a real MCP client, plus the pure
// helpers in icons.ts. Run with `npm test` (builds first).

import { test } from 'node:test';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/core/server.js';
import { initials, monogramSvg, iconsFromImage, iconsFromMonogram } from '../dist/core/icons.js';

async function connect() {
  const server = createServer({ fileAccess: true });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

const text = (result) => result.content.map((c) => c.text).join('\n');
const read = (dir, f) => readFileSync(join(dir, f), 'utf8');
const htmlFiles = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name.endsWith('.html')).map((e) => relative(dir, join(e.parentPath ?? e.path, e.name)));
const ownPages = ['index.html', 'pages/about.html'];

// The images in a .ico: [size, PNG bytes] for each entry
function icoImages(buffer) {
  assert.equal(buffer.readUInt16LE(2), 1, 'type should be icon');
  return Array.from({ length: buffer.readUInt16LE(4) }, (_, i) => {
    const e = 6 + 16 * i;
    const png = buffer.subarray(buffer.readUInt32LE(e + 12), buffer.readUInt32LE(e + 12) + buffer.readUInt32LE(e + 8));
    return [buffer.readUInt8(e), png];
  });
}
const pngSize = (b) => [b.readUInt32BE(16), b.readUInt32BE(20)];
const isPng = (b) => b.readUInt32BE(0) === 0x89504e47;

// Every local href and src in the project resolves
function brokenLinks(dir) {
  const problems = [];
  for (const page of htmlFiles(dir)) {
    for (const [, url] of read(dir, page).matchAll(/\s(?:href|src)="([^"#]+)/g)) {
      if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
      if (!existsSync(join(dirname(join(dir, page)), url))) problems.push(`${page}: ${url}`);
    }
  }
  return problems;
}

function checkIconSet(dir, { svg = true } = {}) {
  const ico = icoImages(readFileSync(join(dir, 'favicon.ico')));
  assert.deepEqual(ico.map(([size, png]) => [size, ...pngSize(png)]), [[16, 16, 16], [32, 32, 32], [48, 48, 48]]);
  assert.ok(ico.every(([, png]) => isPng(png)));
  const apple = readFileSync(join(dir, 'apple-touch-icon.png'));
  assert.ok(isPng(apple));
  assert.deepEqual(pngSize(apple), [180, 180]);
  assert.equal(existsSync(join(dir, 'favicon.svg')), svg);
  for (const f of ['favicon.ico', 'apple-touch-icon.png']) {
    assert.ok(!readFileSync(join(dir, f)).equals(readFileSync(join('template', f))), `${f} should replace the starter's placeholder`);
  }
}

test('initials and monogram', () => {
  assert.equal(initials('Northlight Studio'), 'NS');
  assert.equal(initials('acme'), 'A');
  assert.equal(initials('Café & Co'), 'CC');
  assert.equal(initials('the 3 bears'), 'T3');
  assert.equal(initials('★★★'), '•');
  // White letters on a dark colour, near-black on a light one
  assert.match(monogramSvg('Acme', '#2563eb'), /fill="#2563eb"[\s\S]*fill="#ffffff"[^>]*>A</);
  assert.match(monogramSvg('Acme', '#ffd400'), /fill="#0d0d0d"/);
  assert.match(monogramSvg('A <b>', '#000000'), /fill="#ffffff"[^>]*>AB</, 'only letters, escaped');
  assert.doesNotMatch(monogramSvg('Acme', '#000', { rounded: false }), /rx=/);
  assert.throws(() => iconsFromImage({ bytes: new Uint8Array(4), type: 'webp' }), /svg, png, jpg, jpeg, gif/);
});

test('create_project replaces the placeholder icons with the site\'s initials in the brand colour', async () => {
  const client = await connect();
  const base = mkdtempSync(join(tmpdir(), 'mws-icons-'));
  try {
    const dir = join(base, 'site');
    const result = await client.callTool({ name: 'create_project', arguments: { directory: dir, siteName: 'Northlight Studio', navItems: [{ label: 'About' }], brandColor: '#2563eb' } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /Icons \(favicon\.ico, favicon\.svg and apple-touch-icon\.png\):\n  A placeholder: "NS" on #2563eb/);
    checkIconSet(dir);
    assert.match(read(dir, 'favicon.svg'), /fill="#2563eb"[\s\S]*>NS<\/text>/);
    assert.match(read(dir, 'CLAUDE.md'), /\*\*Icons:\*\* `favicon\.ico`, `favicon\.svg` and `apple-touch-icon\.png` at the root are a placeholder of the site's initials/);
    assert.deepEqual(brokenLinks(dir), []);

    // Without a brand colour, the monogram uses the starter's amber.
    const plain = join(base, 'plain');
    const plainResult = await client.callTool({ name: 'create_project', arguments: { directory: plain, siteName: 'Acme', navItems: [{ label: 'About' }] } });
    assert.match(text(plainResult), /A placeholder: "A" on #d97706/);
    // No logo: the nav shows the name, as before.
    for (const page of ownPages) {
      assert.match(read(plain, page), /<a href="[^"]*" class="site-nav__logo">Acme<\/a>/, page);
      assert.doesNotMatch(read(plain, page), /site-nav__mark/, page);
    }
    assert.doesNotMatch(read(plain, 'CLAUDE.md'), /\*\*Logo:\*\*/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project puts a square logo beside the name and makes the icons from it', async () => {
  const client = await connect();
  const base = mkdtempSync(join(tmpdir(), 'mws-icons-'));
  try {
    const logo = join(base, 'Mark.SVG');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#2563eb"/></svg>';
    writeFileSync(logo, svg);
    const dir = join(base, 'site');
    const result = await client.callTool({ name: 'create_project', arguments: { directory: dir, siteName: 'Acme & Co', navItems: [{ label: 'About' }], logo: { source: logo } } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /Logo:\n  images\/logo\.svg in the nav on every page, beside the site name\.\n  It shows as it is in dark mode too/);
    assert.match(text(result), /Icons \(favicon\.ico, favicon\.svg and apple-touch-icon\.png\):\n  Made from the logo\./);

    assert.equal(read(dir, 'images/logo.svg'), svg);
    assert.equal(read(dir, 'favicon.svg'), svg);
    checkIconSet(dir);
    assert.match(read(dir, 'index.html'), /<a href="index\.html" class="site-nav__logo site-nav__logo--with-mark">\n\s+<img class="site-nav__mark" src="images\/logo\.svg" alt="" width="40" height="40">\n\s+Acme &amp; Co\n\s+<\/a>/);
    assert.match(read(dir, 'pages/about.html'), /<a href="\.\.\/index\.html" class="site-nav__logo site-nav__logo--with-mark">\n\s+<img class="site-nav__mark" src="\.\.\/images\/logo\.svg" alt=""/);
    assert.match(read(dir, 'CLAUDE.md'), /\*\*Logo:\*\* `images\/logo\.svg` is in the nav on your pages\n  \(`\.site-nav__logo--with-mark`/);
    assert.deepEqual(brokenLinks(dir), []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project shows a wordmark on its own, with a dark version, and keeps a monogram icon', async () => {
  const client = await connect();
  const base = mkdtempSync(join(tmpdir(), 'mws-icons-'));
  try {
    const wordmark = (fill) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40"><rect width="160" height="40" fill="${fill}"/></svg>`;
    writeFileSync(join(base, 'light.svg'), wordmark('#111111'));
    writeFileSync(join(base, 'dark.svg'), wordmark('#eeeeee'));
    const dir = join(base, 'site');
    const result = await client.callTool({ name: 'create_project', arguments: {
      directory: dir, siteName: 'Northlight', navItems: [{ label: 'About' }],
      logo: { source: join(base, 'light.svg'), darkSource: join(base, 'dark.svg'), includesName: true },
    } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /images\/logo\.svg \(light mode\) and images\/logo-dark\.svg \(dark mode\) in the nav on every page, on its own, with the site name as screen-reader text\./);
    assert.doesNotMatch(text(result), /It shows as it is in dark mode/);
    // A wide logo doesn't make a good icon, so the icons are a monogram.
    assert.match(text(result), /A placeholder: "N" on #d97706/);

    for (const page of ownPages) {
      const html = read(dir, page);
      const prefix = page === 'index.html' ? '' : '../';
      assert.match(html, new RegExp(`class="site-nav__logo site-nav__logo--mark-only">\\n\\s+<img class="site-nav__mark site-nav__mark--light" src="${prefix}images/logo\\.svg" alt="" width="160" height="40">\\n\\s+<img class="site-nav__mark site-nav__mark--dark" src="${prefix}images/logo-dark\\.svg" alt="" width="160" height="40">\\n\\s+<span class="sr-only">Northlight</span>`), page);
    }
    assert.equal(read(dir, 'images/logo-dark.svg'), wordmark('#eeeeee'));
    assert.deepEqual(brokenLinks(dir), []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project makes the icons from a PNG favicon, without an SVG version', async () => {
  const client = await connect();
  const base = mkdtempSync(join(tmpdir(), 'mws-icons-'));
  try {
    const png = join(base, 'icon.png');
    writeFileSync(png, iconsFromMonogram('Q', '#7c3aed').appleTouch);
    const dir = join(base, 'site');
    const result = await client.callTool({ name: 'create_project', arguments: {
      directory: dir, siteName: 'Acme', navItems: [{ label: 'About' }], favicon: png,
    } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /Icons \(favicon\.ico and apple-touch-icon\.png\):\n  Made from the icon file\.\n  The icon file is not an SVG, so there is no favicon\.svg/);
    checkIconSet(dir, { svg: false });
    for (const page of htmlFiles(dir)) {
      const html = read(dir, page);
      assert.doesNotMatch(html, /favicon\.svg/, `${page} should not link to favicon.svg`);
      assert.match(html, /<link rel="icon" href="[^"]*favicon\.ico" sizes="32x32">/, page);
    }
    assert.match(read(dir, 'CLAUDE.md'), /\*\*Icons:\*\* `favicon\.ico` and `apple-touch-icon\.png` at the root are made from your icon/);
    assert.deepEqual(brokenLinks(dir), []);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project refuses unusable logo and favicon files and writes nothing', async () => {
  const client = await connect();
  const base = mkdtempSync(join(tmpdir(), 'mws-icons-'));
  try {
    writeFileSync(join(base, 'icon.webp'), 'RIFF');
    writeFileSync(join(base, 'notes.txt'), 'hello');
    writeFileSync(join(base, 'broken.png'), 'not a png');
    const dir = join(base, 'site');
    const cases = [
      [{ favicon: join(base, 'icon.webp') }, /icon\.webp can't be made into a favicon\. Use svg, png, jpg, jpeg, gif/],
      [{ favicon: 'icon.png' }, /not an absolute path/],
      [{ favicon: join(base, 'missing.png') }, /doesn't exist/],
      [{ logo: { source: join(base, 'missing.svg') } }, /The logo file .* doesn't exist/],
      [{ logo: { source: join(base, 'notes.txt') } }, /notes\.txt isn't a web image/],
      [{ logo: { source: join(base, 'broken.png') } }, /Couldn't read the width and height of broken\.png/],
      [{ logo: { source: 'logo.svg' } }, /not an absolute path/],
    ];
    for (const [args, message] of cases) {
      const result = await client.callTool({ name: 'create_project', arguments: { directory: dir, siteName: 'Acme', navItems: [{ label: 'About' }], ...args } });
      assert.ok(result.isError, `expected an error for ${JSON.stringify(args)}`);
      assert.match(text(result), message);
      assert.ok(!existsSync(dir), `nothing should be written for ${JSON.stringify(args)}`);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project tells the assistant to ask about a logo and an icon', async () => {
  const client = await connect();
  const tool = (await client.listTools()).tools.find((t) => t.name === 'create_project');
  assert.match(tool.description, /Ask too whether they have a logo file/);
  assert.ok(tool.inputSchema.properties.logo && tool.inputSchema.properties.favicon);
  assert.ok(!tool.inputSchema.required.includes('logo') && !tool.inputSchema.required.includes('favicon'));
});

test('the PNG icons draw the initials even on a machine with no system fonts', () => {
  // The hosted server's machines have no fonts: the letters must come from assets/fonts/.
  const { Resvg } = createRequire(import.meta.url)('@resvg/resvg-js');
  const plain = new Resvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#2f6f4f"/></svg>',
    { fitTo: { mode: 'width', value: 180 }, font: { loadSystemFonts: false } }).render().asPng();
  process.env.MWS_NO_SYSTEM_FONTS = '1';
  try {
    const icons = iconsFromMonogram('Harbour & Pine', '#2f6f4f');
    assert.ok(!Buffer.from(icons.appleTouch).equals(plain), 'apple-touch-icon.png is a plain square: the initials are missing');
    assert.ok(icons.appleTouch.length > plain.length + 500, 'the letters add detail to the PNG');
    // favicon.svg is drawn by browsers, so it keeps the system fonts.
    assert.match(icons.svg, /font-family="system-ui/);
  } finally {
    delete process.env.MWS_NO_SYSTEM_FONTS;
  }
});
