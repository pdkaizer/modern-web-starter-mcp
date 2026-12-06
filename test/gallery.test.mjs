// Gallery tests: image sizes, alt text, the markup tools and add_gallery.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/core/server.js';
import { checkAlt, imageSize, LIGHTBOX } from '../dist/core/gallery.js';

async function connect({ fileAccess }) {
  const server = createServer({ fileAccess });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}
const text = (result) => result.content.map((c) => c.text).join('\n');

// ── Tiny but valid image files ────────────────────────────────────────────────
const u16be = (n) => [n >> 8, n & 255];
const u32be = (n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const png = (w, h) => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ...Buffer.from('IHDR'), ...u32be(w), ...u32be(h), 8, 6, 0, 0, 0]);
const gif = (w, h) => Buffer.from([...Buffer.from('GIF89a'), w & 255, w >> 8, h & 255, h >> 8, 0, 0, 0]);
function jpeg(w, h, orientation) {
  const parts = [0xff, 0xd8];
  if (orientation) {
    // APP1 Exif with a little-endian TIFF header and one IFD entry: Orientation (0x0112)
    const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, orientation, 0, 0, 0, 0, 0, 0, 0];
    const body = [...Buffer.from('Exif\0\0'), ...tiff];
    parts.push(0xff, 0xe1, ...u16be(body.length + 2), ...body);
  }
  parts.push(0xff, 0xc0, ...u16be(17), 8, ...u16be(h), ...u16be(w), 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9);
  return Buffer.from(parts);
}
const webp = (w, h) => {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0); b.write('WEBP', 8); b.write('VP8X', 12);
  b.writeUIntLE(w - 1, 24, 3); b.writeUIntLE(h - 1, 27, 3);
  return b;
};
const avif = (w, h) => Buffer.from([...u32be(20), ...Buffer.from('ftypavif'), 0, 0, 0, 0, ...Buffer.from('mif1'),
  ...u32be(20), ...Buffer.from('ispe'), 0, 0, 0, 0, ...u32be(w), ...u32be(h)]);

