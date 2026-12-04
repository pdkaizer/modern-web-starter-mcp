# CLAUDE.md

Context for AI assistants working on this repo. See README.md for what the server does.

## Architecture rule

`src/core/` is transport-independent. `createServer({ fileAccess })` is the only thing entry
points call. The local npm package passes `fileAccess: true`; the planned hosted server passes
`false`.

- New tools **return content** (text, HTML, CSS) instead of writing files, so they work hosted.
- Only tools that must read or write the reader's disk go inside `if (options.fileAccess)`.
- Keep `check-css.ts` and `tokens.ts` pure: no file or network access.
- In `src/entry/stdio.ts`, stdout is the MCP protocol: log with `console.error`, never `console.log`.

## Generated files: don't edit by hand

`data/` and `template/` come from `npm run build:data` (scripts/build-data.mjs), which reads the
web-starter and web-starter-docs repos at git `HEAD`. To change their content, change those repos
and regenerate. `template/gitignore` is stored without its dot because npm drops `.gitignore`
files; `create_project` renames it.

## Before committing

```bash
npm test
```

Tests run a real MCP client against the server, in memory and over stdio. Add a test for every
new tool or checker rule, including a case that must *not* be flagged.

## Checker rules come from the starter's CLAUDE.md

When adding a `check_css` rule, quote or point to the convention it enforces in
`data/conventions.md`, and run it against the starter's own CSS to catch false positives:

```bash
node --input-type=module -e '
import { readFileSync } from "node:fs";
import { checkCss, formatFindings } from "./dist/core/check-css.js";
for (const f of ["reset","tokens","base","components","utilities"])
  console.log(f, formatFindings(checkCss(readFileSync(`../web-starter/css/${f}.css`, "utf8"), { filename: `${f}.css` })));'
```
