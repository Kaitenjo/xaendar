import type { ItemOf } from './item-of.type';
import type { MultipleTarget } from './multiple-target.type';
import type { SingleTarget } from './single-target.type';

/**
 * A provider giving a value created elsewhere, which is never disposed of (see `disposeProviders`). For a multiple
 * token (see `MultipleTarget`), the value is one element of the array the token injects.
 *
 * @template Value - The type of the value of the token, inferred from the token only.
 */
export type ValueProvider<Value> = ((SingleTarget<Value> & {
  /**
   * The value.
   */
  readonly value: NoInfer<Value>;
}) | (MultipleTarget<Value> & {
  /**
   * The element of the array.
   */
  readonly value: NoInfer<ItemOf<Value>>;
})) & {
  /**
   * Never with `value`: a provider tells how its value is had in one way only.
   */
  readonly class?: never;
  readonly factory?: never;
  readonly existing?: never;
};
