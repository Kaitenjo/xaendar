import { describe, expectTypeOf, it } from 'vitest';
import type { IsAny } from './is-any.type';

describe('IsAny', () => {
  it('is true for any alone', () => {
    expectTypeOf<IsAny<any>>().toEqualTypeOf<true>();
    expectTypeOf<IsAny<unknown>>().toEqualTypeOf<false>();
    expectTypeOf<IsAny<never>>().toEqualTypeOf<false>();
    expectTypeOf<IsAny<string | undefined>>().toEqualTypeOf<false>();
  });
});
