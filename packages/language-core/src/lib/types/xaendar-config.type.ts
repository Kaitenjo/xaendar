import type { SecurityOptions } from '@xaendar/compiler';
import type { XaendarLibraryConfig } from './xaendar-library-config.type';

/**
 * What the language service reads from `xaendar.json`.
 */
export type XaendarConfig = {
  /**
   * The patterns of the tag names of the custom elements of other libraries.
   */
  readonly customElements?: readonly string[];
  /**
   * The rendering on the server, which only the CLI reads: its presence tells the project renders on the server.
   */
  readonly ssr?: unknown;
  /**
   * Whether the templates warn about the events their elements do not declare (`(bubbling)` on a `<div>`): `false`
   * turns the warning off. Defaults to `true`.
   */
  readonly strictEvents?: boolean;
  /**
   * What the compiler checks in the bindings that could run code: the language service reads `rejectUnsafeBindings`.
   */
  readonly security?: SecurityOptions;
  /**
   * The compiler extensions the project lists: names of packages, or paths of files starting with `.`, resolved from the
   * folder of the file. The language service only reads the list: loading the extensions is up to the language server.
   */
  readonly compilerExtensions?: readonly string[];
  /**
   * The stylesheets of the design tokens: files of the project, from the folder of the file, or files a package exports.
   */
  readonly tokens?: readonly string[];
  /**
   * The libraries of the workspace, keyed by the name of their package: the files of a library are compiled with its
   * own options.
   */
  readonly libs?: Readonly<Record<string, XaendarLibraryConfig>>;
};
