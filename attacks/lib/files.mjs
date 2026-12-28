import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Finds the files of a folder and of the ones in it, but for `node_modules`.
 *
 * @param folder - The folder.
 * @param name - What the path of a file has to match.
 * @returns The paths.
 */
export async function findFiles(folder, name = /./) {
  const entries = await readdir(folder, { recursive: true, withFileTypes: true });
  return entries
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .filter(path => !path.slice(folder.length).includes('node_modules') && name.test(path));
}
