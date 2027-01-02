import type { LoadedCompilerExtensions, PackageLibrary, SecurityOptions } from '@xaendar/compiler';
import type { CompilerOptions } from 'typescript';
import type { Environment, Logger, ViteDevServer } from 'vite';
import type { NodeCompilerHost } from '../models/node-compiler-host/node-compiler-host.model';
import type { TypeCheckQueue } from '../models/type-check-queue/type-check-queue.model';
import type { LocaleHtmlOptions } from '../utils/locale-html/locale-html.utils';
import type { I18nBuildOptions } from './i18n-build-options.type';
import type { I18nLocaleState } from './i18n-locale-state.type';
import type { I18nRuntimeState } from './i18n-runtime-state.type';
import type { LibraryBuild } from './library-build.type';
import type { ModuleCheck } from './module-check.type';
import type { XaendarPluginStrategy } from './plugin-strategy.type';
import type { StaticComponents } from './static-components.type';
import type { TemplateTypeCheck } from './template-type-check.type';
import type { WorkspaceLibrary } from './workspace-library.type';
import type { XaendarPluginOptions } from './xaendar-plugin-options.type';

/**
 * Mutable runtime state shared across the Xaendar Vite plugin hooks.
 */
export type XaendarPluginState = {
  /**
   * File-system access used to resolve, read, and watch component inputs.
   */
  host: NodeCompilerHost;
  /**
   * Compiler options loaded from the project tsconfig.
   */
  compilerOptions: CompilerOptions;
  /**
   * Project files matched by the project tsconfig, added to the type-check
   * Program so ambient declarations (e.g. `globals.d.ts`) are visible.
   */
  readonly projectFileNames: readonly string[];
  /**
   * Why the `tsconfig.json` of the project could not be read, `undefined` when it was.
   */
  readonly projectError?: string;
  /**
   * Patterns of the tag names of the custom elements of other libraries, used by templates like native elements.
   */
  customElements: readonly string[];
  /**
   * Whether the templates warn about the events their elements do not declare, unless their library decides it.
   */
  strictEvents: boolean;
  /**
   * What the compiler checks in the bindings that could run code, unless their library decides it option by option.
   */
  security: SecurityOptions;
  /**
   * The stylesheets of the project, as the options give them: every component of the project, none of a library,
   * adopts them before its own.
   */
  styles: readonly string[];
  /**
   * The root of Vite, set once the Vite config is resolved.
   */
  root: string;
  /**
   * The `base` of Vite, set once the Vite config is resolved.
   */
  base?: string;
  /**
   * Whether the compiled styles must be minified, set once the Vite config is resolved.
   */
  minifyStyles: boolean;
  /**
   * Whether the pages of the build preload their modules, and ask again for the ones whose preload failed: with
   * `build.modulePreload`, in the build of an application. Set once the Vite config is resolved.
   */
  modulePreload?: boolean;
  /**
   * The modules each entry of the build of the browser always loads on demand as it starts (see `findStartModules`), which
   * its page preloads: set by the `buildEnd` hook, never with the rendering on the server, whose pages preload their own.
   */
  startModules?: ReadonlyMap<string, readonly string[]>;
  /**
   * Whether the plugin runs in a build, which must fail when a component cannot be compiled.
   * Set once the Vite config is resolved.
   */
  isBuild: boolean;
  /**
   * The templates and the stylesheets of the components the dev server transformed, the only files the `load` hook reads
   * there: anyone reaching the server writes the id of a module, whose path would otherwise be any file of the machine.
   * A path is never taken out, so that a page loading while its component is transformed again finds it.
   */
  moduleFiles?: Set<string>;
  /**
   * The modules of the templates and of the stylesheets the dev server loaded, by the files they were read from: Vite relates
   * a module to its files only once it is transformed, so a file saved while its module loads would be missed by the
   * `hotUpdate` hook, and so would the creation of a file missing then, as the one of a base class; and never to the sources
   * a PostCSS plugin scans to write a stylesheet.
   */
  modulesByFile?: Map<string, Set<string>>;
  /**
   * Whether the plugin serves the specs of Vitest (see the `transform` hook), set once the Vite config is resolved:
   * - the browser (happy-dom, browser mode) registers on each class of a component rendering on the server its render of
   *   the server too, so that a spec renders it into HTML and hydrates that HTML;
   * - no type is checked, as Vitest checks none: a run ends before the checks or after them, and asks for none of a module
   *   it kept on the disk, so the same errors would be told in one run and not in the next.
   */
  specs?: boolean;
  /**
   * The type-checks the dev server runs in the background, created by the first file it serves.
   */
  typeCheckQueue?: TypeCheckQueue;
  /**
   * The type-checks of the templates a build left to its end, `undefined` when there is none (see the `buildEnd` hook).
   */
  pendingTypeChecks?: TemplateTypeCheck[];
  /**
   * The files of the components a build could not compile, or their templates when only writing their code found the error,
   * whose errors are logged: the `buildEnd` hook fails the build on them, once the errors of the others are known too.
   * `undefined` when there is none.
   */
  failedComponents?: Set<string>;
  /**
   * The templates a build could not compile: the `load` hook compiles none of them again, which would stop the build before
   * its end. `undefined` when there is none.
   */
  failedTemplates?: Set<string>;
  /**
   * The rendering on the server, when the plugin is configured with it.
   */
  ssr?: XaendarPluginOptions['ssr'];
  /**
   * The libraries of the workspace, `undefined` when the project belongs to none.
   */
  libraries?: readonly WorkspaceLibrary[];
  /**
   * The library `buildLibrary` builds, with the builds of the libraries of the workspace it depends on, `undefined` for
   * a project.
   */
  library?: LibraryBuild;
  /**
   * The compiled libraries the project, or the library built, depends on, found when Vite is configured, `undefined`
   * when it depends on none.
   */
  packageLibraries?: readonly PackageLibrary[];
  /**
   * The compiler extensions the project lists in its `xaendar.json`, as the options give them.
   */
  compilerExtensionNames?: readonly string[];
  /**
   * The compiler extensions of the project, loaded when Vite is configured (the ones it lists, then the ones of the
   * packages of Xaendar it depends on), `undefined` before. Every call of the compiler gets their registry (`extensions.registry`,
   * the empty one when the project has none).
   */
  extensions?: LoadedCompilerExtensions;
  /**
   * What the compiler extensions said of the modules they check (`CompilerExtension.checkModule`), by path, `undefined` while
   * none was checked: a version of a module is checked once, for all the environments and for the builds sharing the map (see
   * `XaendarPluginOptions`).
   */
  moduleChecks?: Map<string, ModuleCheck>;
  /**
   * The options of the compiler extensions for every compilation, by the name of the extension (`CompileOptions.extensionOptions`),
   * `undefined` when none is given: the `i18n` option of the plugin is the one of `@xaendar/i18n`.
   */
  extensionOptions?: Readonly<Record<string, unknown>>;
  /**
   * The `i18n` option of the plugin for a build in one locale, `undefined` for a build in no locale or holding every one
   * (`mode: 'runtime'`, see `i18nRuntime`).
   */
  i18n?: I18nBuildOptions;
  /**
   * What the dev server follows of the catalog of `i18n`, `undefined` when the option names no file.
   */
  i18nLocale?: I18nLocaleState;
  /**
   * The locales and the catalogs of a build holding them all, set when Vite is configured from the `i18n` option with
   * `mode: 'runtime'`, `undefined` for any other.
   */
  i18nRuntime?: I18nRuntimeState;
  /**
   * What the page of a build in one locale gets (`lang`, `dir` and, below the root, `<base href>`), set when Vite is
   * configured from the `i18n` option and the `base` of the configuration; `undefined` without the option.
   */
  localeHtml?: LocaleHtmlOptions;
  /**
   * Whether the pages get the devtools, settled when Vite is configured: only a dev server adds them.
   */
  devtools?: boolean;
  /**
   * What the build found out about the components of a project rendering on the server, `undefined` anywhere else.
   */
  staticComponents?: StaticComponents;
  /**
   * Whether the build tells what keeps each interactive component in the bundle of the browser.
   */
  staticReport: boolean;
  /**
   * The dev server, set once it is configured: the server rendering reloads its page through it.
   */
  server?: ViteDevServer;
  /**
   * The strategy of each consumer of the environments of Vite, read by the hooks from the environment they run for:
   * the browser gets the one of the browser, the server the one of the server rendering when the plugin renders on the
   * server, the one of the browser otherwise.
   */
  strategies: Readonly<Record<Environment['config']['consumer'], XaendarPluginStrategy>>;
  /**
   * Sets the active Vite logger used by hook-level error reporting.
   */
  setLogger(logger: Logger | undefined): void;
  /**
   * Logs a message using the active Vite logger, if available.
   * @param message The message.
   */
  logInfo(message: string): void;
  /**
   * Logs an error message using the active Vite logger, if available.
   * @param error The error object to be logged.
   * @param prefix A string prefix to provide context for the error message.
   */
  logError(error: unknown, prefix: string): void;
};