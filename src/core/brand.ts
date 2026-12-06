// Brand options: a brand colour and fonts, turned into Modern Web Starter tokens.
//
// Colour: builds a 50–950 scale from one hex value (in OKLCH, so every shade keeps
// the brand's hue), then picks which shades the accent tokens use in light and
// dark mode by measuring contrast, never by assuming it. The starter promises
// WCAG 2.1 AA, so --accent-fg (text, links, button backgrounds, focus rings) and
// --accent-hover (button hover, badge text) always meet 4.5:1 against the surfaces
// and button text they're used with. When the brand colour itself can't, it's kept
// for --accent-default, which the conventions reserve for decoration.
//
// Fonts: sets the font tokens and builds the Google Fonts <link>.
//
// Pure: no file or network access, so the hosted server can use it.

// ── Colour maths ──────────────────────────────────────────────────────────────

type RGB = [number, number, number]; // 0–1, sRGB

export function parseHex(input: string): RGB {
  const m = input.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) throw new Error(`"${input}" isn't a hex colour. Use a value like #2563eb.`);
  const hex = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as RGB;
}

export const toHex = (rgb: RGB) =>
  '#' + rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

/** WCAG relative luminance */
export const luminance = (rgb: RGB) => {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio between two colours (hex or RGB) */
export function contrast(a: string | RGB, b: string | RGB): number {
  const la = luminance(typeof a === 'string' ? parseHex(a) : a);
  const lb = luminance(typeof b === 'string' ? parseHex(b) : b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** A colour drawn at some opacity over a solid background */
export function composite(fg: string, alpha: number, bg: string): RGB {
  const f = parseHex(fg), b = parseHex(bg);
  return f.map((v, i) => v * alpha + b[i] * (1 - alpha)) as RGB;
}

interface OKLCH { l: number; c: number; h: number }

function toOklch(rgb: RGB): OKLCH {
  const [r, g, b] = rgb.map(toLinear);
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_;
  const A = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_;
  const B = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_;
  return { l: L, c: Math.hypot(A, B), h: Math.atan2(B, A) };
}

/** OKLCH to linear-light sRGB (may be out of gamut) */
function oklchToLinear({ l, c, h }: OKLCH): RGB {
  const A = c * Math.cos(h), B = c * Math.sin(h);
  const l_ = l + 0.3963377774 * A + 0.2158037573 * B;
  const m_ = l - 0.1055613458 * A - 0.0638541728 * B;
  const s_ = l - 0.0894841775 * A - 1.2914855480 * B;
  const L = l_ ** 3, M = m_ ** 3, S = s_ ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S,
  ];
}

const inGamut = (rgb: RGB) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** OKLCH to an sRGB hex, lowering chroma (keeping hue and lightness) until it fits */
function oklchToHex(color: OKLCH): string {
  let lo = 0, hi = color.c;
  if (!inGamut(oklchToLinear(color))) {
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToLinear({ ...color, c: mid }))) lo = mid; else hi = mid;
    }
    color = { ...color, c: lo };
  }
  return toHex(oklchToLinear(color).map(fromLinear) as RGB);
}

// ── Scale ─────────────────────────────────────────────────────────────────────

export const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
export type Step = (typeof STEPS)[number];
// OKLCH lightness for each step, and how much of the brand's chroma it keeps
// (tints and the darkest shades are less saturated, as in most palettes).
const LIGHTNESS = [0.975, 0.945, 0.89, 0.82, 0.74, 0.65, 0.56, 0.47, 0.39, 0.31, 0.24];
const CHROMA = [0.12, 0.25, 0.5, 0.75, 0.92, 1, 1, 0.92, 0.82, 0.7, 0.6];

export interface BrandScale {
  brand: string;              // the input, normalised to #rrggbb
  brandStep: Step;            // the step that holds the exact brand colour
  shades: Record<Step, string>;
}

