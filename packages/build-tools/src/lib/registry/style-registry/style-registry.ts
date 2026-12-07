/**
 * Tracks which component files depend on which style files.
 *
 * Unlike the template registry, this registry is keyed by every concrete style
 * dependency that participates in the final stylesheet graph, not just by the
 * `styleUrl` entry file. This lets the plugin react to future preprocessors
 * (SCSS, Less, etc.) where a single entry file may expand to many imported
 * partials.
 */

/**
 * Map from style dependency paths to the set of component paths that depend on them.
 */
const styleDependencyToComponentPaths = new Map<string, Set<string>>();
/**
 * Map from component paths to the set of style dependency paths they depend on.
 */
const componentPathToStyleDependencies = new Map<string, Set<string>>();

/**
 * The style modules whose `load` failed, by environment: their ids, and the path of their stylesheet. A module failing
 * to load watches no file, so any stylesheet changing may be the one it needs (see the `hotUpdate` hook).
 */
const failedStyleModules = new Map<string, Map<string, string>>();

/**
 * Registers that `componentPath` depends on `dependencyPath`.
 *
 * @param dependencyPath - Absolute path of the style file.
 * @param componentPath - Absolute path of the component file depending on it.
 */
export function registerStyleDependency(dependencyPath: string, componentPath: string): void {
  styleDependencyToComponentPaths.getOrInsert(dependencyPath, new Set()).add(componentPath);
  componentPathToStyleDependencies.getOrInsert(componentPath, new Set()).add(dependencyPath);
}

/**
 * Registers that the components depending on a style file depend on another file too: the one its compilation failed
 * on, a file it imports, which no module watches.
 *
 * @param stylePath - Absolute path of the style file.
 * @param dependencyPath - Absolute path of the other file.
 */
export function shareStyleDependency(stylePath: string, dependencyPath: string): void {
  const componentPaths = styleDependencyToComponentPaths.get(stylePath);
  if (componentPaths) {
    for (const componentPath of componentPaths) {
      registerStyleDependency(dependencyPath, componentPath);
    }
  }
}

/**
 * Returns the component files that currently depend on `dependencyPath`.
 *
 * @param dependencyPath - Absolute path of the style file.
 * @returns The component paths, `undefined` if no component depends on the file.
 */
export function findComponentPathsForStyleDependency(dependencyPath: string): Set<string> | undefined {
  return styleDependencyToComponentPaths.get(dependencyPath);
}

/**
 * Clears all style dependencies previously registered for `componentPath`.
 *
 * @param componentPath - Absolute path of the component file.
 */
export function clearStyleDependenciesForComponent(componentPath: string): void {
  const dependencyPaths = componentPathToStyleDependencies.get(componentPath);
  if (!dependencyPaths) {
    return;
  }

  for (const dependencyPath of dependencyPaths) {
    // ! is a safe assertion because both maps are always updated together
    const componentPaths = styleDependencyToComponentPaths.get(dependencyPath)!;
    componentPaths.delete(componentPath);
    if (!componentPaths.size) {
      styleDependencyToComponentPaths.delete(dependencyPath);
    }
  }

  componentPathToStyleDependencies.delete(componentPath);
}

/**
 * Registers a style module whose `load` failed, or forgets it once its `load` succeeds.
 *
 * @param environment - The name of the environment loading the module.
 * @param id - The id of the module.
 * @param stylePath - Absolute path of its stylesheet, `undefined` once the module loads.
 */
export function setFailedStyleModule(environment: string, id: string, stylePath: string | undefined): void {
  if (stylePath !== undefined) {
    failedStyleModules.getOrInsert(environment, new Map()).set(id, stylePath);
  } else {
    failedStyleModules.get(environment)?.delete(id);
  }
}

/**
 * Returns the style modules of an environment whose `load` failed.
 *
 * @param environment - The name of the environment.
 * @returns The paths of their stylesheets, by the ids of the modules, `undefined` if none failed.
 */
export function findFailedStyleModules(environment: string): ReadonlyMap<string, string> | undefined {
  return failedStyleModules.get(environment);
}

/**
 * Resets the entire style registry. Called on dev server shutdown.
 */
export function clearStyleRegistry(): void {
  styleDependencyToComponentPaths.clear();
  componentPathToStyleDependencies.clear();
  failedStyleModules.clear();
}
