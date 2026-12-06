# Modern Web Starter MCP: how-to site

The site at [mcp.modern-web-starter.com](https://mcp.modern-web-starter.com): what the MCP does,
how to set it up, and what each tool is for.

It was created with the MCP's own `create_project` and follows the Modern Web Starter's
conventions (see `CLAUDE.md`). Plain HTML and CSS: no build step.

- `index.html`: home
- `pages/setup.html`: setup for each client
- `pages/tools.html`: the tools, with example prompts

## Preview

```bash
npx serve site
```

## Deploy

Netlify deploys this folder as it is: base directory `site`, no build command, publish
directory `site` (see `netlify.toml`).

When a tool or setup step changes in the MCP, update `pages/tools.html` or `pages/setup.html`
in the same pull request.