export function buildScale(input: string): BrandScale {
  const brand = toHex(parseHex(input));
  const base = toOklch(parseHex(brand));
  const shades = {} as Record<Step, string>;
  STEPS.forEach((step, i) => {
    shades[step] = oklchToHex({ l: LIGHTNESS[i], c: base.c * CHROMA[i], h: base.h });
  });
  // The exact brand colour replaces the step nearest its lightness.
  let brandIndex = 0;
  LIGHTNESS.forEach((l, i) => { if (Math.abs(l - base.l) < Math.abs(LIGHTNESS[brandIndex] - base.l)) brandIndex = i; });
  const brandStep = STEPS[brandIndex];
  shades[brandStep] = brand;
  return { brand, brandStep, shades };
}

// ── Choosing the accent shades ────────────────────────────────────────────────

// The starter's surfaces and button text (css/tokens.css), which the accent
// shades have to read against.
export const SURFACES = {
  light: { page: '#f9f9f9', raised: '#ffffff', sunken: '#f2f2f2' },
  dark: { page: '#141414', raised: '#1c1c1c', overlay: '#2e2e2e', sunken: '#0d0d0d' },
};
export const TEXT_ON_ACCENT = { light: '#ffffff', dark: '#0d0d0d' };
export const MIN_TEXT_CONTRAST = 4.5;
const MUTED_ALPHA_DARK = 0.25, SUBTLE_ALPHA_DARK = 0.15;

export interface ModeTokens {
  default: string;   // decorative
  hover: string;
  subtle: string;
  muted: string;
  fg: string;
  focusRing: string;
  /** CSS values to write (with var() references to the brand primitives) */
  css: Record<'accent-default' | 'accent-hover' | 'accent-subtle' | 'accent-muted' | 'accent-fg' | 'focus-ring', string>;
  /** Worst-case contrast of each requirement, for the report and the tests */
  checks: { name: string; ratio: number }[];
}

export interface BrandTokens {
  scale: BrandScale;
  light: ModeTokens;
  dark: ModeTokens;
  notes: string[];
}

const ref = (step: Step) => `var(--color-brand-${step})`;
const minContrast = (fg: string | RGB, bgs: (string | RGB)[]) => Math.min(...bgs.map((b) => contrast(fg, b)));
const rgbList = (hex: string) => parseHex(hex).map((v) => Math.round(v * 255)).join(' ');
/** Rounded down, so a ratio is never overstated (4.49 shows as 4.4, not 4.5) */
export const formatRatio = (r: number) => `${Math.floor(r * 10) / 10}:1`;

