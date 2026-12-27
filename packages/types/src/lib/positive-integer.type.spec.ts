import { describe, expectTypeOf, it } from 'vitest';
import type { PositiveInteger } from './positive-integer.type';

describe('PositiveInteger', () => {
  it('gives the integers of zero or more', () => {
    expectTypeOf<PositiveInteger<0>>().toEqualTypeOf<0>();
    expectTypeOf<PositiveInteger<42>>().toEqualTypeOf<42>();
  });

  it('gives `never` for a negative or a decimal number', () => {
    expectTypeOf<PositiveInteger<-1>>().toBeNever();
    expectTypeOf<PositiveInteger<1.5>>().toBeNever();
  });

  it('checks each number of a union on its own', () => {
    expectTypeOf<PositiveInteger<2 | -1 | 1.5>>().toEqualTypeOf<2>();
    expectTypeOf<PositiveInteger<0 | 3>>().toEqualTypeOf<0 | 3>();
  });

  it('leaves `number`, which is not a literal, as it is', () => {
    expectTypeOf<PositiveInteger<number>>().toEqualTypeOf<number>();
  });
});
