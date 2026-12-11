// The Modern Web Starter MCP server, independent of how it is delivered.
//
// Entry points wrap this with a transport:
//   src/entry/stdio.ts  → local npm package (stdio), fileAccess: true
//   src/entry/http.ts   → hosted at mcp.modern-web-starter.com (later), fileAccess: false
//
// Rule for new tools: return content rather than writing files, so they work
// in both. Only tools that must touch the reader's disk go behind fileAccess.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadData, readDoc } from './data.js';
import { checkCss, formatFindings } from './check-css.js';
import { describeToken, searchTokens } from './tokens.js';
import { createProject, describeTemplate } from './create-project.js';
import { LAYOUTS } from './site-setup.js';
import { galleryMarkup, LIGHTBOX } from './gallery.js';
import { addGallery, isLargeImage } from './add-gallery.js';
import { brandTokens, FONT_CATEGORIES, formatBrandInstructions, planFonts, formatRatio } from './brand.js';

// A font the reader wants for headings or body text (create_project and brand_tokens)
const fontSchema = (role: string) => z.object({
  family: z.string().trim().min(1).max(60).describe('Font family name as Google Fonts or the foundry writes it, e.g. "Source Sans 3".'),
  category: z.enum(FONT_CATEGORIES).optional().describe('Its style, for the fallback font: serif, sans-serif, monospace, display or handwriting.'),
  weights: z.array(z.number().int().min(100).max(900)).max(9).optional().describe(`Weights to load from Google Fonts, only ones the family has. Default: ${role === 'heading' ? '400' : '400, 500, 600 and 700'}.`),
  googleFonts: z.boolean().optional().describe('Load it from Google Fonts (default true). false if the user will add the font files themselves.'),
}).optional().describe(`The ${role} font, if the user has one. Omit to keep the starter's.`);

