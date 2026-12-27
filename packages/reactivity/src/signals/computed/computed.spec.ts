import { describe, expect, it, vi } from 'vitest';
import { NODE } from '../node/node.symbol';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { computed } = await import('./computed');
const { signal } = await import('../signal/signal');
const { effect } = await import('../effect/effect');
const { fromExternal } = await import('../from-external/from-external');
const { resource } = await import('../resource/resource');

const flushMicrotasks = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('computed', () => {
  it('gives the underlying Signal.Computed when called with NODE, keeping no property of its own', () => {
    const value = computed(() => 7) as unknown as (key: typeof NODE) => Signal.Computed<number>;
    expect(value(NODE)).toBeInstanceOf(Signal.Computed);
    expect(value(NODE).get()).toBe(7);
    expect(Reflect.ownKeys(value).filter(key => typeof key === 'symbol')).toEqual([]);
  });

  it('reads its value when called with any other argument, as a function ignoring its arguments', () => {
    const value = computed(() => 7) as unknown as (...args: unknown[]) => number;
    const writable = computed(() => 8, { writable: true }) as unknown as (...args: unknown[]) => number;
    expect([1, 2].map(value)).toEqual([7, 7]);
    expect([1, 2].map(writable)).toEqual([8, 8]);
    expect(Reflect.ownKeys(writable).filter(key => typeof key === 'symbol')).toEqual([]);
  });

  it('is a function inheriting get() from a prototype shared by every computed signal', () => {
    const first = computed(() => 1);
    const second = computed(() => 2);
    expect(first).toBeInstanceOf(Function);
    expect(Object.getPrototypeOf(first)).toBe(Object.getPrototypeOf(second));
    expect(Object.hasOwn(first, 'get')).toBe(false);
    expect(first.get).toBe(second.get);
    expect([first.get(), second.get()]).toEqual([1, 2]);
  });

  it('returns the computed value when called', () => {
    expect(computed(() => 5)()).toBe(5);
  });

  it('exposes get()', () => {
    expect(computed(() => 'x').get()).toBe('x');
  });

  it('invokes the function with the underlying Signal.Computed as this', () => {
    const value = computed(function () { return this instanceof Signal.Computed; });
    expect(value()).toBe(true);
  });

  it('recomputes when a signal it reads changes', () => {
    const source = signal(1);
    const double = computed(() => source() * 2);
    expect(double()).toBe(2);

    source.set(3);
    expect(double()).toBe(6);
  });

  it('forwards the options to the underlying signal', () => {
    const source = signal(1);
    const value = computed(() => source(), { equals: (previous, next) => previous % 2 === next % 2 });
    expect(value()).toBe(1);

    source.set(3);
    expect(value()).toBe(1);

    source.set(4);
    expect(value()).toBe(4);
  });
});

