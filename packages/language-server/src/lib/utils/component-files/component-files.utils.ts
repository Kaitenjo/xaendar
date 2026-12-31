import { COMPONENT_FILE_SUFFIX } from '@xaendar/language-core';
import type { Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Finds the component files of a folder and of its subfolders, leaving out `node_modules`, `dist`, the hidden folders and
 * the ones that cannot be read (e.g. the volume of a container).
 *
 * The links to other folders are not followed: what they lead to is searched where it is when the folder holds it, and
 * otherwise may be as large as the disk. Two links to a folder above them would even double the folders at every level.
 *
 * @param folder - The absolute path of the folder, or of a link to it.
 * @param deep - Whether its subfolders are searched too.
 * @returns The absolute paths of the component files.
 */
export async function findComponentFiles(folder: string, deep = true): Promise<string[]> {
  const files = new Array<string>();
  let level = [folder];
  while (level.length) {
    const contents = await Promise.all(level.map(readFolder));
    const subfolders = new Array<string>();
    for (let i = 0; i < contents.length; i++) {
      for (const entry of contents[i]) {
        const { name } = entry;
        const path = join(level[i], name);
        if (name.startsWith('.')) {
          continue;
        }

        if (name.endsWith(COMPONENT_FILE_SUFFIX) && await isFile(entry, path)) {
          files.push(path);
        } else if (deep && entry.isDirectory() && name !== 'node_modules' && name !== 'dist') {
          subfolders.push(path);
        }
      }
    }

    level = subfolders;
  }

  return files;
}

/**
 * Reads what a folder holds.
 *
 * @param path - The path of the folder.
 * @returns Its entries, none for a file or for a folder that cannot be read.
 */
async function readFolder(path: string): Promise<Dirent[]> {
  return readdir(path, { withFileTypes: true }).catch(() => []);
}

/**
 * Tells whether an entry of a folder is a file, or a link to one.
 *
 * @param entry - The entry.
 * @param path - Its path.
 * @returns `true` for a file.
 */
async function isFile(entry: Dirent, path: string): Promise<boolean> {
  return entry.isFile() || entry.isSymbolicLink() && stat(path).then(stats => stats.isFile(), () => false);
}
