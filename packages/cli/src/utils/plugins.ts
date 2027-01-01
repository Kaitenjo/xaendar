import { type ComponentDescription, createComponentDescriber, xaendarPlugin, type XaendarPluginOptions } from '@xaendar/build-tools';
import { resolve } from 'node:path';
import type { PluginOption } from 'vite';
import type { XaendarConfig } from '../types/xaendar-config.type';
import { createBabelPlugin } from './babel-plugin/babel-plugin.utils';
import { createCachePlugin } from './cache-plugin/cache-plugin.utils';
import { createTokenPlugins } from './design-tokens/design-tokens.utils';
import { readLocaleOptions } from './i18n-build/i18n-build.utils';
import { createLibraryFoldersPlugin } from './library-folders-plugin/library-folders-plugin.utils';
import { resolveLibraryFolder } from './library/library.utils';
import { createPwaPlugins } from './pwa/pwa.utils';
import { createTsconfigPathsPlugin } from './tsconfig-paths-plugin/tsconfig-paths-plugin.utils';
import { assertNoLibraryStyles, readXaendarConfig, resolveSsrPaths } from './xaendar-config/xaendar-config.utils';

/**
 * Creates the bundler plugins used by the CLI: Babel (to transpile decorators) followed by the Xaendar compiler
 * plugin, configured from the `xaendar.json` of the project in the working directory, the ones of the
 * design tokens (see `createTokenPlugins`) and of the service worker (see `createPwaPlugins`), the plugin following the `paths` of
 * `tsconfig.json` (see `createTsconfigPathsPlugin`), the one putting the cache of Vite into the `node_modules` of the project (see
 * `createCachePlugin`) and, in a workspace, the one keeping the packages of its libraries (see `createLibraryFoldersPlugin`).
 *
 * @param staticReport - Whether the build tells what keeps each interactive component in the bundle of the browser.
 * @param i18n - The locale to compile in, with its catalog (the `i18n` option of the plugin), for a project with `i18n` in its
 *   `xaendar.json`: one build, or the dev server of `xd start --locale`, is one language. In the mode `runtime`, every one.
 * @param devtools - Whether the command adds the devtools to its pages, unless `xaendar.json` says `"devtools": false`.
 * @param moduleChecks - What the compiler extensions said of the modules, which the build of the browser shares with the one of the
 *   server (the `moduleChecks` option of the plugin).
 * @returns The plugins, in the order they must run.
 */
export function createPlugins(staticReport?: boolean, i18n?: XaendarPluginOptions['i18n'], devtools?: boolean, moduleChecks?: XaendarPluginOptions['moduleChecks']): PluginOption[] {
  const config = readXaendarConfig();
  const libraries = Object.values(config?.libs ?? {}).map(({ root, outDir }) => resolveLibraryFolder(process.cwd(), root, outDir));
  return [
    createBabelPlugin(),
    xaendarPlugin({ ...readPluginOptions(devtools), staticReport, moduleChecks, ...(i18n && { i18n }) }),
    ...createTokenPlugins(config),
    ...createPwaPlugins(config, libraries),
    createTsconfigPathsPlugin(),
    createCachePlugin(),
    ...(libraries.length ? [createLibraryFoldersPlugin(libraries)] : [])
  ];
}

/**
 * Creates the plugins another tool built on Vite needs to show the components of the project in the working directory
 * (`@xaendar/storybook`): its decorators, its compiler and its design tokens, as `xaendar.json` configures them, in its
 * source language (in the mode `runtime` in every language, all at the same address), and the `paths` of its
 * `tsconfig.json`. What belongs to the pages of the application is left out: the rendering on the server, the service
 * worker, the devtools and the cache of Vite, which the tool keeps where it wants.
 *
 * @returns The plugins, in the order they must run.
 */
export function createProjectPlugins(): PluginOption[] {
  const i18n = readLocaleOptions();
  return [
    createBabelPlugin(),
    // the pages of the tool are served at one address, whatever their language, and Storybook builds them with a relative `base`
    xaendarPlugin({ ...readPluginOptions(), ssr: undefined, i18n: i18n?.mode === 'runtime' ? { ...i18n, url: 'none' } : i18n }),
    ...createTokenPlugins(readXaendarConfig()),
    createTsconfigPathsPlugin()
  ];
}

/**
 * Creates what describes the components of the project in the working directory and of the libraries of its workspace, for
 * the same tools (see `createComponentDescriber`).
 *
 * @returns What describes them, by selector: calling it again reads only the files changed since.
 */
export function createProjectDescriber(): () => Promise<Record<string, ComponentDescription>> {
  const { libraries, compilerExtensions } = readPluginOptions();
  return createComponentDescriber({ libraries, compilerExtensions });
}

/**
 * Reads the options of the Xaendar plugin from the `xaendar.json` of the project in the working directory: the
 * patterns of the custom elements of other libraries (`"customElements": ["sl-*"]`), the compiler extensions the project
 * lists (`compilerExtensions`, which the plugin loads, with the ones of the packages of Xaendar), whether the templates warn about
 * the events their elements do not declare (`"strictEvents": false` turns the warning off), what the compiler checks in
 * the bindings that could run code (`security`), the stylesheets of the project (`styles`, resolved against it), the entry of the rendering on
 * the server, resolved against the project, when the project renders its pages there, with whether the build searches
 * the static components (`staticComponents`, `false` unless the file sets it to `true`) and the public origin of the site (`origin`), and the libraries of the
 * workspace (`libs`), which the project imports from their sources.
 *
 * @param devtools - Whether the command adds the devtools to its pages.
 * @returns The options, without patterns, rendering on the server nor libraries when the file or the fields are missing.
 */
function readPluginOptions(devtools?: boolean): XaendarPluginOptions {
  const config = readXaendarConfig();
  const ssr = config?.ssr && { entry: resolveSsrPaths(config.ssr).entry, staticComponents: config.ssr.staticComponents === true, origin: config.ssr.origin };
  return {
    customElements: config?.customElements,
    compilerExtensions: config?.compilerExtensions,
    strictEvents: config?.strictEvents,
    security: config?.security,
    devtools: devtools && config?.devtools !== false,
    styles: config?.styles?.map(style => resolve(process.cwd(), style)),
    ssr,
    libraries: config?.libs && readLibraries(config.libs)
  };
}

/**
 * Reads the libraries of the workspace for the Xaendar plugin: the name of the package of each one, its folder
 * resolved against the workspace, its entry, its secondary entries, and its options.
 *
 * @param libs - The `libs` of `xaendar.json`.
 * @returns The libraries.
 */
function readLibraries(libs: NonNullable<XaendarConfig['libs']>): XaendarPluginOptions['libraries'] {
  const names = Object.keys(libs);
  return names.map(name => {
    assertNoLibraryStyles(name, libs[name]);
    const { root, entry, entries, ssr, customElements, strictEvents } = libs[name];
    return { name, root: resolve(process.cwd(), root), entry, entries, ssr: ssr === true, customElements, strictEvents };
  });
}
