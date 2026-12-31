import { invalidateDeclarationFiles } from '@xaendar/compiler';
import { invalidateRealFiles, removeRealFile } from '@xaendar/language-core';
import type { HookHandler, Plugin } from 'vite';
import { COMPONENT_HTML_FILE_RE, COMPONENT_TS_FILE_RE } from '../../costants/component-filename-regex';
import { clearDependenciesForComponent, findComponentPathsForDependency } from '../../registry/dependency-registry/dependency-registry';
import { clearComponentToImports, clearImportToComponents, findComponentsForImport } from '../../registry/import-registry/import-registry';
import { clearMetadataForFile } from '../../registry/metadata-registry/metadata-registry';
import { removeShims } from '../../registry/shim-registry/shim-registry';
import { clearStyleDependenciesForComponent, findComponentPathsForStyleDependency } from '../../registry/style-registry/style-registry';
import { findComponentPathsForTemplate, removeComponentPath } from '../../registry/template-registry/template-registry';
import { clearFailedComponent } from '../../registry/transform-registry/transform-registry';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { invalidateResolvedPaths } from '../../utils/path-resolvers/path-resolvers.utils';
import { invalidateDependents } from '../hot-update/hot-update';

/**
 * Vite plugin `watchChange` hook: tells the type-check, the metadata and the resolvers of Vite that a file was
 * created, changed or deleted, so that they read the disk again (see `cacheRealFiles` and `cacheDeclarationFiles` in the
 * `buildStart` hook, and `refreshResolvers`), forgets the
 * metadata of the components and directives the file declares, so that the templates importing them, compiled again
 * before the file is (they are loaded first), read its new inputs, outputs and selectors instead of the cached ones, the
 * metadata of the files depending on it (see the dependency registry) too, whose classes inherit from its classes, checks
 * again what has type errors (see `TypeCheckQueue`), forgetting the ones of the file and of the components of a template,
 * compiled again, and dispatches deleted files to the handler tearing down the
 * registries for their kind (component TS file, template HTML file, or stylesheet).
 *
 * The configuration of TypeScript is read again after any change, as the real files are: Vite reports no change of a
 * folder outside of its root that the `include` of the `tsconfig.json` names (a `types` one next to the sources).
 *
 * For the specs, it compiles again what depends on the file too, as the `hotUpdate` hook does, which the server of Vitest,
 * watching them without hot updates, never calls: a template would keep the inputs its components had.
 *
 * @param state - The shared plugin state, forwarded to the component TS file handler.
 * @param forgetTsConfig - Forgets the options and the files of the `tsconfig.json`, read again at their next use.
 * @returns The `watchChange` hook handler.
 */
export function createWatchChangeHook(state: XaendarPluginState, forgetTsConfig: () => void): NonNullable<HookHandler<Plugin['watchChange']>> {
  return function watchChange(path, change) {
    forgetTsConfig();
    invalidateRealFiles();
    invalidateDeclarationFiles();
    invalidateResolvedPaths();
    clearMetadataForFile(path);
    // The classes of the files depending on it, inheriting from its classes, are read again too
    const dependents = findComponentPathsForDependency(path);
    if (dependents) {
      for (const dependent of dependents) {
        clearMetadataForFile(dependent);
      }
    }

    const { typeCheckQueue } = state;
    if (typeCheckQueue) {
      typeCheckQueue.recheck();
      typeCheckQueue.forget(path);
      const componentPaths = findComponentPathsForTemplate(path);
      if (componentPaths) {
        for (const componentPath of componentPaths) {
          typeCheckQueue.forget(componentPath);
        }
      }
    }

    switch (change.event) {
      case 'delete':
        if (COMPONENT_TS_FILE_RE.test(path)) {
          handleTsDelete(path, state);
        } else if (COMPONENT_HTML_FILE_RE.test(path)) {
          handleHtmlDelete(path);
        } else {
          handleStyleDelete(path);
        }
        break;
    }

    if (state.specs) {
      // Called once for every environment
      for (const environment of Object.values(state.server!.environments)) {
        const modules = [...environment.moduleGraph.getModulesByFile(path) ?? []];
        invalidateDependents(state, environment, { type: change.event, file: path, modules, timestamp: Date.now() });
      }
    }
  };
}

/**
 * Handles the deletion of a component `.xd.component.ts` file: removes its virtual typecheck
 * shim and every registry entry owned by it, and warns for every remaining component still
 * importing it (their shim is removed too, so the stale import is reported as a diagnostic).
 *
 * @param componentPath - Absolute path of the deleted component file.
 * @param state - The shared plugin state, used to log the warning about dangling imports.
 */
export function handleTsDelete(componentPath: string, state: XaendarPluginState) {
  removeShims(componentPath);
  removeRealFile(componentPath);
  removeComponentPath(componentPath);
  clearStyleDependenciesForComponent(componentPath);
  clearDependenciesForComponent(componentPath);
  clearMetadataForFile(componentPath);
  clearFailedComponent(componentPath);

  const components = findComponentsForImport(componentPath);
  if (components?.size) {
    for (const componentId of components) {
      removeShims(componentId);
      state.logError('', `Component "${componentPath}" was deleted but is still imported by "${componentId}". Update its @import statement.`);
    }
  }

  clearImportToComponents(componentPath);
  clearComponentToImports(componentPath);
}

/**
 * Handles the deletion of a component template `.xd.component.html` file: removes the virtual
 * typecheck shim of every component using it.
 *
 * @param id - Absolute path of the deleted template file.
 */
export function handleHtmlDelete(id: string) {
  const componentIds = findComponentPathsForTemplate(id);
  if (componentIds) {
    for (const componentId of componentIds) {
      removeShims(componentId);
    }
  }
}

/**
 * Handles the deletion of a stylesheet file: removes the virtual typecheck shim of every
 * component depending on it.
 *
 * @param stylePath - Absolute path of the deleted style file.
 */
export function handleStyleDelete(stylePath: string) {
  const componentPaths = findComponentPathsForStyleDependency(stylePath);
  if (componentPaths) {
    for (const componentPath of componentPaths) {
      removeShims(componentPath);
    }
  }
}