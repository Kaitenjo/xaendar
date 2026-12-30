import { findPackageRoot, readPackageJson } from '@xaendar/compiler';
import { dirname, isAbsolute } from 'node:path';
import type { Plugin } from 'vite';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { hasMetadata } from '../../registry/metadata-registry/metadata-registry';
import type { LibraryBuild } from '../../types/library-build.type';

/**
 * A package whose code the build of a library holds.
 */
type CopiedPackage = {
  /**
   * The name of the package.
   */
  readonly name: string;
  /**
   * Whether it is a library of components `xd build` compiled.
   */
  readonly compiled: boolean;
};

/**
 * Creates the plugin telling the packages whose code the build of a library copies, since the `package.json` of the
 * library does not declare them: it fails on the ones defining components or directives, compiled or read from the
 * sources of the workspace, and warns of the others its modules import.
 *
 * N.B. Deliberate: a copy of a component defines its element a second time in an application using that library too,
 * where the first definition loaded wins, whatever its version. The code of any other package works in a copy, which a
 * library may want.
 *
 * N.B. The `buildEnd` hook reads every module of the build, before Vite empties the folder of the package.
 *
 * @param library - The library.
 * @returns The plugin.
 */
export function createPackagesPlugin(library: LibraryBuild): Plugin {
  return {
    name: 'xaendar:library-packages',
    buildEnd(error) {
      if (error) {
        return;
      }

      const folders = new Map<string, CopiedPackage | undefined>();
      const copied = new Set<string>();
      for (const id of this.getModuleIds()) {
        const found = findCopiedPackage(id, library.root, folders);
        if (!found) {
          continue;
        }

        const { name, compiled } = found;
        if (compiled || hasMetadata(id)) {
          throw new XaendarPluginError(`${library.name} uses the components or the directives of ${name}, which its package.json does not declare: its package would hold a copy of them, which an application using ${name} too would define twice. Add ${name} to the peerDependencies or to the dependencies of ${library.name}`);
        }

        const { importers, dynamicImporters } = this.getModuleInfo(id)!;
        if ([...importers, ...dynamicImporters].some(importer => isAbsolute(importer) && !findCopiedPackage(importer, library.root, folders))) {
          copied.add(name);
        }
      }

      if (copied.size) {
        this.warn(`The package of ${library.name} holds a copy of the code of ${Array.from(copied).sort().join(', ')}, which its package.json does not declare: an application using it too loads it twice. Add it to the dependencies or to the peerDependencies of ${library.name}, unless the copy is meant`);
      }
    }
  };
}

/**
 * Finds the package a module of the build of a library comes from, when it is another one: the nearest folder above it
 * whose `package.json` has a name. The files of the workspace outside its libraries are no package of their own: the
 * folder of the workspace holds the library too.
 *
 * @param id - The id of the module.
 * @param root - The folder of the library.
 * @param folders - The packages found so far, by folder of the modules, filled.
 * @returns The package, `undefined` for a module of the library, of its workspace, or that is no file.
 */
function findCopiedPackage(id: string, root: string, folders: Map<string, CopiedPackage | undefined>): CopiedPackage | undefined {
  if (!isAbsolute(id)) {
    return undefined;
  }

  const folder = dirname(id.split('?', 1)[0]);
  if (!folders.has(folder)) {
    folders.set(folder, readCopiedPackage(folder, root));
  }

  return folders.get(folder);
}

/**
 * Reads the package a folder belongs to (see {@link findCopiedPackage}).
 *
 * @param folder - The folder.
 * @param root - The folder of the library.
 * @returns The package, `undefined` when the folder belongs to the library or to its workspace.
 */
function readCopiedPackage(folder: string, root: string): CopiedPackage | undefined {
  let packageRoot = findPackageRoot(folder);
  while (packageRoot !== undefined && !`${root}/`.startsWith(`${packageRoot}/`)) {
    const { name, xaendar } = readPackageJson(packageRoot);
    if (name !== undefined) {
      return { name, compiled: xaendar?.manifest !== undefined };
    }

    // A package.json telling only how Node reads the modules beside it (dist/esm/package.json)
    packageRoot = findPackageRoot(dirname(packageRoot));
  }

  return undefined;
}
