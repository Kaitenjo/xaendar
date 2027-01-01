import { loadSignals } from '@xaendar/signals';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi, type MockInstance } from 'vitest';
import type { _ResourceEntry, _ServerResource } from '../../types/server-resource.type';
import { setReactivityHost } from '../../utils/reactivity-host/reactivity-host.util';
import { effect } from '../effect/effect';
import { NODE } from '../node/node.symbol';
import { signal } from '../signal/signal';
import type { EffectOptions } from '../types/effect-options.type';
import type { EffectOwner } from '../types/effect-owner.type';
import type { ReadonlyResource, Resource, ResourceLoaderContext, ResourceOptions } from '../types/resource.type';
import { _serveResource, _streamedKeyOf, _toServerResource, _transferResource, resource } from './resource';

loadSignals();

/**
 * Waits for the microtasks queued so far, the runs of the effects and the promises settled included.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * A promise the spec settles by hand.
 */
function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Value>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * An owner whose effects start only when the spec says, as a component not connected yet keeps them.
 */
function laterOwner() {
  const kept = new Array<{ fn: NoArgsVoidFunction, options?: EffectOptions, dispose?: NoArgsVoidFunction }>();
  return {
    kept,
    effect(fn: NoArgsVoidFunction, options?: EffectOptions): NoArgsVoidFunction {
      const entry: (typeof kept)[number] = { fn, options };
      kept.push(entry);
      return () => entry.dispose?.();
    },
    start(): void {
      for (const entry of kept) {
        entry.dispose = effect(entry.fn, entry.options);
      }
    },
    stop(): void {
      for (const entry of kept) {
        entry.dispose?.();
      }
    }
  };
}

const disposers = new Array<Disposable>();

/**
 * Keeps a resource created without owner, disposed after the test.
 */
function standalone<Created extends Disposable>(created: Created): Created {
  disposers.push(created);
  return created;
}

afterEach(() => {
  for (const created of disposers.splice(0)) {
    created[Symbol.dispose]();
  }
});

