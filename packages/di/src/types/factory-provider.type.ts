import type { Token } from './token.type';

/**
 * A provider creating its value with a function the first time its token is injected: the function can call
 * `inject()`.
 *
 * @template Value - The type of the value, inferred from the token only.
 */
export type FactoryProvider<Value> = {
  /**
   * The token the value is injected by.
   */
  readonly token: Token<Value>;
  /**
   * Creates the value. It receives the node providing it: the element declaring the provider, so that a value can be
   * taken from it, or the document for a provider of the root.
   */
  readonly factory: (owner: Node) => NoInfer<Value>;
};
