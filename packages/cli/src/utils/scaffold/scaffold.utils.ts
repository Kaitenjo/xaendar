import { lstatSync, mkdirSync, readdirSync, statSync, writeFileSync, type Stats } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateComponent } from '../../commands/generate/component/component.command';
import { promptStyle } from '../../commands/new/prompt-style/prompt-style';
import type { Entry } from '../../types/entry.type';
import type { Style } from '../../types/style.type';
import { installPackages } from '../package-manager/package-manager.utils';
import { isStyle, STYLES } from '../style/style';

/**
 * Resolves the stylesheet format of a new project: the one given with `--style`, validated, or else the one
 * chosen on the terminal. Without an interactive terminal (e.g. in CI) nothing can be asked, and `css` is used.
 *
 * Exits the process with code `1` if the given format is not supported.
 *
 * @param style - The `--style` option, if given.
 * @returns The stylesheet format of the project.
 */
export async function resolveStyle(style: string | undefined): Promise<Style> {
  if (style === undefined) {
    return process.stdin.isTTY ? promptStyle() : 'css';
  }

  if (!isStyle(style)) {
    console.error(`✖  Invalid style option: ${style}. Use one of ${STYLES.join(', ')}.`);
    process.exit(1);
  }

  return style;
}

/**
 * Checks, before anything is asked or written, that a project can be created in a folder: the folder must be empty or
 * missing, and the closest part of its path that exists must be a folder (the missing ones are created with it). A link
 * leading nowhere, or to itself, exists and is no folder.
 *
 * N.B. Whether the user may write in the folder is not asked: `access()` answers for the real user and without its
 * capabilities, so it refused a folder the command can write in (a setuid launcher, `CAP_DAC_OVERRIDE`). Only the file
 * system tells, when the folders are created (see {@link createProjectDirectory}). Do not check it here.
 *
 * Exits the process with code `1` otherwise, also when the folder exists and cannot be read.
 *
 * @param path - The absolute path of the folder of the project.
 * @returns The folders of the path that are missing, the closest to the root first.
 */
export function checkProjectDirectory(path: string): string[] {
  const missing = new Array<string>();
  let existing = path;
  // A link is read itself: followed, one leading nowhere would be a missing folder, which nothing can create
  let entry = readEntry(existing, lstatSync);
  while (!entry && dirname(existing) !== existing) {
    missing.unshift(existing);
    existing = dirname(existing);
    entry = readEntry(existing, lstatSync);
  }

  if (!entry) {
    // No part of the path exists, not even its root: a drive that is not there
    console.error(`✖  Cannot create project: ${existing} does not exist`);
    process.exit(1);
  }

  if (!readEntry(existing, statSync)?.isDirectory()) {
    console.error(`✖  Cannot create project: ${existing} is not a directory`);
    process.exit(1);
  }

  if (existing === path && readDirectory(path).length) {
    console.error(`✖  Cannot create project: target directory is not empty: ${path}`);
    process.exit(1);
  }

  return missing;
}

/**
 * Lists what the folder of a project holds, to tell whether it is empty.
 *
 * Exits the process with code `1` when the folder cannot be read, with the reason the file system gives.
 *
 * @param path - The absolute path of the folder.
 * @returns The names of what the folder holds.
 */
function readDirectory(path: string): string[] {
  try {
    return readdirSync(path);
  } catch (error) {
    return failProject(error);
  }
}

/**
 * Prints a failure of the file system as the error of a project that cannot be created, and exits the process with
 * code `1`.
 *
 * @param error - The error of the file system, whose message names what failed and where.
 */
function failProject(error: unknown): never {
  console.error(`✖  Cannot create project: ${(error as Error).message}`);
  process.exit(1);
}

/**
 * Reads what a path names, never throwing.
 *
 * @param path - The path.
 * @param read - `lstatSync` to read a link itself, `statSync` to read what it leads to.
 * @returns What the path names, `undefined` when it names nothing or cannot be read: a link leading to itself, a path
 *   through a folder the user may not search.
 */
function readEntry(path: string, read: typeof statSync): Stats | undefined {
  try {
    return read(path, { throwIfNoEntry: false });
  } catch {
    return undefined;
  }
}

/**
 * Creates the folder of a project with its missing parents, once checked again (see {@link checkProjectDirectory}): it
 * may have been created, filled or replaced while the style was asked.
 *
 * Exits the process with code `1` when it cannot be created, with the reason the file system gives: a parent the user
 * may not write in, no room left.
 *
 * @param path - The absolute path of the folder of the project.
 */
export function createProjectDirectory(path: string): void {
  const missing = checkProjectDirectory(path);
  try {
    // One at a time: a recursive creation never returns under a folder refusing new ones, as `/proc`
    for (let i = 0; i < missing.length; i++) {
      mkdirSync(missing[i]);
    }
  } catch (error) {
    failProject(error);
  }
}

/**
 * Recursively processes the provided entries to create files and directories on disk.
 * @param entries - An array of entries defining the structure to create.
 * @param basePath - The base path where the entries should be created.
 * @param style - The stylesheet format of the generated components, passed down to the component generator.
 */
export function createFiles(entries: Entry[], basePath: string, style: Style): void {
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    switch (entry.type) {
      case 'file':
      case undefined:
        const content = entry.content;
        writeFileSync(resolve(basePath, entry.name), content, 'utf8');
        break;

      case 'directory':
        const dirPath = resolve(basePath, entry.name);
        mkdirSync(dirPath);
        if (entry.children) {
          createFiles(entry.children, dirPath, style);
        }
        break;

      case 'generateComponent':
        generateComponent(entry.name, basePath, false, style);
        break;
    }
  };
}

/**
 * Installs the dependencies of a project just written, with npm. When it fails the project stays, since npm alone is to be run
 * again, and the command tells where: run again, it would refuse the folder it has filled. A failure sets the exit code of the
 * command.
 *
 * @param directory - The absolute path of the folder of the project.
 * @returns A promise resolving once npm has ended.
 */
export async function installProject(directory: string): Promise<void> {
  if (!await installPackages('npm', directory)) {
    console.error(`✖  npm install failed. The project is written in ${directory}: run npm install there.`);
    process.exitCode ??= 1;
  }
}
