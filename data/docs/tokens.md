<!-- Source: https://docs.modern-web-starter.com/tokens (web-starter-docs@3727243) -->

Core concept 02

# Design Tokens

A three-tier hierarchy that separates what a value is from what it means from where it's used. Change once, update everywhere.

## The three tiers

The core problem tokens solve is the difference between a colour and its purpose. `#d97706` is an amber colour. `--accent-default` is "the primary accent colour in this system." Those are different things, and conflating them causes maintenance pain.

T1

Primitives

Never used in components

--color-amber-500: #d97706;
--color-gray-950: #141414;
--space-4: 1rem;

→

T2

Semantic

Always use in components

--accent-default: var(--color-amber-500);
--text-primary: var(--color-gray-950);
--surface-raised: var(--color-white);

→

T3

Component

Scoped to their element

.card {
--card-padding: var(--space-6);
--card-radius: var(--radius-lg);
}

## Token naming

Tokens should describe purpose, not appearance. When a token's name describes what it looks like rather than what it does, renaming or retheming it becomes impossible without touching every reference.

✗ Appearance-named — breaks on theme change

--blue: #3b82f6;
--white: #ffffff;
--dark-gray: #1c1c1c;

✓ Purpose-named — survives any theme

--interactive-default: var(--color-blue-500);
--surface-raised: var(--color-white);
--surface-sunken: var(--color-gray-900);

### Naming convention

Semantic tokens follow a `[category]-[concept]-[variant]-[state]` pattern. Categories group related tokens and make the namespace scannable.

| Category | Examples | Covers |
| --- | --- | --- |
| `--surface-*` | `--surface-page`, `--surface-raised` | Background colours by elevation |
| `--text-*` | `--text-primary`, `--text-tertiary` | Text colours by visual weight |
| `--border-*` | `--border-subtle`, `--border-default` | Border colours by prominence |
| `--accent-*` | `--accent-default`, `--accent-subtle` | Brand / accent colour roles |
| `--accent-2-*` | `--accent-2-default`, `--accent-2-fg` | Secondary brand colour: labels, highlights, decoration |
| `--interactive-*` | `--interactive-default`, `--interactive-hover` | Interactive element colours |
| `--shadow-*` | `--shadow-sm`, `--shadow-lg` | Elevation shadows |

## Primary and secondary accent

The starter has two accent roles. `--accent-*` is the primary brand colour. `--accent-2-*` is a secondary one, with the same five tokens: `default`, `hover`, `subtle`, `muted` and `fg`.

Each secondary token is set to its primary counterpart, so a site with one brand colour looks exactly the same. The secondary colour only appears once you give it values of its own.

Clicks and location stay primary

Anything a reader clicks, or that shows where they are, uses the primary accent: links, buttons, focus rings and active states. Use the secondary accent for labels, highlights and decoration. Don't use it for links or buttons.

### Where each one is used

| Role | Used for |
| --- | --- |
| Primary | Links, `.btn--accent`, focus rings, active nav and table-of-contents links, active filters, tag hover, the reading progress bar, the featured pricing card |
| Secondary | Eyebrows (`.hero__eyebrow`, `.section__eyebrow`, `.page-header__eyebrow`, `.card__eyebrow`), the `blockquote` bar, the landing hero glow, sparkline bars, pricing ticks and badge |
| Your choice | `.badge--accent` or `.badge--secondary`, and the same pair for `.callout` and `.signup`; `.text-accent` or `.text-accent-2`; `.bg-accent` or `.bg-accent-2` |

### Setting a secondary colour

Give the `--accent-2-*` tokens their own values in all three theme blocks of `tokens.css`: light, the `prefers-color-scheme: dark` media query, and `[data-theme="dark"]`. The contrast rules are the same as the primary's: `--accent-2-fg` is for text and needs at least 4.5:1 on every surface, and `--accent-2-default` is for decoration only.

tokens.css — a teal secondary

```
/* Light */
:root, [data-theme="light"] {
  --accent-2-default: #14b8a6;
  --accent-2-hover:   #115e59;
  --accent-2-subtle:  #f0fdfa;
  --accent-2-muted:   #ccfbf1;
  --accent-2-fg:      #0f766e; /* 5.4:1 on white, 4.8:1 on the darkest light surface */
}

/* Dark: the same values in the media query and in [data-theme="dark"] */
[data-theme="dark"] {
  --accent-2-default: #2dd4bf;
  --accent-2-hover:   #5eead4;
  --accent-2-subtle:  rgb(19 78 74 / 0.2);
  --accent-2-muted:   rgb(19 78 74 / 0.35);
  --accent-2-fg:      #2dd4bf;
}
```

## Figma Variables connection

If your Figma Variable names mirror your CSS custom property names, there is zero translation cost between design and code. A Figma variable named `color/surface/raised` maps directly to `--surface-raised` in CSS.

High-leverage naming parity

When Figma Variable collections match CSS `@layer tokens` — light collection maps to `:root`, dark collection maps to `[data-theme="dark"]` — exporting tokens to CSS becomes a mechanical transform with no human interpretation required.

Figma → Style Dictionary → CSS pipeline

```
/* Figma Variables export (JSON) */
{
  "color/surface/raised": { "value": "#ffffff" },
  "color/accent/default": { "value": "#d97706" }
}

/* Style Dictionary transforms to CSS */
@layer tokens {
  :root {
    --surface-raised: #ffffff;
    --accent-default: #d97706;
  }
}
```

## Live token values

These swatches show the current resolved value of each semantic token. Toggle the theme to watch them update — the swatch backgrounds are set as `background-color: var(--token-name)` and the browser resolves them live.

Live token swatches — toggle dark mode to see them change

## Token reference

### Space

Based on a 4px grid. Use these instead of arbitrary values.

| Token | Value | px |
| --- | --- | --- |
| `--space-1` | 0.25rem | 4px |
| `--space-2` | 0.5rem | 8px |
| `--space-3` | 0.75rem | 12px |
| `--space-4` | 1rem | 16px |
| `--space-5` | 1.25rem | 20px |
| `--space-6` | 1.5rem | 24px |
| `--space-8` | 2rem | 32px |
| `--space-10` | 2.5rem | 40px |
| `--space-12` | 3rem | 48px |
| `--space-16` | 4rem | 64px |
| `--space-20` | 5rem | 80px |
| `--space-24` | 6rem | 96px |
| `--space-32` | 8rem | 128px |

### Typography scale

Major Third ratio (1.25×). Use `clamp()` for responsive headings.

| Token | Value | ~px |
| --- | --- | --- |
| `--size-3xs` | 0.512rem | ~8px |
| `--size-2xs` | 0.64rem | ~10px |
| `--size-xs` | 0.8rem | ~13px |
| `--size-sm` | 1rem | 16px — body |
| `--size-md` | 1.25rem | 20px |
| `--size-lg` | 1.563rem | 25px |
| `--size-xl` | 1.953rem | 31px |
| `--size-2xl` | 2.441rem | 39px |
| `--size-3xl` | 3.052rem | 49px |
| `--size-4xl` | 3.815rem | 61px |
| `--size-5xl` | 4.768rem | 76px |

### Font families

| Token | Value | Use for |
| --- | --- | --- |
| `--font-serif` | Instrument Serif, Georgia | Headings, display text, blockquotes |
| `--font-sans` | Outfit, system-ui | Body text, UI labels, metadata |
| `--font-mono` | JetBrains Mono, Fira Code | Code, technical content, labels |
