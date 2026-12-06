// Brand colour and font tests. The contrast checks use their own WCAG formula,
// so they don't just trust the module they're testing.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyBrandToTokensCss, applyFontLink, applyFontsToTokensCss, brandTokens, planFonts } from '../dist/core/brand.js';
import { checkCss } from '../dist/core/check-css.js';

// ── An independent WCAG 2.1 contrast calculation ──────────────────────────────
const channel = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const over = (hex, alpha, bg) => rgb(hex).map((v, i) => v * alpha + rgb(bg)[i] * (1 - alpha));
const tint = (css) => { const m = css.match(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/); return { hex: '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join(''), alpha: Number(m[4]) }; };

// The starter's surfaces and button text
const LIGHT = ['#f9f9f9', '#ffffff', '#f2f2f2'];
const DARK = ['#141414', '#1c1c1c', '#2e2e2e', '#0d0d0d'];
const AA = 4.5;

// Awkward colours on purpose: very light, very dark, neon, grey, black and white,
// plus a spread of hues and lightnesses.
const COLOURS = ['#d97706', '#2563eb', '#ffd400', '#ffff00', '#0a1f44', '#ff69b4', '#888888', '#ff0000', '#00ffff', '#00ff00',
  '#000000', '#ffffff', '#16a34a', '#7c3aed', '#fde68a', '#1e1b4b', '#abc', '#f0f'];
for (let h = 0; h < 360; h += 30) for (const l of [25, 50, 75]) {
  // hsl → hex, for a sweep of hues and lightnesses
  const a = 0.9 * Math.min(l, 100 - l) / 100, f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  COLOURS.push('#' + [0, 8, 4].map((n) => f(n).toString(16).padStart(2, '0')).join(''));
}

test('brand colours: every accent text and button meets 4.5:1 in light and dark mode', () => {
  for (const colour of COLOURS) {
    const t = brandTokens(colour);
    const where = `brand ${colour}`;
    // Light: accent-fg is text on every light surface and a button behind white text.
    for (const s of LIGHT) assert.ok(ratio(rgb(t.light.fg), rgb(s)) >= AA, `${where}: light accent-fg ${t.light.fg} on ${s}`);
    assert.ok(ratio(rgb(t.light.fg), rgb('#ffffff')) >= AA, `${where}: white on light accent-fg`);
    assert.ok(ratio(rgb(t.light.hover), rgb('#ffffff')) >= AA, `${where}: white on light accent-hover ${t.light.hover}`);
    assert.ok(ratio(rgb(t.light.hover), rgb(t.light.muted)) >= AA, `${where}: light accent-hover on accent-muted`);
    // Dark: accent-fg is text on every dark surface and a button behind near-black text.
    for (const s of DARK) assert.ok(ratio(rgb(t.dark.fg), rgb(s)) >= AA, `${where}: dark accent-fg ${t.dark.fg} on ${s}`);
    assert.ok(ratio(rgb(t.dark.fg), rgb('#0d0d0d')) >= AA, `${where}: dark text on dark accent-fg`);
    assert.ok(ratio(rgb(t.dark.hover), rgb('#0d0d0d')) >= AA, `${where}: dark text on dark accent-hover ${t.dark.hover}`);
    const muted = tint(t.dark.muted);
    for (const s of DARK) assert.ok(ratio(rgb(t.dark.hover), over(muted.hex, muted.alpha, s)) >= AA, `${where}: dark accent-hover on accent-muted over ${s}`);
    // The exact brand colour is in the scale, and is the decorative accent in light mode.
    const exact = '#' + colour.slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3').toLowerCase();
    assert.equal(t.scale.shades[t.scale.brandStep], exact, where);
    assert.equal(t.light.default, exact, where);
  }
});

test('brand colours: the report explains when the brand colour is too light for text', () => {
  const yellow = brandTokens('#ffd400');
  assert.notEqual(yellow.light.fg, '#ffd400');
  assert.match(yellow.notes[0], /#ffd400 has only 1\.\d:1 against the page.*deeper #[0-9a-f]{6}.*decorative/);
  const blue = brandTokens('#2563eb');
  assert.equal(blue.light.fg, '#2563eb', 'a brand colour that already meets AA is used as is');
  assert.match(blue.notes[0], /used as is/);
  assert.match(brandTokens('#888888').notes.join(' '), /nearly grey/);
  assert.throws(() => brandTokens('blue'), /isn't a hex colour/);
  assert.throws(() => brandTokens('#12345'), /isn't a hex colour/);
});

test('brand colours: applied to the starter\'s tokens.css', () => {
  const css = readFileSync('template/css/tokens.css', 'utf8');
  const out = applyBrandToTokensCss(css, brandTokens('#7c3aed'));
  assert.equal((out.match(/--color-brand-\d+:/g) ?? []).length, 11);
  for (const name of ['accent-default', 'accent-hover', 'accent-subtle', 'accent-muted', 'accent-fg', 'focus-ring']) {
    const values = [...out.matchAll(new RegExp(`--${name}:\\s*([^;]+);`, 'g'))].map((m) => m[1]);
    assert.equal(values.length, 3, name);
    assert.ok(values.every((v) => !/amber/.test(v)), `${name} should no longer use amber: ${values.join(' | ')}`);
  }
  // Warnings keep their meaning: still amber.
  assert.match(out, /--status-warning-fg:\s*var\(--color-amber-800\)/);
  assert.match(out, /--color-amber-500:/);
  assert.deepEqual(checkCss(out, { filename: 'tokens.css' }), []);
  assert.throws(() => applyBrandToTokensCss(out, brandTokens('#7c3aed')), /already has a brand scale/);
});

test('fonts: tokens, Google Fonts link and refused names', () => {
  const plan = planFonts({ heading: { family: 'Fraunces', weights: [400, 700] }, body: { family: 'Source Sans 3' } });
  assert.equal(plan.href, 'https://fonts.googleapis.com/css2?family=Fraunces:wght@400;700&family=Source+Sans+3:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
  const css = applyFontsToTokensCss(readFileSync('template/css/tokens.css', 'utf8'), plan);
  assert.match(css, /--font-serif: 'Fraunces', Georgia, serif;/);
  assert.match(css, /--font-sans:  'Source Sans 3', system-ui, sans-serif;/);
  assert.match(css, /--font-mono:\s+'JetBrains Mono'/, 'the mono font is unchanged');
  const page = applyFontLink(readFileSync('template/index.html', 'utf8'), plan);
  assert.ok(page.includes(`<link href="${plan.href}" rel="stylesheet">`));
  assert.doesNotMatch(page, /Instrument\+Serif|Outfit/);

  // Only the body font given: the starter's heading font keeps loading.
  assert.match(planFonts({ body: { family: 'Inter' } }).href, /family=Instrument\+Serif:ital@0;1&family=Inter:wght@400;500;600;700/);
  // A self-hosted font isn't requested from Google, and the reader is told what to add.
  const own = planFonts({ heading: { family: 'Brand Display', category: 'display', googleFonts: false } });
  assert.doesNotMatch(own.href, /Brand/);
  assert.match(own.notes.join(' '), /Brand Display isn't loaded from Google Fonts: add its font files and an @font-face rule/);
  // Names that could break out of CSS or HTML are refused.
  for (const family of ["Inter'; } body { color: red", 'Inter">', '<script>']) {
    assert.throws(() => planFonts({ body: { family } }), /isn't a font family name/, family);
  }
});
