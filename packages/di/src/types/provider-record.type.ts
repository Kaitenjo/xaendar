import type { Token } from './token.type';

/**
 * Every member a provider given as an object may hold, which the injector reads to tell how the value is had.
 */
export type ProviderRecord = {
  /**
   * The token the value is injected by.
   */
  readonly token?: Token<unknown>;
  /**
   * Whether the provider gives one element of the array of its token.
   */
  readonly multi?: boolean;
} & ({
  /**
   * A value created elsewhere.
   */
  readonly value: unknown;
}
  |
{
  /**
   * A class to create.
   */
  readonly class: new () => unknown;
}
  |
{
  /**
   * A function creating the value from the node providing it.
   */
  readonly factory: (owner: Node) => unknown;
} |
{
  /**
   * Another token whose value is given.
   */
  readonly existing: Token<unknown>;
})