import type { Span } from '../../types/span.type';

/**
 * A problem `compileWith` found in a template.
 */
export type CompileWithDiagnostic = {
  /**
   * What is wrong, as the compiler words it.
   */
  readonly message: string;
  /**
   * Where in the template, `undefined` when the problem points to no part of it.
   */
  readonly span?: Span;
};
