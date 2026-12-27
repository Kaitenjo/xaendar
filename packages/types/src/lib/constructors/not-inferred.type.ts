/**
 * `T` in a place TypeScript does not infer it from, as `NoInfer<T>` is. `NoInfer<T>` stays a type of its own once `T` is
 * known, and TypeScript then infers no type predicate from `item => item instanceof type`: the `filter` of an array would
 * give its items instead of the instances. This one becomes `T` itself.
 *
 * @template T - The type.
 */
export type NotInferred<T> = [T][T extends unknown ? 0 : never];
