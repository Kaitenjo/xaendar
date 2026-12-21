import type { ItemOf } from './item-of.type';
import type { MultipleTarget } from './multiple-target.type';
import type { SingleTarget } from './single-target.type';

/**
 * A provider creating its value with a function the first time its token is injected: the function can call
 * `inject()`. For a multiple token (see `MultipleTarget`), the value is one element of the array the token injects.
 *
 * @template Value - The type of the value of the token, inferred from the token only.
 */
export type FactoryProvider<Value> = ((SingleTarget<Value> & {
  /**
   * Creates the value. It receives the node providing it: the element declaring the provider, so that a value can be
   * taken from it, the document for a provider of the root, or the injector for one of an injector out of the DOM
   * (see `createInjector`), which holds its `parentNode` and `ownerDocument`.
   */
  readonly factory: (owner: Node) => NoInfer<Value>;
}) | (MultipleTarget<Value> & {
  /**
   * Creates the element of the array, from the node providing it.
   */
  readonly factory: (owner: Node) => NoInfer<ItemOf<Value>>;
})) & {
  /**
   * Never with `factory`: a provider tells how its value is had in one way only.
   */
  readonly value?: never;
  readonly class?: never;
  readonly existing?: never;
};
