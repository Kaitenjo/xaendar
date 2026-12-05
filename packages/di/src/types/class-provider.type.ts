import type { ItemOf } from './item-of.type';
import type { MultipleTarget } from './multiple-target.type';
import type { SingleTarget } from './single-target.type';

/**
 * A provider creating an instance of a class, without arguments, the first time its token is injected: the constructor
 * and the field initializers of the class can call `inject()`. For a multiple token (see `MultipleTarget`), the
 * instance is one element of the array the token injects.
 *
 * @template Value - The type of the value of the token, inferred from the token only.
 */
export type ClassProvider<Value> = ((SingleTarget<Value> & {
  /**
   * The class.
   */
  readonly class: new () => NoInfer<Value>;
}) | (MultipleTarget<Value> & {
  /**
   * The class of the element.
   */
  readonly class: new () => NoInfer<ItemOf<Value>>;
})) & {
  /**
   * Never with `class`: a provider tells how its value is had in one way only.
   */
  readonly value?: never;
  readonly factory?: never;
  readonly existing?: never;
};
