import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { I18nConfig } from '../../types/i18n-config.type';
import type { Style } from '../../types/style.type';
import type { XaendarConfig } from '../../types/xaendar-config.type';
import type { XaendarLibraryConfig } from '../../types/xaendar-library-config.type';
import type { XaendarProject } from '../../types/xaendar-project.type';
import type { XaendarSsrConfig } from '../../types/xaendar-ssr-config.type';
import { resolveI18nConfig } from '../i18n-config/i18n-config.utils';
import { validateXaendarConfig } from '../xaendar-config-validation/xaendar-config-validation.utils';

/**
 * The comment of `index.html` the HTML rendered on the server replaces, the one the dev server of the Vite plugin
 * replaces too: the generated `index.html` and `server.ts` and `xd prerender` write the page there.
 */
export const SSR_OUTLET = '<!--xd-ssr-->';

/**
 * Reads the configuration of the project in the working directory.
 *
 * Exits the process with code `1` when the file cannot be read as JSON, or a field holds a value of another type (see
 * `validateXaendarConfig`).
 *
 * @returns The configuration, `undefined` when the project has no `xaendar.json`.
 */
export function readXaendarConfig(): XaendarConfig | undefined {
  const path = resolve(process.cwd(), 'xaendar.json');
  return existsSync(path) ? readConfigFile(path) : undefined;
}

/**
 * Reads a `xaendar.json`, checked by `validateXaendarConfig`.
 *
 * Exits the process with code `1`, naming the file, when it cannot be read as JSON, or a field holds a value of another
 * type.
 *
 * @param path - The path of the file.
 * @returns The configuration.
 */
function readConfigFile(path: string): XaendarConfig {
  try {
    return checkXaendarConfig(path);
  } catch (error) {
    console.error(`✖  ${(error as Error).message}`);
    process.exit(1);
  }
}

/**
 * Reads a `xaendar.json`, checked by `validateXaendarConfig`, for what goes on running when it is wrong.
 *
 * @param path - The path of the file.
 * @returns The configuration.
 * @throws An error naming the file, when it cannot be read as JSON, or a field holds a value of another type.
 */
export function checkXaendarConfig(path: string): XaendarConfig {
  let config: unknown;
  try {
    config = JSON.parse(readFileSync(path, 'utf-8'));
  } catch (error) {
    throw new Error(`Cannot read ${path}: ${(error as Error).message}`, { cause: error });
  }

  return validateXaendarConfig(config, path);
}

/**
 * Tells whether a project is a workspace: its `xaendar.json` declares a library in `libs`. A project whose `libs` is empty,
 * its last library removed, is a project again, which `build` builds and whose specs `test` looks for in its root.
 *
 * @param config - The configuration of the project, if any.
 * @returns Whether it declares a library.
 */
export function isWorkspace(config: XaendarConfig | undefined): boolean {
  return !!config?.libs && Object.keys(config.libs).length > 0;
}

/**
 * Rejects the `styles` a library of the workspace declares in `libs`: the project decides the styles of its application,
 * and a library shares its own with its stylesheets, never adopted by the components of another project.
 *
 * @param name - The name of the package of the library.
 * @param library - Its configuration.
 * @throws If it declares `styles`.
 */
export function assertNoLibraryStyles(name: string, library: XaendarLibraryConfig): void {
  if (Object.hasOwn(library, 'styles')) {
    // The name of the errors of the build tools, printed without a stack: their class would load them at the start of every command
    throw Object.assign(new Error(`The library ${name} declares "styles" in xaendar.json: only the project has styles every component adopts. Share the styles of a library with its stylesheets, listed in the styleUrl of its components, or with @use of Sass`), { name: 'XaendarPluginError' });
  }
}

/**
 * Reads the project holding a directory: the nearest `xaendar.json`, walking up from it, as the commands working in any
 * folder of a project (or of a workspace) find it.
 *
 * Exits the process with code `1` when the file cannot be read as JSON, or a field holds a value of another type (see
 * `validateXaendarConfig`).
 *
 * @param fromDir - The directory.
 * @returns The project, `undefined` when no `xaendar.json` is found up to the root of the file system.
 */
export function readProject(fromDir: string): XaendarProject | undefined {
  const configPath = findXaendarConfigPath(resolve(fromDir));
  if (!configPath) {
    return undefined;
  }

  return { dir: dirname(configPath), configPath, config: readConfigFile(configPath) };
}

