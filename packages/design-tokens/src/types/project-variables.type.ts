import type { LocatedDeclaration } from './located-declaration.type';
import type { StylesheetVariables } from './stylesheet-variables.type';

/**
 * The custom properties of a whole project: what its files declare and read, put together.
 */
export type ProjectVariables = {
  /**
   * The design tokens: what the stylesheets the project lists, and the ones they import, declare.
   */
  readonly tokens: ReadonlyMap<string, readonly LocatedDeclaration[]>;
  /**
   * What every stylesheet declares, the design tokens included.
   */
  readonly declarations: ReadonlyMap<string, readonly LocatedDeclaration[]>;
  /**
   * The ones registered with `@property`.
   */
  readonly registered: StylesheetVariables['registered'];
  /**
   * The ones a template or a script gives a value to, or documents.
   */
  readonly named: ReadonlySet<string>;
  /**
   * The beginnings of the names made by an interpolation, sorted, none starting with another.
   */
  readonly prefixes: readonly string[];
  /**
   * The ones read anywhere.
   */
  readonly read: ReadonlySet<string>;
  /**
   * The ones read somewhere without another value.
   */
  readonly required: ReadonlySet<string>;
};
