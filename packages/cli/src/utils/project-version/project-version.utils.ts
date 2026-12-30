import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { readCliVersion } from '../../commands/new/structure/structure';
import type { PackageAdditions } from '../../types/package-additions.type';
import { findPackageManager } from '../package-manager/package-manager.utils';

/**
 * Makes sure that a project has the version of the CLI that runs, which a command adding packages of Xaendar gives them. The CLI
 * of the project always has it; another one (installed globally, run by npx) runs in its place when the project has none, or its
 * packages are not installed, as in a repository just cloned.
 *
 * Exits the process with code `1` when the packages of the project are not installed, their version then unknown, or have another
 * one. A project whose `package.json` does not name `@xaendar/core` is left alone.
 *
 * @param dir - The folder of the project.
 */
export function checkProjectVersion(dir: string): void {
  const path = resolve(dir, 'package.json');
  const { dependencies, devDependencies }: PackageAdditions = existsSync(path) ? JSON.parse(readFileSync(path, 'utf-8')) : {};
  if (!dependencies?.['@xaendar/core'] && !devDependencies?.['@xaendar/core']) {
    return;
  }

  let folder: string;
  try {
    folder = dirname(createRequire(path).resolve('@xaendar/core'));
  } catch {
    console.error(`✖  The packages of the project are not installed: run ${findPackageManager(dir).manager} install in ${dir}, then the command again.`);
    process.exit(1);
  }

  while (!existsSync(resolve(folder, 'package.json'))) {
    folder = dirname(folder);
  }

  const { version }: { version: string } = JSON.parse(readFileSync(resolve(folder, 'package.json'), 'utf-8'));
  const current = readCliVersion();
  if (version !== current) {
    console.error(`✖  This is xd ${current}, and the project has the version ${version} of the packages of Xaendar, which work only with each other's same version: run the command with npx @xaendar/cli@${version}, or update the project first with npx @xaendar/cli@latest update.`);
    process.exit(1);
  }
}
