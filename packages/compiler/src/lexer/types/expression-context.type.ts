import type { Span } from '../../types/span.type';

/**
 * Where an expression is being written: in an interpolation (`{ expression }`, in the text or as the value of an
 * attribute), on the method an event calls (`(name)="method()"`, `(name)="object.method()"`), in its arguments, in the
 * condition of `@if`, `@else if`, `@for` or `@switch`, in the values of a `@case`, in the arguments of a `@render`, or in
 * the value of a `@let`.
 */
export type ExpressionContext = {
  /**
   * Whether the offset is in an interpolation, on the method an event calls or on what it is read from, in its
   * arguments or in the key of a member it is read from (`handlers[key]()`), in a condition or in the values of a
   * `@case`, in the arguments of a `@render` or in the value of a `@let`.
   */
  readonly kind: 'interpolation' | 'handler' | 'argument' | 'condition' | 'render' | 'let';
  /**
   * The span of the part of the identifier written so far, empty when nothing is written yet.
   */
  readonly span: Span;
  /**
   * The template with the expression ending at the offset and closed, so that it compiles while the user is
   * typing: the template up to the offset is unchanged, a placeholder identifier is written at the offset when no
   * identifier is, the method of an event is called with `$event` too, so that it is declared, and a condition is
   * followed by an empty block when its block is not written yet.
   */
  readonly source: string;
  /**
   * The same version of the template with what the expression can read alone, for when `source` does not compile: nothing
   * follows the expression but what closes the elements and the blocks around it, and what precedes it is outlined (see
   * `outlineTemplate`). The mistakes left are the ones of what is kept: the `@import`s, the `@let`s, the headers of the
   * blocks, the opening tags around and the ones above declaring a name or a scope. The element refs and the templates
   * declared after the offset are missing.
   */
  readonly outline: string;
};