describe('resource', () => {
  it('asks for its owner, `null` being written on purpose', () => {
    // @ts-expect-error the options hold the owner
    expect(() => resource(() => 1, () => 1)).toThrow(TypeError);
    // @ts-expect-error `{}` forgets the owner
    standalone(resource(() => 1, () => 1, {}));
    // @ts-expect-error a default value does not stand for it
    standalone(resource(() => 1, () => 1, { defaultValue: 0 }));
    standalone(resource(() => 1, () => 1, { owner: null }));
  });

  it('loads at once without owner, a synchronous value resolving it at once', () => {
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => params * 2);
    const doubled = standalone(resource(() => 21, loader, { owner: null }));

    expect([doubled(), doubled.get(), doubled.status(), doubled.isLoading(), doubled.hasValue(), doubled.error()]).toEqual([42, 42, 'resolved', false, true, undefined]);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader.mock.calls[0][0]).toEqual({ params: 21, abortSignal: expect.any(AbortSignal), reloading: false });
    expect(loader.mock.calls[0][0].abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('is loading while the promise of its loader waits, its default value given meanwhile', async () => {
    const load = deferred<string>();
    const name = standalone(resource(() => 1, () => load.promise, { owner: null, defaultValue: 'none' }));
    expectTypeOf(name()).toEqualTypeOf<string>();

    expect([name(), name.status(), name.isLoading(), name.hasValue()]).toEqual(['none', 'loading', true, true]);
    load.resolve('Ada');
    await flush();
    expect([name(), name.status(), name.isLoading()]).toEqual(['Ada', 'resolved', false]);
  });

  it('loads again when its params change, aborting the run superseded and dropping what it gives', async () => {
    const id = signal(1);
    const runs = new Array<{ params: number, signal: AbortSignal, load: ReturnType<typeof deferred<string>> }>();
    const user = standalone(resource(() => id(), ({ params, abortSignal }) => {
      const load = deferred<string>();
      runs.push({ params, signal: abortSignal, load });
      return load.promise;
    }, { owner: null }));
    expectTypeOf(user()).toEqualTypeOf<string | undefined>();

    id.set(2);
    await flush();
    expect(runs.map(run => [run.params, run.signal.aborted])).toEqual([[1, true], [2, false]]);
    runs[0].load.resolve('old');
    await flush();
    expect([user(), user.status()]).toEqual([undefined, 'loading']);
    runs[1].load.resolve('new');
    await flush();
    expect([user(), user.status()]).toEqual(['new', 'resolved']);
    // A rejection of a run aborted is dropped too
    id.set(3);
    await flush();
    id.set(4);
    await flush();
    runs[2].load.reject(new Error('aborted'));
    runs[3].load.resolve('four');
    await flush();
    expect([user(), user.status(), user.error()]).toEqual(['four', 'resolved', undefined]);
  });

  it('tells its readers of each change, as one signal', async () => {
    const id = signal(1);
    const load = deferred<string>();
    const user = standalone(resource(() => id(), () => load.promise, { owner: null }));
    const seen = new Array<string>();
    const stop = effect(() => {
      seen.push(`${user.status()}:${user()}`);
    });

    load.resolve('Ada');
    await flush();
    expect(seen).toEqual(['loading:undefined', 'resolved:Ada']);
    stop();
  });

  it('loads nothing while its params are undefined, going back to its default value', async () => {
    const id = signal<number | undefined>(undefined);
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => `user ${params}`);
    const user = standalone(resource(() => id(), loader, { owner: null, defaultValue: 'nobody' }));

    expect([user(), user.status(), user.reload()]).toEqual(['nobody', 'idle', false]);
    expect(loader).not.toHaveBeenCalled();
    id.set(1);
    await flush();
    expect([user(), user.status()]).toEqual(['user 1', 'resolved']);
    id.set(undefined);
    await flush();
    expect([user(), user.status(), user.error()]).toEqual(['nobody', 'idle', undefined]);
    // Again idle: nothing to tell
    const version = (user as unknown as (key: symbol) => Signal.State<undefined>)(NODE);
    const set = vi.spyOn(version, 'set');
    id.set(undefined);
    await flush();
    expect(set).not.toHaveBeenCalled();
  });

  it('aborts the run in progress when its params become undefined', async () => {
    const id = signal<number | undefined>(1);
    let aborted: AbortSignal | undefined;
    const user = standalone(resource(() => id(), ({ abortSignal }) => {
      aborted = abortSignal;
      return new Promise<string>(() => undefined);
    }, { owner: null }));

    id.set(undefined);
    await flush();
    expect([aborted!.aborted, user.status()]).toEqual([true, 'idle']);
  });

  it('keeps its last value in error, the error read apart, whether the loader throws or rejects', async () => {
    const id = signal(1);
    const failure = new Error('down');
    let failing: 'throw' | 'reject' | undefined;
    const user = standalone(resource(() => id(), ({ params }) => {
      if (failing === 'throw') {
        throw failure;
      }

      return failing === 'reject' ? Promise.reject(failure) : `user ${params}`;
    }, { owner: null }));

    failing = 'throw';
    user.reload();
    expect([user(), user.status(), user.error(), user.isLoading()]).toEqual(['user 1', 'error', failure, false]);
    failing = undefined;
    user.reload();
    expect([user(), user.status(), user.error()]).toEqual(['user 1', 'resolved', undefined]);
    failing = 'reject';
    user.reload();
    await flush();
    expect([user(), user.status(), user.error()]).toEqual(['user 1', 'error', failure]);
    // The value of new params is the default one while they load, and stays so when they fail
    id.set(2);
    await flush();
    expect([user(), user.status(), user.error()]).toEqual([undefined, 'error', failure]);
    // Loaded again by new params, or the same params once in error
    failing = undefined;
    id.set(1);
    await flush();
    expect([user(), user.status()]).toEqual(['user 1', 'resolved']);
  });

  it('is in error when its params throw, loading again once what they read changes', async () => {
    const id = signal(0);
    const failure = new Error('no id');
    let aborted: AbortSignal | undefined;
    const user = standalone(resource(() => {
      if (id() === 0) {
        throw failure;
      }

      return id();
    }, ({ params, abortSignal }) => {
      aborted = abortSignal;
      return params === 1 ? new Promise<string>(() => undefined) : `user ${params}`;
    }, { owner: null }));

    expect([user.status(), user.error()]).toEqual(['error', failure]);
    id.set(1);
    await flush();
    expect(user.status()).toBe('loading');
    id.set(0);
    await flush();
    expect([user.status(), aborted!.aborted]).toEqual(['error', true]);
    id.set(2);
    await flush();
    expect([user(), user.status()]).toEqual(['user 2', 'resolved']);
  });

  it('loads the same params again with reload(), its value kept meanwhile and the run in progress aborted', async () => {
    const runs = new Array<{ context: ResourceLoaderContext<string>, load: ReturnType<typeof deferred<number>> }>();
    const count = standalone(resource(() => 'items', context => {
      const load = deferred<number>();
      runs.push({ context, load });
      return load.promise;
    }, { owner: null }));

    runs[0].load.resolve(1);
    await flush();
    expect(count.reload()).toBe(true);
    expect([count(), count.status(), count.isLoading()]).toEqual([1, 'reloading', true]);
    expect(runs[1].context.params).toBe('items');
    expect(count.reload()).toBe(true);
    expect(runs[1].context.abortSignal.aborted).toBe(true);
    runs[2].load.resolve(2);
    await flush();
    expect([count(), count.status()]).toEqual([2, 'resolved']);
  });

  it('is loading during a reload() while no load succeeded, its value the default one, and reloading once one did', async () => {
    const loads = new Array<ReturnType<typeof deferred<string[]>>>();
    const id = signal(1);
    const users = standalone(resource(() => id(), () => {
      const load = deferred<string[]>();
      loads.push(load);
      return load.promise;
    }, { owner: null, defaultValue: [] }));
    const seen: unknown[] = [];
    const reload = (): void => {
      users.reload();
      seen.push([users.status(), users()]);
    };

    reload();
    loads[1].reject(new Error('down'));
    await flush();
    reload();
    loads[2].resolve([]);
    await flush();
    reload();
    loads[3].reject(new Error('down'));
    await flush();
    reload();
    id.set(2);
    await flush();
    loads[5].reject(new Error('down'));
    await flush();
    reload();
    users.set(['Ada']);
    reload();
    expect(seen).toEqual([['loading', []], ['loading', []], ['reloading', []], ['reloading', []], ['loading', []], ['reloading', ['Ada']]]);
  });

  it('tells its loader of a reload() alone, whatever the status', async () => {
    const id = signal(1);
    const told = new Array<boolean>();
    let fails = true;
    const rows = standalone(resource(() => id(), ({ params, reloading }) => {
      told.push(reloading);
      return fails ? Promise.reject(new Error('down')) : Promise.resolve(params);
    }, { owner: null, keepValue: true }));
    await flush();
    rows.reload();
    await flush();
    fails = false;
    rows.reload();
    rows.reload();
    await flush();
    id.set(2);
    await flush();
    rows.reload();
    await flush();
    expect(told).toEqual([false, true, true, true, false, true]);
  });

  it('runs the loader of reload() untracked', () => {
    const other = signal(0);
    let reads = 0;
    const count = standalone(resource(() => 'items', () => other(), { owner: null }));
    const stop = effect(() => {
      reads++;
      count.reload();
    });

    other.set(1);
    expect(reads).toBe(1);
    stop();
  });

  it('sets a local value, aborting the run in progress, and derives one with update()', async () => {
    const load = deferred<string[]>();
    let aborted: AbortSignal | undefined;
    const todos = standalone(resource(() => 'todos', ({ abortSignal }) => {
      aborted = abortSignal;
      return load.promise;
    }, { owner: null, defaultValue: [] }));

    todos.set(['write']);
    expect([todos(), todos.status(), aborted!.aborted]).toEqual([['write'], 'local', true]);
    load.resolve(['old']);
    await flush();
    expect(todos()).toEqual(['write']);
    todos.update(list => [...list, 'test']);
    expect([todos(), todos.status()]).toEqual([['write', 'test'], 'local']);
    // Not loaded again for the same params
    const version = (todos as unknown as (key: symbol) => Signal.State<undefined>)(NODE);
    expect(version).toBeInstanceOf(Signal.State);
  });

  it('loads nothing again when params read other signals giving the same params, loading or set', async () => {
    const other = signal(0);
    const load = deferred<string>();
    const loader = vi.fn(() => load.promise);
    const user = standalone(resource(() => (other(), 1), loader, { owner: null }));

    other.set(1);
    await flush();
    expect([loader.mock.calls.length, user.status()]).toEqual([1, 'loading']);
    user.set('Ada');
    other.set(2);
    await flush();
    expect([loader.mock.calls.length, user(), user.status()]).toEqual([1, 'Ada', 'local']);
  });

  it('retries an error by reload() or other params only, never for the same params read again', async () => {
    const other = signal(0);
    const id = signal(1);
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => Promise.reject(new Error(`down ${params}`)));
    const user = standalone(resource(() => (other(), id()), loader, { owner: null }));
    await flush();
    other.set(1);
    await flush();
    expect([loader.mock.calls.length, user.status()]).toEqual([1, 'error']);
    user.reload();
    await flush();
    id.set(2);
    await flush();
    expect([loader.mock.calls.length, (user.error() as Error).message]).toEqual([3, 'down 2']);
  });

  it('loads nothing by reload() once its params threw, and loads them again once they come back', async () => {
    const id = signal(1);
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => params * 10);
    const user = standalone(resource(() => {
      if (id() === 2) {
        throw new Error('no params');
      }

      return 1;
    }, loader, { owner: null }));

    id.set(2);
    await flush();
    expect([user.status(), user.reload(), loader.mock.calls.length]).toEqual(['error', false, 1]);
    id.set(3);
    await flush();
    expect([user(), user.status(), loader.mock.calls.length]).toEqual([10, 'resolved', 2]);
  });

  it('lets the abort listeners of a run write the resource, what they write winning', async () => {
    const id = signal(1);
    const signals = new Array<AbortSignal>();
    let onAbort: (() => void) | undefined;
    const loader = vi.fn(({ abortSignal }: ResourceLoaderContext<number>) => {
      signals.push(abortSignal);
      abortSignal.addEventListener('abort', () => onAbort?.());
      return new Promise<string>(() => undefined);
    });

    // Disposed by a listener while new params start: the loader is not called for them
    const disposed = resource(() => id(), loader, { owner: null });
    onAbort = () => disposed[Symbol.dispose]();
    id.set(2);
    await flush();
    expect([loader.mock.calls.length, disposed.status()]).toEqual([1, 'idle']);

    // A reload started by a listener while new params start is aborted with the resource
    onAbort = undefined;
    const reloaded = resource(() => id(), loader, { owner: null });
    onAbort = () => {
      onAbort = undefined;
      reloaded.reload();
    };
    id.set(3);
    await flush();
    reloaded[Symbol.dispose]();
    expect(signals.slice(1).map(signal => signal.aborted)).toEqual([true, true]);

    // A value set by a listener of the run the disposal interrupts stays
    signals.length = 0;
    const fallback = resource(() => 1, loader, { owner: null });
    onAbort = () => fallback.set('fallback');
    fallback[Symbol.dispose]();
    expect([fallback(), fallback.status(), fallback.isLoading()]).toEqual(['fallback', 'local', false]);
  });

  it('loads nothing for params equal to the ones loaded, by its equals', async () => {
    const page = signal({ index: 1, size: 10 });
    const loader = vi.fn(({ params }: ResourceLoaderContext<{ index: number }>) => params.index);
    const rows = standalone(resource(() => page(), loader, { owner: null, equals: (a, b) => a.index === b.index }));

    page.set({ index: 1, size: 20 });
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    page.set({ index: 2, size: 20 });
    await flush();
    expect([loader.mock.calls.length, rows()]).toEqual([2, 2]);
  });

  it('is disposed with [Symbol.dispose](), aborting the run in progress and loading nothing again', async () => {
    const id = signal(1);
    let aborted: AbortSignal | undefined;
    const loader = vi.fn(({ abortSignal }: ResourceLoaderContext<number>) => {
      aborted = abortSignal;
      return new Promise<string>(() => undefined);
    });
    const user = resource(() => id(), loader, { owner: null });

    let notified = 0;
    const stop = effect(() => {
      user.status();
      notified++;
    });

    user[Symbol.dispose]();
    // The run interrupted gives back the status it had without it: never `loading` for good
    expect([aborted!.aborted, user.status(), user.isLoading()]).toEqual([true, 'idle', false]);
    id.set(2);
    await flush();
    expect([loader.mock.calls.length, user.reload(), notified]).toEqual([1, false, 2]);
    stop();
  });

  it('goes back to the status it had before a reload() interrupted, its value and its error kept', async () => {
    let failing = false;
    const loads = new Array<ReturnType<typeof deferred<string>>>();
    const loader = vi.fn(() => {
      if (failing) {
        throw new Error('down');
      }

      const load = deferred<string>();
      loads.push(load);
      return load.promise;
    });
    const resolved = resource(() => 1, loader, { owner: null });
    loads[0].resolve('Ada');
    await flush();
    resolved.reload();
    resolved.reload();
    resolved[Symbol.dispose]();
    expect([resolved(), resolved.status()]).toEqual(['Ada', 'resolved']);

    const local = resource(() => 1, loader, { owner: null });
    local.set('Grace');
    local.reload();
    local[Symbol.dispose]();
    expect([local(), local.status()]).toEqual(['Grace', 'local']);

    failing = true;
    const failed = resource(() => 1, loader, { owner: null, defaultValue: 'nobody' });
    failing = false;
    const error = failed.error();
    failed.reload();
    expect([failed.status(), failed.error()]).toEqual(['loading', undefined]);
    failed.reload();
    failed[Symbol.dispose]();
    expect([failed(), failed.status(), failed.error()]).toEqual(['nobody', 'error', error]);

    // A reload of a run loading new params holds the default value, as the loading it interrupts
    const loading = resource(() => 1, loader, { owner: null });
    loading.reload();
    loading[Symbol.dispose]();
    expect([loading(), loading.status()]).toEqual([undefined, 'idle']);
  });

  it('keeps a value set while its params are undefined, until params come', async () => {
    const on = signal(false);
    const other = signal(0);
    const loader = vi.fn(() => 'loaded');
    const user = standalone(resource(() => (other(), on() ? 1 : undefined), loader, { owner: null }));

    user.set('typed');
    other.set(1);
    await flush();
    expect([user(), user.status()]).toEqual(['typed', 'local']);
    on.set(true);
    await flush();
    expect([user(), user.status()]).toEqual(['loaded', 'resolved']);
    user.set('edited');
    on.set(false);
    await flush();
    // Params gone: the value set for the ones loaded goes with them
    expect([user(), user.status()]).toEqual([undefined, 'idle']);
  });

  it('aborts untracked, so that the abort listeners of the loader add no dependency to the caller', async () => {
    const heard = signal(0);
    const user = standalone(resource(() => 1, ({ abortSignal }) => {
      abortSignal.addEventListener('abort', () => heard());
      return new Promise<string>(() => undefined);
    }, { owner: null }));
    let runs = 0;
    const stop = effect(() => {
      runs++;
      user.set('local');
    });

    heard.set(1);
    await flush();
    expect(runs).toBe(1);
    stop();
  });

  it('starts with the effects of its owner, and is aborted when they are disposed', async () => {
    const owner = laterOwner();
    const id = signal(1);
    let aborted: AbortSignal | undefined;
    const loader = vi.fn(({ abortSignal }: ResourceLoaderContext<number>) => {
      aborted = abortSignal;
      return new Promise<string>(() => undefined);
    });
    const user = resource(() => id(), loader, { owner });

    expect([user.status(), user.reload(), loader.mock.calls.length]).toEqual(['idle', false, 0]);
    owner.start();
    expect([user.status(), loader.mock.calls.length]).toEqual(['loading', 1]);
    owner.stop();
    expect([aborted!.aborted, user.reload()]).toEqual([true, false]);
    // Started again with the same params: the run was aborted, so it loads again
    owner.start();
    expect(loader).toHaveBeenCalledTimes(2);
    owner.stop();
  });

  it('does not load again the params it resolved when its owner starts it again', () => {
    const owner = laterOwner();
    const loader = vi.fn(() => 'Ada');
    const user = resource(() => 1, loader, { owner });

    owner.start();
    owner.stop();
    owner.start();
    expect([loader.mock.calls.length, user(), user.status()]).toEqual([1, 'Ada', 'resolved']);
    owner.stop();
  });

  it('does not load again the params of a reload() its owner interrupted, its value kept', async () => {
    const owner = laterOwner();
    const loads = new Array<ReturnType<typeof deferred<string>>>();
    const loader = vi.fn(() => {
      const load = deferred<string>();
      loads.push(load);
      return load.promise;
    });
    const user = resource(() => 1, loader, { owner });

    owner.start();
    loads[0].resolve('Ada');
    await flush();
    user.reload();
    owner.stop();
    owner.start();
    expect([loader.mock.calls.length, user(), user.status()]).toEqual([2, 'Ada', 'resolved']);
    owner.stop();
  });

  describe('keepValue', () => {
    /**
     * Creates a resource with `keepValue` whose loads the spec settles, and the journal of what its readers see.
     */
    function keeping(first: number | undefined, options: Partial<ResourceOptions<number, string[]>> = {}) {
      const id = signal(first);
      const loads = new Array<ReturnType<typeof deferred<string[]>>>();
      const rows = standalone(resource(() => id(), () => {
        const load = deferred<string[]>();
        loads.push(load);
        return load.promise;
      }, { owner: null, keepValue: true, ...options }));
      const seen: string[] = [];
      disposers.push({ [Symbol.dispose]: effect(() => void seen.push(`${rows.status()} ${rows()?.join() ?? '-'}`)) });
      return {
        id,
        rows,
        seen,
        loads,
        async settle(load: number, value: string[] | Error): Promise<void> {
          value instanceof Error ? loads[load].reject(value) : loads[load].resolve(value);
          await flush();
        },
        async open(next: number | undefined): Promise<void> {
          id.set(next);
          await flush();
        }
      };
    }

    it('keeps the value of the params before while new ones load', async () => {
      const { rows, seen, settle, open } = keeping(1);
      await settle(0, ['a']);
      await open(2);
      expect([rows.isLoading(), rows.hasValue()]).toEqual([true, true]);
      await settle(1, ['b']);
      expect(seen).toEqual(['loading -', 'resolved a', 'reloading a', 'resolved b']);
    });

    it('is loading with its default value until a load succeeds, however many params come first', async () => {
      const { seen, settle, open } = keeping(1, { defaultValue: [] });
      await open(2);
      await open(3);
      await settle(2, ['c']);
      expect([...new Set(seen)]).toEqual(['loading ', 'resolved c']);
    });

    it('leaves no value of other params with the ones which fail, nor with the next ones', async () => {
      const { seen, settle, open } = keeping(1, { defaultValue: ['none'] });
      await settle(0, ['a']);
      await open(2);
      await settle(1, new Error('down'));
      await open(3);
      await settle(2, ['c']);
      expect(seen).toEqual(['loading none', 'resolved a', 'reloading a', 'error none', 'loading none', 'resolved c']);
    });

    it('goes back to its default value without params', async () => {
      const { seen, settle, open } = keeping(1);
      await settle(0, ['a']);
      await open(undefined);
      await open(2);
      expect(seen).toEqual(['loading -', 'resolved a', 'idle -', 'loading -']);
    });

    it('keeps a value set, and the one of the same params when their reload() fails', async () => {
      const { rows, seen, settle, open } = keeping(1);
      rows.set(['mine']);
      await open(2);
      await settle(1, ['b']);
      rows.reload();
      await settle(2, new Error('down'));
      expect(seen).toEqual(['loading -', 'reloading mine', 'resolved b', 'reloading b', 'error b']);
    });

    it('takes a reload() of params loading as their load, leaving no value of others when it fails', async () => {
      const { rows, seen, settle, open } = keeping(1);
      await settle(0, ['a']);
      await open(2);
      rows.reload();
      await settle(2, new Error('down'));
      expect(seen.slice(-2)).toEqual(['reloading a', 'error -']);
    });

    it('calls no loader for params equal to the ones loaded', async () => {
      const { rows, loads, settle, open } = keeping(1, { equals: (a, b) => a % 10 === b % 10 });
      await settle(0, ['a']);
      await open(11);
      expect([rows.status(), loads.length]).toEqual(['resolved', 1]);
    });

    it('tells no reloading for a loader giving its value at once', async () => {
      const id = signal(1);
      const rows = standalone(resource(() => id(), ({ params }) => params, { owner: null, keepValue: true }));
      const seen: string[] = [];
      const stop = effect(() => void seen.push(`${rows.status()} ${rows()}`));
      id.set(2);
      await flush();
      expect(seen).toEqual(['resolved 1', 'resolved 2']);
      stop();
    });

    it('keeps its value while its params throw, as without the option, and when they come back', async () => {
      const id = signal(1);
      const load = deferred<string>();
      const rows = standalone(resource(() => {
        if (id() === 0) {
          throw new Error('params');
        }

        return id();
      }, ({ params }) => params === 1 ? 'a' : load.promise, { owner: null, keepValue: true }));
      id.set(0);
      await flush();
      expect([rows.status(), rows()]).toEqual(['error', 'a']);
      id.set(2);
      await flush();
      expect([rows.status(), rows()]).toEqual(['reloading', 'a']);
    });

    it('is idle with its default value once its owner is destroyed while new params load, which load again', async () => {
      const owner = laterOwner();
      const { id, rows, settle } = keeping(1, { owner });
      owner.start();
      await settle(0, ['a']);
      id.set(2);
      await flush();
      owner.stop();
      expect([rows.status(), rows()]).toEqual(['idle', undefined]);
      owner.start();
      expect([rows.status(), rows()]).toEqual(['loading', undefined]);
      await settle(2, ['b']);
      expect([rows.status(), rows()]).toEqual(['resolved', ['b']]);
      owner.stop();
    });
  });

  it('is disposed ahead of its owner by [Symbol.dispose]()', () => {
    const owner = laterOwner();
    let aborted: AbortSignal | undefined;
    const user = resource(() => 1, ({ abortSignal }) => {
      aborted = abortSignal;
      return new Promise<string>(() => undefined);
    }, { owner });

    owner.start();
    user[Symbol.dispose]();
    expect(aborted!.aborted).toBe(true);
  });

  it('is a function inheriting its methods from a prototype shared by every resource', () => {
    const first = standalone(resource(() => 1, () => 1, { owner: null }));
    const second = standalone(resource(() => 2, () => 2, { owner: null }));

    expect(Object.getPrototypeOf(first)).toBe(Object.getPrototypeOf(second));
    expect(Reflect.ownKeys(first).filter(key => !['length', 'name'].includes(key as string))).toEqual([]);
    expect((first as unknown as (key: unknown) => unknown)(Symbol('other'))).toBe(1);
    const readonly = first.asReadonly();
    expect(readonly).toBe(first);
    expectTypeOf(readonly).toEqualTypeOf<ReadonlyResource<number | undefined>>();
    // @ts-expect-error a read-only resource has no set
    expect(typeof readonly.set).toBe('function');
  });

  it('narrows its value with hasValue()', () => {
    const user = standalone(resource(() => 1, () => ({ name: 'Ada' }), { owner: null }));
    if (user.hasValue()) {
      expectTypeOf(user()).toEqualTypeOf<{ name: string }>();
    }

    expect(user.hasValue()).toBe(true);
  });

  it('stays a resource where hasValue() is false, its value typed without `undefined` or as `any` too', () => {
    const optional = standalone(resource(() => undefined, () => 1, { owner: null }));
    const withDefault = standalone(resource(() => undefined, () => [1], { owner: null, defaultValue: [] }));
    const untyped = standalone(resource(() => undefined, () => JSON.parse('1'), { owner: null }));
    const readonly = withDefault.asReadonly();
    expect(optional.hasValue() ? optional().toFixed() : optional.status()).toBe('idle');
    expect(withDefault.hasValue() ? withDefault().length : withDefault.reload()).toBe(0);
    expect(untyped.hasValue() ? untyped().name : untyped.status()).toBe('idle');
    expect(readonly.hasValue() ? readonly().length : readonly.status()).toBe(0);
    if (!optional.hasValue()) {
      expectTypeOf(optional).toEqualTypeOf<Resource<number | undefined>>();
    }
  });
});

