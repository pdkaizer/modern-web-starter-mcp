// Checks CSS against the Modern Web Starter's rules (see data/conventions.md).
// Pure function: takes CSS text, returns findings. It never reads files, so
// it works the same in the local and hosted servers.
//
// Deliberately small, forgiving parser: enough structure (at-rules, selectors,
// declarations, line numbers) for these checks, not a full CSS parser.

export type Severity = 'error' | 'warning';

export interface Finding {
  rule: string;
  severity: Severity;
  line: number;
  message: string;
}

const LAYERS = ['reset', 'tokens', 'base', 'components', 'utilities'] as const;

// Links, buttons, and focus, hover, active or current states: where the primary accent belongs.
const INTERACTIVE_SELECTOR = /(^|[\s,>+~(])(a|button)(?=$|[\s.:#[,>+~)])|\.btn\b|:(focus|focus-visible|focus-within|hover|active)\b|\[aria-(current|selected|pressed)|\.is-active\b/;

interface Node {
  prelude: string; // selector or at-rule prelude, comments removed
  line: number;
  children: Node[];
  declarations: { property: string; value: string; line: number }[];
  parent: Node | null;
}

// Replace comments and strings with spaces (keeping newlines) so braces or
// colons inside them can't confuse the parser and line numbers stay correct.
const blankComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));

function blank(css: string): string {
  return blankComments(css)
    .replace(/(["'])(?:\\.|(?!\1)[^\\\n])*\1/g, (m) => m[0] + m.slice(1, -1).replace(/[^\n]/g, ' ') + m[0]);
}

function parse(css: string): Node {
  // Parse the copy with strings blanked (so braces in strings are ignored), but
  // take display text from the copy with only comments blanked. Same length.
  const src = blank(css);
  const display = blankComments(css);
  const root: Node = { prelude: '', line: 1, children: [], declarations: [], parent: null };
  let current = root;
  let buffer = '';
  let bufferStart = 0;
  let bufferLine = 1;
  let line = 1;
  const text = (end: number) => display.slice(bufferStart, end);

  const flushDeclaration = (end: number) => {
    const t = text(end).trim();
    if (buffer.trim()) {
      const colon = t.indexOf(':');
      if (t.startsWith('@')) {
        current.children.push({ prelude: t.replace(/\s+/g, ' '), line: bufferLine, children: [], declarations: [], parent: current });
      } else if (colon > 0) {
        current.declarations.push({ property: t.slice(0, colon).trim().toLowerCase(), value: t.slice(colon + 1).trim(), line: bufferLine });
      }
    }
    buffer = '';
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\n') line++;
    if (ch === '{') {
      const node: Node = { prelude: text(i).trim().replace(/\s+/g, ' '), line: bufferLine, children: [], declarations: [], parent: current };
      current.children.push(node);
      current = node;
      buffer = '';
    } else if (ch === '}') {
      flushDeclaration(i);
      current = current.parent ?? root;
    } else if (ch === ';') {
      flushDeclaration(i);
    } else {
      if (!buffer.trim() && ch.trim()) { bufferLine = line; bufferStart = i; }
      buffer += ch;
    }
  }
  flushDeclaration(src.length);
  return root;
}

const layerOf = (node: Node): string | null => {
  for (let n: Node | null = node; n; n = n.parent) {
    const m = n.prelude.match(/^@layer\s+([\w-]+)\s*$/);
    if (m) return m[1];
  }
  return null;
};

const inReducedMotionMedia = (node: Node) => {
  for (let n: Node | null = node; n; n = n.parent) if (/prefers-reduced-motion\s*:\s*reduce/.test(n.prelude)) return true;
  return false;
};

const inDarkMedia = (node: Node) => {
  for (let n: Node | null = node; n; n = n.parent) if (/prefers-color-scheme\s*:\s*dark/.test(n.prelude)) return true;
  return false;
};

function walk(node: Node, visit: (n: Node) => void) {
  for (const child of node.children) { visit(child); walk(child, visit); }
}

const HARDCODED_COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch)\(\s*\d/i;

export interface CheckOptions {
  /** Name of the file being checked, e.g. "components.css". Used to know which layer it should use. */
  filename?: string;
}

export function checkCss(css: string, options: CheckOptions = {}): Finding[] {
  const findings: Finding[] = [];
  const add = (rule: string, severity: Severity, line: number, message: string) => findings.push({ rule, severity, line, message });
  const root = parse(css);
  const blanked = blank(css);

  // 1. Styles outside a layer block. Top level may only hold @layer, @import, @charset.
  for (const node of root.children) {
    if (/^@(layer|import|charset)\b/.test(node.prelude)) continue;
    add('outside-layer', 'error', node.line,
      `"${node.prelude || '(rule)'}" is outside any @layer block. Unlayered styles beat every layer; wrap it in @layer ${expectedLayer(options.filename) ?? '<layer>'} { }.`);
  }
  for (const d of root.declarations) {
    add('outside-layer', 'error', d.line, `Declaration "${d.property}" at the top level, outside any rule or layer.`);
  }

  // 2. Unknown layer names, and a layer that doesn't match the file.
  const expected = expectedLayer(options.filename);
  walk(root, (n) => {
    const m = n.prelude.match(/^@layer\s+([\w-]+)\s*$/);
    if (!m) return;
    if (!(LAYERS as readonly string[]).includes(m[1])) {
      add('unknown-layer', 'error', n.line, `Unknown layer "${m[1]}". The layers are: ${LAYERS.join(', ')}.`);
    } else if (expected && m[1] !== expected && n.parent === root) {
      add('wrong-layer', 'warning', n.line, `${options.filename} should use @layer ${expected}, not @layer ${m[1]}.`);
    }
  });

  // Declaration-level checks.
  const visitDeclarations = (n: Node) => {
    const layer = layerOf(n);
    for (const d of n.declarations) {
      // 3. !important. Allowed in a prefers-reduced-motion block, where it has
      //    to beat every animation and transition (the standard pattern).
      if (/!\s*important/i.test(d.value) && !inReducedMotionMedia(n)) {
        add('no-important', 'error', d.line, `!important on "${d.property}". Move the rule to a later layer instead.`);
      }

      if (layer === 'tokens') continue; // tokens.css is where raw values belong

      // 4. Hard-coded colours outside the tokens layer.
      if (HARDCODED_COLOUR.test(d.value)) {
        add('hardcoded-colour', 'error', d.line, `Hard-coded colour in "${d.property}: ${d.value}". Use a semantic token such as var(--text-primary) or var(--surface-raised).`);
      }

      // 5. Colour primitives used directly.
      const primitive = d.value.match(/var\(\s*(--color-[\w-]+)/);
      if (primitive) {
        add('primitive-token', 'error', d.line, `"${primitive[1]}" is a colour primitive. Components and utilities must use semantic tokens (--surface-*, --text-*, --border-*, --accent-*).`);
      }

      // 6. --accent-default (or the secondary --accent-2-default) used for text.
      const decorative = d.value.match(/var\(\s*--(accent(?:-2)?)-default\b/);
      if (decorative && (d.property === 'color' || d.property === 'fill' || d.property === 'caret-color')) {
        const fg = `--${decorative[1]}-fg`;
        add('accent-default-text', 'error', d.line, `--${decorative[1]}-default is decorative only and too low in contrast for text. Use var(${fg}) for accent text and icons.`);
      }
      if (decorative && decorative[1] === 'accent' && (d.property === 'background-color' || d.property === 'background')) {
        // Button backgrounds use --accent-fg too; flag only on button-like selectors.
        if (/\.btn|button/.test(n.prelude)) {
          add('accent-default-text', 'warning', d.line, `Amber button backgrounds should use var(--accent-fg), not --accent-default.`);
        }
      }

      // 6b. The secondary accent on something interactive. Conventions: "anything a reader clicks,
      // or that shows where they are, uses the primary accent ... Don't use it for links or buttons."
      if (/var\(\s*--accent-2-/.test(d.value) && (INTERACTIVE_SELECTOR.test(n.prelude) || /^outline/.test(d.property))) {
        add('secondary-accent-interactive', 'warning', d.line, `"${n.prelude}" looks interactive, but --accent-2-* is the secondary accent, for labels, highlights and decoration. Links, buttons, focus rings and hover or active states use the primary accent (--accent-*).`);
      }

      // 7. outline removed without a replacement focus style.
      const hasReplacementFocusStyle = n.declarations.some((x) => x.property === 'box-shadow' || x.property.startsWith('border'));
      if (d.property === 'outline' && /^(none|0)$/i.test(d.value) && !/:focus-visible/.test(n.prelude) && !hasReplacementFocusStyle) {
        add('outline-removed', 'warning', d.line, `"outline: ${d.value}" on "${n.prelude}" hides the focus ring. Keep it, or provide a :focus-visible style.`);
      }
    }
  };
  walk(root, visitDeclarations);

  // 8. Specificity hacks.
  walk(root, (n) => {
    if (n.prelude.startsWith('@')) return;
    for (const selector of n.prelude.split(',')) {
      // A class chained to itself, e.g. ".card.card"
      const repeated = selector.match(/(\.[\w-]+)\1(?![\w-])/)?.[1];
      if (repeated) add('specificity-hack', 'error', n.line, `"${selector.trim()}" repeats ${repeated} to raise specificity. Use layers instead.`);
      if (/#[\w-]+\s+[.#\w]/.test(selector) && !/^\s*#[\w-]+\s*$/.test(selector)) {
        add('specificity-hack', 'warning', n.line, `"${selector.trim()}" uses an ID to raise specificity. Use layers and classes instead.`);
      }
    }
  });

  // 9. Dark-mode overrides must cover both the explicit theme and the OS preference.
  // The OS preference can be covered by the media query the conventions show, or by
  // the starter's own `.os-dark:not([data-theme="light"])` selector: js/main.js sets
  // `os-dark` on <html> when the OS is dark, and the theme toggle icons use it.
  let explicitDarkLine = 0;
  let hasOsDark = false;
  walk(root, (n) => {
    if (/\[data-theme=["']?dark["']?\]/.test(n.prelude) && !inDarkMedia(n)) explicitDarkLine ||= n.line;
    if (/prefers-color-scheme\s*:\s*dark/.test(n.prelude)) hasOsDark = true;
    if (/\.os-dark:not\(\[data-theme=["']?light["']?\]\)/.test(n.prelude)) hasOsDark = true;
  });
  if (explicitDarkLine && !hasOsDark && expected !== 'tokens') {
    add('dark-mode-coverage', 'warning', explicitDarkLine,
      'Dark override uses only [data-theme="dark"]. Also add @media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) … } so OS dark mode is covered.');
  }

  // Unbalanced braces make every other result suspect.
  const opens = (blanked.match(/{/g) ?? []).length;
  const closes = (blanked.match(/}/g) ?? []).length;
  if (opens !== closes) add('syntax', 'error', 1, `Unbalanced braces: ${opens} "{" and ${closes} "}".`);

  return findings.sort((a, b) => a.line - b.line);
}

function expectedLayer(filename?: string): string | null {
  if (!filename) return null;
  const base = filename.split('/').pop()!.replace(/\.css$/, '');
  return (LAYERS as readonly string[]).includes(base) ? base : null;
}

export function formatFindings(findings: Finding[]): string {
  if (findings.length === 0) return 'No problems found. This CSS follows the Modern Web Starter rules this checker covers.';
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.length - errors;
  const head = `${errors} error${errors === 1 ? '' : 's'}, ${warnings} warning${warnings === 1 ? '' : 's'}:`;
  return [head, ...findings.map((f) => `  line ${f.line}  ${f.severity}  [${f.rule}]  ${f.message}`)].join('\n');
}
