import { readdirSync } from 'node:fs';
import type { ModuleEntry } from '../../types/module-entry.type';

/**
 * The files that are not modules to import: declarations, specs and tests.
 */
export const NOT_IMPORTABLE = /\.(d|spec|test)\.([cm]?ts|tsx)$/;

/**
 * The TypeScript files holding modules for the browser. A `.cts` one, a CommonJS module, is served as it is by the dev
 * server of Vite, which the browser cannot read.
 */
const TYPESCRIPT_FILE = /\.(m?ts|tsx)$/;

/**
 * Lists what a module path can continue with in a directory: its TypeScript modules, declaration files, specs and
 * tests excluded, and its subdirectories, hidden ones and `node_modules` excluded. Only the `.ts` extension is left out:
 * the path of the other modules (`.mts`, `.tsx`) is proposed with their own.
 *
 * @param directory - The path of the directory.
 * @returns The entries of the directory, none if it cannot be read.
 */
export function listModuleEntries(directory: string): ModuleEntry[] {
  try {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry): ModuleEntry[] => {
      if (entry.isDirectory()) {
        return entry.name.startsWith('.') || entry.name === 'node_modules' ? [] : [{ name: `${entry.name}/`, isDirectory: true }];
      }

      return TYPESCRIPT_FILE.test(entry.name) && !NOT_IMPORTABLE.test(entry.name) ? [{ name: entry.name.replace(/\.ts$/, ''), isDirectory: false }] : [];
    });
  } catch {
    return [];
  }
}
