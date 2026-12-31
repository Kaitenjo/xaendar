/**
 * Tells whether a module of the graph of an environment imports another one.
 *
 * @param environment - The name of the environment.
 * @param id - The id of the module.
 * @returns `true` when at least a module imports it.
 */
export type IsImported = (environment: string, id: string) => boolean;

/**
 * Gives the modules whose `load` failed, whatever the environment (see `findFailedComponents`), forgetting the ones no
 * module imports any more: a component corrected may import another id (the one of a template holds the signals of its
 * class), and the one that failed is never loaded again.
 *
 * @param failedModules - The files of the modules that failed, by their ids, by the name of the environment.
 * @param isImported - Tells whether a module is still imported.
 * @returns The files, by the ids of the modules.
 */
export function findImportedModules(failedModules: ReadonlyMap<string, Map<string, string>>, isImported: IsImported): Map<string, string> {
  const imported = new Map<string, string>();
  for (const [environment, modules] of failedModules) {
    for (const [id, file] of modules) {
      if (isImported(environment, id)) {
        imported.set(id, file);
      } else {
        modules.delete(id);
      }
    }
  }

  return imported;
}
