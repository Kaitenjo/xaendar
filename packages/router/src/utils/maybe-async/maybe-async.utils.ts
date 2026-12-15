import type { MaybeAsync } from '../../types/guard.type';

/**
 * Tells whether a value is a promise, or any object with a `then` method.
 *
 * @param value - The value.
 * @returns Whether it is a thenable.
 */
export function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as { then?: unknown } | null)?.then === 'function';
}

/**
 * Goes on with a value at once when it is one, after it settles when it is a promise: a chain of steps answering
 * synchronously stays synchronous, so that guards answering at once never delay a navigation.
 *
 * @param value - The value, or a promise of it.
 * @param next - What to do with it.
 * @returns What `next` returns, or a promise of it.
 */
export function andThen<Value, Result>(value: MaybeAsync<Value>, next: (value: Value) => MaybeAsync<Result>): MaybeAsync<Result> {
  return isThenable(value) ? Promise.resolve(value).then(next) : next(value as Value);
}
