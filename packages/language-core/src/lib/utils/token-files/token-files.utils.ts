import { createRequire } from 'node:module';
import { join } from 'node:path';
import { sys } from 'typescript';
import { resolvePosixPath, toPosixPath } from '../path/path.utils';

/**
 * Finds a stylesheet the `tokens` of `xaendar.json` list: a file of the project (`src/tokens.css`), else a file a package it
 * installs exports (`@acme/ui/tokens.css`).
 *
 * @param token - The path, as the list writes it.
 * @param dir - The folder of `xaendar.json`, which the path is relative to and the packages are found from.
 * @returns The path of the file, `undefined` when there is none.
 */
export function resolveTokenFile(token: string, dir: string): string | undefined {
  const path = resolvePosixPath(dir, token);
  if (sys.fileExists(path)) {
    return path;
  }

  // A path that cannot be the one of a package: a file of the project that is missing
  if (/^[./]/.test(token)) {
    return undefined;
  }

  try {
    return toPosixPath(createRequire(join(dir, 'package.json')).resolve(token));
  } catch {
    return undefined;
  }
}
