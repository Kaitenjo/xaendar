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
 * Clears the entire registry. Intended to be called alongside `disposeLanguageService()` so a dev-server restart
 * doesn't leak stale files into a fresh session.
 */
export function clearTransformRegistry(): void {
  transformedFiles.clear();
}