describe('computed writable', () => {
  it('reads the value set until a signal the callback reads changes, then derives it again', () => {
    const source = signal(1);
    const value = computed(() => source() * 2, { writable: true });
    expect(value()).toBe(2);

    value.set(10);
    expect(value()).toBe(10);
    expect(value.get()).toBe(10);

    source.set(2);
    expect(value()).toBe(4);
  });

  it('reads the value set, unwatched, while the signals under a computed creating a new value at each read hold the same values', () => {
    const items = signal([1, 2, 3, 4]);
    const toggle = signal(true);
    const even = computed(() => items().filter(item => item % 2 === 0));
    const flagged = computed(() => toggle() ? even().concat(items().slice(0, 0)) : even());
    const selected = computed(() => flagged()[0] + even().length, { writable: true });
    expect(selected()).toBe(4);

    selected.set(9);
    expect(selected()).toBe(9);
    expect(selected()).toBe(9);

    items.set([2, 4, 6, 8]);
    expect(selected()).toBe(6);
    selected.set(1);
    toggle.set(true);
    expect(selected()).toBe(1);
  });

  it('keeps the value set while a computed it reads gives the same value, though a signal under it changed', () => {
    const items = signal([1]);
    const any = computed(() => items().length > 0);
    const label = computed<string>(() => any() ? 'some' : 'none', { writable: true });
    label.set('custom');

    items.set([1, 2]);
    expect(label()).toBe('custom');
    items.set([]);
    expect(label()).toBe('none');
  });

  it('drops the value set when a signal the callback reads changes, even when the callback derives the same value', () => {
    const results = signal(['a']);
    const page = computed(() => {
      results();
      return 1;
    }, { writable: true });
    page.update(current => current + 1);
    expect(page()).toBe(2);
    expect(page()).toBe(2);

    results.set(['b']);
    expect(page()).toBe(1);
  });

  it('drops the value set while an effect reads it, when the callback derives the value it held before the write', async () => {
    const list = signal(['a', 'b', 'c']);
    const selected = computed<string>(previous => previous !== undefined && list().includes(previous) ? previous : list()[0], { writable: true });
    const seen: string[] = [];
    const dispose = effect(() => {
      seen.push(selected());
    });

    selected.set('c');
    await flushMicrotasks();
    list.set(['a', 'b']);
    await flushMicrotasks();

    expect(selected()).toBe('a');
    expect(seen).toEqual(['a', 'c', 'a']);
    dispose();
  });

  it('drops the value set while an effect reads it, when the callback derives the same value', async () => {
    const results = signal(['a']);
    const page = computed(() => {
      results();
      return 1;
    }, { writable: true });
    const seen: number[] = [];
    const dispose = effect(() => {
      seen.push(page());
    });

    page.set(2);
    await flushMicrotasks();
    results.set(['b']);
    await flushMicrotasks();

    expect(page()).toBe(1);
    expect(seen).toEqual([1, 2, 1]);
    dispose();
  });

  it('drops the value set when a signal the callback reads changed, back to the value it held included', () => {
    const source = signal(1);
    const value = computed(() => source() * 2, { writable: true });
    value.set(10);
    source.set(1);
    expect(value()).toBe(10);

    source.set(2);
    source.set(1);
    expect(value()).toBe(2);
  });

  it('drops the value set when an object the callback reads was changed in place', () => {
    const items = signal(['a'], { equals: () => false });
    const last = computed(() => items().at(-1), { writable: true });
    last.set('mine');
    items().push('b');
    items.set(items());

    expect(last()).toBe('b');
  });

  it('drops the value set when a resource the callback reads loaded another value', async () => {
    const id = signal(1);
    const user = resource(() => id(), async ({ params }) => ({ name: `user ${params}` }));
    const name = computed(() => user()?.name, { writable: true });
    await vi.waitFor(() => expect(name()).toBe('user 1'));
    name.set('edited');
    expect(name()).toBe('edited');

    id.set(2);
    await vi.waitFor(() => expect(user()?.name).toBe('user 2'));
    expect(name()).toBe('user 2');
  });

  it('drops the value set when another writable computed the callback reads is set, for an effect too', async () => {
    const region = computed(() => 'Lazio', { writable: true });
    const city = computed<string>(() => region() === 'Lazio' ? 'Roma' : 'Milano', { writable: true });
    const seen = new Array<string>();
    const dispose = effect(() => {
      seen.push(`${region()}/${city()}`);
    });
    city.set('Latina');
    await flushMicrotasks();
    region.set('Lombardia');
    await flushMicrotasks();

    expect(seen).toEqual(['Lazio/Roma', 'Lazio/Latina', 'Lombardia/Milano']);
    dispose();
  });

  it('drops the value set when a signal following a source gives another value', async () => {
    let held = 1;
    let tell: (() => void) | undefined;
    const followed = fromExternal(notify => {
      tell = notify;
      return () => undefined;
    }, () => held);
    const copy = computed(() => followed(), { writable: true });
    const dispose = effect(() => {
      copy();
    });
    await flushMicrotasks();
    copy.set(10);
    expect(copy()).toBe(10);

    held = 2;
    tell?.();
    expect(copy()).toBe(2);
    dispose();
  });

  it('sets a value derived from thousands of signals running the callback no more than once', () => {
    const prices = Array.from({ length: 2000 }, (_, i) => signal(i));
    const runs = vi.fn(() => prices.reduce((sum, price) => sum + price(), 0));
    const total = computed(runs, { writable: true });
    total();
    total.set(1);
    total.set(2);
    expect([total(), total()]).toEqual([2, 2]);
    expect(runs).toHaveBeenCalledTimes(1);

    prices[0].set(1);
    expect(total()).toBe(1999001);
    expect(runs).toHaveBeenCalledTimes(2);
  });

  it('keeps the value set over an error of the callback while nothing watches it and another signal changes', () => {
    const other = signal(1);
    const value = computed((): number => {
      throw new Error('failed');
    }, { writable: true });
    value.set(3);
    other.set(2);

    expect(value()).toBe(3);
  });

  it('keeps the value set while a computed signal the callback reads throws the same error', () => {
    const failure = new Error('failed');
    const fails = signal(true);
    const check = computed(() => {
      if (fails()) {
        throw failure;
      }

      return 1;
    });
    const watcher = new Signal.subtle.Watcher(() => undefined);
    watcher.watch((check as unknown as (key: typeof NODE) => Signal.Computed<number>)(NODE));
    const value = computed(() => check(), { writable: true });
    value.set(3);

    expect(value()).toBe(3);
  });

  it('keeps a value set before the first read', () => {
    const value = computed(() => 1, { writable: true });
    value.set(5);

    expect(value()).toBe(5);
  });

  it('gives the callback the previous value, the one set or derived, undefined on its first run', () => {
    const items = signal(['a', 'b', 'c']);
    const previousValues = new Array<string | undefined>();
    const selected = computed<string>(previous => {
      previousValues.push(previous);
      return previous !== undefined && items().includes(previous) ? previous : items()[0];
    }, { writable: true });
    expect(selected()).toBe('a');

    selected.set('c');
    items.set(['b', 'c']);
    expect(selected()).toBe('c');

    items.set(['b']);
    expect(selected()).toBe('b');
    expect(previousValues[0]).toBeUndefined();
    expect(previousValues).toContain('c');
  });

  it('updates from the current value', () => {
    const value = computed(() => 1, { writable: true });
    const runs = vi.fn(() => value.update(current => current + 1));
    const reader = computed(() => runs());
    reader();
    value.update(current => current + 1);

    expect(value()).toBe(3);
    expect(runs).toHaveBeenCalledTimes(1);
  });

  it('gives itself typed without set and update from asReadonly, sharing its methods with every writable computed', () => {
    const first = computed(() => 1, { writable: true });
    const second = computed(() => 2, { writable: true });
    const readonly = first.asReadonly();
    expect(readonly).toBe(first);
    expect(first.set).toBe(second.set);
    // @ts-expect-error a read-only computed has no set
    expect(readonly.set).toBe(first.set);
  });

  it('has no set when not writable', () => {
    const value = computed(() => 1);
    // @ts-expect-error a computed is not writable without the option
    expect(value.set).toBeUndefined();
  });

  it('tells the readers of a value set and of a value derived again, as its equals decides', () => {
    const source = signal(1);
    const value = computed(() => source(), { writable: true, equals: (previous, next) => previous % 2 === next % 2 });
    const reader = computed(() => value());
    const watcher = new Signal.subtle.Watcher(() => undefined);
    watcher.watch((reader as unknown as (key: typeof NODE) => Signal.Computed<number>)(NODE));
    expect(reader()).toBe(1);

    value.set(3);
    expect(reader()).toBe(1);

    value.set(4);
    expect(reader()).toBe(4);

    source.set(5);
    expect(reader()).toBe(5);
  });

  it('notifies a watcher of a value set', () => {
    const value = computed(() => 1, { writable: true });
    const node = (value as unknown as (key: typeof NODE) => Signal.Computed<number>)(NODE);
    const notify = vi.fn();
    const watcher = new Signal.subtle.Watcher(notify);
    watcher.watch(node);
    node.get();

    value.set(2);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(value()).toBe(2);
  });

  it('throws the error of the callback, unless a value set since its run hides it', () => {
    const fails = signal(true);
    const value = computed(() => {
      if (fails()) {
        throw new Error('failed');
      }

      return 1;
    }, { writable: true });
    expect(() => value()).toThrow('failed');

    value.set(7);
    expect(value()).toBe(7);

    fails.set(false);
    expect(value()).toBe(1);

    fails.set(true);
    expect(() => value()).toThrow('failed');
  });
});
