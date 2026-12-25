import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { resolvePosixPath } from '../path/path.utils';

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
  if (existsSync(path)) {
    return path;
  }

  // A path that cannot be the one of a package: a file of the project that is missing
  if (/^[./]/.test(token)) {
    return undefined;
  }

  try {
    return resolvePosixPath(createRequire(join(dir, 'package.json')).resolve(token));
  } catch {
    return undefined;
  }
}
