# Modern Web Starter MCP

An [MCP](https://modelcontextprotocol.io) server that teaches AI assistants how to build with the
[Modern Web Starter](https://modern-web-starter.com): its conventions, design tokens and docs,
plus a checker for CSS written the starter's way.

Works with Claude Code, Claude Desktop, Cursor, VS Code and any other MCP client.
How-to guide: [mcp.modern-web-starter.com](https://mcp.modern-web-starter.com).

---

## What it gives your assistant

**Tools**

| Tool | What it does |
|------|--------------|
| `read_docs` | Read the conventions (the starter's CLAUDE.md) or a docs page: layers, tokens, dark mode, container queries, logo and icons. |
| `find_token` | Find the right token by purpose ("subtle border", "page background"), name ("space-4") or colour ("#9a3412"). Semantic tokens come first. |
| `check_css` | Check CSS for rule violations: styles outside a layer, wrong layer, `!important`, hard-coded colours, colour primitives in components, `--accent-default` or `--accent-2-default` used for text, the secondary accent on links, buttons or hover and focus states, removed focus outlines, specificity hacks, dark-mode overrides that miss OS dark mode. |
| `create_project` | Start a new site in an empty folder. Your assistant asks for the site's name and main nav items, and you get a home page plus a page for each item (basic, or a copy of the article, landing or sidebar layout) with the name, nav and footer filled in. The starter's showcase, demo layouts and component catalog go in `pages/examples/` for reference. Optionally applies a brand colour, a secondary colour and fonts (see `brand_tokens`), puts your logo in the nav, and makes the favicon set from your icon or logo, or from your initials in the brand colour. Never overwrites. *(Local only.)* |
| `get_starter` | The same new site as `create_project`, from the same questions, as a download link: a zip built to order, with the commands to unpack it. No logo or icon files, since the hosted server can't read your computer; the favicon set is your initials in your brand colour. *(Hosted only.)* |
| `brand_tokens` | Turn a brand colour, an optional secondary colour, and heading or body fonts into token edits for an existing project. Accent shades are picked by measuring contrast, so text, links and buttons meet WCAG AA in light and dark mode; if the brand colour is too light or dark for text, it's kept for decorative accents and the report says why. A secondary colour fills the `--accent-2-*` tokens, used for eyebrows, labels, highlights and decoration. |
| `add_gallery` | Build a gallery page from your own images: copies them into `images/gallery/`, reads each one's size (phone photos taken sideways included), and links the page from your nav and footer. Your assistant drafts alt text for you to approve; images without it are refused. Never overwrites. *(Local only.)* |
| `gallery_markup` | The gallery and lightbox HTML for images already in your site, with the same alt-text checks. |

**Resources:** `modern-web-starter://conventions`, `modern-web-starter://tokens` and
`modern-web-starter://docs/{page}`.

**Prompt:** `add-component`, which starts a new component with the conventions loaded and asks
the assistant to run `check_css` before showing you the result.

---

## Setup

Connect by URL (nothing to install), or install locally for `create_project` and `add_gallery`,
which put your logo, icon and photos straight into your site. [Setup on the
how-to site](https://mcp.modern-web-starter.com/pages/setup.html) compares the two.

### Connect by URL

The address is `https://mcp.modern-web-starter.com/mcp`. No sign-in.

- **Claude Code:** `claude mcp add --transport http modern-web-starter https://mcp.modern-web-starter.com/mcp`
- **Claude Desktop and claude.ai:** Settings → Connectors → Add custom connector, with the address above.
- **Cursor:** in `.cursor/mcp.json`, `{ "mcpServers": { "modern-web-starter": { "url": "https://mcp.modern-web-starter.com/mcp" } } }`
- **VS Code:** in `.vscode/mcp.json`, `{ "servers": { "modern-web-starter": { "type": "http", "url": "https://mcp.modern-web-starter.com/mcp" } } }`

The hosted server has every tool except `create_project` and `add_gallery`, and adds
`get_starter`, which gives you the same new site as a download.

### Install locally

Requires Node.js 20 or later.

#### Claude Code

```bash
claude mcp add modern-web-starter -- npx -y modern-web-starter-mcp
```

#### Claude Desktop

Add to `claude_desktop_config.json` (Settings → Developer → Edit Config):

```json
{
  "mcpServers": {
    "modern-web-starter": {
      "command": "npx",
      "args": ["-y", "modern-web-starter-mcp"]
    }
  }
}
```

#### Cursor

Add to `.cursor/mcp.json` in your project, or `~/.cursor/mcp.json` for all projects:

```json
{
  "mcpServers": {
    "modern-web-starter": {
      "command": "npx",
      "args": ["-y", "modern-web-starter-mcp"]
    }
  }
}
```

#### VS Code

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "modern-web-starter": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "modern-web-starter-mcp"]
    }
  }
}
```

#### Run from source

To try changes to the server itself:

```bash
npm install && npm run build
claude mcp add modern-web-starter -- node /absolute/path/to/modern-web-starter-mcp/dist/entry/stdio.js
```

For other clients, use `node` as the command and the same path as the argument.

### Try it

Ask your assistant things like:

- "Create a new Modern Web Starter project in ~/Sites/my-portfolio." (it asks for your site's
  name, nav items, and optionally a brand colour, a secondary colour, fonts, a logo and an icon)
- "Add a gallery page with the photos in ~/Pictures/trip." (it drafts alt text for you to approve)
- "Which token should I use for a card's background?"
- "Add a pricing-card component." (or use the `add-component` prompt)
- "Check this CSS against the starter's rules."

---

## Development

```bash
npm install
npm test            # builds, then runs the end-to-end tests
npm run inspect     # opens the MCP Inspector against the local server
```

### How it's built

```
src/
├── core/                 # Everything the server does, independent of transport
│   ├── server.ts         # createServer({ fileAccess }) registers resources, tools, prompts
│   ├── check-css.ts      # The CSS checker (pure: CSS in, findings out)
│   ├── tokens.ts         # Token search
│   ├── site-setup.ts     # Turns the template into the reader's site (pure)
│   ├── brand.ts          # Brand scale, contrast-checked accents, fonts (pure)
│   ├── gallery.ts        # Image sizes, alt-text checks, gallery markup (pure)
│   ├── project-files.ts  # Builds a new project's files in memory from the template
│   ├── create-project.ts # Local only: writes a new project to disk
│   ├── starter.ts        # Hosted only: get_starter's link, and the zip it downloads
│   ├── zip.ts            # A minimal zip writer (pure)
│   ├── schemas.ts        # Input schemas shared by tools and /starter.zip
│   ├── add-gallery.ts    # Local only: copies images, writes a gallery page
│   └── data.ts           # Loads data/ and template/
└── entry/
    ├── stdio.ts          # The npm package: stdio transport, fileAccess: true
    └── http.ts           # The hosted server: Streamable HTTP, fileAccess: false
data/                     # Generated: conventions, tokens, docs
template/                 # Generated: the starter, minus demo-site files and gallery images
scripts/build-data.mjs    # Generates data/ and template/ from the source repos
test/                     # End-to-end tests through a real MCP client, plus brand and gallery tests
site/                     # The how-to site (mcp.modern-web-starter.com); not in the npm package
netlify/functions/mcp.mjs # Runs http.ts as a Netlify Function at /mcp; not in the npm package
netlify/functions/starter.mjs # Serves /starter.zip, the downloads get_starter links to
netlify.toml              # Deploys the site and the function together
```

**Rule for new tools:** return content instead of writing files, so the tool works in both the
local and hosted servers. Only tools that must touch the reader's disk go behind `fileAccess`.

### Updating the data

`data/` and `template/` are generated from the
[starter](https://github.com/pdkaizer/modern-web-starter) and
[docs](https://github.com/pdkaizer/docs-modern-web-starter) repos, read from their committed
state (git `HEAD`). With those checked out as sibling folders:

```bash
npm run build:data
npm test
```

Or point at them elsewhere with `STARTER_DIR=… DOCS_DIR=… npm run build:data`.
Commit the regenerated files, so installing the package never needs the source repos.

### The how-to site

`site/` is the site at [mcp.modern-web-starter.com](https://mcp.modern-web-starter.com), made
with `create_project`. When a tool or setup step changes, update `site/pages/tools.html` or
`site/pages/setup.html` in the same pull request. See [`site/README.md`](site/README.md).

### The hosted server

[`src/entry/http.ts`](src/entry/http.ts) serves the same core over Streamable HTTP, statelessly,
with the tools that touch the reader's disk left out. [`netlify/functions/mcp.mjs`](netlify/functions/mcp.mjs)
runs it at `mcp.modern-web-starter.com/mcp`, in the same Netlify project as the how-to site, with
a rate limit of 60 requests a minute per address. Instead of `create_project` it has `get_starter`,
whose links go to [`netlify/functions/starter.mjs`](netlify/functions/starter.mjs): it builds the
project from the details in the link and sends it as a zip (10 a minute per address). To try it locally:

```bash
netlify dev        # then connect a client to http://localhost:8888/mcp
```

---

## Licence

The server code is [MIT](LICENSE).

`template/` is a copy of the [Modern Web Starter](https://github.com/pdkaizer/modern-web-starter),
and projects made with `create_project` stay under the starter's own licence,
the [O'Saasy License](https://osaasy.dev), whose `LICENSE.md` is included in every new project.

---

Made by Peter Kaizer at [Design Bytes](https://design-bytes.com/modern-web-starter/).
Get new free Resources for designers, plus a short Byte every week:
[subscribe free](https://design-bytes.com/?ref=modern-web-starter#/portal/signup).
