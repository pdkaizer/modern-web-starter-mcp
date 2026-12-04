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
import { createProject } from './create-project.js';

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

  server.registerTool('check_css', {
    title: 'Check CSS against the starter rules',
    description: 'Check CSS for Modern Web Starter rule violations: styles outside a layer, unknown or mismatched layers, !important, hard-coded colours, colour primitives in components, --accent-default used for text, removed focus outlines, specificity hacks and incomplete dark-mode overrides. Pass the CSS text; give the filename (e.g. components.css) to also check it uses the right layer.',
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
      description: 'Copy a fresh Modern Web Starter into a new, empty folder on this computer: index.html, pages/, css/, js/, images/, README.md and CLAUDE.md. Refuses to write into a folder that already has files in it.',
      inputSchema: { directory: z.string().min(1).describe('Absolute path of the new project folder. It must not exist yet, or be empty.') },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async ({ directory }) => {
      try {
        const result = createProject(directory);
        const text = [
          `Created a Modern Web Starter project in ${result.directory} (${result.files.length} files).`,
          '',
          'Next steps:',
          `  cd "${result.directory}" && npx serve .`,
          '  Edit index.html and the pages in pages/. CLAUDE.md documents every convention.',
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
