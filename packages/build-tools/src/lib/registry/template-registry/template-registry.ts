import { getOrInsertComputed } from '@xaendar/common';
import { findImportedModules, type IsImported } from '../../utils/failed-modules/failed-modules.utils';

/**
 * template-registry.ts
 *
 * Module-level singleton that tracks the reverse mapping from a template
 * file's absolute path to the absolute path of the component file that
 * declares it via `templateUrl`.
 * Populated inside the plugin's `transform`
 * hook, the first time a component is processed and its templatePath is
 * resolved — and consulted from `watchChange` when a template file is
 * deleted, so the corresponding type-check shim can be removed even though
 * the component `.ts` file itself is untouched.
 */

/**
 * Map a template path to the set of component Paths (absolute paths of the component files)
 * The mapping is many-to-many:
 * - A template could theoretically be referenced by multiple components in the same or different files
 */
const templateToComponentsPath = new Map<string, Set<string>>();
/**
 * Map a component path to the set of template paths it references.
 * The mapping is many-to-many: 
 * - A component path could reference 1 to N template files where N is the number of components declared in that file.
 */
const componentPathToTemplates = new Map<string, Set<string>>();
/**
 * The template modules whose `load` failed, by environment: their ids, and the path of their template. No module watches the
 * file correcting them, created later maybe (see the `hotUpdate` hook).
 */
const failedTemplateModules = new Map<string, Map<string, string>>();

/**
 * Registers (or updates) the association between a template file and the
 * component that declares it. Safe to call on every `transform` run for a
 * component — it's a plain overwrite, not an increment, so re-registering
 * the same pair is a no-op in practice.
 *
 * @param templatePath - Absolute path of the `.html` template file.
 * @param componentPath - Absolute path of the component file that references
 *   it via `templateUrl`.
 */
export function registerTemplatePath(templatePath: string, componentPath: string): void {
  getOrInsertComputed(templateToComponentsPath, templatePath, () => new Set()).add(componentPath);
  getOrInsertComputed(componentPathToTemplates, componentPath, () => new Set()).add(templatePath);
}

/**
 * Looks up which component declares the given template path.
 *
 * @param templatePath - Absolute path of the `.html` template file.
 * @returns The absolute path of the owning component, or `undefined` if no
 *   component has registered this template path (e.g. it was never
 *   processed, or was already removed).
 */
export function findComponentPathsForTemplate(templatePath: string): Set<string> | undefined {
  return templateToComponentsPath.get(templatePath);
}

/**
 * Removes every template mapping that points to the given component,
 * e.g. when the component file itself is deleted. A component could in
 * principle have registered only one template at a time (a component has
 * a single `templateUrl`), but this scans defensively in case of stale
 * entries from a renamed templateUrl.
 *
 * @param componentPath - Absolute path of the component file being torn down.
 */
export function removeComponentPath(componentPath: string): void {
  const templatePaths = componentPathToTemplates.get(componentPath);
  if (!templatePaths) {
    return;
  }

  for (const templatePath of templatePaths) {
    // ! is a safe assertion because both maps are always updated together
    const ownerIds = templateToComponentsPath.get(templatePath)!;
    ownerIds.delete(componentPath);
    if (!ownerIds.size) {
      templateToComponentsPath.delete(templatePath);
    }
  }

  componentPathToTemplates.delete(componentPath);
}

/**
 * Registers a template module whose `load` failed, or forgets it once its `load` succeeds.
 *
 * @param environment - The name of the environment loading the module.
 * @param id - The id of the module.
 * @param templatePath - Absolute path of its template, `undefined` once the module loads.
 */
export function setFailedTemplateModule(environment: string, id: string, templatePath: string | undefined): void {
  if (templatePath !== undefined) {
    getOrInsertComputed(failedTemplateModules, environment, () => new Map()).set(id, templatePath);
  } else {
    failedTemplateModules.get(environment)?.delete(id);
  }
}

/**
 * Returns the template modules whose `load` failed, whatever the environment, forgetting the ones no longer imported (see
 * {@link findImportedModules}).
 *
 * @param isImported - Tells whether a module is still imported.
 * @returns The paths of their templates, by the ids of the modules.
 */
export function findFailedTemplateModules(isImported: IsImported): Map<string, string> {
  return findImportedModules(failedTemplateModules, isImported);
}

/**
 * Clears the entire registry. Intended to be called alongside
 * `disposeLanguageService()` so a dev-server restart doesn't leak stale
 * mappings into a fresh session.
 */
export function clearTemplateRegistry(): void {
  templateToComponentsPath.clear();
  componentPathToTemplates.clear();
  failedTemplateModules.clear();
}