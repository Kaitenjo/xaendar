import { readFileSync } from 'node:fs';

/**
 * The version of the package, from its `package.json`.
 *
 * N.B. This file stays at the root of the sources, which is as far from the `package.json` as the built file is.
 */
export const VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf-8')).version;