export function brandTokens(input: string): BrandTokens {
  const scale = buildScale(input);
  const { shades, brandStep } = scale;
  const at = (i: number) => shades[STEPS[i]];
  const brandIndex = STEPS.indexOf(brandStep);
  const notes: string[] = [];

  // Light mode: text sits on every light surface, and buttons put white text on it.
  const lightSurfaces = Object.values(SURFACES.light);
  const lightTextOk = (hex: string) =>
    minContrast(hex, lightSurfaces) >= MIN_TEXT_CONTRAST && contrast(hex, TEXT_ON_ACCENT.light) >= MIN_TEXT_CONTRAST;
  let lightFgIndex = brandIndex;
  while (lightFgIndex < STEPS.length - 1 && !lightTextOk(at(lightFgIndex))) lightFgIndex++;
  const lightMuted = shades[100], lightSubtle = shades[50];
  // Hover: darker than fg (two steps if possible), with white text on it and as badge text on muted.
  const lightHoverOk = (hex: string) =>
    contrast(hex, TEXT_ON_ACCENT.light) >= MIN_TEXT_CONTRAST && contrast(hex, lightMuted) >= MIN_TEXT_CONTRAST;
  const lightHoverIndex = [lightFgIndex + 2, lightFgIndex + 1, lightFgIndex + 3, lightFgIndex - 1]
    .find((i) => i >= 0 && i < STEPS.length && i !== lightFgIndex && lightHoverOk(at(i))) ?? STEPS.length - 1;

  // Dark mode: text sits on every dark surface, and buttons put near-black text on it.
  const darkSurfaces = Object.values(SURFACES.dark);
  const darkTextOk = (hex: string) =>
    minContrast(hex, darkSurfaces) >= MIN_TEXT_CONTRAST && contrast(hex, TEXT_ON_ACCENT.dark) >= MIN_TEXT_CONTRAST;
  let darkFgIndex = brandIndex;
  while (darkFgIndex > 0 && !darkTextOk(at(darkFgIndex))) darkFgIndex--;
  // Dark tints are the 700 shade (or the brand, if darker) at low opacity, as the starter does.
  const tintHex = at(Math.max(STEPS.indexOf(700), brandIndex));
  const darkMutedOver = darkSurfaces.map((s) => composite(tintHex, MUTED_ALPHA_DARK, s));
  const darkHoverOk = (hex: string) =>
    contrast(hex, TEXT_ON_ACCENT.dark) >= MIN_TEXT_CONTRAST && minContrast(hex, darkMutedOver) >= MIN_TEXT_CONTRAST;
  const darkHoverIndex = [darkFgIndex - 1, darkFgIndex - 2, darkFgIndex + 1]
    .find((i) => i >= 0 && i < STEPS.length && darkHoverOk(at(i))) ?? 0;

  const light: ModeTokens = {
    default: scale.brand, hover: at(lightHoverIndex), subtle: lightSubtle, muted: lightMuted, fg: at(lightFgIndex), focusRing: at(lightFgIndex),
    css: {
      'accent-default': ref(brandStep),
      'accent-hover': ref(STEPS[lightHoverIndex]),
      'accent-subtle': ref(50),
      'accent-muted': ref(100),
      'accent-fg': ref(STEPS[lightFgIndex]),
      'focus-ring': ref(STEPS[lightFgIndex]),
    },
    checks: [
      { name: 'accent-fg as text on light surfaces', ratio: minContrast(at(lightFgIndex), lightSurfaces) },
      { name: 'white button text on accent-fg', ratio: contrast(TEXT_ON_ACCENT.light, at(lightFgIndex)) },
      { name: 'white button text on accent-hover', ratio: contrast(TEXT_ON_ACCENT.light, at(lightHoverIndex)) },
      { name: 'accent-hover badge text on accent-muted', ratio: contrast(at(lightHoverIndex), lightMuted) },
    ],
  };

  const darkFg = at(darkFgIndex);
  const dark: ModeTokens = {
    default: darkFg, hover: at(darkHoverIndex), subtle: `rgb(${rgbList(tintHex)} / ${SUBTLE_ALPHA_DARK})`, muted: `rgb(${rgbList(tintHex)} / ${MUTED_ALPHA_DARK})`, fg: darkFg, focusRing: darkFg,
    css: {
      'accent-default': ref(STEPS[darkFgIndex]),
      'accent-hover': ref(STEPS[darkHoverIndex]),
      'accent-subtle': `rgb(${rgbList(tintHex)} / ${SUBTLE_ALPHA_DARK})`,
      'accent-muted': `rgb(${rgbList(tintHex)} / ${MUTED_ALPHA_DARK})`,
      'accent-fg': ref(STEPS[darkFgIndex]),
      'focus-ring': ref(STEPS[darkFgIndex]),
    },
    checks: [
      { name: 'accent-fg as text on dark surfaces', ratio: minContrast(darkFg, darkSurfaces) },
      { name: 'dark button text on accent-fg', ratio: contrast(TEXT_ON_ACCENT.dark, darkFg) },
      { name: 'dark button text on accent-hover', ratio: contrast(TEXT_ON_ACCENT.dark, at(darkHoverIndex)) },
      { name: 'accent-hover badge text on accent-muted', ratio: minContrast(at(darkHoverIndex), darkMutedOver) },
    ],
  };

  // Never hand back a failing combination.
  for (const [mode, tokens] of [['light', light], ['dark', dark]] as const) {
    const failing = tokens.checks.filter((c) => c.ratio < MIN_TEXT_CONTRAST);
    if (failing.length) {
      throw new Error(`Couldn't find ${mode}-mode accent shades for ${scale.brand} that meet ${MIN_TEXT_CONTRAST}:1 (${failing.map((c) => `${c.name}: ${formatRatio(c.ratio)}`).join('; ')}). Try a more saturated or darker brand colour.`);
    }
  }

  // Explain where the brand colour itself ends up.
  const brandOnLight = minContrast(scale.brand, lightSurfaces);
  if (light.fg !== scale.brand) {
    notes.push(`In light mode, ${scale.brand} has only ${formatRatio(brandOnLight)} against the page, so text, links and accent buttons use the deeper ${light.fg} (${formatRatio(light.checks[0].ratio)}). ${scale.brand} itself is used for decorative accents: borders, bars and highlights.`);
  } else {
    notes.push(`In light mode, ${scale.brand} is used as is for text, links and accent buttons (${formatRatio(brandOnLight)} against the page).`);
  }
  if (dark.fg !== scale.brand) {
    notes.push(`In dark mode, text, links and accent buttons use the lighter ${dark.fg} (${formatRatio(dark.checks[0].ratio)} against dark surfaces), so they stay readable.`);
  } else {
    notes.push(`In dark mode, ${scale.brand} is used as is (${formatRatio(dark.checks[0].ratio)} against dark surfaces).`);
  }
  if (toOklch(parseHex(scale.brand)).c < 0.03) {
    notes.push(`${scale.brand} is nearly grey, so accents will read as grey rather than as a colour.`);
  }
  return { scale, light, dark, notes };
}

