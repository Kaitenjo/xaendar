import { describe, expectTypeOf, it } from 'vitest';
import type { SignalEqual } from './signal-equal.type';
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

  it('give the type of the value to the two values equals compares', () => {
    expectTypeOf<Parameters<SignalEqual<string>>>().toEqualTypeOf<[t: string, t2: string]>();
    expectTypeOf<Parameters<NonNullable<SignalOptions<string>['equals']>>>().toEqualTypeOf<[t: string, t2: string]>();
  });

  it('leave the type of the value to the value, whatever equals compares', () => {
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

    expectTypeOf((options: { equals: typeof near }) => new Signal.State(1, options)).returns.toEqualTypeOf<Signal.State<number>>();
    expectTypeOf(() => new Signal.State(false, { equals: Object.is })).returns.toEqualTypeOf<Signal.State<boolean>>();
    expectTypeOf(() => new Signal.Computed(() => 1, { equals: near })).returns.toEqualTypeOf<Signal.Computed<number>>();
    // Options with a type of their own, or a function reading its `this`, name the type of the value too
    expectTypeOf((options: SignalOptions<number>) => new Signal.State(1, options)).returns.toEqualTypeOf<Signal.State<number>>();
    expectTypeOf(() => new Signal.State(1, { watched() { queueMicrotask(() => this.set(2)); } })).returns.toEqualTypeOf<Signal.State<number>>();
  });
});
