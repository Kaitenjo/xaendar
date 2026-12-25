import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { PackageManager } from '../../types/package-manager.type';

/**
 * The file each package manager locks the versions it installed in: the one of npm last, since `xd new` installs with npm
 * and leaves it in a project installed by another one afterwards.
 */
const LOCKFILES: readonly (readonly [file: string, manager: PackageManager])[] = [
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['package-lock.json', 'npm']
];

/**
 * Finds the package manager of a project, with its lockfile: the one whose lockfile is the nearest, walking up from its folder to the root
 * of its repository, as a project inside a monorepo is installed by the one of the monorepo.
 *
 * @param dir - The absolute path of the folder of the project.
 * @returns The package manager and the path of the lockfile: npm, without one, when no lockfile is found.
 */
export function findPackageManager(dir: string): { readonly manager: PackageManager, readonly lockfile?: string } {
  let folder = dir;
  while (true) {
    const lockfile = LOCKFILES.find(([file]) => existsSync(resolve(folder, file)));
    if (lockfile) {
      return { manager: lockfile[1], lockfile: resolve(folder, lockfile[0]) };
    }

    const parent = dirname(folder);
    if (parent === folder || existsSync(resolve(folder, '.git'))) {
      return { manager: 'npm' };
    }

    folder = parent;
  }
}

/**
 * Installs the dependencies of a project, showing what the package manager prints.
 *
 * @param manager - The package manager.
 * @param dir - The folder of the project.
 * @returns Whether it succeeded.
 */
export function installPackages(manager: PackageManager, dir: string): boolean {
  // Through the shell, as on Windows a package manager is a script the system does not run by itself
  return spawnSync(`${manager} install`, { cwd: dir, shell: true, stdio: 'inherit' }).status === 0;
}

/**
 * Asks the registry which version of the CLI a tag or a version stands for: every package of Xaendar has the same one.
 *
 * It is asked through npm, which comes with Node.js, so that the registry and the credentials the user configured apply.
 *
 * @param wanted - The tag (`latest`) or the version, holding letters, digits, dots, dashes and underscores alone, since it
 *   is written in a command.
 * @param dir - The folder of the project, whose `.npmrc` applies.
 * @returns The version, or the message of the failure.
 */
export function findPublishedVersion(wanted: string, dir: string): { readonly version: string } | { readonly error: string } {
  const { status, stdout, stderr } = spawnSync(`npm view @xaendar/cli@${wanted} version`, { cwd: dir, shell: true, encoding: 'utf-8' });
  const version = stdout.trim();
  if (status === 0 && version) {
    return { version };
  }

  // A version never published gives nothing with some versions of npm, an error with others
  return { error: stderr.trim() || `No version ${wanted} of the packages is published` };
}
