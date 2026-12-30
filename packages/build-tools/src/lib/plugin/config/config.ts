import { findPackageLibraries, loadCompilerExtensions, type LoadedCompilerExtensions } from '@xaendar/compiler';
import type { HookHandler, Plugin, UserConfig } from 'vite';
import { DEVTOOLS_PACKAGE } from '../../costants/devtools-module';
import { I18N_EXTENSION_NAME } from '../../costants/i18n-extension-name';
import { RUNTIME_PACKAGES } from '../../costants/runtime-packages';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { XaendarPluginOptions } from '../../types/xaendar-plugin-options.type';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { createDependencyScanPlugin } from '../../utils/dependency-scan/dependency-scan.utils';
import { findRuntimeEntries } from '../../utils/devtools/devtools.utils';
import { findLibraryBuildLibraries, getPackageLibrariesConfig } from '../../utils/package-libraries/package-libraries.utils';
import { assertPackageVersions } from '../../utils/package-versions/package-versions.utils';
import { startI18nRuntime } from '../../utils/i18n-runtime/i18n-runtime.utils';
import { resolveLocaleBuild } from '../../utils/locale-build/locale-build.utils';
import { toRuntimeSecurity } from '../../utils/runtime-security/runtime-security.utils';
import { getLibraryAliases } from '../../utils/workspace-libraries/workspace-libraries.utils';

/**
 * The packages of Xaendar, bundled into the code of the server.
 */
const XAENDAR_PACKAGE = /^@xaendar\//;

/**
 * Vite plugin `config` hook: when the plugin renders on the server, sets the application type of Vite to `custom`, so
 * that the dev server serves no `index.html` of its own and the page is rendered by the middleware of the plugin, and
 * bundles the packages of Xaendar and the compiled libraries into the code of the server (`ssr.noExternal`): Node would
 * import them as published, where Vite replaces none of the flags below, and the server would render with the
 * `security` of the defaults, in development mode. It
 * always defines `__XAENDAR_HYDRATION__`, the flag of the hydration of `@xaendar/core` (`HYDRATION`), as whether it renders
 * on the server: without, the bundle leaves out the code adopting the nodes of the server and replaying the events. It
 * defines `__XAENDAR_DEV__` (`DEV_MODE` of core) too, `false` in a build, whatever its mode (`staging`), as in a dev server
 * in the mode `production`, so that a build leaves out the checks of development and what the devtools read, `__XAENDAR_ORIGIN__` (the public origin of the site, read by `@xaendar/router`
 * for the head of a page) when the rendering on the server declares one, `__XAENDAR_I18N__` (the locale, direction and base
 * of the build, read by `@xaendar/i18n` and `@xaendar/ssr`) with the `i18n` option of a build in one locale, and `__XAENDAR_SECURITY__` (`SECURITY` of internals), the `security` of the project with
 * the trusted origins of its libraries (see `toRuntimeSecurity`), which the runtime applies to the `@HostAttribute`. When
 * the project belongs to a workspace, its libraries are imported from their sources: their names lead to their
 * entries (see `getLibraryAliases`). The page holds one copy of each package of Xaendar keeping state (`resolve.dedupe`,
 * see `RUNTIME_PACKAGES`), whatever imports it: a library linked from its own folder (`npm link`, `file:`) finds other ones
 * beside itself. The compiled libraries the project depends on, found from the directory Vite is launched from, are
 * optimized when the dev server starts (see `getPackageLibrariesConfig`), with the packages the templates import (see
 * `createDependencyScanPlugin`). The ones of a library `buildLibrary` builds are
 * found from its own `package.json` and
 * the builds of the libraries of the workspace it depends on (see `findLibraryBuildLibraries`). It loads the compiler
 * extensions of the project, the ones it lists (`compilerExtensions` of `xaendar.json`) and the ones of the packages it
 * depends on (the ones of the library built, found from its folder), into `state.extensions`, which every compilation
 * reads: a package that cannot be loaded fails the build, naming it, and so does the options of an extension (`i18n`)
 * given for one that is not loaded. With the `i18n` option of a build holding every locale it reads and compiles the
 * catalogs, for the application and for the compiler extension (see `startI18nRuntime`).
 *
 * @param state - The shared plugin state, with the rendering on the server, the security, the libraries of the workspace
 *   and the library built, whose `packageLibraries` are set.
 * @param i18n - The `i18n` option of the plugin.
 * @returns The `config` hook handler.
 * @throws If a trusted origin of the security is not an origin, or the locale of the `i18n` option is no language tag; a
 *   {@link XaendarPluginError}, which a command shows alone, when the project has packages of Xaendar of another version
 *   than the compiler (see `assertPackageVersions`), a compiled library cannot be read or was built in another format, a
 *   compiler extension cannot be loaded (see `loadCompilerExtensions`), the options of one that is not loaded are given, or
 *   a catalog cannot be read or compiled.
 */
