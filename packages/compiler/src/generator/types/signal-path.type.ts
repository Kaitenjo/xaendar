import type { CallExpression, Identifier } from 'typescript';

/**
 * The path of names a signal is called by in an expression: `count` of `count()`, `users.user` of `users.user()`.
 */
export type SignalPath = {
  /**
   * The name the path starts with.
   */
  head: Identifier;
  /**
   * The names of the path, joined by dots.
   */
  text: string;
  /**
   * The call.
   */
  call: CallExpression;
};
