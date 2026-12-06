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

test('local server has all tools; hosted server has no file tools', async () => {
  const local = await connect({ fileAccess: true });
  const hosted = await connect({ fileAccess: false });
  const names = async (c) => (await c.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(await names(local), ['check_css', 'create_project', 'find_token', 'read_docs']);
  assert.deepEqual(await names(hosted), ['check_css', 'find_token', 'read_docs']);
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
    const ok = await client.callTool({ name: 'create_project', arguments: { directory: dir } });
    assert.ok(!ok.isError, text(ok));
    for (const f of ['index.html', 'CLAUDE.md', 'AGENTS.md', 'README.md', 'LICENSE.md', '.gitignore', 'css/main.css', 'css/tokens.css', 'js/main.js', 'pages/landing.html', 'pages/components.html', 'images/placeholder.svg']) {
      assert.ok(existsSync(join(dir, f)), `missing ${f}`);
    }
    assert.ok(!existsSync(join(dir, 'site')), 'site/ should not be copied');
    assert.ok(!existsSync(join(dir, 'netlify.toml')), 'netlify.toml should not be copied');
    assert.ok(!existsSync(join(dir, 'gitignore')), 'gitignore should be renamed to .gitignore');
    assert.doesNotMatch(readFileSync(join(dir, 'README.md'), 'utf8'), /## The demo site/);
    assert.match(readFileSync(join(dir, 'LICENSE.md'), 'utf8'), /O'Saasy License/, 'new projects carry the starter licence');

    const again = await client.callTool({ name: 'create_project', arguments: { directory: dir } });
    assert.ok(again.isError);
    assert.match(text(again), /isn't empty/);

    const relative = await client.callTool({ name: 'create_project', arguments: { directory: 'my-site' } });
    assert.ok(relative.isError);
    assert.match(text(relative), /not an absolute path/);

    const file = join(base, 'a-file');
    writeFileSync(file, 'x');
    const onFile = await client.callTool({ name: 'create_project', arguments: { directory: file } });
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
    const result = await client.callTool({ name: 'create_project', arguments: { directory: dir } });
    assert.ok(!result.isError, text(result));
    const files = filesIn(dir);

    // The gallery illustrations are demo content: new projects get the placeholder instead.
    assert.ok(!files.some((f) => f.startsWith(join('images', 'gallery'))), 'images/gallery/ should not be copied');
    assert.ok(!files.includes(join('pages', 'gallery.html')), 'pages/gallery.html should not be copied');

    // Nothing points to the starter's author, apart from the licence holder.
    for (const f of files.filter((f) => /\.(html|css|js|md|svg)$/.test(f) && f !== 'LICENSE.md')) {
      assert.doesNotMatch(readFileSync(join(dir, f), 'utf8'), /Peter Kaizer|pdkaizer|Design Bytes/i, `${f} names the starter's author`);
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
