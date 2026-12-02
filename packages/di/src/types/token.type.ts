import type { DIToken } from '../models/di-token/di-token.model';

/**
 * What a value is injected by: a {@link DIToken}, multiple or not, or a class, abstract ones included, whose instances
 * are the values.
 *
 * @template Value - The type of the value.
 */
export type Token<Value> = DIToken<Value, boolean> | (abstract new(...args: never[]) => Value) | (new (...args: never[]) => Value);