export function createConfigHook(state: Pick<XaendarPluginState, 'host' | 'compilerOptions' | 'ssr' | 'security' | 'libraries' | 'library' | 'packageLibraries' | 'compilerExtensionNames' | 'extensions' | 'extensionOptions' | 'i18n' | 'i18nRuntime' | 'localeHtml' | 'devtools'>, i18n?: XaendarPluginOptions['i18n']): NonNullable<HookHandler<Plugin['config']>> {
  return async function config(userConfig, { mode, command }) {
    // A preview serves a build, which holds none
    state.devtools &&= command === 'serve' && mode !== 'production';
    const dir = state.library?.root ?? process.cwd();
    // First: what reads the packages below fails otherwise for a mix of versions, without naming it
    assertPackageVersions(dir);
    try {
      state.packageLibraries = state.library ? findLibraryBuildLibraries(state.library) : findPackageLibraries(dir);
      // The extensions listed in `xaendar.json` are resolved from where it is, the directory the commands run from
      state.extensions = await loadCompilerExtensions(dir, { compilerExtensions: state.compilerExtensionNames, configDir: process.cwd() });
    } catch (error) {
      throw new XaendarPluginError((error as Error).message, { cause: error });
    }

    assertExtensionOptions(state.extensionOptions, state.extensions);
    if (i18n?.mode === 'runtime') {
      await startI18nRuntime(state, i18n, dir);
    }

    const config: UserConfig = { resolve: { dedupe: RUNTIME_PACKAGES }, define: { __XAENDAR_DEV__: command === 'build' || mode === 'production' ? 'false' : 'true', __XAENDAR_HYDRATION__: state.ssr ? 'true' : 'false', __XAENDAR_SECURITY__: toRuntimeSecurity(state.security) } };
    if (state.i18n) {
      // The build is one locale: its code, on the server too, reads it from the flag; the page gets its lang, dir and base
      const { html, flag } = resolveLocaleBuild(state.i18n.locale, userConfig.base);
      state.localeHtml = html;
      config.define!.__XAENDAR_I18N__ = JSON.stringify(flag);
    }

    if (state.ssr?.origin) {
      config.define!.__XAENDAR_ORIGIN__ = JSON.stringify(state.ssr.origin);
    }

    if (state.ssr) {
      config.appType = 'custom';
      config.ssr = { noExternal: [XAENDAR_PACKAGE] };
    }

    if (state.libraries?.length) {
      config.resolve!.alias = getLibraryAliases(state.libraries);
    }

    if (state.packageLibraries) {
      config.optimizeDeps = getPackageLibrariesConfig(state.packageLibraries);
      if (config.ssr) {
        // A library imports the packages of Xaendar: bundled with them, or it would import a second copy of core
        for (let i = 0; i < state.packageLibraries.length; i++) {
          (config.ssr.noExternal as Array<string | RegExp>).push(state.packageLibraries[i].manifest.name);
        }
      }
    }

    if (state.devtools) {
      const { include = [], exclude = [] } = config.optimizeDeps ?? {};
      // The package of the devtools, a single module, is left as it is: the panel is looked for beside it
      config.optimizeDeps = { include: include.concat(findRuntimeEntries(dir, exclude)), exclude: exclude.concat(DEVTOOLS_PACKAGE) };
    }

    if (command === 'serve') {
      (config.optimizeDeps ??= {}).rolldownOptions = { plugins: [createDependencyScanPlugin(state)] };
    }

    return config;
  };
}


/**
 * Ensures every compiler extension the options give options to is one of the project: a compilation would ignore the
 * options of one that is not loaded, building the templates untranslated without a word.
 *
 * @param options - The options of the extensions, by name.
 * @param loaded - The extensions of the project.
 * @throws A {@link XaendarPluginError} if an extension named is not loaded.
 */
function assertExtensionOptions(options: XaendarPluginState['extensionOptions'], loaded: LoadedCompilerExtensions): void {
  const names = Object.keys(options ?? {});
  for (let i = 0; i < names.length; i++) {
    if (!loaded.extensions.some(({ name }) => name === names[i])) {
      throw new XaendarPluginError(names[i] === I18N_EXTENSION_NAME
        ? `The i18n option of the plugin needs the package ${I18N_EXTENSION_NAME}, whose compiler extension writes the translations: add it to the project with the version of the other packages of Xaendar, \`xd add i18n\``
        : `The options of the compiler extension "${names[i]}" are given and the project loads none of that name: add its package to the dependencies of the project, or list it in compilerExtensions of xaendar.json`);
    }
  }
}
