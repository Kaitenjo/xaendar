import type { Token } from './token.type';

/**
 * A provider creating an instance of a class, without arguments, the first time its token is injected: the constructor
 * and the field initializers of the class can call `inject()`.
 *
 * @template Value - The type of the value, inferred from the token only.
 */
export type ClassProvider<Value> = {
  /**
   * The token the instance is injected by.
   */
  readonly token: Token<Value>;
  /**
   * The class.
   */
  readonly class: new () => NoInfer<Value>;
};