// ── Writing the tokens ────────────────────────────────────────────────────────

const pad = (name: string, width = 22) => `${name}:`.padEnd(width);

/** The --color-brand-* primitives, as lines for :root */
export function brandPrimitivesCss(tokens: BrandTokens, indent = '    '): string {
  return [
    `${indent}/* Brand: generated from ${tokens.scale.brand} by brand_tokens (the exact colour is --color-brand-${tokens.scale.brandStep}) */`,
    ...STEPS.map((s) => `${indent}${pad(`--color-brand-${s}`)}${tokens.scale.shades[s]};`),
  ].join('\n');
}

const ACCENT_NAMES = ['accent-default', 'accent-hover', 'accent-subtle', 'accent-muted', 'accent-fg', 'focus-ring'] as const;

function accentComment(name: (typeof ACCENT_NAMES)[number], mode: ModeTokens, which: 'light' | 'dark'): string {
  const surfaces = which === 'light' ? 'light' : 'dark';
  switch (name) {
    case 'accent-default': return ' /* decorative only: borders, bars, highlights */';
    case 'accent-fg': return ` /* text and buttons: ≥${formatRatio(mode.checks[0].ratio)} on ${surfaces} surfaces ✓ */`;
    case 'accent-hover': return ` /* button hover and badge text: ≥${formatRatio(Math.min(mode.checks[2].ratio, mode.checks[3].ratio))} ✓ */`;
    case 'focus-ring': return ` /* ≥${formatRatio(mode.checks[0].ratio)} on ${surfaces} surfaces — meets WCAG 1.4.11 */`;
    default: return '';
  }
}

/** The accent and focus lines for one mode, e.g. for the assistant to paste */
export function accentLinesCss(tokens: BrandTokens, which: 'light' | 'dark', indent = '    '): string {
  const mode = tokens[which];
  return ACCENT_NAMES.map((n) => `${indent}${pad(`--${n}`, 24)}${mode.css[n]};${accentComment(n, mode, which)}`).join('\n');
}

/**
 * Applies a brand colour to the starter's css/tokens.css: adds the brand scale
 * after the colour primitives and points the accent and focus tokens at it in
 * light mode and in both dark-mode blocks. The amber scale stays, because
 * --status-warning-* uses it.
 */
