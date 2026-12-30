import { COMPONENT_FILE_SUFFIX } from '@xaendar/language-core';
import type { Dirent } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { SearchedFolder } from '../../types/searched-folder.type';

/**
 * Finds the component files of a folder and of its subfolders, leaving out `node_modules`, `dist`, the hidden folders and
 * the ones that cannot be read (e.g. the volume of a container).
 *
 * The links are followed, as TypeScript follows them in the `include` of a project, but no folder is searched twice: two
 * links to a folder above them would double the folders at every level, and the search would never end. They are followed
 * last, so that a folder reached in both ways is searched where it is.
 *
 * @param folder - The absolute path of the folder.
 * @param deep - Whether its subfolders are searched too.
 * @returns The absolute paths of the component files.
 */
export async function findComponentFiles(folder: string, deep = true): Promise<string[]> {
  const files = new Array<string>();
  const links = [folder];
  const searched = new Set<string>();

  for (let i = 0; i < links.length; i++) {
    let level = await resolveLink(links[i]);
    while (level.length) {
      level = level.filter(({ realPath }) => !searched.has(realPath));
      level.forEach(({ realPath }) => searched.add(realPath));
      const contents = await Promise.all(level.map(({ path }) => readFolder(path)));
      const subfolders = new Array<SearchedFolder>();
      for (let j = 0; j < contents.length; j++) {
        const { path, realPath } = level[j];
        for (const entry of contents[j]) {
          const { name } = entry;
          const entryPath = join(path, name);
          if (name.startsWith('.')) {
            continue;
          }

          if (name.endsWith(COMPONENT_FILE_SUFFIX) && await isFile(entry, entryPath)) {
            files.push(entryPath);
          } else if (deep && name !== 'node_modules' && name !== 'dist') {
            if (entry.isDirectory()) {
              subfolders.push({ path: entryPath, realPath: join(realPath, name) });
            } else if (entry.isSymbolicLink()) {
              links.push(entryPath);
            }
          }
        }
      }

      level = subfolders;
    }
  }

  return files;
}

/**
 * Resolves a link, or the folder a search starts from, to the folder it leads to.
 *
 * @param path - The path.
 * @returns The folder, nothing when the path leads to no folder or to one that cannot be reached.
 */
async function resolveLink(path: string): Promise<SearchedFolder[]> {
  return realpath(path).then(realPath => [{ path, realPath }], () => []);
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
