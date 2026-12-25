import type { CompileOptions } from '@xaendar/compiler';
import type { BuildLibraryOptions } from './build-library-options.type';
import type { I18nBuildOptions } from './i18n-build-options.type';
import type { I18nRuntimeOptions } from './i18n-runtime-options.type';
import type { XaendarLibraryOptions } from './xaendar-library-options.type';

/**
 * Options of the Xaendar Vite plugin.
 */
export type XaendarPluginOptions = {
  /**
   * Patterns of the tag names of the custom elements of other libraries (e.g. `sl-*`), where `*` stands for any
   * sequence of characters. Templates use them like native elements, without importing them. Defaults to none.
   */
  readonly customElements?: CompileOptions['customElements'];
  /**
   * Whether the templates warn about the events their elements do not declare (`(bubbling)` on a `<div>`), which a
   * binding hears only when they are dispatched on the element or bubble up to it: `false` turns the warning off.
   * Defaults to `true`.
   */
  readonly strictEvents?: CompileOptions['strictEvents'];
  /**
   * How the values of the application that could run code are checked (see `SecurityOptions` of `@xaendar/compiler`):
   * the URLs bound to the attributes loading or opening them (`urls`, `'remove'` by default), the origin of the resources
   * loaded into the page (`resourceUrls`, `'remove'` by default, and `trustedOrigins`), checked by the runtime, and the
   * bindings of the attributes the browser runs (`rejectUnsafeBindings`, `true` by default). The project alone sets
   * them, for every component it renders: the libraries declare none.
   */
  readonly security?: CompileOptions['security'];
  /**
   * The compiler extensions the project lists in its `xaendar.json` (`compilerExtensions`): names of packages, or paths of
   * files starting with `.` (`./tools/compiler-extension.js`), resolved from the directory Vite is launched from, where
   * the file is. They are loaded first, in the order they are written, before the ones of the packages the project depends
   * on (see `loadCompilerExtensions` of `@xaendar/compiler`). Defaults to none.
   */
  readonly compilerExtensions?: readonly string[];
  /**
   * Compiles the templates in one locale (see `I18nBuildOptions`): every message they mark with `i18n`, `i18n.<attribute>`,
   * `@plural` and `@select` is written as the catalog translates it, and the `@plural` blocks select the plural category
   * of the locale of the build. It needs `@xaendar/i18n`, whose compiler extension does it: the build fails without it.
   * The type-check and the editor read the templates as they are written. It also makes the build one of a language: the
   * `index.html` gets the `lang` and the `dir` of the locale on `<html>` and, when Vite's `base` is not `/`, a
   * `<base href>` (the router reads it), and the code reads the locale of the build (`locale` of `@xaendar/i18n`, the
   * `lang`, `dir` and `base` of the pages the server renders). Defaults to none: the templates keep their own texts.
   *
   * With `mode: 'runtime'` (see `I18nRuntimeOptions`) the build holds every locale instead: the messages are looked up while
   * the application runs, which imports the locales from `virtual:xaendar-i18n` (`I18nCatalogs` of `@xaendar/i18n`), each
   * catalog in a chunk of its own. Unless `url` is `'none'` the build writes an `index.html` per locale
   * (`it/index.html`, with its `lang`, `dir`, `<base href>` and the preload of its catalog), and the dev server serves each
   * one below its path.
   */
  readonly i18n?: I18nBuildOptions | I18nRuntimeOptions;
  /**
   * The stylesheets of the project (`.css`, `.scss`, `.sass` or `.less`), absolute or relative to the root of Vite: every
   * component of the project rendering a template adopts them, in their order, before its own. The components of the
   * libraries never get them: a library shares its styles with its own stylesheets. Defaults to none.
   */
  readonly styles?: readonly string[];
  /**
   * The stylesheets holding the design tokens of the project, the custom properties its components read
   * (`:root { --app-accent: #5b45e8; }`): files relative to the directory Vite is launched from (`src/tokens.css`), or files a
   * package exports (`@acme/ui/tokens.css`), `.css`, `.scss`, `.sass` or `.less`. The pages link them, in their order, before
   * any other stylesheet, and a build keeps `light-dark()` as it is written, so that `color-scheme` set on any element
   * chooses the colors below it. Never read for a library `buildLibrary` builds. Defaults to none.
   */
  readonly tokens?: readonly string[];
  /**
   * Renders the pages on the server. The modules evaluated on the server, the ones of the `ssr` environment of Vite,
   * register templates compiled into HTML, with `@xaendar/ssr`, and the dev server renders each page it serves with the
   * entry. Without it, every environment gets the templates of the browser.
   */
  readonly ssr?: {
    /**
     * The module rendering a page on the server: it exports `render(url)`, returning the HTML replacing `<!--xd-ssr-->`
     * in `index.html`, `url` being the path of the request with its query string. Absolute, or relative to the root of
     * Vite.
     */
    readonly entry: string;
    /**
     * Whether the build finds the static components, which it leaves out of the bundle of the browser: worth it when
     * the server renders each page and the browser never creates one, not in a single-page application, whose router
     * creates the pages in the browser. Defaults to `false`.
     */
    readonly staticComponents?: boolean;
    /**
     * The public origin of the site (`https://example.com`), defined as `__XAENDAR_ORIGIN__` for the server and the
     * browser: the origin `withHead()` of `@xaendar/router` gives the head of a page (canonical link, Open Graph), in
     * place of the one of the request, which behind a proxy is the address the proxy calls the server with. None by
     * default.
     */
    readonly origin?: string;
  };
  /**
   * Whether the dev server adds the devtools to its pages: the button opening their panel, and the names of the signals
   * the modules of the project declare. A build never holds them. Defaults to `false`; `xd start` turns it on, unless
   * `xaendar.json` says `"devtools": false`.
   */
  readonly devtools?: boolean;
  /**
   * Whether the build tells what keeps each interactive component in the bundle of the browser, besides listing the
   * static ones, when it finds them (`ssr.staticComponents`). Defaults to `false`.
   */
  readonly staticReport?: boolean;
  /**
   * The libraries of the workspace the project belongs to, which it imports from their sources: their names lead to
   * their entries, and their files are compiled with their own options. Defaults to none.
   */
  readonly libraries?: readonly XaendarLibraryOptions[];
  /**
   * The library the build compiles, set by `buildLibrary`: its files are compiled with its options and type-checked
   * with the `tsconfig.json` of its folder, and, when it renders on the server, the server environment compiles them for
   * the server, without an entry rendering pages. The libraries of the workspace it depends on are read from their
   * builds.
   */
  readonly library?: XaendarLibraryOptions & Pick<BuildLibraryOptions, 'dependencies' | 'compilerExtensions'>;
};
