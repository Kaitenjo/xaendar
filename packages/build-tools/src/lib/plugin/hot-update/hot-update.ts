import { dirname } from 'node:path';
import type { EnvironmentModuleNode, HookHandler, Plugin } from 'vite';
import { RESOLVED_I18N_MODULE } from '../../costants/i18n-module';
import { RESOLVED_TEMPLATE_MODULE_PREFIX } from '../../costants/template-module-prefix';
import { TS_FILE_RE } from '../../costants/ts-file-regex';
import { findComponentPathsForDependency } from '../../registry/dependency-registry/dependency-registry';
import { findComponentsForImport } from '../../registry/import-registry/import-registry';
import { findComponentPathsForStyleDependency, findFailedStyleModules } from '../../registry/style-registry/style-registry';
import { findComponentPathsForTemplate, findFailedTemplateModules } from '../../registry/template-registry/template-registry';
import { findFailedComponents } from '../../registry/transform-registry/transform-registry';
import type { I18nLocaleState } from '../../types/i18n-locale-state.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import type { IsImported } from '../../utils/failed-modules/failed-modules.utils';
import { reloadLocaleCatalog } from '../../utils/i18n-locale/i18n-locale.utils';
import { reloadCatalogs } from '../../utils/i18n-runtime/i18n-runtime.utils';

/**
 * A stylesheet, which a style module that failed to load may need.
 */
const STYLE_FILE = /\.(?:css|scss|sass|less)$/;

/**
 * Fully invalidates the components depending on the changed file, and the ones whose template or style was just created,
 * along with the templates importing the changed file and their components.
 *
 * A template is compiled from the metadata of the components and the directives it imports (their inputs, outputs,
 * models and selectors decide how each binding is written): its module imports their files, statically, so the dev
 * server only soft-invalidates it when one of them changes, reusing the render function compiled before. It is hard
 * invalidated instead, so that the `load` hook compiles it again, and its components, so that it is type-checked again.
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
 * A catalog of the application, the one of its locale or one of all of them, reloads the page, once everything compiled from
 * the catalogs is invalidated (see {@link updateCatalogs}).
 *
 * @param state - The shared plugin state, holding the dev server.
 * @returns The `hotUpdate` hook handler.
 */
export function createHotUpdateHook(state: XaendarPluginState): NonNullable<HookHandler<Plugin['hotUpdate']>> {
  const isImported: IsImported = (environment, id) => !!state.server!.environments[environment].moduleGraph.getModuleById(id)?.importers.size;
  return function hotUpdate({ type, file, modules, timestamp }) {
    const catalogs = state.i18nRuntime ?? state.i18nLocale;
    if (catalogs?.files.has(file)) {
      // Once, for every environment: the first one the dev server calls the hook for
      if (this.environment.name === 'client') {
        if (type === 'delete') {
          // The watcher forgets a file deleted, which a change of branch may write again. Its folder is followed: given the
          // files of one folder, the watcher would see the first of them alone written again
          state.server!.watcher.add(dirname(file));
        }

        updateCatalogs(state, catalogs, timestamp);
      }

      return [];
    }

    const strategy = state.strategies[this.environment.config.consumer];
    if (modules.length) {
      strategy.hotUpdate?.(file, this.environment, state.server!);
    }

    const componentPaths = new Set(findComponentPathsForDependency(file));
    // The components whose template imports the file, type-checked against its declarations
    const importers = findComponentsForImport(file);
    if (importers?.size) {
      for (const componentPath of importers) {
        componentPaths.add(componentPath);
      }
    }

    const moduleGraph = this.environment.moduleGraph;
    const updatedModules = new Set<EnvironmentModuleNode>(modules);
    let templatesInvalidated = false;
    // The templates importing the file, compiled from the metadata it declares
    const fileModules = moduleGraph.getModulesByFile(file);
    if (fileModules?.size) {
      for (const fileModule of fileModules) {
        for (const importer of fileModule.importers) {
          if (importer.id?.startsWith(RESOLVED_TEMPLATE_MODULE_PREFIX)) {
            moduleGraph.invalidateModule(importer, new Set(), timestamp, true);
            updatedModules.add(importer);
            templatesInvalidated = true;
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
    const failedStyleModules = STYLE_FILE.test(file) ? findFailedStyleModules(isImported) : undefined;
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

    if (!componentPaths.size && !templatesInvalidated) {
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
        strategy.hotUpdate?.(componentPath, this.environment, state.server!);
      }
    }

    return [...updatedModules];
  };
}

/**
 * Reads the catalogs again and reloads the page, once the modules made from them are invalidated in every environment: the
 * ones of the locales, the templates, whose code follows what each language does of the elements of a message, and the
 * modules whose messages are checked against them. A catalog that cannot be read is reported in the terminal and over the
 * page, which keeps the ones read before.
 *
 * N.B. Only those modules, never the whole graph: the server would evaluate the application again, defining its elements
 * twice.
 *
 * @param state - The shared plugin state, holding the dev server.
 * @param catalogs - What the dev server follows of the catalogs.
 * @param timestamp - The time of the update.
 */
function updateCatalogs(state: XaendarPluginState, { messageModules }: I18nLocaleState, timestamp: number): void {
  const { environments } = state.server!;
  try {
    if (state.i18nRuntime) {
      reloadCatalogs(state, state.i18nRuntime);
    } else {
      reloadLocaleCatalog(state);
    }
  } catch (error) {
    const { message } = error as Error;
    state.logError('', message);
    environments.client.hot.send({ type: 'error', err: { message, stack: '' } });
    return;
  }

  for (const { moduleGraph } of Object.values(environments)) {
    for (const [id, module] of moduleGraph.idToModuleMap) {
      if (id.startsWith(RESOLVED_I18N_MODULE) || id.startsWith(RESOLVED_TEMPLATE_MODULE_PREFIX) || messageModules.has(id)) {
        moduleGraph.invalidateModule(module, new Set(), timestamp, true);
      }
    }
  }

  environments.client.hot.send({ type: 'full-reload' });
}
