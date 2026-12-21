import type { LayoutComment } from './layout-comment.type';

/**
 * A branch of a block: `@if (condition) { body }`, `@else { body }`, `@case (condition) { body }`.
 */
export type LayoutBranch<Body> = {
  /**
   * The keyword after the `@`: `if`, `else if`, `else`, `for`, `case`, `default`, `hydrate`, `client`,
   * `placeholder`, `try`, `catch`, `defer`, `loading` or `error`.
   */
  readonly keyword: string;
  /**
   * The condition as written between the parentheses, `undefined` for a branch without one.
   */
  readonly condition?: string;
  /**
   * The content between the braces, `undefined` for a `@case` stacked on the next one.
   */
  readonly body?: Body;
  /**
   * Set for `@default never;` of an exhaustive `@switch`, which has no body.
   */
  readonly never?: true;
  /**
   * The comments written before the branch, after the `}` of the branch before it or the `{` of its `@switch`;
   * `undefined` when there are none.
   */
  readonly comments?: LayoutComment[];
  /**
   * Whether the branch is written on a new line after its comments, where it stays: without comments, a branch follows
   * the `}` of the one before it on its line. Set with `comments`.
   */
  readonly newLine?: boolean;
};
