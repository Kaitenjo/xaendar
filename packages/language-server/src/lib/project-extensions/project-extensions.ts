import { getOrInsertComputed } from '@xaendar/common';
import { describeUnlistedExtensions, type ExtensionRegistry, loadCompilerExtensions, type LoadCompilerExtensionsOptions } from '@xaendar/compiler';
import { findCompilerExtensionsProject, normalizeFileName } from '@xaendar/language-core';
import { existsSync } from 'node:fs';
import Module from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import type { ProjectExtensionsHandlers } from '../types/project-extensions-handlers.type';
import type { ProjectExtensionsState } from '../types/project-extensions-state.type';

/**
 * The compiler extensions of the projects a language server serves, one by project: the language service reads a template
 * synchronously, so the server asks for the registry of its project (`get`) before analyzing it, and the load, a dynamic
 * `import()` of code of the project, is made once and kept until a file that may change it changes (`invalidate`).
 *
 * A project is the folder of the nearest `package.json` of a template with the list its `xaendar.json` gives (see
 * `findCompilerExtensionsProject`). Nothing here is global: two projects in one server have the registries of their own.
 *
 * Only the extensions of a project the user opened are loaded (`trusts`): a template of another folder, reached from a
 * link or opened alone (a download, an archive), would otherwise run the code its `xaendar.json` names as soon as it is
 * shown. The folder of that `xaendar.json` must be trusted too: it can be above the project, where others write (`/tmp`).
 * So must every folder above with a `node_modules`: Node takes from there the packages the project has not installed.
 *
 * Node never frees an ES module it imported: when the module of an extension changed, its new code and the one of the
 * modules it imports are loaded under other URLs (see `importExtensionModule`). Before Node 22.15, which some versions of
 * VS Code run the server on, the modules it imports keep their old code, and the user is told.
 */
export class ProjectExtensions {
  /**
   * What is held of each project, keyed by its folder, its `xaendar.json` folder and the list it gives.
   */
  private readonly _projects = new Map<string, ProjectExtensionsState>();

  /**
   * Creates the registry of the projects.
   *
   * @param _handlers - What it tells the server while it loads.
   */
  constructor(private readonly _handlers: ProjectExtensionsHandlers) { }

  /**
   * Gives the compiler extensions of the project holding a template, loading them the first time, and again after
   * `invalidate`. An extension that cannot be loaded is logged and left out: the project is analyzed without any of them,
   * the syntax they add shown as errors.
   *
   * @param templatePath - The path of the template.
   * @returns The registry of the extensions, `undefined` for a template of no project, of a project without extensions
   *   that is not trusted, or whose extensions cannot be loaded: it is analyzed as before.
   */
  public get(templatePath: string): Promise<ExtensionRegistry | undefined> {
    const project = findCompilerExtensionsProject(dirname(templatePath));
    if (!project) {
      return Promise.resolve(undefined);
    }

    const { projectDir, options } = project;
    const key = [projectDir, options.configDir ?? '', ...options.compilerExtensions ?? []].join('\0');
    const state = getOrInsertComputed(this._projects, key, () => ({ loading: undefined, loaded: new Map(), watched: new Set<string>() }));
    if (!state.loading) {
      const refused = [projectDir, options.configDir ?? projectDir, ...findModulesHolders(projectDir)].find(dir => !this._handlers.trusts(dir, projectDir));
      state.loading = refused === undefined ? this._load(state, projectDir, options) : this._refuse(refused);
    }

    return state.loading;
  }

  /**
   * Forgets what was loaded, so that the next `get` of each project loads its extensions again: they are the same objects
   * while nothing they come from changed (see `loadCompilerExtensions`).
   */
  public invalidate(): void {
    for (const state of this._projects.values()) {
      state.loading = undefined;
    }
  }

  /**
   * Tells whether a file is one the extensions of a project are loaded from, which the server reloads them when it changes.
   *
   * @param fileName - The path of the file.
   * @returns `true` if it is.
   */
  public watches(fileName: string): boolean {
    const key = normalizeFileName(fileName);
    for (const { watched } of this._projects.values()) {
      if (watched.has(key)) {
        return true;
      }
    }

    return false;
  }

  /**
   * Leaves out the extensions of a project the user did not open, if it has some, and tells it.
   *
   * @param dir - The folder that is not trusted: the one of the project, the one of its `xaendar.json`, or one above
   *   with a `node_modules`.
   * @returns No registry.
   */
  private _refuse(dir: string): Promise<undefined> {
    this._handlers.warn(`Xaendar: ${dir} is out of the folders opened, or above them with files of another user, so the code of its compiler extensions does not run and the syntax they add is shown as errors: open the folder if you trust it`);
    return Promise.resolve(undefined);
  }

  /**
   * Loads the extensions of a project, logging what goes wrong.
   *
   * @param state - What is held of the project.
   * @param projectDir - The folder of the project.
   * @param options - What its `xaendar.json` lists.
   * @returns The registry, `undefined` when the project has no extension or they cannot be loaded.
   */
  private async _load(state: ProjectExtensionsState, projectDir: string, options: LoadCompilerExtensionsOptions): Promise<ExtensionRegistry | undefined> {
    try {
      const { registry, sources, unlisted } = await loadCompilerExtensions(projectDir, options);
      const changed = new Set<string>();
      for (const { extension, file, mtimeMs } of sources) {
        const before = state.loaded.get(normalizeFileName(file));
        // The signals a `package.json` declares are read from it, no module is imported
        if (before !== undefined && before !== mtimeMs && basename(file) !== 'package.json') {
          changed.add(extension);
        }
      }

      if (changed.size && !(Module as Partial<typeof Module>).registerHooks) {
        this._handlers.warn(`Xaendar: the new code of ${[...changed].join(', ')} is loaded, but the modules it imports keep the old one: restart the language server if they changed`);
      }

      const notice = describeUnlistedExtensions(unlisted);
      if (notice) {
        this._handlers.warn(`Xaendar: ${projectDir}: ${notice}`);
      }

      state.loaded = new Map(sources.map(({ file, mtimeMs }) => [normalizeFileName(file), mtimeMs]));
      state.watched = new Set(state.loaded.keys());
      this._handlers.watch(sources.map(({ file }) => file));
      return registry.isEmpty ? undefined : registry;
    } catch (error) {
      this._handlers.error(new Error(`The compiler extensions of ${projectDir} cannot be loaded, the syntax they add is shown as errors: ${(error as Error).message}`, { cause: error }));
      // The files `xaendar.json` lists are watched, so that fixing one loads the extensions again (the list comes with its folder)
      const listed = (options.compilerExtensions ?? []).filter(specifier => specifier.startsWith('.')).map(specifier => resolve(options.configDir!, specifier));
      state.watched = new Set(listed.map(normalizeFileName));
      this._handlers.watch(listed);
      return undefined;
    }
  }
}

/**
 * Finds the folders above a project holding a `node_modules`, where Node looks for the packages the project has not
 * installed.
 *
 * @param projectDir - The folder of the project.
 * @returns The folders, the nearest first.
 */
function findModulesHolders(projectDir: string): string[] {
  const holders = new Array<string>();
  let dir = projectDir;
  while (dir !== dirname(dir)) {
    dir = dirname(dir);
    if (existsSync(join(dir, 'node_modules'))) {
      holders.push(dir);
    }
  }

  return holders;
}
