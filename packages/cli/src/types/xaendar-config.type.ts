import type { XaendarPluginOptions } from '@xaendar/build-tools';
import type { Style } from './style.type';
import type { XaendarI18nConfig } from './xaendar-i18n-config.type';
import type { XaendarLibraryConfig } from './xaendar-library-config.type';
import type { XaendarPwaConfig } from './xaendar-pwa-config.type';
import type { XaendarSsrConfig } from './xaendar-ssr-config.type';

/**
 * The configuration of a project, read from its `xaendar.json`: the fields the commands read.
 */
export type XaendarConfig = {
  /**
   * The patterns of the tag names of the custom elements of other libraries (`sl-*`).
   */
  customElements?: string[];
  /**
   * The compiler extensions the project uses besides the ones of the packages of Xaendar it depends on: the names of
   * packages, which provide them in their `package.json` (`xaendar.compilerExtension`), or paths starting with `.`,
   * resolved from the folder of this file. They come first, in the order written; the ones of the packages of Xaendar
   * follow, by name. A dependency providing one that is not listed runs no code, and the commands tell it.
   */
  compilerExtensions?: string[];
  /**
   * Whether the templates warn about the events their elements do not declare (`(bubbling)` on a `<div>`), which a
   * binding hears only when they are dispatched on the element or bubble up to it: `false` turns the warning off, in
   * the build and in the editor. Defaults to `true`.
   */
  strictEvents?: boolean;
  /**
   * Whether `xd start` adds the devtools to the pages: the button opening their panel. `false` leaves them out. Defaults
   * to `true`; a build never holds them.
   */
  devtools?: boolean;
  /**
   * How the values of the application that could run code are checked (see `XaendarPluginOptions['security']`), for
   * every component the project renders: the libraries declare none.
   */
  security?: XaendarPluginOptions['security'];
  /**
   * The stylesheets of the project, relative to it, which every component of the project adopts before its own (see
   * `XaendarPluginOptions['styles']`). Never declared by a library, which shares its styles with its own stylesheets.
   */
  styles?: string[];
  /**
   * The stylesheets holding the design tokens of the project, the custom properties its components read, which its pages link
   * and whose names are checked (see `designTokens` of `@xaendar/design-tokens`): files relative to the project, or files a
   * package exports (`@acme/ui/tokens.css`).
   */
  tokens?: string[];
  /**
   * The service worker the build writes, so that the application opens without the network and can be installed: `true` for the
   * default options (see `XaendarPwaConfig`).
   */
  pwa?: boolean | XaendarPwaConfig;
  /**
   * The rendering on the server, when the project renders its pages there.
   */
  ssr?: XaendarSsrConfig;
  /**
   * The libraries of the workspace, keyed by the name of their package: the project of the `xaendar.json` is the
   * project testing them, which imports them from their sources.
   */
  libs?: Record<string, XaendarLibraryConfig>;
  /**
   * The options of `xd generate`: the stylesheet format of the components it generates (`css`, `scss`, `sass` or
   * `less`), `css` by default.
   */
  generate?: { components?: { style?: Style } };
  /**
   * The internationalization of the project, which `xd extract-i18n` and `xd import-i18n` read (see `readI18nConfig`): the
   * language of its messages, the catalogs of the languages it is translated into, and what a message with no translation is.
   */
  i18n?: XaendarI18nConfig;
};
