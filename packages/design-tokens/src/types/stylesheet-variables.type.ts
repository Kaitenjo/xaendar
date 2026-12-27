import type { CssVariableDeclaration } from './css-variable-declaration.type';
import type { CssVariableUse } from './css-variable-use.type';

/**
 * The custom properties of a stylesheet.
 */
export type StylesheetVariables = {
  /**
   * The ones it declares, in order, with the ones an `@property` gives an initial value.
   */
  readonly declarations: readonly CssVariableDeclaration[];
  /**
   * The ones it registers with `@property`, by name: the value they accept, and whether they are inherited.
   */
  readonly registered: ReadonlyMap<string, { readonly syntax: string, readonly inherits: boolean }>;
  /**
   * The ones it reads, in order.
   */
  readonly uses: readonly CssVariableUse[];
  /**
   * The beginnings of the names it declares with an interpolation (`--app-` of `--app-#{$name}`).
   */
  readonly prefixes: readonly string[];
  /**
   * The ones which may have a value given elsewhere, so that nothing is said of who reads them: the parameters and the
   * variables of a `@function`, and in a script the ones it documents (`@cssprop --card-gap`).
   */
  readonly known: readonly string[];
  /**
   * The stylesheets it imports, as written, with the paths of packages a script only loads, which may be one.
   */
  readonly imports: readonly string[];
};
