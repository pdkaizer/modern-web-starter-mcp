// get_starter and /starter.zip: the hosted way to start a project. The zip
// must hold exactly what create_project writes for the same details.
// Run with `npm test` (builds first). Uses the system unzip.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/core/server.js';
import { createProject } from '../dist/core/create-project.js';
import { crc32, zip } from '../dist/core/zip.js';
import { encodeSite } from '../dist/core/starter.js';
import { handleStarterRequest } from '../dist/entry/http.js';
import { config } from '../netlify/functions/starter.mjs';

const ORIGIN = 'https://mcp.example.test';
const SITE = {
  siteName: 'Harbour & Pine',
  tagline: 'Boats <and> things',
  navItems: [{ label: 'About' }, { label: 'Journal', layout: 'article' }],
  brandColor: '#2f6f4f',
  secondaryColor: '#c2410c',
  headingFont: { family: 'Fraunces' },
};

async function hosted() {
  const server = createServer({ fileAccess: false, origin: ORIGIN });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(b), client.connect(a)]);
  return client;
}

const text = (result) => result.content.map((c) => c.text).join('\n');
const tmp = () => mkdtempSync(join(tmpdir(), 'mws-starter-'));

function tree(dir) {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return new Map(walk(dir).map((f) => [relative(dir, f), readFileSync(f)]));
}

async function download(url) {
  const response = await handleStarterRequest(new Request(url));
  return { response, bytes: new Uint8Array(await response.arrayBuffer()) };
}

test('zip: crc32 matches the standard check value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('zip: unzip reads back every file, text and binary', () => {
  const dir = tmp();
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255]);
  writeFileSync(join(dir, 'a.zip'), zip(new Map([['site/index.html', '<h1>Café</h1>\n'.repeat(50)], ['site/images/x.png', png]])));
  execFileSync('unzip', ['-q', 'a.zip'], { cwd: dir });
  assert.equal(readFileSync(join(dir, 'site/index.html'), 'utf8'), '<h1>Café</h1>\n'.repeat(50));
  assert.deepEqual(new Uint8Array(readFileSync(join(dir, 'site/images/x.png'))), png);
  assert.throws(() => zip(new Map([['../evil', 'x']])), /Unsafe path/);
  rmSync(dir, { recursive: true });
});

