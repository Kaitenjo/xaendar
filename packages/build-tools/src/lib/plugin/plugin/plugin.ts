import { escapeControls } from '@xaendar/internals';
import { loadTsConfig, type TsConfig } from '@xaendar/language-core';
import { resolve } from 'node:path';
import { styleText } from 'node:util';
import type { Logger, Plugin } from 'vite';
import { I18N_EXTENSION_NAME } from '../../costants/i18n-extension-name';
import { MODULE_FILE_RE, NODE_MODULES_RE } from '../../costants/module-file-regex';
import { CLIENT_STRATEGY, SERVER_STRATEGY } from '../../costants/plugin-strategies';
import { REMOVED_SIGNALS_MODULE_RE } from '../../costants/signals-module';
import { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginOptions } from '../../types/xaendar-plugin-options.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { createLocaleState } from '../../utils/i18n-locale/i18n-locale.utils';
import { resolveWorkspaceLibraries, withLibraryDependencies } from '../../utils/workspace-libraries/workspace-libraries.utils';
import { createBuildEndHook } from '../build-end/build-end';
import { createBuildStartHook } from '../build-start/build-start';
import { createConfigEnvironmentHook } from '../config-environment/config-environment';
import { createConfigResolvedHook } from '../config-resolved/config-resolved';
import { createConfigHook } from '../config/config';
import { createConfigureServerHook } from '../configure-server/configure-server';
import { createConfigureVitestHook } from '../configure-vitest/configure-vitest';
import { createGenerateBundleHook } from '../generate-bundle/generate-bundle';
import { createHotUpdateHook } from '../hot-update/hot-update';
import { createLoadHook } from '../load/load';
import { createRemovedSignalsHook } from '../removed-signals/removed-signals';
import { createResolveIdHook } from '../resolve-id/resolve-id';
import { createSourceTransformHook } from '../source-transform/source-transform';
import { createTransformIndexHtmlHook } from '../transform-index-html/transform-index-html';
import { createTransformHook } from '../transform/transform';
import { createUnneededImportsPlugin } from '../unneeded-imports/unneeded-imports';
import { createWatchChangeHook } from '../watch-change/watch-change';

/**
 * Vite plugins that compile Xaendar DSL template files (`.xd.component.html`)
 * and wires the generated render function to the associated component class.
 *
 * ## Template modules
 *
 * Every template is compiled into its own virtual module exporting its render
 * function, imported and registered by the component files referencing it.
 * Templates are compiled only when a component using them is part of the module
 * graph, and components sharing a template share the same module, so the
 * template is compiled and bundled once.
 *
 * ## Style modules
 *
 * Likewise, every style file is compiled into its own virtual module exporting
 * a `CSSStyleSheet`, so components sharing a style file, in the same file or in
 * different ones, share the same module and adopt the same stylesheet instance.
 *
 * ## Compiler extensions
 *
 * The compiler extensions of the project check and transform its modules in a plugin of their own, before any other: they
 * read the source of a module, never what a transpiler wrote of it (see `createSourceTransformHook`).
 *
 * ## Dev mode
 *
 * Files are transformed on demand when the browser requests them. The plugin
 * registers the template as a watch file via `this.addWatchFile` so that
 * modifying the template invalidates the component module and triggers HMR.
 *
 * ## Production build
 *
 * The same `transform` hook runs for every component file during the esbuild
 * bundling phase. The output is handed to esbuild as TypeScript, which strips
 * the types and produces the final JavaScript bundle.
 *
 * ## Type check
 *
 * Vite does not type-check TypeScript. Besides checking each template against its
 * component class, the plugin checks the rest of the program: as `tsc --noEmit`
 * does once a build ends, failing it on errors, and in dev mode file by file as
 * they are served, not serving a file with errors.
 *
 * ## Custom elements of other libraries
 *
 * Every tag with a dash used by a template must be a component imported in it, unless it matches one of the
 * `customElements` patterns: those tags belong to other libraries and are used like native elements.
 *
 * ## Rendering on the server
 *
 * With `ssr`, the modules evaluated on the server register templates compiled into HTML (see `@xaendar/ssr`),
 * and the dev server renders each page it serves with the entry, in place of `<!--xd-ssr-->` in `index.html`.
 *
 * ## Libraries of a workspace
 *
 * With `libraries`, the project imports the libraries of its workspace from their sources, by the names of their
 * packages, and the files of a library are compiled with its own options: whether it renders on the server, and the
 * custom elements of other libraries its templates use.
 *
 * @param options - The options of the plugin.
 * @returns The Vite plugins, for the `plugins` of the configuration: the one of the compiler extensions, `xaendar`, and the one
 * of the files of a build waiting for each other.
 *
 * @example
 * // vite.config.ts
 * import { defineConfig } from 'vite';
 * import { xaendarPlugin } from '@xaendar/build-tools';
 *
 * export default defineConfig({
 *   plugins: [xaendarPlugin({ customElements: ['sl-*'] })],
 * });
 */
