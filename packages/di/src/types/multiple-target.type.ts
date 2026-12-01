import type { DIToken } from '../models/di-token/di-token.model';
import type { Token } from './token.type';

/**
 * The token of a provider adding one element to the array a token injects: a multiple `DIToken`, or any token of an
 * array type with `multi: true` on the provider.
 *
 * @template Value - The array type of the token.
 */
export type MultipleTarget<Value> = {
  /**
   * A multiple token.
   */
  readonly token: DIToken<Value, true>;
  /**
   * Implied by the token.
   */
  readonly multi?: true;
} | {
  /**
   * A token of an array type.
   */
  readonly token: Token<Value>;
  /**
   * Whether the provider adds one element to the array the token injects, instead of giving the whole array.
   */
  readonly multi: true;
};
