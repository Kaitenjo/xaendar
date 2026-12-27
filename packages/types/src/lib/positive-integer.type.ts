import { ContainsChar } from './contains-char.type';

/**
 * Resolves to `Value` when it is an integer of zero or more, or `never` otherwise.
 *
 * Rejects negative numbers (contain `'-'`) and non-integer numbers (contain `'.'`).
 * Each number of a union is checked on its own, and `number`, which is not a literal, stays `number`.
 * Useful as a compile-time constraint for length or count parameters.
 *
 * @template Value - The numeric literal to validate.
 *
 * @example
 * type Valid = PositiveInteger<5>;   // 5
 * type Zero = PositiveInteger<0>;    // 0
 * type Invalid = PositiveInteger<-1>; // never
 * type Float = PositiveInteger<1.5>;  // never
 * type Union = PositiveInteger<2 | -1>; // 2
 */
export type PositiveInteger<Value extends number> =
  Value extends unknown
    ? ContainsChar<`${Value}`, '-' | '.'> extends true
      ? never
      : Value
    : never;