export function applyBrandToTokensCss(css: string, tokens: BrandTokens): string {
  if (/--color-brand-50\s*:/.test(css)) throw new Error('css/tokens.css already has a brand scale (--color-brand-*). Update those values instead.');
  // Brand primitives go after the last colour primitive line in the first :root block.
  const lastColour = [...css.matchAll(/^([ \t]*)--color-[\w-]+:[^\n]*\n/gm)].filter((m) => m.index! < css.indexOf('SEMANTIC TOKENS')).pop();
  if (!lastColour) throw new Error("Couldn't find the colour primitives in css/tokens.css.");
  const at = lastColour.index! + lastColour[0].length;
  let out = `${css.slice(0, at)}\n${brandPrimitivesCss(tokens, lastColour[1])}\n${css.slice(at)}`;

  // Each accent and focus token appears three times: light, OS dark, [data-theme="dark"].
  for (const name of ACCENT_NAMES) {
    const re = new RegExp(`^([ \\t]*)--${name}:[^\\n]*$`, 'gm');
    let i = 0;
    const count = (out.match(re) ?? []).length;
    if (count !== 3) throw new Error(`Expected --${name} three times in css/tokens.css (light, OS dark and [data-theme="dark"]), found ${count}.`);
    out = out.replace(re, (_, indent: string) => {
      const which = i++ === 0 ? 'light' : 'dark';
      const mode = tokens[which];
      return `${indent}${pad(`--${name}`, 24)}${mode.css[name]};${accentComment(name, mode, which)}`;
    });
  }
  return out;
}

// ── Fonts ─────────────────────────────────────────────────────────────────────

export const FONT_CATEGORIES = ['serif', 'sans-serif', 'monospace', 'display', 'handwriting'] as const;
export type FontCategory = (typeof FONT_CATEGORIES)[number];

export interface FontInput {
  family: string;
  category?: FontCategory;
  /** Weights to load from Google Fonts, e.g. [400, 700]. Only weights the family has. */
  weights?: number[];
  /** Load from Google Fonts (default). false: the reader adds the font files themselves. */
  googleFonts?: boolean;
}

export interface FontOptions { heading?: FontInput; body?: FontInput }

// What the starter loads today (the <link> in every page).
const DEFAULT_FONTS = {
  heading: { family: 'Instrument Serif', spec: 'ital@0;1', token: 'font-serif', fallback: 'Georgia, serif' },
  body: { family: 'Outfit', spec: 'wght@300;400;500;600;700', token: 'font-sans', fallback: 'system-ui, sans-serif' },
  mono: { family: 'JetBrains Mono', spec: 'wght@400;500', token: 'font-mono', fallback: "'Fira Code', monospace" },
};
const FALLBACKS: Record<FontCategory, string> = {
  serif: 'Georgia, serif',
  'sans-serif': 'system-ui, sans-serif',
  monospace: 'ui-monospace, monospace',
  display: 'system-ui, sans-serif',
  handwriting: 'cursive',
};

export function checkFontFamily(family: string): string {
  const f = family.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9 \-]{0,59}$/.test(f)) {
    throw new Error(`"${family}" isn't a font family name the starter can use. Use the name as Google Fonts or the foundry writes it, e.g. "Source Sans 3".`);
  }
  return f;
}

export interface FontPlan {
  tokens: { name: 'font-serif' | 'font-sans'; value: string }[];
  /** The Google Fonts stylesheet URL for every page, or null if nothing loads from Google */
  href: string | null;
  notes: string[];
}

