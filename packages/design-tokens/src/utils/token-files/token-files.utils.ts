import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { resolvePosixPath } from '../path/path.utils';
import { resolveStylesheet } from '../stylesheet-imports/stylesheet-imports.utils';

/**
 * Finds a stylesheet of the design tokens: a file of the project (`src/tokens.css`), else a file a package it installs
 * exports (`@acme/ui/tokens.css`).
 *
 * @param token - The path, as the project lists it.
 * @param dir - The folder of the project, which the path is relative to and the packages are found from.
 * @returns The path of the file, `undefined` when there is none.
 */
export function resolveTokenFile(token: string, dir: string): string | undefined {
  const path = resolvePosixPath(dir, token);
  return existsSync(path) ? path : resolveStylesheet(token, join(dir, 'package.json'));
}
