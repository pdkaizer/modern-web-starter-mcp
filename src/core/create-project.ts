// create_project: copies the starter template into a new folder.
// LOCAL ONLY: it writes to the reader's disk, so the hosted server never
// registers it (see createServer's fileAccess option).

import { cpSync, existsSync, readdirSync, renameSync, statSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { TEMPLATE_DIR } from './data.js';

export interface CreateProjectResult {
  directory: string;
  files: string[];
}

export function createProject(directory: string): CreateProjectResult {
  if (!isAbsolute(directory)) {
    throw new Error(`"${directory}" is not an absolute path. Give the full path of the new project folder.`);
  }
  if (existsSync(directory)) {
    if (!statSync(directory).isDirectory()) throw new Error(`"${directory}" exists and is a file.`);
    if (readdirSync(directory).length > 0) {
      throw new Error(`"${directory}" already exists and isn't empty. Choose a new folder so nothing is overwritten.`);
    }
  }
  cpSync(TEMPLATE_DIR, directory, { recursive: true, errorOnExist: true, force: false });
  // Stored without the dot because npm drops .gitignore files from packages.
  const gitignore = join(directory, 'gitignore');
  if (existsSync(gitignore)) renameSync(gitignore, join(directory, '.gitignore'));
  return { directory, files: listFiles(directory).map((f) => relative(directory, f)).sort() };
}

/**
 * What create_project copies, for its tool description, read from the template
 * so it stays right whenever the template is regenerated.
 * e.g. "index.html, AGENTS.md, …, .gitignore, and the css/, js/ and pages/ folders"
 */
export function describeTemplate(): string {
  const entries = readdirSync(TEMPLATE_DIR, { withFileTypes: true });
  const name = (n: string) => (n === 'gitignore' ? '.gitignore' : n);
  const files = entries.filter((e) => !e.isDirectory()).map((e) => name(e.name))
    .sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.replace(/^\./, '').localeCompare(b.replace(/^\./, ''))));
  const folders = entries.filter((e) => e.isDirectory()).map((e) => `${e.name}/`).sort();
  const list = (items: string[]) =>
    items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
  return folders.length ? `${files.join(', ')}, and the ${list(folders)} folders` : list(files);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? listFiles(p) : [p];
  });
}
