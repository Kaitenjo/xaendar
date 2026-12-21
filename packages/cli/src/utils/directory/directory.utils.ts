import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Creates a folder that does not exist yet, with its missing parents, one at a time: a recursive creation never returns
 * under a folder refusing new ones, as `/proc`.
 *
 * @param path - The path of the folder.
 * @throws The error of the file system when a folder cannot be created: a path leading through a file or a link
 *   leading nowhere, a parent the user may not write in.
 */
export function createDirectory(path: string): void {
  const parent = dirname(path);
  // The root of a path is its own parent
  if (parent !== path && !existsSync(parent)) {
    createDirectory(parent);
  }

  mkdirSync(path);
}
