import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { PackageAdditions } from '../../types/package-additions.type';
import type { ProjectWriter } from '../../types/project-writer.type';
import { readCliVersion } from '../../commands/new/structure/structure';
import { toJson } from '../library/library.utils';
import { findPackageManager, installPackages } from '../package-manager/package-manager.utils';

/**
 * Creates what a command adding something to a project writes its files with.
 *
 * @param dir - The folder of the project.
 * @returns The writer.
 */
export function createProjectWriter(dir: string): ProjectWriter {
  const written = new Array<string>();
  const write = (path: string, content: string): void => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, 'utf-8');
    written.push(relative(dir, path));
  };

  return {
    written,
    write,
    create: (path, content) => {
      if (!existsSync(path)) {
        write(path, content);
      }
    }
  };
}

/**
 * Gives the version a package of Xaendar is added to a project with: exactly the one of the CLI, which is the one of the other
 * packages of the project. They work only with each other's same version, and npm refuses a range, `^1.6.0`, as soon as a
 * newer release matches it: it takes that one, whose peers are not the packages the project has. `xd update` changes an exact
 * version as any other.
 *
 * @param names - The packages.
 * @returns The version of each package.
 */
export function pinPackages(names: readonly string[]): Record<string, string> {
  const version = readCliVersion();
  return Object.fromEntries(names.map(name => [name, version]));
}

/**
 * Pins the packages of Xaendar a project has with a range, `^1.6.0`, as {@link pinPackages} does with the ones added: beside
 * them the range would let an update of the package manager (`npm update`) move the others alone. A version written another way
 * (`workspace:*`, a path, a tag) stays.
 *
 * @param packageJson - The `package.json` of the project, changed in place.
 * @returns Whether any was pinned.
 */
function pinRanges({ dependencies = {}, devDependencies = {} }: PackageAdditions): boolean {
  let pinned = false;
  for (const packages of [dependencies, devDependencies]) {
    const ranges = Object.keys(packages).filter(name => name.startsWith('@xaendar/') && /^[~^>]/.test(packages[name]));
    Object.assign(packages, pinPackages(ranges));
    pinned ||= ranges.length > 0;
  }

  return pinned;
}

/**
 * Adds packages and scripts to the `package.json` of a project, leaving the ones it has, and installs the packages with the
 * package manager of the project. The packages of Xaendar the project has are pinned with the ones added (see
 * {@link pinRanges}). A failed installation sets the exit code of the command.
 *
 * @param dir - The folder of the project.
 * @param writer - What writes the file.
 * @param additions - What to add.
 * @returns A promise of whether every package is installed.
 */
export async function addPackages(dir: string, { write }: ProjectWriter, additions: PackageAdditions): Promise<boolean> {
  const path = resolve(dir, 'package.json');
  const text = readFileSync(path, 'utf-8');
  const packageJson: PackageAdditions = JSON.parse(text);
  const added = new Array<string>();
  let changed = false;
  for (const [field, values] of Object.entries(additions) as [keyof PackageAdditions, Record<string, string>][]) {
    // A package the project has among its other dependencies is not added twice
    const present = field === 'scripts' ? packageJson.scripts : { ...packageJson.dependencies, ...packageJson.devDependencies };
    const missing = Object.entries(values).filter(([name]) => present?.[name] === undefined);
    if (missing.length) {
      changed = true;
      packageJson[field] = Object.fromEntries([...missing, ...Object.entries(packageJson[field] ?? {})].sort(([a], [b]) => a < b ? -1 : 1));
      added.push(...(field === 'scripts' ? [] : missing.map(([name]) => name)));
    }
  }

  if (added.length && pinRanges(packageJson)) {
    console.log(`●  package.json now asks for exactly ${readCliVersion()} of every package of Xaendar, so that they change together: xd update moves them.`);
  }

  if (changed) {
    write(path, toJson(packageJson, text));
  }

  if (added.length) {
    const { manager } = findPackageManager(dir);
    if (!await installPackages(manager, dir)) {
      console.error(`✖  ${manager} install failed: run it again to install ${added.join(', ')}.`);
      process.exitCode ??= 1;
      return false;
    }
  }

  return true;
}
