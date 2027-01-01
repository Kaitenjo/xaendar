import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import type { ExtractSignalType, SignalEqual, SignalOptions } from '@xaendar/signals';
import type { Computed } from '../types/computed.type';
import type { Resource } from '../types/resource.type';
import type { Signal as SignalType } from '../types/signal.type';
import type { WritableComputed } from '../types/writable-computed.type';
import { NODE } from '../node/node.symbol';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { computed } = await import('../computed/computed');
const { effect } = await import('../effect/effect');
const { resource } = await import('../resource/resource');
const { writableComputed } = await import('../writable-computed/writable-computed');
const { signal } = await import('./signal');

describe('signal', () => {
  it('has the type of its value, which equals receives', () => {
    const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

    expectTypeOf(signal(1, { equals: near })).toEqualTypeOf<SignalType<number>>();
    expectTypeOf(signal(false, { equals: Object.is })).toEqualTypeOf<SignalType<boolean>>();
    expectTypeOf(signal(1, { equals: near as SignalEqual<number> })).toEqualTypeOf<SignalType<number>>();
    expectTypeOf(signal(1, {} as SignalOptions<number>)).toEqualTypeOf<SignalType<number>>();
    expectTypeOf(signal(1, { watched() { queueMicrotask(() => this.set(2)); } })).toEqualTypeOf<SignalType<number>>();
    signal({ id: 1 }, {
      equals(a, b) {
        expectTypeOf([a, b]).toEqualTypeOf<{ id: number }[]>();
        return a.id === b.id;
      }
    });
  });

  it('gives the underlying Signal.State when called with NODE, keeping no property of its own', () => {
    const state = signal(1) as unknown as (key: typeof NODE) => Signal.State<number>;
    expect(state(NODE)).toBeInstanceOf(Signal.State);
    expect(state(NODE).get()).toBe(1);
    expect(Reflect.ownKeys(state).filter(key => typeof key === 'symbol')).toEqual([]);
  });

  it('reads its value when called with any other argument, as a function ignoring its arguments', () => {
    const state = signal(1) as unknown as (...args: unknown[]) => number;
    expect([10, 20].map(state)).toEqual([1, 1]);
    expect(state(Symbol('other'))).toBe(1);
  });

  it('is a function inheriting its methods from a prototype shared by every signal', () => {
    const first = signal(1);
    const second = signal(2);
    expect(first).toBeInstanceOf(Function);
    expect(Object.getPrototypeOf(first)).toBe(Object.getPrototypeOf(second));
    expect(Object.hasOwn(first, 'get') || Object.hasOwn(first, 'set') || Object.hasOwn(first, 'update')).toBe(false);
    expect(first.set).toBe(second.set);
  });

  it('gives the signal itself as read-only, typed without its set and update', () => {
    const state = signal(1);
    const readonly = state.asReadonly();

    expect(readonly).toBe(state);
    state.set(2);
    expect([readonly(), readonly.get()]).toEqual([2, 2]);
    // @ts-expect-error a read-only signal has no set
    expect(typeof readonly.set).toBe('function');
    // @ts-expect-error a read-only signal has no update
    expect(typeof readonly.update).toBe('function');
    expect(state.asReadonly).toBe(signal(5).asReadonly);
  });

  it('keeps the value of each signal apart', () => {
    const first = signal(1);
    const second = signal(2);
    first.set(10);
    second.update(prev => prev + 1);
    expect([first(), second()]).toEqual([10, 3]);
  });

  it('returns the initial value when called', () => {
    expect(signal(1)()).toBe(1);
  });

  it('exposes get()', () => {
    expect(signal('a').get()).toBe('a');
  });

  it('updates the value with set()', () => {
    const state = signal(1);
    state.set(2);
    expect(state()).toBe(2);
  });

  it('derives the next value from the previous one with update()', () => {
    const state = signal(1);
    state.update(prev => prev + 10);
    expect(state.get()).toBe(11);
  });

  it('forwards the options to the underlying state', () => {
    const equals = vi.fn(() => true);
    const state = signal(1, { equals });
    state.set(2);
    expect(equals).toHaveBeenCalled();
    expect(state()).toBe(1);
  });

  it('has the type of its value in ExtractSignalType, as the other signals', () => {
    const filters = signal({ query: '', done: false });
    expectTypeOf<ExtractSignalType<typeof filters>>().toEqualTypeOf<{ query: string; done: boolean }>();
    expectTypeOf<ExtractSignalType<Computed<number>>>().toEqualTypeOf<number>();
    expectTypeOf<ExtractSignalType<WritableComputed<number>>>().toEqualTypeOf<number>();
    expectTypeOf<ExtractSignalType<Resource<string>>>().toEqualTypeOf<string>();
  });

  describe('written by JSON.stringify', () => {
    it('gives the values of the signals of an object, at any depth', () => {
      const store = new class {
        public readonly id = 7;
        public readonly title = signal('Report');
        public readonly length = computed(() => this.title().length);
        public readonly choice = writableComputed(() => this.title());
        public readonly rows = signal([signal(1), { done: signal(false) }]);
      }();

      expect(JSON.stringify(store)).toBe('{"id":7,"title":"Report","length":6,"choice":"Report","rows":[1,{"done":false}]}');
      expect(JSON.stringify(store.title)).toBe('"Report"');
    });

    it('gives a value with a toJSON of its own as it is written outside of a signal', () => {
      const date = new Date(0);
      const keyed = { toJSON: (key: string) => `at ${key}` };
      expect(JSON.stringify({ date: signal(date), nested: signal(signal(date)), keyed: computed(() => keyed), none: signal(null) }))
        .toBe(JSON.stringify({ date, nested: date, keyed, none: null }));
    });

    it('leaves out a resource without a value, and gives the error of a computed', () => {
      const owner = { effect: () => () => undefined };
      const loaded = resource(() => 1, () => 'loaded', { owner });
      expect(JSON.stringify({ loaded })).toBe('{}');
      loaded.set('set');
      expect(JSON.stringify({ loaded })).toBe('{"loaded":"set"}');

      const failing = computed(() => {
        throw new Error('boom');
      });
      expect(() => JSON.stringify({ failing })).toThrow('boom');
    });

    it('reads them tracked, so that an effect follows every one', async () => {
      const store = { title: signal('a'), rows: signal([signal(1)]) };
      const texts = new Array<string>();
      const stop = effect(() => { texts.push(JSON.stringify(store)); });
      store.rows()[0].set(2);
      await Promise.resolve();
      stop();

      expect(texts).toEqual(['{"title":"a","rows":[1]}', '{"title":"a","rows":[2]}']);
    });
  });
});
