import type { SingleToken } from './single-token.type';

/**
 * The token of a provider giving the whole value of the token.
 *
 * @template Value - The type of the value.
 */
export type SingleTarget<Value> = {
  /**
   * The token the value is injected by.
   */
  readonly token: SingleToken<Value>;
  /**
   * `false` or left out: the provider gives the whole value.
   */
  readonly multi?: false;
};
