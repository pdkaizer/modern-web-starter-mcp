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

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? listFiles(p) : [p];
  });
}
