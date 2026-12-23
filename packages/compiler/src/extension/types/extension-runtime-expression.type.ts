import type { Expression } from 'typescript';

/**
 * An expression of the template the arguments of a call of `createRuntimeCall` hold: the node of the template itself, with
 * its place in it, not its text written again. An `InterpolationNode` is one.
 */
export type ExtensionRuntimeExpression = {
  /**
   * The expression, as the parser gives it.
   */
  readonly expression: Expression;
  /**
   * Whether the function receives a function giving the value (`() => this.count()`) instead of the value: the expression
   * is evaluated only if it is called, as the content of a branch is only when it is selected.
   */
  readonly deferred?: boolean;
};
