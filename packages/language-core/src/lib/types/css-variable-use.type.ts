import type { Span } from '@xaendar/compiler';

/**
 * A custom property read by `var()`.
 */
export type CssVariableUse = {
  /**
   * The name, as written.
   */
  readonly name: string;
  /**
   * Span of the name.
   */
  readonly span: Span;
  /**
   * Whether `var()` gives a value for when the property is not declared (`var(--app-accent, blue)`).
   */
  readonly fallback: boolean;
};
