# CLAUDE.md

## This project: Modern Web Starter MCP

Created from the Modern Web Starter.

- **Your pages:** `index.html` (home), `pages/setup.html` (Setup), `pages/tools.html` (Tools).
  Add a page by copying one of these, then add it to the nav and footer on every page.
- **Examples:** the starter's demo pages were deleted from this site. To copy a
  component's markup, see the component catalog in the Modern Web Starter, or ask an
  assistant with the Modern Web Starter MCP connected.
- The file structure and conventions below describe the starter as a whole.


This file provides context for AI assistants (Claude Code and others) working on this codebase.
Read it before writing any code, modifying styles, or adding components.

---

## Project Overview

A minimal, no-framework HTML/CSS/JS starter for building small websites and web applications.
The design system is token-driven. Styles are organised into CSS Cascade Layers.
JavaScript is vanilla ES modules — no build step required for development.

---

## File Structure

```
/
├── index.html                  # Home / component showcase
├── favicon.ico                 # Icons: replace these three with your own
├── favicon.svg
├── apple-touch-icon.png        # 180×180, square corners (iOS rounds them)
├── pages/
│   ├── landing.html            # Marketing landing page layout
│   ├── article.html            # Long-form prose layout with TOC
│   ├── sidebar.html            # Content listing with filter sidebar
│   ├── full-width.html         # App shell / dashboard layout
│   └── components.html         # Component catalog: every component with live examples
├── css/
│   ├── main.css                # Entry point — declares layer order, imports partials
│   ├── tokens.css              # Design tokens (primitives → semantic → component)
│   ├── reset.css               # Opinionated modern reset
│   ├── base.css                # Global element styles
│   ├── components.css          # Reusable UI component classes
│   └── utilities.css           # Single-purpose utility classes
└── js/
    └── main.js                 # Theme toggle, mobile nav, scroll utilities
```

---

## CSS Architecture

### Layer Order

Layer precedence is declared once at the top of `css/main.css`:

```css
@layer reset, tokens, base, components, utilities;
```

**Never change this order.** Higher layers (later in the declaration) win over lower ones
regardless of specificity. Utilities always beat components. Components always beat base.

| Layer        | Purpose                                        | Who wins over it? |
|--------------|------------------------------------------------|-------------------|
| `reset`      | Browser default normalisation                  | Everyone          |
| `tokens`     | CSS custom property definitions                | base, components, utilities |
| `base`       | Element-level defaults (h1, p, a, input…)     | components, utilities |
| `components` | Semantic component classes (.card, .btn…)     | utilities         |
| `utilities`  | Single-purpose overrides (.flex, .mt-8…)       | Nothing           |

### Adding styles

- **New component?** Add it to `css/components.css` inside the `@layer components { }` block.
- **New utility?** Add it to `css/utilities.css` inside the `@layer utilities { }` block.
- **New global element style?** Add it to `css/base.css` inside `@layer base { }`.
- **Never write styles outside a layer block** — unlayered styles beat all layers and
  will cause unexpected overrides.
- **Never use `!important`** — if you feel the need, you're in the wrong layer.

---

## Design Token System

Three-tier hierarchy defined in `css/tokens.css`:

### Tier 1 — Primitives
Raw values with no semantic meaning. **Never reference primitives in components or utilities.**

```css
--color-amber-500: #d97706;
--size-sm: 1rem;
--space-4: 1rem;
```

### Tier 2 — Semantic tokens
Purpose-named tokens that reference primitives. **Always use these in components.**

```css
--text-primary:    var(--color-gray-950);
--surface-page:    var(--color-gray-50);
--accent-default:  var(--color-amber-500);
--border-subtle:   var(--color-gray-200);
```

**Key semantic token groups:**
- `--surface-*` — background colors (page, raised, overlay, sunken, invert)
- `--text-*` — text colors (primary, secondary, tertiary, disabled, invert, on-accent)
- `--border-*` — border colors (subtle, default, strong, invert)
- `--accent-*` — accent/brand colors (default, hover, subtle, muted, **fg**)
- `--accent-2-*` — secondary accent, the same five roles. Defaults to the primary accent (see below)
- `--interactive-*` — interactive element colors
- `--status-*` — status colours (success, warning, neutral, error; each `-fg` and `-bg`). Use `--status-error-fg` for form validation messages and invalid-field borders
- `--shadow-*` — box shadows (sm, md, lg, xl)
- `--focus-ring` — focus indicator color

