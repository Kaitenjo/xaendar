import { type Dirent, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolvePosixPath } from '../path/path.utils';

/**
 * The extensions of the stylesheets, the ones Vite takes for such, as the alternatives of a regular expression.
 */
export const STYLESHEET_EXTENSIONS = 'css|scss|sass|less|pcss|postcss|sss|styl|stylus';

/**
 * The files holding custom properties: the stylesheets, the templates and the scripts, but the tests and the declarations.
 */
const FILE = new RegExp(`(?<!\\.d|\\.spec|\\.test)\\.(?:${STYLESHEET_EXTENSIONS}|html|vue|svelte|astro|[cm]?[jt]sx?)$`);

/**
 * The stylesheets whose custom properties are read, with the query a module of Vite can have or without.
 */
export const STYLESHEET = new RegExp(`\\.(?:${STYLESHEET_EXTENSIONS})(?:$|\\?)`);

/**
 * The folders never read: what is installed, built, or hidden.
 */
const SKIPPED = /^(?:\.|(?:node_modules|dist|coverage|storybook-static)$)/;

/**
 * The size of the largest file read, in bytes: far beyond what anyone writes.
 */
const MAX_SIZE = 10 * 1024 * 1024;

/**
 * Tells whether a file can hold custom properties, by its name.
 *
 * @param path - The path of the file.
 * @returns `true` when it can.
 */
export function isVariablesFile(path: string): boolean {
  return FILE.test(path);
}

/**
 * Tells whether a file is a stylesheet this package reads, by its name.
 *
 * @param path - The path of the file.
 * @returns `true` when it is.
 */
export function isStylesheet(path: string): boolean {
  return STYLESHEET.test(path);
}

/**
 * Reads the text of a file of a project, or of a package it installs. Only a true file of a reasonable size is read: a
 * project of others can hold a link to a device which never ends (`/dev/zero`), and opening it would exhaust the memory. So
 * would the files Linux makes up as they are read (`/proc/self/pagemap`), which tell a size of zero: they are never opened.
 *
 * @param path - The path of the file.
 * @returns The text, `undefined` when it cannot be read.
 */
export function readTextFile(path: string): string | undefined {
  try {
    const stats = statSync(path);
    if (!stats.isFile() || stats.size > MAX_SIZE) {
      return undefined;
    }

    return stats.size ? readFileSync(path, 'utf-8') : '';
  } catch {
    return undefined;
  }
}

/**
 * Lists the files of a project which can hold custom properties. A folder that cannot be read, as the data of a database owned
 * by another user, holds none.
 *
 * @param dir - The folder of the project, absolute.
 * @param exclude - The folders and the files left out, absolute.
 * @returns The paths of the files.
 */
export function listProjectFiles(dir: string, exclude: ReadonlySet<string>): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  return entries.flatMap(entry => {
    const path = resolvePosixPath(dir, entry.name);
    if (exclude.has(path)) {
      return [];
    }

    if (entry.isDirectory()) {
      return SKIPPED.test(entry.name) ? [] : listProjectFiles(path, exclude);
    }

    return isVariablesFile(entry.name) ? [path] : [];
  });
}
