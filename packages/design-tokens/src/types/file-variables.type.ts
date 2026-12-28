import type { NamedVariable } from './named-variable.type';
import type { StylesheetVariables } from './stylesheet-variables.type';

/**
 * The custom properties of a file, whichever its language is.
 */
export type FileVariables = StylesheetVariables & {
  /**
   * The ones its template or its code gives a value to, in order.
   */
  readonly named: readonly NamedVariable[];
  /**
   * The ones it documents as declared by others (`@cssprop --card-gap`).
   */
  readonly documented: readonly string[];
  /**
   * The ones its template or its code asks for, wherever they are written.
   */
  readonly reads: readonly string[];
};
