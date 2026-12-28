import type { Span } from '../../types/span.type';

/**
 * A problem an extension finds in an argument of a directive (see `ExtensionDirectiveCheckContext.report`).
 */
export type ExtensionDirectiveDiagnostic = {
  /**
   * What is wrong, in a sentence, with how to fix it.
   */
  readonly message: string;
  /**
   * How serious the problem is: an `error` fails the build, a `warning` does not.
   */
  readonly severity: 'error' | 'warning';
  /**
   * Where in the template, the value of the argument by default (the whole argument when it has none).
   */
  readonly span?: Span;
  /**
   * Whether the problem says better what the type errors on the argument say: they are not shown then, whatever their number,
   * so that the argument has one readable message. Without type errors on it, it changes nothing.
   */
  readonly replacesTypeErrors?: boolean;
};