export function planFonts(fonts: FontOptions): FontPlan {
  const tokens: FontPlan['tokens'] = [];
  const families: string[] = [];
  const notes: string[] = [];
  const google = (family: string, spec: string) => `family=${family.replace(/ /g, '+')}${spec ? `:${spec}` : ''}`;

  for (const role of ['heading', 'body'] as const) {
    const input = fonts[role];
    const fallbackDefault = DEFAULT_FONTS[role];
    if (!input) {
      families.push(google(fallbackDefault.family, fallbackDefault.spec));
      continue;
    }
    const family = checkFontFamily(input.family);
    const category = input.category ?? (role === 'heading' ? 'serif' : 'sans-serif');
    tokens.push({ name: fallbackDefault.token as 'font-serif' | 'font-sans', value: `'${family}', ${FALLBACKS[category]}` });
    if (input.googleFonts === false) {
      notes.push(`${family} isn't loaded from Google Fonts: add its font files and an @font-face rule (in css/base.css, inside @layer base), or the ${role === 'heading' ? 'headings' : 'body text'} fall back to ${FALLBACKS[category].split(',')[0]}.`);
      continue;
    }
    const weights = [...new Set(input.weights ?? (role === 'heading' ? [400] : [400, 500, 600, 700]))]
      .filter((w) => Number.isInteger(w) && w >= 100 && w <= 900).sort((a, b) => a - b);
    families.push(google(family, weights.length === 1 && weights[0] === 400 ? '' : `wght@${weights.join(';')}`));
    notes.push(`${family} loads from Google Fonts with weights ${weights.join(', ')}. If the family doesn't have all of these, Google Fonts refuses the whole stylesheet, so check it at fonts.google.com.`);
  }
  families.push(google(DEFAULT_FONTS.mono.family, DEFAULT_FONTS.mono.spec));
  if (tokens.some((t) => t.name === 'font-serif')) {
    notes.push('Headings use --font-serif and body text uses --font-sans. The token names stay the same whatever the fonts are.');
  }
  return { tokens, href: `https://fonts.googleapis.com/css2?${families.join('&')}&display=swap`, notes };
}

/** Sets the font tokens in css/tokens.css */
export function applyFontsToTokensCss(css: string, plan: FontPlan): string {
  let out = css;
  for (const { name, value } of plan.tokens) {
    const re = new RegExp(`^([ \\t]*)--${name}:[^\\n]*$`, 'm');
    if (!re.test(out)) throw new Error(`Couldn't find --${name} in css/tokens.css.`);
    out = out.replace(re, (_, indent: string) => `${indent}${`--${name}:`.padEnd(14)}${value};`);
  }
  return out;
}

/** Points a page's Google Fonts <link> at the new stylesheet */
export function applyFontLink(html: string, plan: FontPlan): string {
  if (!plan.href) return html;
  const re = /<link href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]*" rel="stylesheet">/;
  if (!re.test(html)) return html; // a page without the starter's font link is left alone
  return html.replace(re, `<link href="${plan.href}" rel="stylesheet">`);
}

// ── Report for brand_tokens ───────────────────────────────────────────────────

/** Step-by-step edits for an existing project, plus what was decided and why. */
export function formatBrandInstructions(brand: BrandTokens | null, fonts: FontPlan | null): string {
  const out: string[] = [];
  let n = 1;
  if (brand) {
    out.push(`Brand colour ${brand.scale.brand}`, ...brand.notes.map((note) => `- ${note}`), '');
    out.push('Contrast (WCAG 2.1 AA needs 4.5:1):');
    for (const mode of ['light', 'dark'] as const) {
      for (const c of brand[mode].checks) out.push(`- ${mode}: ${c.name}: ${formatRatio(c.ratio)} ✓`);
    }
    out.push('', `${n++}. In css/tokens.css, add the brand scale after the last colour primitive (--color-red-100) in :root. Keep the amber scale: --status-warning-* uses it.`, '',
      '```css', brandPrimitivesCss(brand), '```', '');
    out.push(`${n++}. In the light-mode block (:root, [data-theme="light"]), replace the accent and focus-ring lines with:`, '',
      '```css', accentLinesCss(brand, 'light'), '```', '');
    out.push(`${n++}. In BOTH dark-mode blocks (@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) … } and [data-theme="dark"]), replace the same lines with:`, '',
      '```css', accentLinesCss(brand, 'dark', '      '), '```', '');
  }
  if (fonts) {
    if (fonts.tokens.length) {
      out.push(`${n++}. In css/tokens.css (:root, font family primitives), set:`, '', '```css',
        ...fonts.tokens.map((t) => `    ${`--${t.name}:`.padEnd(14)}${t.value};`), '```', '');
    }
    if (fonts.href) {
      out.push(`${n++}. In the <head> of every page, replace the Google Fonts stylesheet <link> with:`, '', '```html',
        `<link href="${fonts.href}" rel="stylesheet">`, '```', '');
    }
    out.push(...fonts.notes.map((note) => `- ${note}`), '');
  }
  out.push('Then run check_css on any CSS you change.');
  return out.join('\n');
}
