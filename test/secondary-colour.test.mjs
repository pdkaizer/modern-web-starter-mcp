// The secondary brand colour (--accent-2-*): brand_tokens, create_project and check_css.
// Contrast is checked with an independent WCAG formula, as in brand.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../dist/core/server.js';
import { applyBrandToTokensCss, brandTokens, formatBrandInstructions, secondaryCloseness } from '../dist/core/brand.js';
import { checkCss } from '../dist/core/check-css.js';

const channel = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (hex, alpha, bg) => rgb(hex).map((v, i) => v * alpha + rgb(bg)[i] * (1 - alpha));
const tint = (css) => { const m = css.match(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/); return { hex: '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join(''), alpha: Number(m[4]) }; };
const LIGHT = ['#f9f9f9', '#ffffff', '#f2f2f2'];
const DARK = ['#141414', '#1c1c1c', '#2e2e2e', '#0d0d0d'];
const AA = 4.5;
const TEMPLATE_TOKENS = readFileSync('template/css/tokens.css', 'utf8');

async function connect(fileAccess) {
  const server = createServer({ fileAccess });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}
const text = (result) => result.content.map((c) => c.text).join('\n');
const values = (css, name) => [...css.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, 'g'))].map((m) => m[1]);

test('secondary colours: text and badge text meet 4.5:1 in light and dark mode, with no button checks', () => {
  const colours = ['#0f766e', '#ffd400', '#ff69b4', '#888888', '#000000', '#ffffff', '#7c3aed', '#00ffff', '#1e1b4b', '#fde68a'];
  for (const colour of colours) {
    const t = brandTokens(colour, 'secondary');
    const where = `secondary ${colour}`;
    for (const s of LIGHT) assert.ok(ratio(rgb(t.light.fg), rgb(s)) >= AA, `${where}: light fg ${t.light.fg} on ${s}`);
    assert.ok(ratio(rgb(t.light.hover), rgb(t.light.muted)) >= AA, `${where}: light badge text`);
    for (const s of DARK) assert.ok(ratio(rgb(t.dark.fg), rgb(s)) >= AA, `${where}: dark fg ${t.dark.fg} on ${s}`);
    const muted = tint(t.dark.muted);
    for (const s of DARK) assert.ok(ratio(rgb(t.dark.hover), over(muted.hex, muted.alpha, s)) >= AA, `${where}: dark badge text over ${s}`);
    // The secondary writes only --accent-2-* tokens: no focus ring, and no button checks.
    assert.deepEqual(Object.keys(t.light.css).sort(), ['accent-2-default', 'accent-2-fg', 'accent-2-hover', 'accent-2-muted', 'accent-2-subtle']);
    assert.ok(t.light.checks.every((c) => c.kind !== 'button'), where);
    assert.ok(Object.values(t.dark.css).every((v) => !/--color-brand-\d+\)/.test(v)), `${where}: refers to the brand-2 scale, not the brand scale`);
  }
});

