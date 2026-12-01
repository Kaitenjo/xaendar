import type { Token } from './token.type';

/**
 * A provider giving, under another token, the value another token injects from the same node: the same instance under
 * the token of an interface and of its class.
 *
 * @template Value - The type of the value, inferred from the token only.
 */
export type ExistingProvider<Value> = {
  /**
   * The token the value is injected by.
   */
  readonly token: Token<Value>;
  /**
   * The token whose value is given, looked up from the node declaring the provider.
   */
  readonly existing: Token<NoInfer<Value>>;
};