describe('resource rendered on the server', () => {
  it('gives the error itself, even one that is no Error, which the server turns into its text', async () => {
    const owner = laterOwner();
    let served: _ServerResource | undefined;
    setReactivityHost({ effect: () => () => undefined, resource: (taken: _ServerResource) => {
      served = taken;
      return () => taken.onCleanup();
    } });
    try {
      resource(() => 1, (): Promise<string> => Promise.reject('refused'), { owner, key: 'text' });
    } finally {
      setReactivityHost(undefined);
    }

    await _serveResource(served!);
    expect(_transferResource(served!)).toEqual(['text', undefined, 'refused']);
  });

  it('transfers nothing for the params whose key function gives undefined once they are loaded', async () => {
    const owner = laterOwner();
    const served = new Array<_ServerResource>();
    setReactivityHost({ effect: () => () => undefined, resource: (taken: _ServerResource) => {
      served.push(taken);
      return () => taken.onCleanup();
    } });
    // The loader tells which params not to share, as a response to a request authenticated by cookies
    const private_ = new WeakSet<object>();
    try {
      resource(() => ({ id: 1 }), ({ params }) => {
        private_.add(params);
        return 'mine';
      }, { owner, key: params => private_.has(params) ? undefined : `user:${params.id}` });
    } finally {
      setReactivityHost(undefined);
    }

    _serveResource(served[0]);
    expect(_transferResource(served[0])).toBeUndefined();
  });

  it('gives its key while it loads with `stream`, warning when it has none, and itself as the host received it', () => {
    const owner = laterOwner();
    const served = new Array<_ServerResource>();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    setReactivityHost({ effect: () => () => undefined, resource: (taken: _ServerResource) => {
      served.push(taken);
      return () => taken.onCleanup();
    } });
    const loader = () => new Promise<string>(() => undefined);
    try {
      const user = resource(() => 1, loader, { owner, key: id => `user:${id}`, stream: true });
      expect(_toServerResource(user)).toBe(served[0]);
      resource(() => 1, loader, { owner, key: 'awaited' });
      resource(() => 1, () => 'loaded', { owner, key: 'settled', stream: true });
      resource(() => 1, loader, { owner, stream: true });
    } finally {
      setReactivityHost(undefined);
    }

    served.forEach(_serveResource);
    expect(served.slice(0, 3).map(_streamedKeyOf)).toEqual(['user:1', undefined, undefined]);
    expect(warn).not.toHaveBeenCalled();
    expect(_streamedKeyOf(served[3])).toBeUndefined();
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('has no `key`'));
    warn.mockRestore();
  });

  it('tells the server whether it started, so that one without params is started again once they come', () => {
    const served = new Array<_ServerResource>();
    setReactivityHost({ effect: () => () => undefined, resource: (taken: _ServerResource) => {
      served.push(taken);
      return () => taken.onCleanup();
    } });
    const owner = laterOwner();
    const id = signal<number | undefined>(undefined);
    let user: Resource<string | undefined>;
    try {
      user = resource(id, ({ params }) => `user ${params}`, { owner });
      resource(() => id()!.toFixed(), ({ params }) => `throwing ${params}`, { owner });
    } finally {
      setReactivityHost(undefined);
    }

    expect(served.map(_serveResource)).toEqual([false, false]);
    id.set(1);
    expect(served.map(_serveResource)).toEqual([true, true]);
    expect(user()).toBe('user 1');
  });

  it('is given to the host of a server with its owner, which starts it, waits for it and reads its entry', async () => {
    const taken = new Array<[_ServerResource, EffectOwner]>();
    setReactivityHost({ effect: () => () => undefined, resource: (served: _ServerResource, owner: EffectOwner) => {
      taken.push([served, owner]);
      return () => served.onCleanup();
    } });
    const owner = laterOwner();
    const load = deferred<string>();
    let aborted: AbortSignal | undefined;
    let user: Resource<string | undefined>;
    let set: Resource<string | undefined>;
    let keyless: Resource<string | undefined>;
    let standaloneUser: Resource<string | undefined>;
    let hanging: Resource<string | undefined>;
    try {
      user = resource(() => 1, () => load.promise, { owner, key: id => `user:${id}` });
      set = resource(() => 1, () => 'loaded', { owner, key: 'set' });
      keyless = resource(() => 1, () => 'keyless', { owner });
      standaloneUser = resource(() => 1, () => 'standalone', { owner: null });
      hanging = resource(() => 1, ({ abortSignal }) => {
        aborted = abortSignal;
        return new Promise<string>(() => undefined);
      }, { owner });
    } finally {
      setReactivityHost(undefined);
    }

    // Without owner it runs as an effect, which the server never runs: it stays idle
    expect([taken.length, owner.kept.length, standaloneUser(), standaloneUser.status()]).toEqual([4, 0, undefined, 'idle']);
    standaloneUser[Symbol.dispose]();
    const [[served, servedOwner], [setServed], [keylessServed], [hangingServed]] = taken;
    expect(servedOwner).toBe(owner);
    expect(_transferResource(served)).toBeUndefined();
    const run = _serveResource(served)!;
    expect([user.status(), _transferResource(served)]).toEqual(['loading', undefined]);
    load.resolve('Ada');
    await run;
    expect(_transferResource(served)).toEqual(['user:1', 'Ada']);
    expect(_serveResource(setServed)).toBe(true);
    set.set('local');
    expect(_transferResource(setServed)).toEqual(['set', 'local']);
    _serveResource(keylessServed);
    expect([keyless(), _transferResource(keylessServed)]).toEqual(['keyless', undefined]);

    // The page over: what still loads is aborted, what settled stays; the disposer is the one the host gave
    _serveResource(hangingServed);
    served.dispose();
    hanging[Symbol.dispose]();
    expect([aborted!.aborted, hanging.status(), user.status()]).toEqual([true, 'idle', 'resolved']);
  });
});

