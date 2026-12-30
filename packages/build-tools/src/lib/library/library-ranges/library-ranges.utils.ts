import { findDependencyRoot, readPackageJson } from '@xaendar/compiler';
import type { LibraryBuild } from '../../types/library-build.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import { resolvePosixPath } from '../../utils/path/path.utils';

/**
 * The fields of a `package.json` naming the packages the applications install with it.
 */
const DEPENDENCY_FIELDS = ['dependencies', 'peerDependencies', 'optionalDependencies'] as const;

/**
 * A range only the workspace of the library reads, one leading to a folder included (`file:../kit`), which no package
 * manager installs from a published package.
 */
const WORKSPACE_ONLY = /\bworkspace:|^(?:catalog|file|link|portal):|^\.\.?\//;

/**
 * A range naming a package of the workspace, with the name of that package when the library gives it another one
 * (`workspace:@acme/kit@^`), then its version, or its path (`workspace:../@acme/kit`).
 */
const WORKSPACE_RANGE = /^workspace:(?:((?:@[^@/]+\/)?[^@/]+)@)?(.*)$/;

/**
 * The start of a range of versions written in full (`^1.2.0`, `>=1 <3`).
 */
const VERSION_RANGE = /^[\^~<>=v]*\s*\d/;

/**
 * What a `workspace:` range asks of the version of the package, written before it; nothing asks that very version, as `*`.
 */
const VERSION_OPERATOR = /^(?:[\^~*]|>=)?$/;

/**
 * Writes the ranges of the dependencies of the package of a library the applications can install: the `workspace:` ones
 * linking the packages of a workspace become the version of the package they lead to, as the package managers write them
 * when they publish a folder of the workspace. `npm publish` packs the folder of a build as it is, and pnpm before its
 * version 11 stops on it.
 *
 * N.B. A `catalog:` range is left as it is, and reported: its versions are in a file of the package manager
 * (`pnpm-workspace.yaml`, `.yarnrc.yml`), which pnpm reads when it publishes the folder. So is a folder (`file:../kit`),
 * which tells no range of versions, and which no package manager replaces.
 *
 * @example
 * // With @acme/kit at 1.4.0: { '@acme/kit': '^1.4.0' }
 * resolveWorkspaceRanges({ dependencies: { '@acme/kit': 'workspace:^' } }, library);
 *
 * @param packageJson - The `package.json` of the package, whose ranges are replaced.
 * @param library - The library.
 * @returns The dependencies left with a range only the workspace reads, each one with it (`tslib@catalog:`).
 */
export function resolveWorkspaceRanges(packageJson: LibraryPackageJson, library: LibraryBuild): string[] {
  const left = new Array<string>();
  for (let i = 0; i < DEPENDENCY_FIELDS.length; i++) {
    const dependencies = packageJson[DEPENDENCY_FIELDS[i]];
    if (dependencies) {
      const resolved: Record<string, string> = {};
      const names = Object.keys(dependencies);
      for (let j = 0; j < names.length; j++) {
        const name = names[j];
        const range = resolveWorkspaceRange(name, dependencies[name], library);
        resolved[name] = range;
        if (WORKSPACE_ONLY.test(range)) {
          left.push(`${name}@${range}`);
        }
      }

      packageJson[DEPENDENCY_FIELDS[i]] = resolved;
    }
  }

  return left;
}

/**
 * Turns a `workspace:` range into the one the applications install the package by: `^`, `~` and `>=` before
 * its version, its version alone for `*` and for a path (`workspace:../kit`), a range written in full as it is, each one with
 * the name of the package when the library depends on it by another one (`npm:@acme/kit@^1.4.0`).
 *
 * @param name - The name the library depends on the package by.
 * @param range - The range of the dependency.
 * @param library - The library.
 * @returns The range, as it is when it is no `workspace:` one, it is written in no way known, or the package is not found,
 *   or has no name or no version.
 */
function resolveWorkspaceRange(name: string, range: string, library: LibraryBuild): string {
  const [, alias, selector] = WORKSPACE_RANGE.exec(range) ?? [];
  if (selector === undefined) {
    return range;
  }

  if (VERSION_RANGE.test(selector)) {
    return toPublishedRange(name, alias ?? name, selector);
  }

  const isOperator = VERSION_OPERATOR.test(selector);
  if (!isOperator && !selector.includes('/')) {
    return range;
  }

  const found = readDependency(name, library);
  return found?.name && found.version ? toPublishedRange(name, found.name, `${isOperator && selector !== '*' ? selector : ''}${found.version}`) : range;
}

/**
 * Writes a range of versions of a package, with its name when a library depends on it by another one.
 *
 * @param name - The name the library depends on the package by.
 * @param packageName - The name of the package.
 * @param versions - The range of versions.
 * @returns The range.
 */
function toPublishedRange(name: string, packageName: string, versions: string): string {
  return packageName === name ? versions : `npm:${packageName}@${versions}`;
}

/**
 * Reads the `package.json` of a package of the workspace a library depends on: the one of its build, for another library,
 * or of the folder the package manager links in `node_modules`.
 *
 * @param name - The name the library depends on the package by.
 * @param library - The library.
 * @returns The `package.json`, `undefined` when the package is not found.
 */
function readDependency(name: string, { dependencies, root }: LibraryBuild): ReturnType<typeof readPackageJson> | undefined {
  const folder = dependencies && Object.hasOwn(dependencies, name) ? resolvePosixPath(process.cwd(), dependencies[name]) : findDependencyRoot(root, name);
  return folder === undefined ? undefined : readPackageJson(folder);
}
