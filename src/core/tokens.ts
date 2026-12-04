// Token search: match a purpose ("subtle border"), a name fragment, or a
// colour value, and rank semantic tokens above primitives, because components
// must use semantic tokens.

import type { Token } from './data.js';

export interface TokenMatch {
  token: Token;
  score: number;
}

const normalise = (s: string) => s.toLowerCase().replace(/[^a-z0-9#.]+/g, ' ').trim();

const normaliseColour = (s: string) => {
  const v = s.trim().toLowerCase();
  const short = v.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/);
  return short ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}` : v;
};

// Everyday words → the vocabulary the token names use.
const SYNONYMS: Record<string, string[]> = {
  background: ['surface'], bg: ['surface'], fill: ['surface'], card: ['raised'], panel: ['raised'],
  foreground: ['text'], fg: ['text', 'fg'], font: ['text', 'font'], copy: ['text'], muted: ['tertiary', 'secondary'],
  outline: ['border'], line: ['border'], divider: ['border'], stroke: ['border'],
  brand: ['accent'], highlight: ['accent'], primary: ['accent', 'primary'], amber: ['accent', 'amber'],
  gap: ['space'], margin: ['space'], padding: ['space'], spacing: ['space'],
  rounded: ['radius'], corner: ['radius'], corners: ['radius'],
  elevation: ['shadow'], dropshadow: ['shadow'],
  type: ['size', 'font'], heading: ['size', 'serif'],
  focus: ['focus'], ring: ['focus'],
  container: ['layout', 'width'],
  dark: ['dark', 'invert'], inverse: ['invert'],
};

export function searchTokens(tokens: Token[], query: string, limit = 10): TokenMatch[] {
  const q = normalise(query);
  if (!q) return [];
  const words = q.split(' ');
  const variants = (w: string) => [w, ...(SYNONYMS[w] ?? [])];
  const colour = /^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(q) ? normaliseColour(q) : null;

  const matches: TokenMatch[] = [];
  for (const token of tokens) {
    let score = 0;
    if (colour) {
      if (normaliseColour(token.resolved.light) === colour) score += 10;
      if (token.resolved.dark && normaliseColour(token.resolved.dark) === colour) score += 8;
    } else {
      const name = normalise(token.name);
      const haystack = [name, token.group ?? '', token.note ?? '', token.darkNote ?? ''].map(normalise).join(' ');
      if (name === q || name === normalise(`--${q}`)) score += 20;
      let matched = 0;
      for (const w of words) {
        const forms = variants(w);
        if (forms.some((f) => name.split(' ').includes(f))) { score += 5; matched++; }
        else if (forms.some((f) => name.includes(f))) { score += 3; matched++; }
        else if (forms.some((f) => haystack.includes(f))) { score += 1; matched++; }
      }
      // Rank tokens that match every word (or a synonym) above partial matches.
      if (words.length > 1 && matched === words.length) score += 4;
    }
    if (score === 0) continue;
    if (token.tier === 'semantic') score += 2;
    if (token.tier === 'layout') score += 1;
    matches.push({ token, score });
  }
  return matches.sort((a, b) => b.score - a.score || a.token.name.localeCompare(b.token.name)).slice(0, limit);
}

export function describeToken(t: Token): string {
  const lines = [`${t.name}  (${t.tier}${t.group ? `, ${t.group}` : ''})`];
  if (t.dark !== undefined) {
    lines.push(`  light: ${t.value}  →  ${t.resolved.light}${t.note ? `  — ${t.note}` : ''}`);
    lines.push(`  dark:  ${t.dark}  →  ${t.resolved.dark}${t.darkNote ? `  — ${t.darkNote}` : ''}`);
  } else {
    const resolved = t.resolved.light !== t.value ? `  →  ${t.resolved.light}` : '';
    lines.push(`  value: ${t.value}${resolved}${t.note ? `  — ${t.note}` : ''}`);
  }
  if (t.tier === 'primitive' && t.name.startsWith('--color-')) {
    lines.push('  ⚠ Colour primitive: never use in components or utilities. Use a semantic token instead.');
  }
  if (t.name === '--accent-default') {
    lines.push('  ⚠ Decorative only (~3:1). For amber text, icons or button backgrounds use --accent-fg.');
  }
  return lines.join('\n');
}
