// Loads the generated data (see scripts/build-data.mjs). Paths are relative to
// the package root, so this works from dist/ locally and in a hosted bundle,
// as long as data/ and template/ ship alongside dist/.

import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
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

let cache: { tokens: Token[]; tokensSource: string; conventions: string; docs: DocPage[]; version: string } | null = null;

export function loadData() {
  if (cache) return cache;
  const tokensFile = readJson<{ source: string; tokens: Token[] }>(join(DATA_DIR, 'tokens.json'));
  const docsIndex = readJson<{ pages: DocPage[] }>(join(DATA_DIR, 'docs', 'index.json'));
  const pkg = readJson<{ version: string }>(join(PACKAGE_ROOT, 'package.json'));
  cache = {
    tokens: tokensFile.tokens,
    tokensSource: tokensFile.source,
    conventions: readFileSync(join(DATA_DIR, 'conventions.md'), 'utf8'),
    docs: docsIndex.pages,
    version: pkg.version,
  };
  return cache;
}

export function readDoc(slug: string): string {
  return readFileSync(join(DATA_DIR, 'docs', `${slug}.md`), 'utf8');
}
