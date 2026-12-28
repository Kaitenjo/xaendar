import type { ObservableLike } from './observable-like.type';

/**
 * The type of the values of an observable, read from the observer or the function its `subscribe` takes.
 *
 * @template Source - The type of the observable.
 */
export type ObservedValue<Source extends ObservableLike> = ReceivedValue<Parameters<Source['subscribe']>[0]>;

/**
 * The type of the values an observer receives, whether it is a function or an object.
 *
 * @template Observer - The type of the observer.
 */
type ReceivedValue<Observer> = Observer extends (value: infer Value) => unknown
  ? Value
  : Observer extends { next?: infer Next } ? NonNullable<Next> extends (value: infer Value) => unknown ? Value : never : never;
