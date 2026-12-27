import { describe, expectTypeOf, it } from 'vitest';
import type { TupleOfLength } from './tuple-of-length.type';

describe('TupleOfLength', () => {
  it('gives a tuple of the length asked for', () => {
    expectTypeOf<TupleOfLength<3, string>>().toEqualTypeOf<[string, string, string]>();
    expectTypeOf<TupleOfLength<2>>().toEqualTypeOf<[number, number]>();
    expectTypeOf<TupleOfLength<999>['length']>().toEqualTypeOf<999>();
  });

  it('gives the empty tuple for zero', () => {
    expectTypeOf<TupleOfLength<0, string>>().toEqualTypeOf<[]>();
  });

  it('gives `never` for a negative or a decimal length', () => {
    expectTypeOf<TupleOfLength<-1, string>>().toBeNever();
    expectTypeOf<TupleOfLength<1.5, string>>().toBeNever();
  });

  it('gives a tuple for each length of a union', () => {
    expectTypeOf<TupleOfLength<2 | 3, string>>().toEqualTypeOf<[string, string] | [string, string, string]>();
    expectTypeOf<TupleOfLength<2 | -1, string>>().toEqualTypeOf<[string, string]>();
  });

  it('gives an array for `number`, whose length is not known', () => {
    expectTypeOf<TupleOfLength<number, string>>().toEqualTypeOf<string[]>();
  });

  it('gives a tuple for a member of a numeric enum', () => {
    enum Columns { One = 1, Two = 2 }

    expectTypeOf<TupleOfLength<Columns.Two, string>>().toEqualTypeOf<[string, string]>();
    expectTypeOf<TupleOfLength<Columns, string>>().toEqualTypeOf<[string] | [string, string]>();
  });
});
