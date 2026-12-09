<!-- Source: https://docs.modern-web-starter.com/logo-and-icons (web-starter-docs@05aa320) -->

Guide

# Logo and Icons

The nav shows the site name as text. Add a logo mark beside it or in its place, make sure it still works in dark mode and for screen readers, and replace the starter's placeholder favicon with your own.

## The site name

Every page starts with the name as text, in the serif font. It's a link to the home page, so it needs nothing else to be accessible.

The nav, as the starter ships it

```
<a href="index.html" class="site-nav__logo">Northlight Studio</a>
```

A logo comes in one of two shapes, and each has its own modifier:

- A mark, such as a symbol or monogram, shown beside the name: `.site-nav__logo--with-mark`

- A wordmark that already spells out the name, shown on its own: `.site-nav__logo--mark-only`

## A mark beside the name

The name stays visible, so the mark adds nothing for a screen reader. Hide it, or the link is read as the name twice, or as a file name: `aria-hidden="true"` on an inline SVG, `alt=""` on an image.

Inline SVG (recommended for a one-colour mark)

```
<a href="index.html" class="site-nav__logo site-nav__logo--with-mark">
  <svg class="site-nav__mark" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <!-- your mark's paths -->
  </svg>
  Northlight Studio
</a>
```

An image file

```
<a href="index.html" class="site-nav__logo site-nav__logo--with-mark">
  <img class="site-nav__mark" src="images/logo.svg" alt="" width="24" height="24">
  Northlight Studio
</a>
```

Give an image its `width` and `height`. The CSS sets the displayed size, but the attributes tell the browser the shape before the file arrives, so the nav doesn't shift as it loads.

## A wordmark on its own

With no visible name, the link needs one from somewhere. Keep the name in the link as screen-reader text and leave the image decorative. The link keeps its name even if the image fails to load.

Mark only

```
<a href="index.html" class="site-nav__logo site-nav__logo--mark-only">
  <img class="site-nav__mark" src="images/logo.svg" alt="" width="160" height="40">
  <span class="sr-only">Northlight Studio</span>
</a>
```

## Dark mode

A dark logo disappears on the dark nav. There are two ways to handle it.

### Inline SVG with `currentColor`

An inline SVG whose fill or stroke is `currentColor` takes the link's text colour, which comes from `--text-primary`. It changes with the theme like the rest of the page, with no extra CSS. This works for a mark in one colour.

### A light and a dark image

A logo with several colours, or one you only have as a file, needs a version for each theme. Put both in the link: the CSS shows the one that matches.

Two images, one shown at a time

```
<img class="site-nav__mark site-nav__mark--light" src="images/logo.svg" alt="" width="24" height="24">
<img class="site-nav__mark site-nav__mark--dark" src="images/logo-dark.svg" alt="" width="24" height="24">
```

css/components.css — the swap

```
.site-nav__mark--dark { display: none; }

[data-theme="dark"] .site-nav__mark--light,
.os-dark:not([data-theme="light"]) .site-nav__mark--light { display: none; }

[data-theme="dark"] .site-nav__mark--dark,
.os-dark:not([data-theme="light"]) .site-nav__mark--dark { display: block; }
```

Why not <picture>?

A `<picture>` with `media="(prefers-color-scheme: dark)"` follows the operating system only. It ignores the theme toggle, so someone who picks light mode on a dark OS would get the dark logo on a light nav. The classes follow `data-theme`, like every other dark-mode rule in the starter.

Live — toggle the theme in the top-right corner

Inline SVG with currentColor

A light and a dark image

## Sizing

`.site-nav__mark` is sized in `em`, so it scales with the name: 1.5em beside the name, 2em on its own, since a wordmark has to carry the name's size by itself. Either way it's capped at the nav's height less a little space, so it never touches the nav's edges.

A wide logo takes room from the links. When the logo and links no longer fit on one row, the nav switches to the menu button at any width, not only on small screens.

## Favicon and home-screen icon

The starter ships a placeholder icon set at the root, and every page links to it. Replace the three files with your own, keeping their names, and every page picks them up.

Every page — in <head> (pages in pages/ use ../)

```
<link rel="icon" href="favicon.ico" sizes="32x32">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
```

| File | What it is | Used for |
| --- | --- | --- |
| `favicon.svg` | The icon as a vector, sharp at any size | Browser tabs and bookmarks in browsers that support SVG icons |
| `favicon.ico` | 16, 32 and 48px PNGs in one file | Browsers that don't use the SVG, and anything that asks for `/favicon.ico` directly |
| `apple-touch-icon.png` | 180×180, square corners, no transparency | The icon when someone adds the site to an iPhone or iPad home screen |

- Keep them at the root. Browsers ask for `/favicon.ico` even on pages without the link tags, and a missing file logs a 404 on every page load.

- `sizes="32x32"` on the .ico stops browsers that support SVG from choosing the .ico instead.

- The touch icon has square corners. iOS rounds them itself, and shows transparent areas as black, so give it a solid background.

- Text in an SVG favicon can't load web fonts. Use a system font stack, or convert the letters to paths.

If you only have a PNG, make `favicon.ico` and `apple-touch-icon.png` from it, delete `favicon.svg` and remove its link tag from every page.

## With the MCP

When the Modern Web Starter MCP creates a project, it asks whether you have a logo and an icon:

- Logo: it goes in the nav on every page, beside the name or, if it already shows the name, on its own. Give a second version for dark mode if it's dark.

- Icon: it becomes the three icon files. Without one, a square logo is used, or else a placeholder of your initials in your brand colour, for you to replace later.

## Rules to follow

| Rule | Why |
| --- | --- |
| A mark beside the name gets `alt=""` or `aria-hidden="true"` | The name is already in the link; otherwise it's read twice |
| A mark on its own keeps the name in a `.sr-only` span | The link needs an accessible name, even if the image doesn't load |
| Give logo images `width` and `height` | The browser reserves the space, so the nav doesn't shift |
| A dark logo needs `currentColor` or a dark version | Otherwise it disappears on the dark nav |
| Swap logo images with the theme classes, not `<picture>` | `<picture>` ignores the theme toggle |
| Keep the icon files' names and their place at the root | Every page links to them, and browsers ask for `/favicon.ico` |
