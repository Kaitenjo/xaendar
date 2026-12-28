import type { Span } from '@xaendar/compiler/extension';

/**
 * A target written in the `to` of a directive: a static value, or a string its expression is or chooses.
 */
export type Target = {
  /**
   * The span of the target in the template, the quotes of a string included.
   */
  readonly span: Span;
  /**
   * Its text, each part computed by the code (`${id}`) replaced by `COMPUTED_PART`.
   */
  readonly text: string;
  /**
   * The offset in the template of each character of the text, `-1` for a computed part and for a text written with escapes or
   * character references, whose characters are not the ones of the template.
   */
  readonly offsets: readonly number[];
  /**
   * The code of the computed parts, in their order.
   */
  readonly computed: readonly string[];
};
