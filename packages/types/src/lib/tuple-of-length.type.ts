import { PositiveInteger } from './positive-integer.type';

/**
 * Constructs a fixed-length tuple of type `TupleType` with exactly `Length`
 * elements.
 *
 * Resolves to `never` when `Length` is negative or not an integer, and to an array when it is not a literal (`number`).
 * A union of lengths gives the union of their tuples. Lengths above 999 exceed the recursion limit of TypeScript.
 * `number` is told apart by its text, because it is assignable to the members of a numeric enum.
 *
 * @template Length - The number of elements. Must be a non-negative integer literal.
 * @template TupleType - The element type. Defaults to `number`.
 * @template Acc - Internal accumulator (do not provide manually).
 *
 * @example
 * type Three = TupleOfLength<3, string>; // [string, string, string]
 * type Empty = TupleOfLength<0, string>; // []
 * type Pair = TupleOfLength<1 | 2, string>; // [string] | [string, string]
 */
export type TupleOfLength<
  Length extends number,
  TupleType = number,
  Acc extends TupleType[] = []
> = Length extends PositiveInteger<Length>
      ? `${number}` extends `${Length}`
        ? TupleType[]
        : Acc['length'] extends Length
          ? Acc
          : TupleOfLength<Length, TupleType, [...Acc, TupleType]>
      : never;
