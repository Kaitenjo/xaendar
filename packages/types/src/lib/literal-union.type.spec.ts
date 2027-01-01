import { describe, expectTypeOf, it } from 'vitest';
import type { LiteralUnion } from './literal-union.type';

/**
 * A color of the theme, or any other.
 */
type Color = LiteralUnion<'primary' | 'danger'>;

describe('LiteralUnion', () => {
  it('accepts the values it suggests and any other string', () => {
    expectTypeOf<'primary'>().toExtend<Color>();
    expectTypeOf<'#0a84ff'>().toExtend<Color>();
    expectTypeOf<string>().toExtend<Color>();
    expectTypeOf<number>().not.toExtend<Color>();
    expectTypeOf<undefined>().not.toExtend<Color>();
  });

  it('is a string', () => {
    expectTypeOf<Color>().toExtend<string>();
  });

  it('keeps the values the editor suggests, which a union with `string` loses', () => {
    expectTypeOf<Color>().extract<'primary' | 'danger'>().toEqualTypeOf<'primary' | 'danger'>();
    expectTypeOf<'primary' | string>().extract<'primary'>().toBeNever();
  });

  it('accepts any string when there is no value to suggest', () => {
    expectTypeOf<string>().toExtend<LiteralUnion<never>>();
  });

  it('suggests strings only', () => {
    // @ts-expect-error a number is no string
    expectTypeOf<LiteralUnion<200>>().not.toBeNever();
  });
});
