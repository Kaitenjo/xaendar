import { accessSync, constants, lstatSync, mkdirSync, readdirSync, statSync, writeFileSync, type Stats } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateComponent } from '../../commands/generate/component/component.command';
import { promptStyle } from '../../commands/new/prompt-style/prompt-style';
import type { Entry } from '../../types/entry.type';
import type { Style } from '../../types/style.type';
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
 * missing, and the closest part of its path that exists must be a folder the user may write in (the missing ones are
 * created with it). A link leading nowhere, or to itself, exists and is no folder.
 *
 * Exits the process with code `1` otherwise.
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

  try {
    // The folder itself is read too, to tell whether it is empty
    accessSync(existing, existing === path ? constants.R_OK | constants.W_OK | constants.X_OK : constants.W_OK | constants.X_OK);
  } catch {
    console.error(`✖  Cannot create project: no permission to write in ${existing}`);
    process.exit(1);
  }

  if (existing === path && readdirSync(path).length) {
    console.error(`✖  Cannot create project: target directory is not empty: ${path}`);
    process.exit(1);
  }

  return missing;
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
 * Exits the process with code `1` when it cannot be created.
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
    console.error(`✖  Cannot create project: ${(error as Error).message}`);
    process.exit(1);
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
