/**
 * The type of the value of a signal, whatever kind it is: a `Signal.State` or a `Signal.Computed`, what `signal()` and
 * `computed()` return, an input or a model. For what is not a signal it is `never`.
 *
 * It asks for a `get()` alone, not for the classes, which only their instances are assignable to: the signals of
 * `@xaendar/reactivity` and `@xaendar/core` are functions.
 *
 * @template T - The type of the signal.
 * @example
 * const filters = signal({ query: '', done: false });
 * type Filters = ExtractSignalType<typeof filters>; // { query: string; done: boolean }
 */
export type ExtractSignalType<T> = T extends { get(): infer Value } ? Value : never;
