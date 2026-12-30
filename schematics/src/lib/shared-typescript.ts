import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { XaendarPackageJson } from '../types/xaendar-package-json.type.js';

/**
 * The package whose TypeScript the others use.
 */
const COMPILER = '@xaendar/compiler';

/**
 * The entry of the published compiler giving the others its TypeScript.
 */
const TYPESCRIPT_ENTRY = `${COMPILER}/typescript`;

/**
 * An import of TypeScript, as tsup writes it in the code (minified) and in the declarations.
 */
const TYPESCRIPT_IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])typescript\2/g;

/**
 * Whether a package takes the TypeScript of the compiler in place of a dependency of its own: it uses both.
 *
 * A project on TypeScript 7, which has no API, keeps that one at the top of its `node_modules`: npm would install a copy
 * of TypeScript 6 in each package depending on it, and a build would load them all.
 *
 * @param pkg - The `package.json` of the package.
 * @returns Whether the published package imports {@link TYPESCRIPT_ENTRY}.
 */
export function sharesTypescript({ dependencies }: XaendarPackageJson): boolean {
  return !!dependencies?.typescript && !!dependencies[COMPILER];
}

/**
 * Gives the published package the TypeScript of the compiler: its modules and its declarations import
 * {@link TYPESCRIPT_ENTRY}, and it depends on TypeScript no more.
 *
 * @param pkg - The `package.json` of the package.
 * @param distDir - The folder of its modules, built.
 * @returns The dependencies of the published package.
 */
export function shareTypescript({ dependencies }: XaendarPackageJson, distDir: string): XaendarPackageJson['dependencies'] {
  const files = readdirSync(distDir);
  for (let i = 0; i < files.length; i++) {
    const path = resolve(distDir, files[i]);
    const code = readFileSync(path, 'utf-8');
    const shared = code.replace(TYPESCRIPT_IMPORT, `$1$2${TYPESCRIPT_ENTRY}$2`);
    if (shared !== code) {
      writeFileSync(path, shared, 'utf-8');
    }
  }

  const { typescript: _typescript, ...others } = dependencies!;
  return others;
}

/**
 * Writes the entry `./typescript` of the published compiler: a CommonJS module that is TypeScript itself, whose names Node
 * lists for the modules importing it as it does for TypeScript.
 *
 * @param distDir - The folder of the modules of the compiler, built.
 * @returns The entry, for the `exports` of its `package.json`.
 */
export function writeTypescriptEntry(distDir: string): Record<string, object> {
  writeFileSync(resolve(distDir, 'typescript.cjs'), 'module.exports = require(\'typescript\');\n', 'utf-8');
  writeFileSync(resolve(distDir, 'typescript.d.cts'), 'import typescript = require(\'typescript\');\nexport = typescript;\n', 'utf-8');
  return { './typescript': { types: './dist/typescript.d.cts', default: './dist/typescript.cjs' } };
}
