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
});