test('get_starter: hosted only; returns a download link and unpack commands', async () => {
  const local = createServer({ fileAccess: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const localClient = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([local.connect(b), localClient.connect(a)]);
  assert.ok(!(await localClient.listTools()).tools.some((t) => t.name === 'get_starter'));

  const client = await hosted();
  const reply = text(await client.callTool({ name: 'get_starter', arguments: SITE }));
  assert.match(reply, new RegExp(`^Harbour & Pine is ready to download \\(\\d+ files\\): ${ORIGIN}/starter\\.zip\\?site=`));
  assert.match(reply, /curl -fsSL -o harbour-and-pine\.zip ".*" && unzip -q harbour-and-pine\.zip && rm harbour-and-pine\.zip/);
  assert.match(reply, /tar -xf harbour-and-pine\.zip/);
  assert.match(reply, /pages\/journal\.html — Journal \(copy of the article layout/);
  assert.match(reply, /Brand colour #2f6f4f/);
  assert.match(reply, /Secondary colour #c2410c/);
  assert.match(reply, /Fonts:/);
  assert.match(reply, /Logo: none yet[\s\S]*logo-and-icons/);
});

test('/starter.zip holds exactly what create_project writes', async () => {
  const client = await hosted();
  const url = text(await client.callTool({ name: 'get_starter', arguments: SITE })).match(/https:\/\/\S+/)[0];
  const { response, bytes } = await download(url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/zip');
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="harbour-and-pine.zip"');

  const dir = tmp();
  writeFileSync(join(dir, 'site.zip'), bytes);
  execFileSync('unzip', ['-q', 'site.zip'], { cwd: dir });
  const fromZip = tree(join(dir, 'harbour-and-pine'));
  const local = join(dir, 'local');
  createProject(local, SITE, { brandColor: SITE.brandColor, secondaryColor: SITE.secondaryColor, fonts: { heading: SITE.headingFont } });
  const fromCreate = tree(local);

  assert.deepEqual([...fromZip.keys()].sort(), [...fromCreate.keys()].sort());
  for (const [path, contents] of fromCreate) assert.ok(contents.equals(fromZip.get(path)), `${path} differs`);
  assert.ok(fromZip.has('.gitignore'));
  assert.match(fromZip.get('index.html').toString(), /Harbour &amp; Pine/);
  assert.match(fromZip.get('css/tokens.css').toString(), /--color-brand-2-/);
  rmSync(dir, { recursive: true });
});

test('get_starter refuses details create_project would refuse', async () => {
  const client = await hosted();
  const clash = await client.callTool({ name: 'get_starter', arguments: { siteName: 'X', navItems: [{ label: 'About' }, { label: 'about' }] } });
  assert.ok(clash.isError);
  const badColour = await client.callTool({ name: 'get_starter', arguments: { siteName: 'X', navItems: [{ label: 'About' }], brandColor: 'blue' } }).catch((e) => e);
  assert.ok(badColour instanceof Error || badColour.isError);
});

test('/starter.zip: bad links get a 400 a person can act on; only GET and HEAD', async () => {
  const missing = await handleStarterRequest(new Request(`${ORIGIN}/starter.zip`));
  assert.equal(missing.status, 400);
  assert.match(await missing.text(), /Missing the site details.*get_starter/);

  const damaged = await handleStarterRequest(new Request(`${ORIGIN}/starter.zip?site=not-json`));
  assert.equal(damaged.status, 400);
  assert.match(await damaged.text(), /damaged/);

  const invalid = await handleStarterRequest(new Request(`${ORIGIN}/starter.zip?site=${encodeSite({ siteName: 'X', navItems: [] })}`));
  assert.equal(invalid.status, 400);
  assert.match(await invalid.text(), /aren't valid \(navItems/);

  const xss = await handleStarterRequest(new Request(`${ORIGIN}/starter.zip?site=${encodeSite({ siteName: 'X', navItems: [{ label: 'A' }], brandColor: '"><script>' })}`));
  assert.equal(xss.status, 400);

  const head = await handleStarterRequest(new Request(`${ORIGIN}/starter.zip?site=${encodeSite({ siteName: 'X', navItems: [{ label: 'A' }] })}`, { method: 'HEAD' }));
  assert.equal(head.status, 200);
  assert.ok(Number(head.headers.get('content-length')) > 10000);

  const post = await handleStarterRequest(new Request(`${ORIGIN}/starter.zip`, { method: 'POST' }));
  assert.equal(post.status, 405);
});

test('Netlify function: /starter.zip with a tighter rate limit', () => {
  assert.equal(config.path, '/starter.zip');
  assert.ok(config.rateLimit.windowLimit > 0 && config.rateLimit.windowLimit <= 20);
  assert.deepEqual(config.rateLimit.aggregateBy, ['ip', 'domain']);
});

test('create_project and get_starter ask the assistant to offer a preview, with a fallback without Node', async () => {
  const preview = (reply, folder) => {
    assert.match(reply, /Preview: offer to start a local server now/);
    assert.match(reply, new RegExp(`cd "${folder.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}" && npx serve \\.`));
    assert.match(reply, /python3 -m http\.server 8000/);
    assert.match(reply, /Don't suggest opening index\.html/);
    assert.doesNotMatch(reply, /Next steps:/);
  };
  preview(text(await (await hosted()).callTool({ name: 'get_starter', arguments: { siteName: 'Test Bakery', navItems: [{ label: 'Menu' }] } })), 'test-bakery');

  const server = createServer({ fileAccess: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(b), client.connect(a)]);
  const base = tmp();
  const directory = join(base, 'test bakery');
  preview(text(await client.callTool({ name: 'create_project', arguments: { directory, siteName: 'Test Bakery', navItems: [{ label: 'Menu' }] } })), directory);
  rmSync(base, { recursive: true });
});