/**
 * Moves into the project holding the working directory, which becomes the working directory: the commands reading the
 * project (`start`, `build`, `test`, `prerender`) then work from any of its folders, the ones of the libraries of a
 * workspace included, as from the project itself, as npm runs a script. The `xaendar.json`, the Vite configuration and
 * the paths they hold, relative to the project, are then read from it.
 *
 * @returns The project, `undefined` when no `xaendar.json` holds the working directory, which stays where it is.
 */
export function enterProject(): XaendarProject | undefined {
  const project = readProject(process.cwd());
  if (project && project.dir !== process.cwd()) {
    process.chdir(project.dir);
  }

  return project;
}

/**
 * Moves into the project holding the working directory, as {@link enterProject} does, for a command that serves or builds its
 * application, which Vite alone may configure: a folder with a Vite configuration or an `index.html` is a project too.
 *
 * Exits the process with code `1` when the working directory is in no project: Vite would build or serve nothing.
 *
 * @param command - The name of the command, for the message.
 * @returns The project, `undefined` when no `xaendar.json` holds the working directory, which stays where it is.
 */
export function enterApplication(command: string): XaendarProject | undefined {
  const project = enterProject();
  if (!project && !readdirSync(process.cwd()).some(file => /^(?:index\.html|vite\.config\.[cm]?[jt]s)$/.test(file))) {
    console.error(`✖  No xaendar.json found: run xd ${command} inside a project.`);
    process.exit(1);
  }

  return project;
}

/**
 * Tells whether the project holding a directory has Storybook (see `xd add storybook`).
 *
 * @param dir - The directory.
 * @returns `true` when its folder has a `.storybook`.
 */
export function hasStorybook(dir: string): boolean {
  const configPath = findXaendarConfigPath(resolve(dir));
  return configPath !== undefined && existsSync(resolve(dirname(configPath), '.storybook'));
}

/**
 * Finds the nearest `xaendar.json`, walking up from a directory to the root of the file system.
 *
 * @param dir - Absolute path of the directory to start from.
 * @returns The path of the file, `undefined` if none is found.
 */
export function findXaendarConfigPath(dir: string): string | undefined {
  while (true) {
    const candidate = resolve(dir, 'xaendar.json');
    if (existsSync(candidate)) {
      return candidate;
    }

    const parent = dirname(dir);
    if (parent === dir) {
      return undefined;
    }

    dir = parent;
  }
}

/**
 * Reads the stylesheet format of the project containing `path`, from the `generate.components.style` field of the
 * nearest `xaendar.json` found walking up from it, a format `readProject` checked.
 *
 * @param path - A directory inside the project.
 * @returns The format of the project, `css` when no `xaendar.json` or no field is found.
 */
export function readProjectStyle(path: string): Style {
  return readProject(path)?.config.generate?.components?.style ?? 'css';
}

/**
 * Reads the internationalization of the project holding a directory, from the `i18n` section of its `xaendar.json`, which
 * `readProject` checked: what `xd extract-i18n` and `xd import-i18n` read, and the builds per locale.
 *
 * @example
 * readI18nConfig('/work/app');
 * // { dir: '/work/app', sourceLocale: 'en', source: '/work/app/locale/messages.en.json', locales: { it: '/work/app/locale/messages.it.json' }, missing: 'warning' }
 *
 * @param fromDir - The directory.
 * @returns The configuration, with the tags canonical, the paths absolute and the defaults filled in; `undefined` when no
 *   `xaendar.json` holds the directory or it has no `i18n` section.
 */
export function readI18nConfig(fromDir: string): I18nConfig | undefined {
  const project = readProject(fromDir);
  return project?.config.i18n && resolveI18nConfig(project.config.i18n, project.dir);
}

/**
 * Resolves the paths of the rendering on the server of the project in the working directory.
 *
 * @param ssr - The rendering on the server, as `xaendar.json` declares it: its entry is written without the extension
 *   of its module, which `readXaendarConfig` checked.
 * @returns The absolute path of the entry, and of the folder of the build of the server.
 */
export function resolveSsrPaths({ entry, outDir = 'dist/server' }: XaendarSsrConfig): { entry: string, outDir: string } {
  return {
    entry: resolve(process.cwd(), entry),
    outDir: resolve(process.cwd(), outDir)
  };
}
