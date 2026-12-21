import type { Span } from '../../types/span.type';

/**
 * What the editor shows when the cursor rests on a part of a node of an extension: the same as for the parts of the
 * compiler.
 */
export type ExtensionHover = {
  /**
   * The text to show, in markdown.
   */
  readonly contents: string;
  /**
   * The span of the template the text refers to.
   */
  readonly span: Span;
};
