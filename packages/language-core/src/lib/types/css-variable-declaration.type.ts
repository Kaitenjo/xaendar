import type { Span } from '@xaendar/compiler';

/**
 * A declaration of a custom property in a stylesheet (`--app-accent: #5b45e8`).
 */
export type CssVariableDeclaration = {
  /**
   * The name, as written.
   */
  readonly name: string;
  /**
   * Span of the name.
   */
  readonly span: Span;
  /**
   * The value, as written.
   */
  readonly value: string;
  /**
   * The rules holding the declaration, from the outermost: the selectors and the at-rules, as written.
   */
  readonly rules: readonly string[];
  /**
   * What the comment right before the declaration, or after it on its line, says.
   */
  readonly description?: string;
};
