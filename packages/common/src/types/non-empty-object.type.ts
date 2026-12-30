/**
 * An object type with at least one of its keys, as `isNonEmpty` leaves it: one whose keys are all optional requires one of
 * them, one with a required key, or with no key known, stays as it is. Each member of a union is taken on its own.
 *
 * Written here, and not taken from a package of types, which every project installing this one would download.
 *
 * @template T - The object type, or a union of object types.
 */
export type NonEmptyObject<T extends object> = T extends unknown
  ? [keyof T] extends [never]
    ? T
    : Partial<Record<keyof T, never>> extends { [Key in keyof T]: never }
      ? { [Key in keyof T]-?: Required<Pick<T, Key>> & Partial<Pick<T, Exclude<keyof T, Key>>> }[keyof T]
      : T
  : never;
