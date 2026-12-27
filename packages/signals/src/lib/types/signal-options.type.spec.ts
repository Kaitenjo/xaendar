import { describe, expectTypeOf, it } from 'vitest';
import type { SignalOptions } from './signal-options.type';

describe('the types of the options of a signal', () => {
  it('give the signal as this to the functions of a state', () => {
    type StateOptions = NonNullable<ConstructorParameters<typeof Signal.State<number>>[1]>;

    expectTypeOf<ThisParameterType<NonNullable<StateOptions['equals']>>>().toEqualTypeOf<Signal.State<number>>();
    expectTypeOf<ThisParameterType<NonNullable<StateOptions['watched']>>>().toEqualTypeOf<Signal.State<number>>();
    expectTypeOf<ThisParameterType<NonNullable<StateOptions['unwatched']>>>().toEqualTypeOf<Signal.State<number>>();
    expectTypeOf<ThisParameterType<NonNullable<StateOptions[typeof Signal.subtle.watched]>>>().toEqualTypeOf<Signal.State<number>>();
    expectTypeOf<ThisParameterType<NonNullable<StateOptions[typeof Signal.subtle.unwatched]>>>().toEqualTypeOf<Signal.State<number>>();
    expectTypeOf<ThisParameterType<NonNullable<SignalOptions<number>['watched']>>>().toEqualTypeOf<Signal.State<number>>();
    expectTypeOf<ThisParameterType<NonNullable<SignalOptions<number>['unwatched']>>>().toEqualTypeOf<Signal.State<number>>();
  });

  it('give the computed as this to its equals, and the watcher to its notify', () => {
    type ComputedOptions = NonNullable<ConstructorParameters<typeof Signal.Computed<number>>[1]>;
    type Notify = ConstructorParameters<typeof Signal.subtle.Watcher>[0];

    expectTypeOf<ThisParameterType<NonNullable<ComputedOptions['equals']>>>().toEqualTypeOf<Signal.Computed<number>>();
    expectTypeOf<ThisParameterType<Notify>>().toEqualTypeOf<InstanceType<typeof Signal.subtle.Watcher>>();
  });
});
