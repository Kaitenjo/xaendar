import type { DevEnvironment, EnvironmentModuleGraph, EnvironmentModuleNode, HookHandler, HotUpdateOptions, Plugin } from 'vite';
import { STYLE_FILE_RE } from '../../costants/style-file-regex';
import { RESOLVED_TEMPLATE_MODULE_PREFIX } from '../../costants/template-module-prefix';
import { TS_FILE_RE } from '../../costants/ts-file-regex';
import { findComponentPathsForDependency } from '../../registry/dependency-registry/dependency-registry';
import { findComponentsForImport } from '../../registry/import-registry/import-registry';
import { findComponentPathsForStyleDependency, findFailedStyleModules } from '../../registry/style-registry/style-registry';
import { findComponentPathsForTemplate, findFailedTemplateModules } from '../../registry/template-registry/template-registry';
import { findFailedComponents } from '../../registry/transform-registry/transform-registry';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import type { IsImported } from '../../utils/failed-modules/failed-modules.utils';
import { parseStyleModuleId } from '../plugin-utils/plugin.utils';

/**
 * Fully invalidates the components depending on the changed file, and the ones whose template or style was just created,
 * along with the templates importing the changed file and their components.
 *
 * A template is compiled from the metadata of the components and the directives it imports (their inputs, outputs,
 * models and selectors decide how each binding is written): its module imports their files, statically, so the dev
 * server only soft-invalidates it when one of them changes, reusing the render function compiled before. It is hard
 * invalidated instead, so that the `load` hook compiles it again, and its components, so that it is type-checked again.
 *
 * A module being loaded, or loaded and not transformed yet, is related to no file by the dev server (see
 * {@link findUnlinkedModules}): a template or a stylesheet saved meanwhile would leave its module as it was read, on every
 * page, until the next change. Nor is a style module related to the sources a PostCSS plugin scans to write it, as Tailwind
 * does.
 *
 * A component depends on files the dev server does not relate to it (see the dependency registry): the
 * classes it inherits from, whose signal members are encoded in the template module specifier injected
 * by the `transform` hook, and the files its type-check reads. A file it imports statically is only
 * soft-invalidated, reusing its transform result, and a file holding only types is not part of the module
 * graph at all: a hard invalidation forces the `transform` hook to run again. A component transformed before
 * its template or its style existed was left without its render function, so it is compiled again once the file is
 * created; and so is a component whose style module failed to load, which links no file to the module, along with the
 * module, once a stylesheet changes, the one it imports maybe, created or fixed. What failed to compile otherwise, a
 * component or the module of its template, is compiled again once any TypeScript file is created, changed or deleted: the
 * one it imports maybe, or another component with its selector. The components are added to the HMR
 * update as well, since the changed file might not be part of the module graph at all (e.g. a `.d.ts` file).
 *
 * The hook runs for each environment, invalidating the modules of its own graph: the ones of the server are evaluated
 * again by the next page the server renders. A file the environment evaluates or reads, and a component it invalidates,
 * are handed to the `hotUpdate` of its strategy too: the one of the server rendering reloads the page when the browser
 * does not follow the file, such as a component the browser loads only to hydrate it, or never.
 *
 * A catalog of the application, the one of its locale or one of all of them, updates nothing here: `followCatalogs` reloads
 * the page.
 *
 * @param state - The shared plugin state, holding the dev server.
 * @returns The `hotUpdate` hook handler.
 */
export function createHotUpdateHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['hotUpdate']>> {
  return function hotUpdate(options) {
    return invalidateDependents(state, this.environment, options);
  };
}

/**
 * Invalidates what an environment compiled from a file changed, as {@link createHotUpdateHook} says: for the hook, and for
 * the specs of Vitest, whose server has no hot updates (see the `watchChange` hook).
 *
 * @param state - The shared plugin state, holding the dev server.
 * @param environment - The environment.
 * @param options - What changed, with the modules of the file in the environment.
 * @returns The modules to update, `undefined` for the ones of the file.
 */