test('secondary colours: notes say where the colour is used, and warn when it matches the primary', () => {
  const yellow = brandTokens('#ffd400', 'secondary');
  assert.match(yellow.notes[0], /#ffd400 has only 1\.\d:1 against the page, so eyebrows, labels and badge text use the deeper #[0-9a-f]{6}/);
  assert.match(secondaryCloseness('#2563eb', '#2a6af0'), /very close to the primary accent #2563eb/);
  assert.equal(secondaryCloseness('#2563eb', '#0f766e'), null, 'blue and teal are different colours');
  assert.equal(secondaryCloseness('#d97706', '#7c3aed'), null);
});

test('secondary colours: applied to tokens.css with a brand colour, and on their own', () => {
  const both = applyBrandToTokensCss(applyBrandToTokensCss(TEMPLATE_TOKENS, brandTokens('#2563eb')), brandTokens('#0f766e', 'secondary'));
  assert.equal((both.match(/--color-brand-\d+:/g) ?? []).length, 11);
  assert.equal((both.match(/--color-brand-2-\d+:/g) ?? []).length, 11);
  assert.ok(both.indexOf('--color-brand-2-50:') > both.indexOf('--color-brand-950:'), 'secondary scale follows the brand scale');
  for (const name of ['accent-2-default', 'accent-2-hover', 'accent-2-subtle', 'accent-2-muted', 'accent-2-fg']) {
    const v = values(both, name);
    assert.equal(v.length, 3, name);
    assert.ok(v.every((x) => !/var\(--accent-/.test(x)), `${name} no longer defaults to the primary: ${v.join(' | ')}`);
  }
  assert.ok(values(both, 'accent-2-fg').every((v) => /--color-brand-2-/.test(v)));
  assert.ok(values(both, 'focus-ring').every((v) => /--color-brand-\d+\)/.test(v)), 'focus ring stays on the primary');
  assert.deepEqual(checkCss(both, { filename: 'tokens.css' }), []);
  assert.throws(() => applyBrandToTokensCss(both, brandTokens('#0f766e', 'secondary')), /already has a secondary colour scale/);

  // A secondary on its own leaves the primary on the starter's amber.
  const alone = applyBrandToTokensCss(TEMPLATE_TOKENS, brandTokens('#0f766e', 'secondary'));
  assert.ok(values(alone, 'accent-fg').every((v) => /amber/.test(v)));
  assert.ok(values(alone, 'accent-2-fg').every((v) => /--color-brand-2-/.test(v)));

  // A tokens.css from before the secondary accent existed says how to add it.
  const old = TEMPLATE_TOKENS.replace(/^\s*--accent-2-[^\n]*\n/gm, '');
  assert.throws(() => applyBrandToTokensCss(old, brandTokens('#0f766e', 'secondary')), /predates the secondary accent/);
});

test('brand_tokens: a secondary colour gets its own scale and --accent-2-* edits', async () => {
  const client = await connect(false);
  const call = (args) => client.callTool({ name: 'brand_tokens', arguments: args });
  const out = text(await call({ brandColor: '#2563eb', secondaryColor: '#0f766e' }));
  assert.match(out, /Secondary colour #0f766e/);
  assert.match(out, /Links, buttons, focus rings and active states stay on the primary accent/);
  assert.match(out, /--color-brand-2-\d+:\s+#0f766e;/);
  assert.match(out, /--accent-2-fg:\s+var\(--color-brand-2-\d+\); \/\* eyebrows and labels/);
  assert.match(out, /after the brand scale/);
  assert.doesNotMatch(out.split('Secondary colour')[1], /focus-ring/, 'the secondary has no focus ring');

  const alone = text(await call({ secondaryColor: '#0f766e' }));
  assert.match(alone, /Secondary colour #0f766e/);
  assert.doesNotMatch(alone, /^Brand colour/m);
  assert.match(text(await call({ secondaryColor: '#e08a0b' })), /very close to the primary accent #d97706/, 'compared with the starter amber');
  assert.ok((await call({ secondaryColor: 'teal' })).isError);
});

test('brand_tokens: one colour gives no secondary edits', () => {
  assert.doesNotMatch(formatBrandInstructions(brandTokens('#2563eb'), null), /accent-2|Secondary/);
});

test('create_project: a secondary colour goes into tokens.css and the project notes', async () => {
  const client = await connect(true);
  const base = mkdtempSync(join(tmpdir(), 'mws-secondary-'));
  try {
    const dir = join(base, 'two-colours');
    const result = await client.callTool({ name: 'create_project', arguments: {
      directory: dir, siteName: 'Harbour Lights', navItems: [{ label: 'About' }], brandColor: '#2563eb', secondaryColor: '#0f766e',
    } });
    assert.ok(!result.isError, text(result));
    assert.match(text(result), /Secondary colour #0f766e \(css\/tokens\.css, --accent-2-\*\)[\s\S]*Lowest contrast of any secondary text: \d+(\.\d)?:1/);
    const tokens = readFileSync(join(dir, 'css/tokens.css'), 'utf8');
    assert.match(tokens, /--color-brand-2-\d+:\s+#0f766e;/);
    assert.ok(values(tokens, 'accent-2-fg').every((v) => /--color-brand-2-/.test(v)));
    assert.match(readFileSync(join(dir, 'CLAUDE.md'), 'utf8'), /\*\*Secondary colour:\*\* the `--accent-2-\*` tokens use a `--color-brand-2-\*` scale generated from\s+#0f766e/);
    assert.deepEqual(checkCss(tokens, { filename: 'tokens.css' }), []);

    // Without a secondary colour, the --accent-2-* tokens keep following the primary.
    const one = join(base, 'one-colour');
    await client.callTool({ name: 'create_project', arguments: { directory: one, siteName: 'Harbour Lights', navItems: [{ label: 'About' }], brandColor: '#2563eb' } });
    const oneTokens = readFileSync(join(one, 'css/tokens.css'), 'utf8');
    assert.deepEqual(values(oneTokens, 'accent-2-fg'), ['var(--accent-fg)', 'var(--accent-fg)', 'var(--accent-fg)']);
    assert.doesNotMatch(readFileSync(join(one, 'CLAUDE.md'), 'utf8'), /Secondary colour/);

    // An unusable secondary colour is refused before anything is written.
    const bad = join(base, 'bad');
    const refused = await client.callTool({ name: 'create_project', arguments: { directory: bad, siteName: 'X', navItems: [{ label: 'About' }], secondaryColor: 'teal' } });
    assert.ok(refused.isError);
    assert.ok(!existsSync(bad), 'nothing should be written');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test('create_project asks about other brand colours', async () => {
  const client = await connect(true);
  const tool = (await client.listTools()).tools.find((t) => t.name === 'create_project');
  assert.match(tool.description, /ask whether they have any other brand colours/);
  assert.ok(tool.inputSchema.properties.secondaryColor, 'has a secondaryColor input');
  assert.ok(!tool.inputSchema.required.includes('secondaryColor'), 'secondaryColor is optional');
});

test('check_css: the secondary accent on links, buttons and states is flagged; on labels it is not', () => {
  const flagged = `@layer components {
  .nav a:hover { color: var(--accent-2-fg); }
  .btn--teal { background-color: var(--accent-2-fg); }
  .tab[aria-current="page"] { border-color: var(--accent-2-default); }
  .chip:focus-visible { outline: 2px solid var(--accent-2-fg); }
}`;
  const found = checkCss(flagged, { filename: 'components.css' });
  assert.deepEqual(found.map((f) => [f.rule, f.line]), [2, 3, 4, 5].map((l) => ['secondary-accent-interactive', l]));

  assert.deepEqual(checkCss('@layer components { .label { color: var(--accent-2-default); } }').map((f) => f.rule), ['accent-default-text']);

  const allowed = `@layer components {
  .eyebrow { color: var(--accent-2-fg); }
  .badge--x { background-color: var(--accent-2-muted); color: var(--accent-2-hover); }
  .quote { border-inline-start: 3px solid var(--accent-2-default); }
  .header__nav { border-color: var(--accent-2-default); }
  .navigation-label { color: var(--accent-2-fg); }
  .hero::before { background: color-mix(in srgb, var(--accent-2-default) 12%, transparent); }
}`;
  assert.deepEqual(checkCss(allowed, { filename: 'components.css' }), []);
});