test('imageSize reads every web image type, including sideways phone photos', () => {
  assert.deepEqual(imageSize(png(1200, 800)), { width: 1200, height: 800 });
  assert.deepEqual(imageSize(gif(320, 240)), { width: 320, height: 240 });
  assert.deepEqual(imageSize(jpeg(4032, 3024)), { width: 4032, height: 3024 });
  assert.deepEqual(imageSize(jpeg(4032, 3024, 6)), { width: 3024, height: 4032 }, 'EXIF orientation 6 is shown rotated');
  assert.deepEqual(imageSize(jpeg(4032, 3024, 3)), { width: 4032, height: 3024 }, 'orientation 3 is upside down, same shape');
  assert.deepEqual(imageSize(webp(1600, 900)), { width: 1600, height: 900 });
  assert.deepEqual(imageSize(avif(2000, 1000)), { width: 2000, height: 1000 });
  assert.deepEqual(imageSize(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"></svg>')), { width: 300, height: 150 });
  assert.deepEqual(imageSize(Buffer.from('<svg viewBox="0 0 1200 800" xmlns="http://www.w3.org/2000/svg"></svg>')), { width: 1200, height: 800 });
  assert.deepEqual(imageSize(Buffer.from('<svg viewBox="0 0 1200 800" width="600"></svg>')), { width: 600, height: 400 });
  assert.deepEqual(imageSize(readFileSync('template/images/placeholder.svg')), { width: 1200, height: 800 });
  assert.throws(() => imageSize(Buffer.from('not an image'), 'notes.txt'), /Couldn't read the width and height of notes\.txt/);
  assert.throws(() => imageSize(Buffer.from('<svg width="100%"></svg>'), 'fluid.svg'), /Couldn't read/);
});

test('alt text is required, and must describe the image', () => {
  assert.equal(checkAlt({ alt: '  Two hikers on a ridge at sunset ' }, 'IMG_2041.jpg'), 'Two hikers on a ridge at sunset');
  assert.equal(checkAlt({ decorative: true }, 'texture.png'), '');
  assert.throws(() => checkAlt({}, 'beach.jpg'), /beach\.jpg has no alt text/);
  assert.throws(() => checkAlt({ alt: '   ' }, 'beach.jpg'), /no alt text/);
  for (const alt of ['beach.jpg', 'beach', 'Image', 'photo 3', 'IMG_2041', 'DSC 0042', 'untitled']) {
    assert.throws(() => checkAlt({ alt }, 'photos/beach.jpg'), /doesn't describe the image/, alt);
  }
});

test('gallery_markup returns the gallery and lightbox, on the hosted server too', async () => {
  const client = await connect({ fileAccess: false });
  const out = text(await client.callTool({ name: 'gallery_markup', arguments: {
    square: true,
    images: [
      { src: '../images/gallery/ridge.jpg', width: 1200, height: 800, alt: 'Two hikers on a ridge at "golden hour"', caption: 'Ridge walk' },
      { src: '../images/gallery/texture.png', width: 800, height: 800, decorative: true },
    ],
  } }));
  assert.match(out, /<div class="gallery gallery--square" data-gallery>/);
  assert.match(out, /<img class="gallery__image" src="\.\.\/images\/gallery\/ridge\.jpg" alt="Two hikers on a ridge at &quot;golden hour&quot;" width="1200" height="800" loading="lazy" decoding="async">/);
  assert.match(out, /<figcaption class="gallery__caption">Ridge walk<\/figcaption>/);
  assert.match(out, /src="\.\.\/images\/gallery\/texture\.png" alt=""/);
  assert.match(out, /<dialog class="lightbox"/);
  const refused = await client.callTool({ name: 'gallery_markup', arguments: { images: [{ src: 'a.jpg', width: 10, height: 10 }] } });
  assert.ok(refused.isError);
  assert.match(text(refused), /a\.jpg has no alt text/);
});

test('the lightbox matches the starter\'s', () => {
  const page = readFileSync('template/pages/components.html', 'utf8');
  const starter = page.match(/[ \t]*<!-- Lightbox: opened[\s\S]*?<\/dialog>/)[0];
  assert.equal(LIGHTBOX, starter);
});

test('add_gallery builds a gallery page from the user\'s images and links it', async () => {
  const client = await connect({ fileAccess: true });
  const base = mkdtempSync(join(tmpdir(), 'mws-gallery-'));
  try {
    const dir = join(base, 'site');
    const made = await client.callTool({ name: 'create_project', arguments: { directory: dir, siteName: 'Trail Notes', navItems: [{ label: 'About' }] } });
    assert.ok(!made.isError, text(made));

    const photos = join(base, 'photos');
    mkdirSync(photos);
    const put = (name, bytes) => { const p = join(photos, name); writeFileSync(p, bytes); return p; };
    const images = [
      { source: put('Ridge Walk.JPG', jpeg(4032, 3024, 6)), alt: 'Two hikers on a ridge at sunset', caption: 'Ridge walk' },
      { source: put('ridge-walk.jpg', jpeg(1600, 1200)), alt: 'A cairn beside a narrow path' },
      { source: put('map.svg', Buffer.from('<svg viewBox="0 0 900 600" xmlns="http://www.w3.org/2000/svg"></svg>')), alt: 'Hand-drawn map of the route' },
    ];

    const result = await client.callTool({ name: 'add_gallery', arguments: { projectDirectory: dir, images, title: 'Photos', intro: 'From the summer.' } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /images\/gallery\/ridge-walk\.jpg \(3024×4032/);
    assert.match(text(result), /images\/gallery\/ridge-walk-2\.jpg \(1600×1200/, 'a clashing file name gets a number');

    // The images are copied, byte for byte.
    assert.deepEqual(readdirSync(join(dir, 'images', 'gallery')).sort(), ['map.svg', 'ridge-walk-2.jpg', 'ridge-walk.jpg']);
    assert.deepEqual(readFileSync(join(dir, 'images/gallery/ridge-walk.jpg')), readFileSync(images[0].source));

    // The page: the site's name, the gallery with real sizes and alt text, the lightbox.
    const page = readFileSync(join(dir, 'pages/photos.html'), 'utf8');
    assert.match(page, /<title>Photos — Trail Notes<\/title>/);
    assert.match(page, /<h1 class="page-header__title">Photos<\/h1>/);
    assert.match(page, /<p class="page-header__lead">From the summer\.<\/p>/);
    assert.match(page, /src="\.\.\/images\/gallery\/ridge-walk\.jpg" alt="Two hikers on a ridge at sunset" width="3024" height="4032"/);
    assert.match(page, /src="\.\.\/images\/gallery\/map\.svg" alt="Hand-drawn map of the route" width="900" height="600"/);
    assert.equal((page.match(/<dialog class="lightbox"/g) ?? []).length, 1);
    assert.match(page, /href="\.\.\/css\/main\.css"/);
    assert.match(page, /src="\.\.\/js\/main\.js"/);

    // Linked from every page the user owns; the examples are left alone.
    assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /<li><a href="pages\/photos\.html" class="site-nav__link">Photos<\/a><\/li>/);
    assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /<a href="pages\/photos\.html" class="site-footer__link">Photos<\/a>/);
    for (const p of ['pages/about.html', 'pages/photos.html']) {
      assert.match(readFileSync(join(dir, p), 'utf8'), /<li><a href="photos\.html" class="site-nav__link">Photos<\/a><\/li>/, p);
    }
    assert.doesNotMatch(readFileSync(join(dir, 'pages/examples/landing.html'), 'utf8'), /photos\.html/);

    // Every local link and asset on the new page resolves.
    for (const [, url] of page.matchAll(/\s(?:href|src)="([^"#]+)/g)) {
      if (/^[a-z]+:/i.test(url)) continue;
      assert.ok(existsSync(join(dirname(join(dir, 'pages/photos.html')), url)), `pages/photos.html: ${url}`);
    }

    // Never overwrites: the same page again is refused, and nothing changes.
    const before = readFileSync(join(dir, 'index.html'), 'utf8');
    const again = await client.callTool({ name: 'add_gallery', arguments: { projectDirectory: dir, images: images.slice(0, 1), title: 'Photos' } });
    assert.ok(again.isError);
    assert.match(text(again), /pages\/photos\.html already exists/);
    assert.equal(readFileSync(join(dir, 'index.html'), 'utf8'), before);
    assert.equal(readdirSync(join(dir, 'images', 'gallery')).length, 3);

    // Missing alt text is refused before anything is written.
    const noAlt = await client.callTool({ name: 'add_gallery', arguments: { projectDirectory: dir, title: 'More', images: [images[0], { source: images[1].source }] } });
    assert.ok(noAlt.isError);
    assert.match(text(noAlt), /ridge-walk\.jpg has no alt text/);
    assert.ok(!existsSync(join(dir, 'pages/more.html')));
    assert.equal(readdirSync(join(dir, 'images', 'gallery')).length, 3, 'no images copied');

    // Not an image, and not a project
    const notImage = await client.callTool({ name: 'add_gallery', arguments: { projectDirectory: dir, title: 'Docs', images: [{ source: put('notes.txt', Buffer.from('hi')), alt: 'Notes' }] } });
    assert.match(text(notImage), /isn't a web image/);
    const notProject = await client.callTool({ name: 'add_gallery', arguments: { projectDirectory: photos, images: images.slice(0, 1) } });
    assert.match(text(notProject), /doesn't look like a Modern Web Starter project/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('add_gallery is local only', async () => {
  const hosted = await connect({ fileAccess: false });
  const names = (await hosted.listTools()).tools.map((t) => t.name);
  assert.ok(!names.includes('add_gallery'));
  assert.ok(names.includes('gallery_markup'));
});
