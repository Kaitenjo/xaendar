import { existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { isInside } from '../directory/directory.utils';

/**
 * Empties a folder but for some of the ones it holds, at any depth, and its `.git`, which Vite keeps too.
 *
 * @param folder - The folder, absolute.
 * @param kept - The folders left as they are, absolute.
 */
function emptyFolder(folder: string, kept: readonly string[]): void {
  for (const name of readdirSync(folder)) {
    const path = resolve(folder, name);
    if (name === '.git' || kept.includes(path)) {
      continue;
    }

    if (kept.some(other => isInside(other, path))) {
      emptyFolder(path, kept);
    } else {
      rmSync(path, { recursive: true, force: true });
    }
  }
}

/**
 * Creates the plugin leaving the packages of the libraries of a workspace in the folder of the application, which holds
 * them by default (`dist/ui`): Vite empties that folder at each build, so that `xd build --app` or `xd prerender` would
 * remove what `xd build --libs` has just written. The rest of the folder is emptied when Vite would do it.
 *
 * @param folders - The folders of the packages of the libraries, absolute.
 * @returns The plugin.
 */
export function createLibraryFoldersPlugin(folders: readonly string[]): Plugin {
  // Whether each folder this plugin empties, in place of Vite, was in the build going on: a watched build starts again
  const emptied = new Map<string, boolean>();
  return {
    name: 'xaendar:library-folders',
    // Before the hook of Vite emptying the folder, which reads emptyOutDir then
    enforce: 'pre',
    watchChange() {
      emptied.forEach((_, folder) => emptied.set(folder, false));
    },
    renderStart: {
      order: 'pre',
      handler() {
        const { root, build } = this.environment.config;
        const folder = resolve(root, build.outDir);
        const done = emptied.get(folder);
        // Vite empties by default a folder of the project alone
        if (done || !build.write || done === undefined && !(build.emptyOutDir ?? isInside(folder, root)) || !folders.some(library => library !== folder && isInside(library, folder))) {
          return;
        }

        build.emptyOutDir = false;
        emptied.set(folder, true);
        if (existsSync(folder)) {
          emptyFolder(folder, folders);
        }
      }
    }
  };
}
