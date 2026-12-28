import type { Span } from './span.type';

/**
 * A custom property which most likely does not do what the file means.
 */
export type DesignTokenWarning = {
  /**
   * Span of the name.
   */
  readonly span: Span;
  /**
   * What is wrong, and how to write it.
   */
  readonly message: string;
  /**
   * The name most likely meant, which the editor offers.
   */
  readonly suggestion?: string;
};
