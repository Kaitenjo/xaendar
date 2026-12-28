import type { Span } from './span.type';

/**
 * A custom property a template or a script gives a value to (`style.--accent`, `setProperty('--accent', …)`).
 */
export type NamedVariable = {
  /**
   * The name, as written.
   */
  readonly name: string;
  /**
   * Span of the name.
   */
  readonly span: Span;
};