const brandColorSchema = z.string().trim().regex(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Use a hex colour like #2563eb.')
  .optional().describe("The user's brand colour as hex, e.g. #2563eb. Omit to keep the starter's amber.");
const secondaryColorSchema = z.string().trim().regex(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, 'Use a hex colour like #0f766e.')
  .optional().describe("An optional second brand colour as hex, e.g. #0f766e, for eyebrows, labels, highlights and decoration (--accent-2-*). Links, buttons and focus rings stay on the brand colour. Omit to use the brand colour for both.");

export interface ServerOptions {
  /** Register tools that read or write the reader's files. True locally, false when hosted. */
  fileAccess: boolean;
}

const URI = 'modern-web-starter://';

const INSTRUCTIONS = `Tools and reference for building with the Modern Web Starter: a no-framework HTML/CSS/JS starter with CSS cascade layers, a three-tier design token system, light and dark mode, and WCAG 2.1 AA requirements.

Before writing or changing styles in a Modern Web Starter project, read the conventions (read_docs with page "conventions", or the modern-web-starter://conventions resource). Use find_token to choose tokens, and run check_css on CSS you write before presenting it.`;

export function createServer(options: ServerOptions): McpServer {
  const data = loadData();
  const server = new McpServer(
    { name: 'modern-web-starter', title: 'Modern Web Starter', version: data.version },
    { instructions: INSTRUCTIONS },
  );

  // ── Resources ───────────────────────────────────────────────────────────────

  server.registerResource('conventions', `${URI}conventions`, {
    title: 'Conventions (CLAUDE.md)',
    description: 'Architecture, token, naming and accessibility rules for Modern Web Starter projects.',
    mimeType: 'text/markdown',
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: data.conventions }] }));

  server.registerResource('tokens', `${URI}tokens`, {
    title: 'Design tokens',
    description: 'Every design token with its tier, group, light and dark values, and resolved colours.',
    mimeType: 'application/json',
  }, async (uri) => ({
    contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify({ source: data.tokensSource, tokens: data.tokens }, null, 2) }],
  }));

  for (const page of data.docs) {
    server.registerResource(`docs-${page.slug}`, `${URI}docs/${page.slug}`, {
      title: page.title,
      description: page.description,
      mimeType: 'text/markdown',
    }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: readDoc(page.slug) }] }));
  }

  // ── Tools ───────────────────────────────────────────────────────────────────
  // Tools mirror the resources too, because some clients only support tools.

  const pages = ['conventions', ...data.docs.map((p) => p.slug)] as [string, ...string[]];

  server.registerTool('read_docs', {
    title: 'Read Modern Web Starter docs',
    description: `Read the conventions or a docs page. "conventions" is the full rulebook (layers, tokens, naming, accessibility). Docs pages: ${data.docs.map((p) => `"${p.slug}" (${p.title})`).join(', ')}.`,
    inputSchema: { page: z.enum(pages).describe('Which page to read.') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ page }) => ({
    content: [{ type: 'text', text: page === 'conventions' ? data.conventions : readDoc(page) }],
  }));

  server.registerTool('find_token', {
    title: 'Find a design token',
    description: 'Find the right design token by purpose ("subtle border", "page background", "accent text"), by name fragment ("surface", "space-4"), or by colour ("#9a3412"). Semantic tokens are listed first; components must use semantic tokens, never colour primitives.',
    inputSchema: {
      query: z.string().min(1).describe('A purpose, name fragment or hex colour.'),
      limit: z.number().int().min(1).max(30).optional().describe('Maximum results (default 8).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ query, limit }) => {
    const matches = searchTokens(data.tokens, query, limit ?? 8);
    const text = matches.length
      ? matches.map((m) => describeToken(m.token)).join('\n\n')
      : `No token matches "${query}". Try a purpose word such as surface, text, border, accent, shadow, space or radius.`;
    return { content: [{ type: 'text', text }] };
  });

  server.registerTool('brand_tokens', {
    title: 'Brand colour and fonts as Modern Web Starter tokens',
    description: [
      'Turn a brand colour, an optional secondary colour and/or heading and body fonts into edits for an existing Modern Web Starter project: a --color-brand-* scale, the accent and focus-ring tokens for light and dark mode, a --color-brand-2-* scale and the --accent-2-* tokens for the secondary colour, the font tokens and the Google Fonts <link>.',
      'Accent shades are chosen by measuring contrast, so text, links and buttons meet WCAG AA (4.5:1) in both modes; if the brand colour itself is too light or dark for text, it is kept for decorative accents and the report explains why.',
      'Returns the edits to make; it changes no files. For a new project, pass the same options to create_project instead.',
    ].join(' '),
    inputSchema: { brandColor: brandColorSchema, secondaryColor: secondaryColorSchema, headingFont: fontSchema('heading'), bodyFont: fontSchema('body') },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ brandColor, secondaryColor, headingFont, bodyFont }) => {
    try {
      if (!brandColor && !secondaryColor && !headingFont && !bodyFont) throw new Error('Give a brandColor, a secondaryColor, a headingFont or a bodyFont.');
      const brand = brandColor ? brandTokens(brandColor) : null;
      const secondary = secondaryColor ? brandTokens(secondaryColor, 'secondary') : null;
      const fonts = headingFont || bodyFont ? planFonts({ heading: headingFont, body: bodyFont }) : null;
      return { content: [{ type: 'text', text: formatBrandInstructions(brand, fonts, secondary) }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
    }
  });

  server.registerTool('gallery_markup', {
    title: 'Gallery and lightbox markup',
    description: [
      'Return the Modern Web Starter gallery grid and lightbox HTML for images the user already has in their site, without changing files.',
      'Every image needs alt text describing what it shows: draft it from the image and ask the user to approve it. Mark an image decorative only if it adds nothing for someone who can\'t see it.',
      'Give each image\'s real width and height so the page doesn\'t jump while loading. To copy images into a project and build a whole gallery page, use add_gallery.',
    ].join(' '),
    inputSchema: {
      images: z.array(z.object({
        src: z.string().trim().min(1).describe('Image URL relative to the page, e.g. ../images/gallery/beach.jpg'),
        width: z.number().int().positive().describe('Image width in pixels'),
        height: z.number().int().positive().describe('Image height in pixels'),
        alt: z.string().trim().max(250).optional().describe('What the image shows, approved by the user. Required unless decorative.'),
        caption: z.string().trim().max(200).optional().describe('Visible caption under the thumbnail and in the lightbox'),
        decorative: z.boolean().optional().describe('true only if the image adds nothing for someone who can\'t see it (alt="")'),
      })).min(1).max(100),
      square: z.boolean().optional().describe('Square thumbnails (gallery--square) instead of each image\'s own shape'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ images, square }) => {
    try {
      const text = [
        'Put the gallery where it should appear inside <main>:', '', '```html', galleryMarkup(images, { square }), '```', '',
        'Put the lightbox once per page, right after </main> (skip it if the page already has one):', '', '```html', LIGHTBOX, '```', '',
        'js/main.js opens the lightbox and adds keyboard navigation; nothing else is needed.',
      ].join('\n');
      return { content: [{ type: 'text', text }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
    }
  });

  server.registerTool('check_css', {
    title: 'Check CSS against the starter rules',
    description: 'Check CSS for Modern Web Starter rule violations: styles outside a layer, unknown or mismatched layers, !important, hard-coded colours, colour primitives in components, --accent-default or --accent-2-default used for text, the secondary accent (--accent-2-*) on links, buttons or hover and focus states, removed focus outlines, specificity hacks and incomplete dark-mode overrides. Pass the CSS text; give the filename (e.g. components.css) to also check it uses the right layer.',
    inputSchema: {
      css: z.string().min(1).describe('The CSS to check.'),
      filename: z.string().optional().describe('The file it belongs in, e.g. "components.css" or "css/utilities.css".'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ css, filename }) => {
    const findings = checkCss(css, { filename });
    return { content: [{ type: 'text', text: formatFindings(findings) }] };
  });

  if (options.fileAccess) {
    server.registerTool('create_project', {
      title: 'Create a new Modern Web Starter project',
      description: [
        'Create a new site from the Modern Web Starter in a new, empty folder on this computer.',
        'Before calling this, ask the user for the site\'s name and its main navigation items (for example About, Services, Contact), and offer to add a one-line tagline. Use their words; don\'t make these up. Home is always included.',
        'Also ask whether they have a brand colour and heading or body fonts; skip any they don\'t have. A brand colour becomes accent tokens that meet WCAG AA in light and dark mode (see brand_tokens).',
        'If they give a brand colour, ask whether they have any other brand colours. A second one becomes the secondary accent, used for eyebrows, labels, highlights and decoration; links and buttons stay on the brand colour. Don\'t suggest one if they don\'t have it.',
        'Ask too whether they have a logo file (and a version for dark mode, and whether the logo already shows the site name) and a square icon for the browser tab. The logo goes in the nav on every page. The icon becomes favicon.ico, favicon.svg and apple-touch-icon.png; without one, a square logo is used, or else a placeholder of the site\'s initials in the brand colour.',
        'If they want a gallery of their own images, call add_gallery afterwards.',
        'Each nav item becomes a page: "basic" (a heading and a text section, the default) or a copy of a demo layout to edit: "article" (long-form text with a table of contents), "landing" (marketing sections) or "sidebar" (a listing with a filter sidebar).',
        `It copies ${describeTemplate()}, then makes index.html the home page, adds pages/<name>.html for each nav item with the site name, nav and footer filled in, and moves the starter's showcase, demo layouts and component catalog to pages/examples/ for reference.`,
        'Refuses to write into a folder that already has files in it.',
      ].join(' '),
      inputSchema: {
        directory: z.string().min(1).describe('Absolute path of the new project folder. It must not exist yet, or be empty.'),
        siteName: z.string().trim().min(1).max(80).describe('The site or app name, exactly as the user gave it. Shown in the nav logo, page titles and footer.'),
        tagline: z.string().trim().max(200).optional().describe('Optional one-line description of the site, from the user. Used on the home page and in its meta description.'),
        navItems: z.array(z.object({
          label: z.string().trim().min(1).max(40).describe('Nav label, e.g. "About".'),
          layout: z.enum(LAYOUTS).optional().describe('Page layout: basic (default), article, landing or sidebar.'),
        })).min(1).max(8).describe('The main navigation items, in order, not including Home.'),
        brandColor: brandColorSchema,
        secondaryColor: secondaryColorSchema,
        headingFont: fontSchema('heading'),
        bodyFont: fontSchema('body'),
        logo: z.object({
          source: z.string().min(1).describe('Absolute path of the logo file on this computer: SVG, PNG, JPEG, GIF, WebP or AVIF.'),
          darkSource: z.string().min(1).optional().describe('Optional absolute path of a version for dark mode, such as a light-coloured logo. Without one, the logo shows as it is in both themes.'),
          includesName: z.boolean().optional().describe('true if the logo already shows the site name (a wordmark): the nav shows the logo alone, with the name as screen-reader text. Default false: the logo sits beside the name.'),
        }).optional().describe('The user\'s logo, if they have one.'),
        favicon: z.string().min(1).optional().describe('Absolute path of a square icon file (SVG, PNG, JPEG or GIF) for the browser tab and home screen, if the user has one.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async ({ directory, siteName, tagline, navItems, brandColor, secondaryColor, headingFont, bodyFont, logo, favicon }) => {
      try {
        const result = createProject(directory, { siteName, tagline, navItems }, { brandColor, secondaryColor, fonts: { heading: headingFont, body: bodyFont }, logo, favicon });
        const brandLines = result.brand
          ? ['', `Brand colour ${result.brand.scale.brand} (css/tokens.css):`, ...result.brand.notes.map((n) => `  ${n}`),
            `  Lowest contrast of any accent text or button: ${formatRatio(Math.min(...[...result.brand.light.checks, ...result.brand.dark.checks].map((c) => c.ratio)))} (AA needs 4.5:1).`]
          : [];
        const secondaryLines = result.secondary
          ? ['', `Secondary colour ${result.secondary.scale.brand} (css/tokens.css, --accent-2-*): eyebrows, labels, highlights and decoration. Links and buttons stay on the ${result.brand ? 'brand colour' : "starter's amber"}.`,
            ...result.secondary.notes.map((n) => `  ${n}`),
            ...(result.secondaryNote ? [`  ${result.secondaryNote}`] : []),
            `  Lowest contrast of any secondary text: ${formatRatio(Math.min(...[...result.secondary.light.checks, ...result.secondary.dark.checks].map((c) => c.ratio)))} (AA needs 4.5:1).`]
          : [];
        const fontLines = result.fonts ? ['', 'Fonts:', ...result.fonts.notes.map((n) => `  ${n}`)] : [];
        const logoLines = result.logo ? ['', 'Logo:',
          `  ${result.logo.light.src}${result.logo.dark ? ` (light mode) and ${result.logo.dark.src} (dark mode)` : ''} in the nav on every page, ${result.logo.includesName ? 'on its own, with the site name as screen-reader text' : 'beside the site name'}.`,
          ...(result.logo.dark ? [] : ['  It shows as it is in dark mode too. If it\'s hard to see on a dark background, add a dark-mode version (see the Site logo entry in pages/examples/components.html).']),
        ] : [];
        const { icons } = result;
        const iconFiles = icons.noSvg ? 'favicon.ico and apple-touch-icon.png' : 'favicon.ico, favicon.svg and apple-touch-icon.png';
        const iconLines = ['', `Icons (${iconFiles}):`,
          icons.from === 'favicon' ? '  Made from the icon file.'
            : icons.from === 'logo' ? '  Made from the logo.'
            : icons.from === 'monogram' ? `  A placeholder: "${icons.monogram!.letters}" on ${icons.monogram!.color}. Tell the user to replace the three files with their own icon when they have one.`
            : `  Couldn't make the icons (${icons.error}), so the starter's placeholder icons are still in place. Tell the user to replace them.`,
          ...(icons.noSvg ? ['  The icon file is not an SVG, so there is no favicon.svg; browsers use favicon.ico.'] : []),
        ];
        const text = [
          `Created ${siteName} in ${result.directory} (${result.files.length} files).`,
          '',
          'Pages:',
          '  index.html — Home',
          ...result.pages.map((p) => `  ${p.path} — ${p.label}${p.layout === 'basic' ? '' : ` (copy of the ${p.layout} layout, with its demo content to replace)`}`),
          '',
          'pages/examples/ has the starter\'s showcase, demo layouts and component catalog for reference. Delete it when no longer needed.',
          ...brandLines,
          ...secondaryLines,
          ...fontLines,
          ...logoLines,
          ...iconLines,
          '',
          'Next steps:',
          `  cd "${result.directory}" && npx serve .`,
          '  Replace the placeholder text on each page. CLAUDE.md documents every convention.',
        ].join('\n');
        return { content: [{ type: 'text', text }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
      }
    });
  }

  if (options.fileAccess) {
    server.registerTool('add_gallery', {
      title: 'Add a gallery page of the user\'s own images',
      description: [
        'Copy the user\'s images into a Modern Web Starter project\'s images/gallery/ and build a gallery page with the lightbox, linked from the nav and footer of the user\'s pages.',
        'Before calling this, look at each image and draft alt text that says what it shows, plus an optional caption, then ask the user to approve or edit them. Never call it with alt text the user hasn\'t seen. Mark an image decorative only if it adds nothing for someone who can\'t see it.',
        'Reads each image\'s width and height (JPEG, PNG, GIF, WebP, AVIF, SVG; phone photos taken sideways included). Never overwrites: existing file names get a number added, and an existing page is refused.',
      ].join(' '),
      inputSchema: {
        projectDirectory: z.string().min(1).describe('Absolute path of the project folder (the one with index.html).'),
        images: z.array(z.object({
          source: z.string().min(1).describe('Absolute path of the image file on this computer'),
          alt: z.string().trim().max(250).optional().describe('What the image shows, approved by the user. Required unless decorative.'),
          caption: z.string().trim().max(200).optional().describe('Visible caption under the thumbnail and in the lightbox'),
          decorative: z.boolean().optional().describe('true only if the image adds nothing for someone who can\'t see it (alt="")'),
        })).min(1).max(100).describe('The images, in the order they should appear.'),
        title: z.string().trim().max(60).optional().describe('Page title and file name. Default "Gallery" (pages/gallery.html).'),
        navLabel: z.string().trim().max(40).optional().describe('Nav link text. Default: the title.'),
        intro: z.string().trim().max(300).optional().describe('Optional sentence under the title.'),
        square: z.boolean().optional().describe('Square thumbnails instead of each image\'s own shape.'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async ({ projectDirectory, images, title, navLabel, intro, square }) => {
      try {
        const result = addGallery(projectDirectory, { images, title, navLabel, intro, square });
        const large = result.images.filter((i) => isLargeImage(i.bytes));
        const text = [
          `Created ${result.page} with ${result.images.length} image${result.images.length === 1 ? '' : 's'}:`,
          ...result.images.map((i) => `  ${i.file} (${i.width}×${i.height}, ${Math.round(i.bytes / 1024)} KB)`),
          '',
          `Linked from the nav and footer of: ${result.linkedFrom.join(', ')}.`,
          ...(result.notLinkedFrom.length ? [`No main nav found in: ${result.notLinkedFrom.join(', ')}. Add a link there by hand if those pages should have one.`] : []),
          ...(large.length ? ['', `${large.length} image${large.length === 1 ? ' is' : 's are'} over 1 MB. Resizing to about 2000px wide and saving as WebP or JPEG would make the page much faster.`] : []),
          '',
          'pages/examples/ links are unchanged. Open the page and check each image and caption.',
        ].join('\n');
        return { content: [{ type: 'text', text }] };
      } catch (error) {
        return { isError: true, content: [{ type: 'text', text: (error as Error).message }] };
      }
    });
  }

  // ── Prompts ─────────────────────────────────────────────────────────────────

  server.registerPrompt('add-component', {
    title: 'Add a component the Modern Web Starter way',
    description: 'Start a conversation about adding a new UI component that follows the starter\'s conventions.',
    argsSchema: {
      name: z.string().describe('Component name, e.g. "pricing-card".'),
      purpose: z.string().describe('What the component is for.'),
    },
  }, ({ name, purpose }) => ({
    messages: [{
      role: 'user',
      content: {
        type: 'text',
        text: `Add a "${name}" component to this Modern Web Starter project. It is for: ${purpose}

Follow the conventions below exactly:
- HTML: semantic elements, BEM classes (.${name}, .${name}__element, .${name}--modifier), data- attributes for any JS hooks, and the accessibility requirements.
- CSS: inside @layer components { } in css/components.css, semantic tokens only (use find_token), no hard-coded colours, no !important.
- Run check_css on the CSS (filename "components.css") and fix every finding before showing it to me.
- If it's reusable, add an example to the component showcase in index.html.

Conventions:

${data.conventions}`,
      },
    }],
  }));

  return server;
}