describe('resource adopting the value of a server', () => {
  /**
   * An owner whose effects run at once, as a component started.
   */
  const owner: EffectOwner = { effect: (fn, options) => effect(fn, options) };

  /**
   * Creates a resource while a host gives the values a server loaded, by key.
   *
   * @returns The resource, and what tells it the value still to come.
   */
  function adopting(values: Record<string, _ResourceEntry | 'pending'>, create: () => Resource<string | undefined>) {
    let settle!: (entry: _ResourceEntry | undefined) => void;
    const adoptResource = vi.fn((_owner: EffectOwner, readKey: () => string | undefined, told: typeof settle) => {
      settle = told;
      return values[readKey()!];
    });
    setReactivityHost({ adoptResource });
    try {
      return { user: standalone(create()), settle, adoptResource };
    } finally {
      setReactivityHost(undefined);
    }
  }

  it('starts from the value or the error the host gives for its key, without calling its loader', () => {
    const loader = vi.fn(() => 'loaded');
    const { user, adoptResource } = adopting({ 'user:1': ['Ada'] }, () => resource(() => 1, loader, { owner, key: id => `user:${id}` }));
    expect([user(), user.status(), adoptResource.mock.calls[0][0]]).toEqual(['Ada', 'resolved', owner]);

    const { user: failed } = adopting({ failed: ['nobody', 'down'] }, () => resource(() => 1, loader, { owner, key: 'failed' }));
    expect([failed(), failed.status(), (failed.error() as Error).message, loader.mock.calls.length]).toEqual(['nobody', 'error', 'down', 0]);
    // Retried as any error, by reload()
    failed.reload();
    expect(failed()).toBe('loaded');
  });

  it('keeps with `keepValue` the value the server loaded, and shows a loading for params coming before it arrived', async () => {
    const id = signal(1);
    const create = () => resource(() => id(), () => new Promise<string>(() => undefined), { owner, key: params => `user:${params}`, keepValue: true });
    const { user } = adopting({ 'user:1': ['Ada'] }, create);
    const { user: streamed } = adopting({ 'user:1': 'pending' }, create);
    id.set(2);
    await flush();
    expect([user.status(), user()]).toEqual(['reloading', 'Ada']);
    expect([streamed.status(), streamed()]).toEqual(['loading', undefined]);
  });

  describe('a failure nothing reads', () => {
    const message = 'Xaendar: a resource failed, and nothing reads its error() nor its status():';
    const down = new Error('down');
    let written: MockInstance<typeof console.error>;

    beforeEach(() => {
      written = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      written.mockRestore();
      vi.unstubAllGlobals();
      vi.resetModules();
    });

    /**
     * Creates a resource whose loads fail, read by an effect as the given function does.
     */
    function failing(read: (user: Resource<string | undefined>) => unknown, options: Partial<ResourceOptions<number, string>> = {}) {
      const user = standalone(resource(() => 1, () => Promise.reject<string>(down), { owner: null, ...options }));
      disposers.push({ [Symbol.dispose]: effect(() => void read(user)) });
      return user;
    }

    it('is written on the console once, for a resource read through its value', async () => {
      failing(user => [user(), user.isLoading(), user.hasValue()], { owner });
      await flush();
      await flush();
      expect(written.mock.calls).toEqual([[message, down]]);
    });

    it('is written for params that throw, and for the error the server gave', async () => {
      standalone(resource(() => {
        throw down;
      }, () => 1, { owner: null }));
      adopting({ user: [undefined, 'down'] }, () => resource(() => 1, () => 'Ada', { owner, key: 'user' }));
      await flush();
      expect(written.mock.calls).toEqual([[message, down], [message, new Error('down')]]);
    });

    it('is not written when something read the status or the error', async () => {
      failing(user => user.status());
      failing(user => user.error());
      await flush();
      await flush();
      expect(written).not.toHaveBeenCalled();
    });

    it('is not written for a resource loading again, or disposed, meanwhile', async () => {
      let fail = true;
      const load = () => {
        if (fail) {
          throw down;
        }

        return 'Ada';
      };
      const user = standalone(resource(() => 1, load, { owner: null }));
      resource(() => 1, load, { owner: null })[Symbol.dispose]();
      fail = false;
      user.reload();
      await flush();
      expect([user(), written.mock.calls]).toEqual(['Ada', []]);
    });

    it('is not written on a server, which hands its error to the browser', async () => {
      let served!: _ServerResource;
      setReactivityHost({ resource: given => {
        served = given;
        return () => undefined;
      } });
      try {
        resource(() => 1, () => {
          throw down;
        }, { owner });
        _serveResource(served);
        await flush();
        expect(written).not.toHaveBeenCalled();
      } finally {
        setReactivityHost(undefined);
      }
    });

    it('is not written in production', async () => {
      vi.stubGlobal('__XAENDAR_DEV__', false);
      vi.resetModules();
      const production = await import('./resource');
      const user = production.resource(() => 1, () => {
        throw down;
      }, { owner: null });
      await flush();
      expect([written.mock.calls, user.status(), user.error()]).toEqual([[], 'error', down]);
      user[Symbol.dispose]();
    });
  });

  it('asks the host for a key and an owner only, and loads what it does not give', () => {
    const loader = vi.fn(() => 'loaded');
    expect(adopting({}, () => resource(() => 1, loader, { owner })).adoptResource).not.toHaveBeenCalled();
    expect(adopting({ user: ['Ada'] }, () => resource(() => 1, loader, { owner: null, key: 'user' })).adoptResource).not.toHaveBeenCalled();
    const { user, adoptResource } = adopting({}, () => resource(() => 1, loader, { owner, key: 'user' }));
    expect([adoptResource.mock.calls.length, user(), loader.mock.calls.length]).toEqual([1, 'loaded', 3]);
  });

  it('waits for a value still to come as for its loader, loading by itself when it does not', () => {
    const loader = vi.fn(() => 'loaded');
    const create = () => resource(() => 1, loader, { owner, key: 'user' });
    const arriving = adopting({ user: 'pending' }, create);
    expect([arriving.user(), arriving.user.status()]).toEqual([undefined, 'loading']);
    arriving.settle(['Ada']);
    expect([arriving.user(), arriving.user.status(), loader.mock.calls.length]).toEqual(['Ada', 'resolved', 0]);

    const missing = adopting({ user: 'pending' }, create);
    missing.settle(undefined);
    expect([missing.user(), loader.mock.calls.length]).toEqual(['loaded', 1]);
  });

  it('gives the host what runs it again when its first run found no params, to take the value once they come', async () => {
    const loader = vi.fn(() => 'loaded');
    const id = signal<number | undefined>(undefined);
    const retries = new Array<() => void>();
    const adoptLater = vi.fn((_owner: EffectOwner, retry: () => void) => {
      retries.push(retry);
    });
    setReactivityHost({ adoptResource: (_owner, readKey) => readKey() === 'user:1' ? ['Ada'] : undefined, adoptLater });
    try {
      const create = (options: ResourceOptions<number, string>) => standalone(resource(id, loader, options));
      const user = create({ owner, key: params => `user:${params}` });
      const disposed = create({ owner, key: 'disposed' });
      const throwing = standalone(resource(() => id()!.toFixed(), loader, { owner, key: params => `user:${params}` }));
      create({ owner });
      create({ owner: null, key: 'user:1' });
      standalone(resource(() => 2, loader, { owner, key: 'started' }));
      expect(adoptLater.mock.calls.map(([given]) => given)).toEqual([owner, owner, owner]);
      expect(loader).toHaveBeenCalledOnce();

      retries.forEach(retry => retry());
      expect([user.status(), throwing.status()]).toEqual(['idle', 'error']);
      id.set(1);
      disposed[Symbol.dispose]();
      // In the run of another effect, as a component hydrating in a block: never a dependency of it
      const around = vi.fn(() => retries.forEach(retry => retry()));
      const stop = effect(around);
      expect([user(), throwing(), disposed.status(), loader.mock.calls.length]).toEqual(['Ada', 'Ada', 'idle', 1]);

      // Run already: the effect does not run again in its microtask, but for the one without key
      await flush();
      expect([user(), user.status(), around.mock.calls.length]).toEqual(['Ada', 'resolved', 1]);
      expect(loader).toHaveBeenCalledTimes(3);
      stop();
    } finally {
      setReactivityHost(undefined);
    }
  });

  it('drops the value arriving once it was set meanwhile', () => {
    const { user, settle } = adopting({ user: 'pending' }, () => resource(() => 1, () => 'loaded', { owner, key: 'user' }));
    user.set('local');
    settle(['Ada']);
    expect([user(), user.status()]).toEqual(['local', 'local']);
  });
});
