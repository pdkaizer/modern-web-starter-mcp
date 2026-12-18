// Loads the generated data (see scripts/build-data.mjs). Paths are relative to
// the package root: the nearest folder above this file that holds
// data/tokens.json. That's the package from dist/core/ locally, and the
// function's root in the hosted bundle, where Netlify inlines this file into
// netlify/functions/mcp.mjs and ships data/ beside it.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

function findPackageRoot(from: string): string {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'data', 'tokens.json'))) return dir;
    if (dirname(dir) === dir) throw new Error(`Can't find data/tokens.json above ${from}. Run npm run build:data.`);
  }
}

export const PACKAGE_ROOT = findPackageRoot(dirname(fileURLToPath(import.meta.url)));
export const DATA_DIR = join(PACKAGE_ROOT, 'data');
export const TEMPLATE_DIR = join(PACKAGE_ROOT, 'template');

export type Tier = 'primitive' | 'semantic' | 'layout';

export interface Token {
  name: string;
  tier: Tier;
  group: string | null;
  value: string;
  note?: string;
  dark?: string;
  darkNote?: string;
  resolved: { light: string; dark?: string };
}

export interface DocPage {
  slug: string;
  title: string;
  description: string;
  url: string;
}

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** The version in this package's package.json: the nearest one at or above the
 *  package root that names this package. (`netlify dev` puts a stub
 *  package.json beside the function, so the first one found isn't always ours.) */
function packageVersion(): string {
  for (let dir = PACKAGE_ROOT; ; dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (existsSync(file)) {
      const pkg = readJson<{ name?: string; version?: string }>(file);
      if (pkg.name === 'modern-web-starter-mcp' && pkg.version) return pkg.version;
    }
    if (dirname(dir) === dir) return '0.0.0';
  }
}

let cache: { tokens: Token[]; tokensSource: string; conventions: string; docs: DocPage[]; version: string } | null = null;

export function loadData() {
  if (cache) return cache;
  const tokensFile = readJson<{ source: string; tokens: Token[] }>(join(DATA_DIR, 'tokens.json'));
  const docsIndex = readJson<{ pages: DocPage[] }>(join(DATA_DIR, 'docs', 'index.json'));
  cache = {
    tokens: tokensFile.tokens,
    tokensSource: tokensFile.source,
    conventions: readFileSync(join(DATA_DIR, 'conventions.md'), 'utf8'),
    docs: docsIndex.pages,
    version: packageVersion(),
  };
  return cache;
}

export function readDoc(slug: string): string {
  return readFileSync(join(DATA_DIR, 'docs', `${slug}.md`), 'utf8');
}
