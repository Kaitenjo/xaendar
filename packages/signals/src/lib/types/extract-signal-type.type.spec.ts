import { describe, expectTypeOf, it } from 'vitest';
import type { ExtractSignalType } from './extract-signal-type.type';

describe('ExtractSignalType', () => {
  it('gives the type of the value of the classes of the proposal', () => {
    expectTypeOf<ExtractSignalType<Signal.State<number>>>().toEqualTypeOf<number>();
    expectTypeOf<ExtractSignalType<Signal.Computed<{ total: number }>>>().toEqualTypeOf<{ total: number }>();
    expectTypeOf<ExtractSignalType<Signal.State<string> | Signal.State<null>>>().toEqualTypeOf<string | null>();
  });

  it('gives never for what is not a signal', () => {
    expectTypeOf<ExtractSignalType<string>>().toEqualTypeOf<never>();
    expectTypeOf<ExtractSignalType<Map<string, number>>>().toEqualTypeOf<never>();
  });
});
