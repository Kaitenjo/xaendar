import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Finds the files of a folder and of the ones in it, but for `node_modules`. The links are not followed, as the recursion of
 * `readdir` does: the ones a hostile repository of the run before leaves to the folders above have no end.
 *
 * @param folder - The folder.
 * @param name - What the path of a file has to match.
 * @returns The paths.
 */
export async function findFiles(folder, name = /./) {
  const files = [];
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory() && entry.name !== 'node_modules') {
      files.push(...await findFiles(path, name));
    } else if (entry.isFile() && name.test(path)) {
      files.push(path);
    }
  }

  return files;
}
