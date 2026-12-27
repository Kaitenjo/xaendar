/**
 * The keys of an object type and, for a union of them, the keys of every member: `keyof` alone gives the ones they share.
 * It is written beside them for a type parameter, whose members are not known yet.
 *
 * @template T - The object type, or a union of object types.
 */
type KeysOf<T> = keyof T | (T extends unknown ? keyof T : never);

/**
 * Creates a type from `T` where at least one of the specified `Keys` must
 * be provided, while the remaining keys stay optional.
 *
 * Useful for option bags where a minimum of one field is required to avoid
 * ambiguous or meaningless configurations.
 *
 * Each member of a union is taken on its own: an object needs one of the `Keys` its member has, and a member having none
 * of them accepts no object. The intersection with `{}` keeps the name of the type in the errors when there is a single
 * key, and lets a generic function use it as a `Partial<T>`.
 *
 * @template T - The base object type, or a union of object types.
 * @template Keys - The subset of keys of which at least one must be present.
 *   Defaults to all keys of `T`, of every member when it is a union.
 *
 * @example
 * type SearchParams = RequireOne<{ query?: string; id?: number }>;
 * // Valid:   { query: 'foo' }  |  { id: 42 }  |  { query: 'foo', id: 42 }
 * // Invalid: {}  (TypeScript error)
 */
export type RequireOne<T extends Object, Keys extends KeysOf<T> = KeysOf<T>> =
  {
    [K in Keys]: T extends unknown
      ? K extends keyof T
        ? Omit<T, Keys> &
          Required<Pick<T, K>> &
          Partial<Pick<T, Exclude<Keys & keyof T, K>>>
        : never
      : never
  }[Keys] & {};
