import type { DIToken } from '../models/di-token/di-token.model';

/**
 * A token whose provider gives the whole value: a `DIToken` that is not multiple, or a class.
 *
 * @template Value - The type of the value.
 */
export type SingleToken<Value> = DIToken<Value, false> | (abstract new(...args: never[]) => Value) | (new (...args: never[]) => Value);
