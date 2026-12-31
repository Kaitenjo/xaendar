import { getOrInsertComputed } from '@xaendar/common';

/**
 * transform-registry.ts
 *
 * Module-level singleton holding the files each environment of the dev server transformed: the modules it evaluates,
 * the browser by a request of its own or as a static import of a module it loads, which the dev server transforms
 * ahead of it.
 *
 * The module graph of an environment does not tell them: it also holds a node for a file one of its modules only
 * imports or watches, such as the component a `@hydrate` block loads later, or never, which the component rendering it
 * watches.
 */

/**
 * The files each environment transformed, without the query of their module, by the name of the environment.
 */
const transformedFiles = new Map<string, Set<string>>();

/**
 * The files of the components each environment left without their render function, by the name of the environment: nothing
 * relates them to the file correcting them, which a template imports maybe through others (see the `hotUpdate` hook).
 */
const failedComponents = new Map<string, Set<string>>();

/**
 * Registers a file an environment transformed. Safe to call on every `transform` run.
 *
 * @param environment - The name of the environment.
 * @param file - The absolute path of the file, without the query of its module.
 */
export function registerTransformedFile(environment: string, file: string): void {
  getOrInsertComputed(transformedFiles, environment, () => new Set()).add(file);
}

/**
 * Tells whether an environment transformed a file, which it then evaluates as a module.
 *
 * @param environment - The name of the environment.
 * @param file - The absolute path of the file.
 * @returns `true` when the environment transformed the file.
 */
export function isTransformedFile(environment: string, file: string): boolean {
  return !!transformedFiles.get(environment)?.has(file);
}

/**
 * Registers a file whose components an environment could not compile, or forgets it, as it compiles it again.
 *
 * @param environment - The name of the environment.
 * @param file - The absolute path of the file.
 * @param failed - Whether its components failed to compile.
 */
export function setFailedComponent(environment: string, file: string, failed: boolean): void {
  if (failed) {
    getOrInsertComputed(failedComponents, environment, () => new Set()).add(file);
  } else {
    failedComponents.get(environment)?.delete(file);
  }
}

/**
 * Forgets a file deleted, whose components no environment compiles again.
 *
 * @param file - The absolute path of the file.
 */
export function clearFailedComponent(file: string): void {
  for (const files of failedComponents.values()) {
    files.delete(file);
  }
}

/**
 * Returns the files whose components could not be compiled, whatever the environment: the browser is not given the page
 * the server fails to render, and its environment must know them all the same to load the page again.
 *
 * @returns Their absolute paths.
 */
export function findFailedComponents(): Set<string> {
  return new Set([...failedComponents.values()].flatMap(files => [...files]));
}

/**
 * Clears the entire registry. Intended to be called alongside `disposeLanguageService()` so a dev-server restart
 * doesn't leak stale files into a fresh session.
 */
export function clearTransformRegistry(): void {
  transformedFiles.clear();
  failedComponents.clear();
}
