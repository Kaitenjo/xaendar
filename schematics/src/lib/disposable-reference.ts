import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The directive loading the types of the explicit resource management, in the projects whose `lib` has none.
 */
const REFERENCE = '/// <reference lib="esnext.disposable" />';

/**
 * What a declaration using those types names.
 */
const DISPOSABLE = /\b(?:Async)?Disposable(?:Stack)?\b|\bSymbol\.(?:asyncD|d)ispose\b/;

/**
 * Makes the declarations of a built package load the types they name of the explicit resource management (`Disposable`,
 * `Symbol.dispose`), which the bundler of the declarations does not do. In a project whose `lib` stops before them, as
 * `["ES2023", "DOM"]` of the templates of Vite, a type made with one would become `any` in silence (`skipLibCheck`), or
 * an error.
 *
 * @param distDir - The folder of the declarations.
 * @throws If a file cannot be read or written.
 */
export function referenceDisposable(distDir: string): void {
  for (const file of readdirSync(distDir, { encoding: 'utf-8', recursive: true }).filter(name => name.endsWith('.d.ts'))) {
    const path = resolve(distDir, file);
    const declarations = readFileSync(path, 'utf-8');
    if (DISPOSABLE.test(declarations) && !declarations.includes(REFERENCE)) {
      writeFileSync(path, `${REFERENCE}\n${declarations}`, 'utf-8');
    }
  }
}
