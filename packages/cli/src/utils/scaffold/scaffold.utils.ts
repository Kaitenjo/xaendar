import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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
 * missing, and the closest of its parents that exists must be a folder (its missing parents are created with it).
 *
 * Exits the process with code `1` otherwise.
 *
 * @param path - The absolute path of the folder of the project.
 */
export function checkProjectDirectory(path: string): void {
  let existing = path;
  while (!existsSync(existing) && dirname(existing) !== existing) {
    existing = dirname(existing);
  }

  if (!statSync(existing, { throwIfNoEntry: false })?.isDirectory()) {
    console.error(`✖  Cannot create project: ${existing} is not a directory`);
    process.exit(1);
  }

  if (existing === path && readdirSync(path).length) {
    console.error(`✖  Cannot create project: target directory is not empty: ${path}`);
    process.exit(1);
  }
}

/**
 * Creates the folder of a project checked by {@link checkProjectDirectory}, with its missing parents.
 *
 * @param path - The absolute path of the folder of the project.
 */
export function createProjectDirectory(path: string): void {
  mkdirSync(path, { recursive: true });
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
