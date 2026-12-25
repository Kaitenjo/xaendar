import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import type { PackageAdditions } from '../../types/package-additions.type';
import type { ProjectWriter } from '../../types/project-writer.type';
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
 * Adds packages and scripts to the `package.json` of a project, leaving the ones it has, and installs the packages with the
 * package manager of the project. A failed installation sets the exit code of the command.
 *
 * @param dir - The folder of the project.
 * @param writer - What writes the file.
 * @param additions - What to add.
 */
export function addPackages(dir: string, { write }: ProjectWriter, additions: PackageAdditions): void {
  const path = resolve(dir, 'package.json');
  const text = readFileSync(path, 'utf-8');
  const packageJson: PackageAdditions = JSON.parse(text);
  const added = new Array<string>();
  let changed = false;
  for (const [field, values] of Object.entries(additions) as [keyof PackageAdditions, Record<string, string>][]) {
    const missing = Object.keys(values).filter(name => packageJson[field]?.[name] === undefined);
    if (missing.length) {
      changed = true;
      packageJson[field] = Object.fromEntries(Object.entries({ ...values, ...packageJson[field] }).sort(([a], [b]) => a < b ? -1 : 1));
      added.push(...(field === 'scripts' ? [] : missing));
    }
  }

  if (changed) {
    write(path, toJson(packageJson, text));
  }

  if (added.length) {
    const { manager } = findPackageManager(dir);
    if (!installPackages(manager, dir)) {
      console.error(`✖  ${manager} install failed: run it again to install ${added.join(', ')}.`);
      process.exitCode = 1;
    }
  }
}
