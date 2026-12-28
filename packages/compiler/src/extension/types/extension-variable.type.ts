import type { Span } from '../../types/span.type';

/**
 * A variable a scope of an extension declares for its content, e.g. the item of a block iterating, which the expressions of
 * the scope read as a value of the template.
 */
export type ExtensionVariable = {
  /**
   * The name of the variable.
   */
  name: string;
  /**
   * What declares it, for the error of a name declared twice in the scope, e.g. `the item of the @each`.
   */
  role: string;
  /**
   * Where its name is written in the template, if it is.
   */
  span?: Span;
};