export function invalidateDependents(state: XaendarPluginState, environment: DevEnvironment, { type, file, modules, timestamp }: Pick<HotUpdateOptions, 'type' | 'file' | 'modules' | 'timestamp'>): EnvironmentModuleNode[] | undefined {
  const isImported: IsImported = (name, id) => !!state.server!.environments[name].moduleGraph.getModuleById(id)?.importers.size;
  // Followed on its own (see `followCatalogs`)
  if ((state.i18nRuntime ?? state.i18nLocale)?.files.has(file)) {
    return [];
  }

  const strategy = state.strategies[environment.config.consumer];
  const { moduleGraph } = environment;
  const unlinked = findUnlinkedModules(state, moduleGraph, type, file);
  if (modules.length || unlinked.length) {
    strategy.hotUpdate?.(file, environment, state.server!);
  }

  const componentPaths = new Set(findComponentPathsForDependency(file));
  // The components whose template imports the file, type-checked against its declarations
  const importers = findComponentsForImport(file);
  if (importers?.size) {
    for (const componentPath of importers) {
      componentPaths.add(componentPath);
    }
  }

  const updatedModules = new Set<EnvironmentModuleNode>(modules);
  let modulesInvalidated = false;
  for (const module of unlinked) {
    // Not as an update (`isHmr`), which would still keep the result of the load in progress
    moduleGraph.invalidateModule(module, new Set(), timestamp);
    updatedModules.add(module);
    // Vite tells the page nothing of a module it did not analyse yet: its components do
    for (const importer of module.importers) {
      updatedModules.add(importer);
    }
    modulesInvalidated = true;
  }

  // The templates importing the file, compiled from the metadata it declares
  const fileModules = moduleGraph.getModulesByFile(file);
  if (fileModules?.size) {
    for (const fileModule of fileModules) {
      for (const importer of fileModule.importers) {
        if (importer.id?.startsWith(RESOLVED_TEMPLATE_MODULE_PREFIX)) {
          moduleGraph.invalidateModule(importer, new Set(), timestamp, true);
          updatedModules.add(importer);
          modulesInvalidated = true;
        }
      }
    }
  }

  if (type === 'create') {
    const componentsPathsForTemplate = findComponentPathsForTemplate(file)
    if (componentsPathsForTemplate?.size) {
      for (const componentPath of componentsPathsForTemplate) {
        componentPaths.add(componentPath);
      }
    }
  }

  // A style created once its component compiled
  if (type === 'create') {
    const componentPathsForStyle = findComponentPathsForStyleDependency(file);
    if (componentPathsForStyle?.size) {
      for (const componentPath of componentPathsForStyle) {
        componentPaths.add(componentPath);
      }
    }
  }

  /*
    Any TypeScript file may correct what did not compile: the one an `@import` leads to, through others, with no extension
    or by an alias, or another component with its selector. Nothing relates them: everything that failed is compiled again
  */
  if (TS_FILE_RE.test(file)) {
    for (const componentPath of findFailedComponents()) {
      componentPaths.add(componentPath);
    }

    for (const [id, templatePath] of findFailedTemplateModules(isImported)) {
      // Invalidated too, so that its component imports it under another URL, the browser keeping the failed one
      const templateModule = moduleGraph.getModuleById(id);
      if (templateModule) {
        moduleGraph.invalidateModule(templateModule, new Set(), timestamp, true);
        updatedModules.add(templateModule);
      }

      const templateComponents = findComponentPathsForTemplate(templatePath);
      if (templateComponents?.size) {
        for (const componentPath of templateComponents) {
          componentPaths.add(componentPath);
        }
      }
    }
  }

  // The style modules that failed to load watch no file: any stylesheet may be the one they need, created or fixed
  const failedStyleModules = STYLE_FILE_RE.test(file) ? findFailedStyleModules(isImported) : undefined;
  if (failedStyleModules) {
    for (const [id, stylePath] of failedStyleModules) {
      // Invalidated too, so that its component imports it under another URL, the browser keeping the failed one
      const styleModule = moduleGraph.getModuleById(id);
      if (styleModule) {
        moduleGraph.invalidateModule(styleModule, new Set(), timestamp, true);
        updatedModules.add(styleModule);
      }

      const componentPathsForStyle = findComponentPathsForStyleDependency(stylePath);
      if (componentPathsForStyle?.size) {
        for (const componentPath of componentPathsForStyle) {
          componentPaths.add(componentPath);
        }
      }
    }
  }

  if (!componentPaths.size && !modulesInvalidated) {
    return;
  }

  for (const componentPath of componentPaths) {
    const componentModules = moduleGraph.getModulesByFile(componentPath);
    if (componentModules?.size) {
      // Compiled again: the page loaded for it is not shown the error of before
      if (strategy.typeCheck) {
        state.typeCheckQueue?.clearFailure(componentPath);
      }

      for (const componentModule of componentModules) {
        moduleGraph.invalidateModule(componentModule, new Set(), timestamp, true);
        updatedModules.add(componentModule);
      }

      // A component the environment evaluates, the changed file maybe not: one only the server evaluates reloads the page
      strategy.hotUpdate?.(componentPath, environment, state.server!);
    }
  }

  return [...updatedModules];
}

/**
 * Finds the modules of the templates and of the stylesheets read from a file the dev server does not relate to them: the
 * ones whose transform did not end, the ones loaded while a file created now was missing, and the style modules built from
 * the sources a PostCSS plugin scans (see `watchStyleDependency` of the `load` hook). A file just created was scanned by
 * none, and may be a source of each of them.
 *
 * @param state - The shared plugin state, with the files each module is read from.
 * @param moduleGraph - The modules of the environment.
 * @param type - What happened to the file.
 * @param file - The path of the file.
 * @returns The modules.
 */
function findUnlinkedModules({ modulesByFile }: XaendarPluginState, moduleGraph: EnvironmentModuleGraph, type: HotUpdateOptions['type'], file: string): EnvironmentModuleNode[] {
  const isSource = !STYLE_FILE_RE.test(file);
  const readers = modulesByFile?.get(file);
  const ids = new Set(readers);
  if (modulesByFile && isSource && type === 'create') {
    for (const [path, scanners] of modulesByFile) {
      if (!STYLE_FILE_RE.test(path)) {
        for (const id of scanners) {
          ids.add(id);
        }
      }
    }
  }

  return [...ids].flatMap(id => {
    const module = moduleGraph.getModuleById(id);
    return module && (!module.transformResult || (type === 'create' && readers?.has(id)) || (isSource && parseStyleModuleId(id))) ? [module] : [];
  });
}
