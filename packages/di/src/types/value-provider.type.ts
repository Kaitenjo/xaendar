import type { Token } from './token.type';

/**
 * A provider giving a value created elsewhere, which is never disposed of (see `disposeProviders`).
 *
 * @template Value - The type of the value, inferred from the token only.
 */
export type ValueProvider<Value> = {
  /**
   * The token the value is injected by.
   */
  readonly token: Token<Value>;
  /**
   * The value.
   */
  readonly value: NoInfer<Value>;
};
