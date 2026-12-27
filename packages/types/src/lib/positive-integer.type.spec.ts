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

  it('leaves `number`, which is not a literal, as it is', () => {
    expectTypeOf<PositiveInteger<number>>().toEqualTypeOf<number>();
  });
});
