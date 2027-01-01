import { describe, expect, it, vi } from 'vitest';
import { NODE } from '../node/node.symbol';
import type { Computed } from '../types/computed.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { computed } = await import('../computed/computed');
const { effect } = await import('../effect/effect');
const { fromExternal } = await import('../from-external/from-external');
const { resource } = await import('../resource/resource');
const { signal } = await import('../signal/signal');
const { writableComputed } = await import('./writable-computed');

const flushMicrotasks = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('writableComputed', () => {
  it('reads its value when called with any argument but its keys, as a function ignoring its arguments', () => {
    const value = writableComputed(() => 8) as unknown as (...args: unknown[]) => number;
    expect([1, 2].map(value)).toEqual([8, 8]);
    expect(Reflect.ownKeys(value).filter(key => typeof key === 'symbol')).toEqual([]);
  });

  it('reads the value set until a signal the callback reads changes, then derives it again', () => {
    const source = signal(1);
    const value = writableComputed(() => source() * 2);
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
    const selected = writableComputed(() => flagged()[0] + even().length);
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
    const label = writableComputed<string>(() => any() ? 'some' : 'none');
    label.set('custom');

    items.set([1, 2]);
    expect(label()).toBe('custom');
    items.set([]);
    expect(label()).toBe('none');
  });

  it('drops the value set when a signal the callback reads changes, even when the callback derives the same value', () => {
    const results = signal(['a']);
    const page = writableComputed(() => {
      results();
      return 1;
    });
    page.update(current => current + 1);
    expect(page()).toBe(2);
    expect(page()).toBe(2);

    results.set(['b']);
    expect(page()).toBe(1);
  });

  it('drops the value set while an effect reads it, when the callback derives the value it held before the write', async () => {
    const list = signal(['a', 'b', 'c']);
    const selected = writableComputed<string>(previous => previous !== undefined && list().includes(previous) ? previous : list()[0]);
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
    const page = writableComputed(() => {
      results();
      return 1;
    });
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
    const value = writableComputed(() => source() * 2);
    value.set(10);
    source.set(1);
    expect(value()).toBe(10);

    source.set(2);
    source.set(1);
    expect(value()).toBe(2);
  });

  it('drops the value set when an object the callback reads was changed in place', () => {
    const items = signal(['a'], { equals: () => false });
    const last = writableComputed(() => items().at(-1));
    last.set('mine');
    items().push('b');
    items.set(items());

    expect(last()).toBe('b');
  });

  it('drops the value set when a resource the callback reads loaded another value', async () => {
    const id = signal(1);
    const user = resource(() => id(), async ({ params }) => ({ name: `user ${params}` }), { owner: null });
    const name = writableComputed(() => user()?.name);
    await vi.waitFor(() => expect(name()).toBe('user 1'));
    name.set('edited');
    expect(name()).toBe('edited');

    id.set(2);
    await vi.waitFor(() => expect(user()?.name).toBe('user 2'));
    expect(name()).toBe('user 2');
  });

  it('drops the value set when another writable computed the callback reads is set, for an effect too', async () => {
    const region = writableComputed(() => 'Lazio');
    const city = writableComputed<string>(() => region() === 'Lazio' ? 'Roma' : 'Milano');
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
    const copy = writableComputed(() => followed());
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

  it('sets a value derived from thousands of signals running the callback once, whatever the times it is set', () => {
    const prices = Array.from({ length: 2000 }, (_, i) => signal(i));
    const runs = vi.fn(() => prices.reduce((sum, price) => sum + price(), 0));
    const total = writableComputed(runs);
    total();
    total.set(1);
    total.set(2);
    expect([total(), total()]).toEqual([2, 2]);
    expect(runs).toHaveBeenCalledTimes(2);

    prices[0].set(1);
    expect(total()).toBe(1999001);
    expect(runs).toHaveBeenCalledTimes(3);
  });

  it('is derived again once a cycle its callback was in is over', () => {
    const cyclic = signal(false);
    const reader: Computed<number> = computed(() => cyclic() ? value() : 1);
    const value = writableComputed(() => reader() + 1);
    value.set(5);
    expect(value()).toBe(5);

    cyclic.set(true);
    expect(() => reader()).toThrow('Circular dependency');
    cyclic.set(false);
    expect(value()).toBe(2);
    value.set(7);
    expect(value()).toBe(7);
  });

  it('keeps the value set over an error of the callback while nothing watches it and another signal changes', () => {
    const other = signal(1);
    const value = writableComputed((): number => {
      throw new Error('failed');
    });
    value.set(3);
    other.set(2);

    expect(value()).toBe(3);
  });

  it('keeps the value set over the error of a computed the callback reads, watched or not', async () => {
    const other = signal(1);
    const failing = computed((): number => {
      throw new Error('failed');
    });
    const value = writableComputed(() => failing() + 1);
    value.set(3);
    other.set(2);
    expect(value()).toBe(3);

    const watched = writableComputed(() => failing() + 1);
    const seen = new Array<number | string>();
    const dispose = effect(() => {
      try {
        seen.push(watched());
      } catch {
        seen.push('error');
      }
    });
    watched.set(4);
    other.set(3);
    await flushMicrotasks();
    expect(seen).toEqual(['error', 4]);
    dispose();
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
    const value = writableComputed(() => check());
    value.set(3);

    expect(value()).toBe(3);
  });

  it('keeps a value set before the first read', () => {
    const value = writableComputed(() => 1);
    value.set(5);

    expect(value()).toBe(5);
  });

  it('gives the callback the previous value, the one set or derived, undefined on its first run', () => {
    const items = signal(['a', 'b', 'c']);
    const previousValues = new Array<string | undefined>();
    const selected = writableComputed<string>(previous => {
      previousValues.push(previous);
      return previous !== undefined && items().includes(previous) ? previous : items()[0];
    });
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
    const value = writableComputed(() => 1);
    const runs = vi.fn(() => value.update(current => current + 1));
    const reader = computed(() => runs());
    reader();
    value.update(current => current + 1);

    expect(value()).toBe(3);
    expect(runs).toHaveBeenCalledTimes(1);
  });

  it('gives itself typed without set and update from asReadonly, sharing its methods with every writable computed', () => {
    const first = writableComputed(() => 1);
    const second = writableComputed(() => 2);
    const readonly = first.asReadonly();
    expect(readonly).toBe(first);
    expect(first.set).toBe(second.set);
    // @ts-expect-error a read-only computed has no set
    expect(readonly.set).toBe(first.set);
  });

  it('tells the readers of a value set and of a value derived again, as its equals decides', () => {
    const source = signal(1);
    const value = writableComputed(() => source(), { equals: (previous, next) => previous % 2 === next % 2 });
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
    const value = writableComputed(() => 1);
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
    const value = writableComputed(() => {
      if (fails()) {
        throw new Error('failed');
      }

      return 1;
    });
    expect(() => value()).toThrow('failed');

    value.set(7);
    expect(value()).toBe(7);

    fails.set(false);
    expect(value()).toBe(1);

    fails.set(true);
    expect(() => value()).toThrow('failed');
  });

  it('tells the devtools whether its readers were given the error of the callback', () => {
    const fails = signal(false);
    const value = writableComputed(() => {
      if (fails()) {
        throw new Error('failed');
      }

      return 1;
    });
    const { written } = (value as unknown as (key: symbol) => { readonly written: { readonly failed?: boolean } })(NODE);
    value();
    expect(written.failed).toBe(false);

    fails.set(true);
    expect(() => value()).toThrow('failed');
    expect(written.failed).toBe(true);

    value.set(1);
    expect([value(), written.failed]).toEqual([1, false]);
  });

  it('tells the devtools the node a write is of and the value it replaces, in development only', async () => {
    const signal = writableComputed(() => 1);
    const value = signal as unknown as (key: symbol) => { readonly written: Signal.State<unknown> & { readonly writes?: unknown, readonly equals?: unknown, readonly previous?: unknown } };
    const { written } = value(NODE);
    expect([written.writes, written.equals]).toEqual([value(NODE), Object.is]);
    const replaced = new Array<unknown>();
    vi.spyOn(written, 'set').mockImplementation(() => void replaced.push(written.previous));
    signal();
    signal.set(2);
    signal.set(3);
    expect([replaced, written.previous]).toEqual([[1, 2], undefined]);

    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.resetModules();
    try {
      const { NODE: key } = await import('../node/node.symbol');
      const { writableComputed: create } = await import('./writable-computed');
      const built = create((): number => { throw new Error('failed'); });
      expect(() => built()).toThrow('failed');
      built.set(2);
      expect(built()).toBe(2);
      expect(Object.keys((built as unknown as typeof value)(key).written)).toEqual(Object.keys(new Signal.State(undefined)));
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
