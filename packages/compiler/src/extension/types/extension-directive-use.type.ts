import type { Span } from '../../types/span.type';

/**
 * A directive applied to an element of a template.
 */
export type ExtensionDirectiveUse = {
  /**
   * The name of its class.
   */
  readonly name: string;
  /**
   * The selector the template writes, with the name of the scope it is used through, if any (`legacy:link`).
   */
  readonly selector: string;
  /**
   * The span of the selector.
   */
  readonly selectorSpan: Span;
  /**
   * Whether it is a structural directive (`*link(…)`), rather than a directive (`@@link(…)`).
   */
  readonly structural: boolean;
  /**
   * The tag name of the element it is applied to.
   */
  readonly tagName: string;
};
