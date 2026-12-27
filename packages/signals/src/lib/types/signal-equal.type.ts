/**
 * A function that compares two values of type `T` and returns `true` if they are considered equal, or `false` otherwise.
 * This function is used to determine if a signal's value has changed and if dependent computations need to be re-evaluated.
 *
 * `NoInfer` leaves `T` to the value in a function of the application taking one with its `SignalOptions<T>`: compared as
 * numbers, a `1` would be the only number of its signal.
 *
 * @template T - The type of the values.
 */
export type SignalEqual<T> = (this: Signal.State<T> | Signal.Computed<T>, t: NoInfer<T>, t2: NoInfer<T>) => boolean;
