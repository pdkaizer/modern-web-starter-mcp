// scripts/build-data.mjs: a failed check must leave the existing data/ and
// template/ exactly as they were. Runs the real script against small fake
// source repos, with OUT_DIR pointing at a temporary folder.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const SCRIPT = resolve('scripts/build-data.mjs');
const NOTES = '# CLAUDE.md\n\nheader\n\n## Rules\n\nSame in both.\n';
const DOC_PAGES = ['index', 'layers', 'tokens', 'dark-mode', 'container-queries', 'logo-and-icons'];
const page = (main = true) => `<html><head><title>T</title></head><body>${main ? '<main><h1>T</h1></main>' : '<div></div>'}</body></html>`;

function repo(base, name, files) {
  const dir = join(base, name);
  for (const [path, contents] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), contents);
  }
  const git = (...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], { stdio: 'pipe' });
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  return dir;
}

/** An output folder with existing data/ and template/, as after an earlier build. */
function existingOutput(base) {
  const out = join(base, 'out');
  mkdirSync(join(out, 'data'), { recursive: true });
  mkdirSync(join(out, 'template'), { recursive: true });
  writeFileSync(join(out, 'data', 'tokens.json'), 'previous data');
  writeFileSync(join(out, 'template', 'index.html'), 'previous template');
  return out;
}

function build(starter, docs, out) {
  return spawnSync(process.execPath, [SCRIPT], { encoding: 'utf8', env: { ...process.env, STARTER_DIR: starter, DOCS_DIR: docs, OUT_DIR: out } });
}

function assertUntouched(out) {
  assert.deepEqual(readdirSync(out).sort(), ['data', 'template'], 'no staging folder left behind');
  assert.deepEqual(readdirSync(join(out, 'data')), ['tokens.json']);
  assert.deepEqual(readdirSync(join(out, 'template')), ['index.html']);
  assert.equal(readFileSync(join(out, 'data', 'tokens.json'), 'utf8'), 'previous data');
  assert.equal(readFileSync(join(out, 'template', 'index.html'), 'utf8'), 'previous template');
}

const docsRepo = (base, { main = true } = {}) =>
  repo(base, 'docs', Object.fromEntries(DOC_PAGES.map((p) => [`${p}.html`, page(main)])));
const realTokens = readFileSync('template/css/tokens.css', 'utf8');

test('build:data: a tokens.css check fails → data/ and template/ untouched', () => {
  const base = mkdtempSync(join(tmpdir(), 'mws-build-'));
  const starter = repo(base, 'starter', { 'CLAUDE.md': NOTES, 'AGENTS.md': NOTES, 'css/tokens.css': ':root { --x: 1px; }\n' });
  const out = existingOutput(base);
  const result = build(starter, docsRepo(base), out);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /section banners/);
  assertUntouched(out);
  rmSync(base, { recursive: true });
});

test('build:data: a docs page has no <main> → data/ and template/ untouched', () => {
  const base = mkdtempSync(join(tmpdir(), 'mws-build-'));
  const starter = repo(base, 'starter', { 'CLAUDE.md': NOTES, 'AGENTS.md': NOTES, 'css/tokens.css': realTokens });
  const out = existingOutput(base);
  const result = build(starter, docsRepo(base, { main: false }), out);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /no <main> element/);
  assertUntouched(out);
  rmSync(base, { recursive: true });
});

test('build:data: a template check fails after data/ is built → both untouched', () => {
  const base = mkdtempSync(join(tmpdir(), 'mws-build-'));
  // Data builds fine; the starter has no gallery links to remove, so the template step stops.
  const starter = repo(base, 'starter', {
    'CLAUDE.md': NOTES, 'AGENTS.md': NOTES, 'README.md': '# Starter\n', 'css/tokens.css': realTokens,
    'index.html': '<html></html>\n', 'pages/about.html': '<html></html>\n',
  });
  const out = existingOutput(base);
  const result = build(starter, docsRepo(base), out);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Gallery images: .* matched nothing/);
  assertUntouched(out);
  rmSync(base, { recursive: true });
});

const siblings = ['../web-starter', '../web-starter-docs'].every((d) => existsSync(d));
test('build:data: a successful build replaces data/ and template/', { skip: !siblings && 'needs the web-starter and web-starter-docs repos beside this one' }, () => {
  const base = mkdtempSync(join(tmpdir(), 'mws-build-'));
  const out = existingOutput(base);
  const result = build(resolve('../web-starter'), resolve('../web-starter-docs'), out);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(out).sort(), ['data', 'template'], 'no staging folder left behind');
  assert.match(readFileSync(join(out, 'data', 'tokens.json'), 'utf8'), /"tokens"/);
  assert.ok(existsSync(join(out, 'data', 'docs', 'index.json')));
  assert.match(readFileSync(join(out, 'template', 'index.html'), 'utf8'), /<html/);
  assert.ok(existsSync(join(out, 'template', 'gitignore')));
  rmSync(base, { recursive: true });
});
