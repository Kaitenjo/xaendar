import { findDependencyRoot, findPackageRoot, readDependencyNames, readPackageJson } from '@xaendar/compiler';
import { dirname } from 'node:path';
import { RUNTIME_PACKAGES } from '../../costants/runtime-packages';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';

/**
 * Ensures the packages of Xaendar a project uses have the version of the compiler: they work only together, and the
 * compiled code calling a helper another version of `@xaendar/core` lacks fails in the browser, on a page left blank with an
 * error naming no version. bun, pnpm and yarn install such a mix without a word when a single package is updated, as
 * Renovate and Dependabot do.
 *
 * N.B. A patch counts too: it may add a helper and the code calling it. The packages are the ones the `package.json` of the
 * project names, and the ones those need: another one found from the project belongs to another application of the
 * workspace, which may be at a version of its own.
 *
 * @param dir - The folder of the project, or of the library built.
 * @throws A {@link XaendarPluginError}, which a command shows alone, naming the packages of another version.
 */
export function assertPackageVersions(dir: string): void {
  // The package of this module, built or run from its sources
  const { version } = readPackageJson(findPackageRoot(dirname(import.meta.filename))!);
  const project = findPackageRoot(dir);
  const names = new Set(project && readDependencyNames(readPackageJson(project), true));
  const others = new Array<string>();
  // The names added on the way are visited too
  for (const name of names) {
    const root = findDependencyRoot(dir, name);
    if (root) {
      const packageJson = readPackageJson(root);
      if (RUNTIME_PACKAGES.includes(name) && packageJson.version && packageJson.version !== version) {
        others.push(`${name} ${packageJson.version}`);
      }

      const needed = readDependencyNames(packageJson, false);
      for (let i = 0; i < needed.length; i++) {
        if (RUNTIME_PACKAGES.includes(needed[i])) {
          names.add(needed[i]);
        }
      }
    }
  }

  if (others.length) {
    throw new XaendarPluginError(`The packages of Xaendar must all have the same version: the compiler is ${version}, the project has ${others.join(', ')}. Update them together with \`npx @xaendar/cli@latest update\``);
  }
}
