// The docs-to-Markdown converter that build-data.mjs uses for read_docs, and the Markdown it
// produced in data/docs. Run with `npm test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/core/server.js';
import { htmlToMarkdown, tableToMarkdown } from '../scripts/docs-markdown.mjs';

test('a table becomes a GFM table with a header and separator row', () => {
  const html = `<table>
    <thead><tr><th>Category</th><th>Examples</th></tr></thead>
    <tbody>
      <tr><td><code>--surface-*</code></td><td>Background colours &amp; elevation</td></tr>
      <tr><td><code>--text-*</code></td><td>Text colours</td></tr>
    </tbody>
  </table>`;
  assert.equal(tableToMarkdown(html), [
    '| Category | Examples |',
    '| --- | --- |',
    '| `--surface-*` | Background colours & elevation |',
    '| `--text-*` | Text colours |',
  ].join('\n'));
});

test('a cell that wraps across lines in the HTML stays on one row', () => {
  const html = `<table><thead><tr><th>Layer</th><th>Purpose</th></tr></thead><tbody>
    <tr><td><code>base</code></td><td>Element defaults,
      no classes</td></tr></tbody></table>`;
  assert.match(tableToMarkdown(html), /^\| `base` \| Element defaults, no classes \|$/m);
});

test('pipes inside a cell are escaped, so they stay in that cell', () => {
  const html = '<table><thead><tr><th>Syntax</th></tr></thead><tbody><tr><td><code>a | b</code></td></tr></tbody></table>';
  assert.match(tableToMarkdown(html), /^\| `a \\\| b` \|$/m);
});

test('without a <thead>, the first row is the header', () => {
  const html = '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table>';
  assert.equal(tableToMarkdown(html), '| A | B |\n| --- | --- |\n| 1 | 2 |');
});

test('short rows are padded, and an empty header cell is kept', () => {
  const html = '<table><thead><tr><th></th><th>Token</th></tr></thead><tbody><tr><td>x</td></tr></tbody></table>';
  assert.equal(tableToMarkdown(html), '|  | Token |\n| --- | --- |\n| x |  |');
});

test('a table with no body rows (filled in by JavaScript) is left out', () => {
  const html = '<p>Before</p><table><thead><tr><th>Token</th></tr></thead><tbody id="grid"><!-- JS --></tbody></table><p>After</p>';
  assert.equal(tableToMarkdown(html), '');
  assert.equal(htmlToMarkdown(html), 'Before\n\nAfter\n');
});

test('text around a table, and code blocks, convert as before', () => {
  const html = `<h2>Layers</h2><p>The <code>base</code> layer.</p>
    <table><thead><tr><th>Layer</th></tr></thead><tbody><tr><td>reset</td></tr></tbody></table>
    <pre><code>@layer reset, base;</code></pre><ul><li>One</li><li>Two</li></ul>`;
  assert.equal(htmlToMarkdown(html), [
    '## Layers',
    '',
    'The `base` layer.',
    '',
    '| Layer |',
    '| --- |',
    '| reset |',
    '',
    '```',
    '@layer reset, base;',
    '```',
    '',
    '- One',
    '- Two',
    '',
  ].join('\n'));
});

// Every table in the generated docs is a well-formed GFM table: a header, a separator with the
// same number of columns, and rows with no blank lines between them.
test('read_docs serves real Markdown tables on every docs page', async () => {
  const server = createServer({ fileAccess: false });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const cells = (line) => line.replace(/\\\|/g, '').split('|').length - 2;
  const pages = readdirSync('data/docs').filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
  let tables = 0;
  for (const page of pages) {
    const result = await client.callTool({ name: 'read_docs', arguments: { page } });
    const lines = result.content.map((c) => c.text).join('\n').split('\n');
    lines.forEach((line, i) => {
      if (!/^\| (---|:?-+:?)( \| -+)* \|$/.test(line)) return;
      tables++;
      const header = lines[i - 1];
      assert.match(header, /^\|.*\|$/, `${page}: header row above the separator`);
      assert.equal(cells(line), cells(header), `${page}: separator matches the header's columns`);
      for (let j = i + 1; j < lines.length && lines[j] !== ''; j++) {
        assert.match(lines[j], /^\|.*\|$/, `${page}: table row`);
        assert.equal(cells(lines[j]), cells(header), `${page}: row has the header's columns: ${lines[j]}`);
      }
    });
    // The old output: rows ending in " |" with no leading pipe
    assert.doesNotMatch(lines.join('\n'), /^[^|\n`][^\n]* \| [^\n]* \|$/m, `${page}: no flattened table rows`);
  }
  assert.ok(tables >= 10, `expected the docs' tables, found ${tables}`);
  await client.close();
});

test('the generated docs have no table left with only a header', () => {
  for (const f of readdirSync('data/docs').filter((n) => n.endsWith('.md'))) {
    const md = readFileSync(join('data/docs', f), 'utf8');
    assert.doesNotMatch(md, /^\|.*\|\n\| --- [^\n]*\|\n(\n|$)/m, `${f}: header and separator with no rows`);
  }
});
