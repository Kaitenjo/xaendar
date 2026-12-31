import { existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Environment, Plugin, ResolvedBuildOptions } from 'vite';
import { isInside } from '../directory/directory.utils';

/**
 * Empties a folder but for some of the ones it holds, at any depth, and its `.git`, which Vite keeps too. A link leading to
 * one of them stays as it is: what it leads to is out of the folder.
 *
 * @param folder - The folder, absolute.
 * @param kept - The folders left as they are, absolute.
 */
function emptyFolder(folder: string, kept: readonly string[]): void {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = resolve(folder, entry.name);
    if (entry.name === '.git' || kept.includes(path)) {
      continue;
    }

    if (!kept.some(other => isInside(other, path))) {
      rmSync(path, { recursive: true, force: true });
    } else if (!entry.isSymbolicLink()) {
      emptyFolder(path, kept);
    }
  }
}

/**
 * Finds the folders a build writes, as Vite does before emptying them: the `dir` of each output of the bundler, or the
 * `outDir` of the build for the ones naming none.
 *
 * @param root - The root of Vite.
 * @param build - The options of the build.
 * @returns The folders, absolute.
 */
function findOutDirs(root: string, { outDir, rolldownOptions }: ResolvedBuildOptions): string[] {
  const outputs = [rolldownOptions.output ?? {}].flat();
  return [...new Set(outputs.map(({ dir }) => resolve(root, dir || outDir)))];
}

/**
 * Tells whether Vite empties by default the folders of a build: only when they are all inside its root, which is none of
 * them, since it holds the sources.
 *
 * @param root - The root of Vite.
 * @param folders - The folders of the build, absolute.
 * @returns `true` when it does.
 */
function areEmptiedByDefault(root: string, folders: readonly string[]): boolean {
  return folders.every(folder => folder !== resolve(root) && isInside(folder, root));
}

/**
 * Creates the plugin leaving the packages of the libraries of a workspace in the folder of the application, which holds
 * them by default (`dist/ui`): Vite empties that folder at each build, so that `xd build --app` or `xd prerender` would
 * remove what `xd build --libs` has just written. The rest of the folder is emptied when Vite would do it, and a build
 * whose folders hold no library is left to Vite.
 *
 * @param libraries - The folders of the packages of the libraries, absolute.
 * @returns The plugin.
 */
export function createLibraryFoldersPlugin(libraries: readonly string[]): Plugin {
  // Whether the folders of each environment this plugin empties, in place of Vite, were in the build going on: a watched
  // build starts again
  const emptied = new Map<Environment, boolean>();
  return {
    name: 'xaendar:library-folders',
    // Before the hook of Vite emptying the folder, which reads emptyOutDir then
    enforce: 'pre',
    watchChange() {
      if (emptied.has(this.environment)) {
        emptied.set(this.environment, false);
      }
    },
    renderStart: {
      order: 'pre',
      handler() {
        const { root, build } = this.environment.config;
        const done = emptied.get(this.environment);
        if (done || !build.write) {
          return;
        }

        const folders = findOutDirs(root, build);
        // Once this plugin took the place of Vite, the option is the one it wrote
        if (done === undefined) {
          const holdLibraries = folders.some(folder => libraries.some(library => library !== folder && isInside(library, folder)));
          if (!holdLibraries || !(build.emptyOutDir ?? areEmptiedByDefault(root, folders))) {
            return;
          }

          build.emptyOutDir = false;
        }

        emptied.set(this.environment, true);
        // A folder of the build inside another one is emptied on its own
        const kept = [...libraries, ...folders];
        for (const folder of folders) {
          if (existsSync(folder)) {
            emptyFolder(folder, kept);
          }
        }
      }
    }
  };
}
