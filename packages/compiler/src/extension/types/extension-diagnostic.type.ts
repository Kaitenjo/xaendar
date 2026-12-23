import type { Span } from '../../types/span.type';

/**
 * A problem an extension finds in a template that the compiler cannot (`ExtensionEditor.diagnostics`): what a project's
 * files say about it, which the parser and the type-check do not read.
 */
export type ExtensionDiagnostic = {
  /**
   * The span of the template the problem refers to.
   */
  readonly span: Span;
  /**
   * The description of the problem.
   */
  readonly message: string;
  /**
   * How serious the problem is: an `error` fails what the build checks, a `warning` does not.
   */
  readonly severity: 'error' | 'warning';
};
