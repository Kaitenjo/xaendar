import type { Span } from '../../types/span.type';

/**
 * A problem an extension reports while it transforms a template (see `ExtensionTransformContext.report`) that does not
 * stop the compilation: the caller shows it, as the warnings of the templates are shown.
 */
export type ExtensionWarning = {
  /**
   * What is wrong, in a sentence, with how to fix it.
   */
  readonly message: string;
  /**
   * Where in the template.
   */
  readonly span: Span;
};
