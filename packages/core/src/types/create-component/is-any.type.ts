/**
 * Whether a type is `any`: the only one taking the place of whatever it is intersected with, `1` here, so that `0`
 * extends the result.
 *
 * @template T - The type.
 */
export type IsAny<T> = 0 extends 1 & T ? true : false;
