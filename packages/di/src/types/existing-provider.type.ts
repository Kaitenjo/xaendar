import type { ItemOf } from './item-of.type';
import type { MultipleTarget } from './multiple-target.type';
import type { SingleTarget } from './single-target.type';
import type { Token } from './token.type';

/**
 * A provider giving, under another token, the value another token injects from the same node: the same instance under
 * the token of an interface and of its class. For a multiple token (see `MultipleTarget`), the value is one element of
 * the array the token injects.
 *
 * @template Value - The type of the value of the token, inferred from the token only.
 */
export type ExistingProvider<Value> = ((SingleTarget<Value> & {
  /**
   * The token whose value is given, looked up from the node declaring the provider.
   */
  readonly existing: Token<NoInfer<Value>>;
}) | (MultipleTarget<Value> & {
  /**
   * The token whose value is the element of the array.
   */
  readonly existing: Token<NoInfer<ItemOf<Value>>>;
})) & {
  /**
   * Never with `existing`: a provider tells how its value is had in one way only.
   */
  readonly value?: never;
  readonly class?: never;
  readonly factory?: never;
};