#### `--accent-fg` vs `--accent-default`

These two tokens serve different purposes and must not be confused:

| Token | Value (light) | Value (dark) | Contrast on bg | Use for |
|-------|--------------|--------------|----------------|---------|
| `--accent-default` | amber-500 (#d97706) | amber-400 (#f59e0b) | ~3:1 | Decorative only — borders, backgrounds, sparklines, checkmarks |
| `--accent-fg` | amber-700 (#9a3412) | amber-400 (#f59e0b) | 7.25:1 / 8:1 | **Text and interactive foreground** — links, `.text-accent`, button backgrounds (eyebrows use `--accent-2-fg`) |

**Rule:** Any time amber appears as text, an icon color, or a button background, use `--accent-fg`.
Use `--accent-default` only when the amber is decorative and contrast against it is not required.

#### Primary and secondary accent

`--accent-2-*` is a second brand colour with the same five roles and the same contrast rules
(`--accent-2-fg` for text, `--accent-2-default` for decoration only). Each one is set to its
primary counterpart (`--accent-2-default: var(--accent-default)`), so a site with one brand colour
looks the same. To add a second colour, give the `--accent-2-*` tokens their own values in all three
theme blocks of `tokens.css`, keeping `--accent-2-fg` at 4.5:1 or more on every surface.

| Primary accent (`--accent-*`): interactive | Secondary accent (`--accent-2-*`): emphasis and decoration |
|---|---|
| Links, `.btn--accent`, focus rings, active nav and TOC links, active filters, tag hover, reading progress, featured pricing card | Eyebrows (`.hero__eyebrow`, `.section__eyebrow`, `.page-header__eyebrow`, `.card__eyebrow`), the `blockquote` bar, the landing hero glow, sparkline bars, pricing ticks and badge, `.badge--secondary`, `.callout--secondary`, `.signup--secondary`, `.text-accent-2`, `.bg-accent-2` |

**Rule:** anything a reader clicks, or that shows where they are, uses the primary accent. Use the
secondary accent for labels, highlights and decoration. Don't use it for links or buttons.

### Tier 3 — Component tokens (when needed)
Scoped tokens for complex components. Prefix with the component name:

```css
.card {
  --card-padding: var(--space-6);
  --card-radius: var(--radius-lg);
}
```

### Dark mode
Dark mode is a semantic token concern, not a component concern.

- Default light mode tokens are on `:root` and `[data-theme="light"]`
- Dark mode overrides are on `@media (prefers-color-scheme: dark) :root:not([data-theme="light"])`
  and `[data-theme="dark"]`
- Components and utilities never contain dark-mode overrides — they only reference
  semantic tokens, which handle theming transparently

**Never do this:**
```css
/* WRONG — colour concern in the component layer */
.card {
  background: white;
}
[data-theme="dark"] .card {
  background: #1c1c1c;
}
```

**Always do this:**
```css
/* CORRECT — semantic token handles both modes */
.card {
  background-color: var(--surface-raised);
}
```

---

## Naming Conventions

### CSS classes

Use **BEM-style** for components: `block__element--modifier`

```css
.card              /* Block */
.card__body        /* Element */
.card__title       /* Element */
.card--interactive /* Modifier */
.card--featured    /* Modifier */
```

### State classes

Use `is-` prefix for JS-driven state:

```css
.is-active
.is-open
.is-visible
.is-loading
```

### Data attributes

Use `data-` attributes for JS hooks. Never use component classes as JS selectors.

```html
<!-- JS targets data-reveal, not .card -->
<div class="card" data-reveal data-reveal-delay="80">
```

---

## Typography

### Font families

```css
var(--font-serif)  /* Instrument Serif — headings, display text, quotes */
var(--font-sans)   /* Outfit — body text, UI labels, metadata */
var(--font-mono)   /* JetBrains Mono — code, technical content */
```

### Scale

Major Third scale (1.25x ratio). Use the named sizes:

```css
var(--size-3xs)  /* ~8px  */
var(--size-2xs)  /* ~10px */
var(--size-xs)   /* ~13px */
var(--size-sm)   /* 16px — base body size */
var(--size-md)   /* 20px */
var(--size-lg)   /* 25px */
var(--size-xl)   /* 31px */
var(--size-2xl)  /* 39px */
var(--size-3xl)  /* 49px */
var(--size-4xl)  /* 61px */
var(--size-5xl)  /* 76px */
```

### Fluid headings

`h1`–`h3` use `clamp()` for fluid sizing. Maintain this pattern for new display text:

```css
font-size: clamp(var(--size-xl), 3vw, var(--size-3xl));
```

---

## Layout

### Containers

```html
<div class="container">        <!-- max 1280px -->
<div class="container--wide">  <!-- max 1024px -->
<div class="container--narrow"><!-- max 760px  -->
```

### Layout tokens

```css
var(--layout-max-width)      /* 1280px */
var(--layout-content-width)  /* 760px — prose/article */
var(--layout-wide-width)     /* 1024px */
var(--layout-sidebar-width)  /* 280px */
var(--layout-section-gap)    /* 5rem — between page sections */
var(--nav-height)            /* 4rem — sticky nav reference */
```

### Spacing

Use spacing tokens, not arbitrary values. The base grid is 4px.

```css
var(--space-1)   /* 4px  */
var(--space-2)   /* 8px  */
var(--space-3)   /* 12px */
var(--space-4)   /* 16px */
var(--space-5)   /* 20px */
var(--space-6)   /* 24px */
var(--space-8)   /* 32px */
var(--space-10)  /* 40px */
var(--space-12)  /* 48px */
var(--space-16)  /* 64px */
var(--space-20)  /* 80px */
var(--space-24)  /* 96px */
var(--space-32)  /* 128px */
```

---

## JavaScript

`js/main.js` exports four items:

```js
import { Theme, Nav, debounce, delegate } from './js/main.js';
```

- **`Theme`** — `.init()`, `.toggle()`, `.getActive()`, `.set('dark'|'light')`
- **`Nav`** — `.init()` — active link highlighting, the menu toggle, and collapsing the links into the menu below 768px or whenever they don't fit on one row (adds `.site-nav--collapsed`)
- **`debounce(fn, delay)`** — utility
- **`delegate(selector, event, handler, root?)`** — event delegation utility

### Theme initialisation

The theme must be applied **before** `<body>` renders to prevent flash of wrong theme.
Each page includes this inline script in `<head>`:

```html
<script>
  (function () {
    var stored = null;
    try { stored = localStorage.getItem('theme-preference'); } catch (e) {}
    var theme = stored || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  })();
</script>
```

**Do not remove or move this script.**

### Reveal animations

Add `data-reveal` to any element to trigger a fade-in + translate on scroll.
Control stagger timing with `data-reveal-delay="80"` (milliseconds).

```html
<div class="card" data-reveal data-reveal-delay="0">…</div>
<div class="card" data-reveal data-reveal-delay="80">…</div>
<div class="card" data-reveal data-reveal-delay="160">…</div>
```

---

## Accessibility Requirements

This codebase targets **WCAG 2.1 AA / Section 508** compliance.

### Colour contrast

- Normal text (< 18pt regular / < 14pt bold): minimum **4.5:1** contrast ratio
- Large text (≥ 18pt regular or ≥ 14pt bold): minimum **3:1**
- Non-text UI elements (focus rings, icons, borders conveying information): minimum **3:1** (WCAG 1.4.11)
- **Never use `--accent-default`** (amber-500, ~3:1 on white) for text or interactive foreground — use `--accent-fg` instead. The same goes for `--accent-2-default`: use `--accent-2-fg`
- `--focus-ring` is set to amber-700 in light mode (7.25:1) and amber-400 in dark mode (8:1)

### Reduced motion

Motion preferences must be respected at **both** the CSS and JS levels:

- **CSS level:** `reset.css` zeroes `transition-duration` and `animation-duration` via `@media (prefers-reduced-motion: reduce)`. No component-level override needed.
- **JS level:** `initRevealAnimations()` must return early if `prefers-reduced-motion: reduce` is set — without this, elements start at `opacity: 0` and never animate in. `initSmoothScroll()` must use `behavior: 'auto'` instead of `'smooth'`.

Never add JS-injected animations without checking `window.matchMedia('(prefers-reduced-motion: reduce)').matches` first.

### ARIA landmark rules

- **No nested `<nav>` landmarks.** A `<nav>` inside a `<nav>` is invalid. Use a `<div>` for the outer wrapper and place `aria-label` on the inner `<nav>`.
- **No role conflicts.** `<article>` has an implicit ARIA role of `article`. Do not also apply `role="listitem"` — use a neutral `<div role="listitem">` instead.

### Dark mode coverage

Prefer a semantic token (as the status pills do with `--status-*`), so the component needs no dark-mode override at all. If a component genuinely needs one (e.g. swapping an icon), always include **both** selectors:

```css
/* OS-level dark mode for users who haven't toggled manually */
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) .your-component { … }
}
/* Explicit theme override */
[data-theme="dark"] .your-component { … }
```

Using only `[data-theme="dark"]` will miss users whose OS is dark but who haven't interacted with the theme toggle.

`js/main.js` also puts an `os-dark` class on `<html>` whenever the OS is dark, so `.os-dark:not([data-theme="light"]) .your-component` covers OS dark mode too. The theme toggle's sun and moon icons use it. Either form satisfies `check_css`.

### General requirements

- Every page must have a `<a class="skip-link" href="#main">Skip to content</a>` as the first focusable element
- All `<img>` must have descriptive `alt` attributes, or `alt=""` for decorative images
- `aria-hidden="true"` on all decorative SVG icons
- Interactive elements must be reachable and operable via keyboard
- Never remove `outline` from focused elements without providing an equivalent `focus-visible` style
- Use `aria-label` on icon-only buttons
- Use `aria-current="page"` on the active navigation link
- A logo mark beside the visible site name is decorative: `aria-hidden="true"` on an SVG, `alt=""` on an image. A mark with no visible name (`.site-nav__logo--mark-only`) keeps the name in the link as `<span class="sr-only">`
- Use semantic HTML elements: `<nav>`, `<main>`, `<article>`, `<aside>`, `<section>`, `<header>`, `<footer>`

---

## What Not to Do

- **No utility framework CSS** (no Tailwind, no Bootstrap) — use semantic component classes and the utilities layer
- **No CSS-in-JS** — all styles live in the `css/` directory
- **No framework JS** (no React, no Vue) unless the project scope changes significantly
- **No `!important`** — solve it with layers instead
- **No inline styles** for design decisions — use tokens and component classes
- **Exception — data-driven custom properties:** when a value comes from data rather than a design decision (e.g. a chart bar's height), set it as a CSS custom property inline and resolve it in the stylesheet. This keeps the design concern in CSS while allowing the value to vary per-element:
  ```html
  <!-- HTML: data value as a custom property -->
  <div class="sparkline__bar" style="--bar-height: 72%"></div>
  ```
  ```css
  /* CSS: design decision stays in the stylesheet */
  .sparkline__bar { height: var(--bar-height, 50%); }
  ```
- **No hardcoded colours** — always reference a token
- **No specificity hacks** (`.foo.foo`, `#app .component`) — layers solve this
- **No styles outside a layer block** in any of the CSS partials

---

## Adding a New Page

1. Copy the closest existing page template from `pages/`
2. Update `<title>` and `<meta name="description">`
3. Add the page to the nav links in all pages (including `index.html`)
4. Set `aria-current="page"` on the matching nav link (JS does this automatically)
5. Include the theme-init inline script in `<head>` (copy from an existing page)
6. Reference the correct relative path for `css/main.css`, `js/main.js` and the three icon links (`favicon.ico`, `favicon.svg`, `apple-touch-icon.png`)

---

## Adding a New Component

1. Add the component's HTML to the relevant page(s)
2. Add its CSS to `css/components.css` **inside** `@layer components { }`
3. Name the block class semantically (`.component-name`)
4. Reference only semantic tokens — no primitives, no hardcoded values
5. Document any component-level CSS custom properties at the top of the block
6. Add an example to `index.html` in the component showcase section if it's reusable
7. Add an entry to `pages/components.html` (the component catalog) in the matching section

---

## Production Considerations

- Replace native CSS `@import` in `main.css` with `postcss-import` for production builds
  (avoids render-blocking sequential HTTP requests)
- Consider adding a `vite.config.js` or similar bundler config
- Generated CSS build artifacts should be in `.gitignore` if using a build pipeline
- The JS uses ES module syntax — add `type="module"` attribute is already on all `<script>` tags