export function xaendarPlugin(options: XaendarPluginOptions = {}): Plugin[] {
  const host = new NodeCompilerHost;
  // The project tsconfig is resolved from the directory Vite is launched from, the one of a library from its folder.
  const tsConfigDir = options.library ? resolve(options.library.root) : process.cwd();
  let tsConfig: TsConfig | undefined;
  const readTsConfig = (): TsConfig => {
    if (!tsConfig) {
      const { options: compilerOptions, ...project } = loadTsConfig(tsConfigDir);
      tsConfig = { ...project, options: withLibraryDependencies(compilerOptions, options.library?.dependencies) };
    }

    return tsConfig;
  };
  const libraries = resolveWorkspaceLibraries(options.library ? [options.library] : options.libraries, process.cwd());
  // A build holding every locale is made for none
  const localeBuild = options.i18n?.mode === undefined ? options.i18n : undefined;
  let logger: Logger | undefined;

  const logError = (error: unknown, prefix: string): void => {
    const stack = error instanceof Error ? error.stack : '';
    // In a terminal it is written over the line of the progress of the build, which has no line break
    const start = process.stderr.isTTY ? '\r' : '';
    const message = start + escapeControls(`Xaendar: ${prefix}\n${error} ${stack?.slice(stack.indexOf('\n    at'))}`);
    (logger ?? console).error(`${styleText('red', message, { stream: process.stderr })}\n`);
  };

  const state: XaendarPluginState = {
    host,
    // Read again once forgotten (see the `watchChange` hook), when something asks for them: once for many files created
    get compilerOptions() {
      return readTsConfig().options;
    },
    get projectFileNames() {
      return readTsConfig().fileNames;
    },
    get projectError() {
      return readTsConfig().error;
    },
    customElements: options.customElements ?? [],
    strictEvents: options.strictEvents ?? true,
    security: options.security ?? {},
    // A library shares its styles with its own stylesheets: the project alone has styles of its own
    styles: options.library ? [] : options.styles ?? [],
    minifyStyles: false,
    isBuild: false,
    root: process.cwd(),
    ssr: options.ssr,
    libraries,
    library: options.library && Object.assign({ dependencies: options.library.dependencies }, libraries![0]),
    // The libraries are built with the extensions of the workspace, listed once for all of them
    compilerExtensionNames: options.library?.compilerExtensions ?? options.compilerExtensions ?? [],
    // The ones of a build holding every locale come with its catalogs, once the `config` hook read them
    ...(localeBuild ? createLocaleState(localeBuild) : { extensionOptions: options.i18n && { [I18N_EXTENSION_NAME]: {} } }),
    staticReport: options.staticReport ?? false,
    devtools: options.devtools,
    setLogger: value => logger = value,
    logInfo: message => (logger ?? console).info(message),
    logError,
    moduleChecks: options.moduleChecks,
    strategies: { 
      client: CLIENT_STRATEGY, 
      server: options.ssr || options.library?.ssr ? SERVER_STRATEGY : CLIENT_STRATEGY
    }
  };

  // `configureVitest` is a hook of Vitest alone, which the type of Vite does not have
  const plugin: Plugin & { configureVitest: ReturnType<typeof createConfigureVitestHook> } = {
    name: 'xaendar',
    config: createConfigHook(state, options.i18n),
    configEnvironment: createConfigEnvironmentHook(state),
    configResolved: createConfigResolvedHook(state),
    buildStart: createBuildStartHook(state),
    resolveId: createResolveIdHook(state),
    load: createLoadHook(state),
    transform: createTransformHook(state),
    transformIndexHtml: createTransformIndexHtmlHook(state),
    generateBundle: options.ssr || options.i18n && !localeBuild ? { order: 'post', handler: createGenerateBundleHook(state) } : undefined,
    buildEnd: createBuildEndHook(state),
    watchChange: createWatchChangeHook(state, () => tsConfig = undefined),
    hotUpdate: createHotUpdateHook(state),
    configureServer: createConfigureServerHook(state),
    configureVitest: createConfigureVitestHook(state)
  };

  return [
    {
      name: 'xaendar:source',
      resolveId: { order: 'pre', filter: { id: REMOVED_SIGNALS_MODULE_RE }, handler: createRemovedSignalsHook() },
      // The order of the hook, not of the plugin: Babel, listed before, is a plugin enforced before the others too
      transform: { order: 'pre', filter: { id: { include: MODULE_FILE_RE, exclude: NODE_MODULES_RE } }, handler: createSourceTransformHook(state) }
    },
    plugin,
    createUnneededImportsPlugin()
  ];
}