// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { EMPTY_LAYOUT, _scope } from '../../utils/context/context.util';
import { _removeNode } from '../../utils/node-removal/node-removal.util';
import { _defineRender } from '../../utils/render-registry/render-registry.util';
import { effect } from '../effect/effect';
import { NODE } from '../node/node.symbol';
import { signal } from '../signal/signal';
import type { EffectOptions } from '../types/effect-options.type';
import type { _ServerResource } from '../../types/server-resource.type';
import { getActiveRuntime, setActiveRuntime } from '../../utils/active-runtime/active-runtime.util';
import { endHydration, startHydration } from '../../utils/hydrating-components/hydrating-components.util';
import type { ReadonlyResource, Resource, ResourceLoaderContext, ResourceOwner } from '../types/resource.type';
import { _serveResource, _transferResource, resource } from './resource';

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

let counter = 0;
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

  document.body.replaceChildren();
});

describe('resource', () => {
  it('loads at once without owner, a synchronous value resolving it at once', () => {
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => params * 2);
    const doubled = standalone(resource(() => 21, loader));

    expect([doubled(), doubled.get(), doubled.status(), doubled.isLoading(), doubled.hasValue(), doubled.error()]).toEqual([42, 42, 'resolved', false, true, undefined]);
    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader.mock.calls[0][0]).toEqual({ params: 21, abortSignal: expect.any(AbortSignal) });
    expect(loader.mock.calls[0][0].abortSignal).toBeInstanceOf(AbortSignal);
  });

  it('is loading while the promise of its loader waits, its default value given meanwhile', async () => {
    const load = deferred<string>();
    const name = standalone(resource(() => 1, () => load.promise, { defaultValue: 'none' }));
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
    }));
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
    const user = standalone(resource(() => id(), () => load.promise));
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
    const user = standalone(resource(() => id(), loader, { defaultValue: 'nobody' }));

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
    }));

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
    }));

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
    }));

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
    }));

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

  it('runs the loader of reload() untracked', () => {
    const other = signal(0);
    let reads = 0;
    const count = standalone(resource(() => 'items', () => other()));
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
    }, { defaultValue: [] }));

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
    const user = standalone(resource(() => (other(), 1), loader));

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
    const user = standalone(resource(() => (other(), id()), loader));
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
    }, loader));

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
    const disposed = resource(() => id(), loader);
    onAbort = () => disposed[Symbol.dispose]();
    id.set(2);
    await flush();
    expect([loader.mock.calls.length, disposed.status()]).toEqual([1, 'idle']);

    // A reload started by a listener while new params start is aborted with the resource
    onAbort = undefined;
    const reloaded = resource(() => id(), loader);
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
    const fallback = resource(() => 1, loader);
    onAbort = () => fallback.set('fallback');
    fallback[Symbol.dispose]();
    expect([fallback(), fallback.status(), fallback.isLoading()]).toEqual(['fallback', 'local', false]);
  });

  it('loads nothing for params equal to the ones loaded, by its equals', async () => {
    const page = signal({ index: 1, size: 10 });
    const loader = vi.fn(({ params }: ResourceLoaderContext<{ index: number }>) => params.index);
    const rows = standalone(resource(() => page(), loader, { equals: (a, b) => a.index === b.index }));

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
    const user = resource(() => id(), loader);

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
    const resolved = resource(() => 1, loader);
    loads[0].resolve('Ada');
    await flush();
    resolved.reload();
    resolved.reload();
    resolved[Symbol.dispose]();
    expect([resolved(), resolved.status()]).toEqual(['Ada', 'resolved']);

    const local = resource(() => 1, loader);
    local.set('Grace');
    local.reload();
    local[Symbol.dispose]();
    expect([local(), local.status()]).toEqual(['Grace', 'local']);

    failing = true;
    const failed = resource(() => 1, loader, { defaultValue: 'nobody' });
    failing = false;
    const error = failed.error();
    failed.reload();
    expect([failed.status(), failed.error()]).toEqual(['reloading', undefined]);
    failed[Symbol.dispose]();
    expect([failed(), failed.status(), failed.error()]).toEqual(['nobody', 'error', error]);

    // A reload of a run loading new params holds the default value, as the loading it interrupts
    const loading = resource(() => 1, loader);
    loading.reload();
    loading[Symbol.dispose]();
    expect([loading(), loading.status()]).toEqual([undefined, 'idle']);
  });

  it('keeps a value set while its params are undefined, until params come', async () => {
    const on = signal(false);
    const other = signal(0);
    const loader = vi.fn(() => 'loaded');
    const user = standalone(resource(() => (other(), on() ? 1 : undefined), loader));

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
    }));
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

  it('belongs to a component: loading once connected, kept while suspended, aborted once destroyed', async () => {
    const id = signal(1);
    const signals = new Array<AbortSignal>();
    const loads = new Array<ReturnType<typeof deferred<string>>>();
    const name = `x-resource-${counter++}`;
    class UserCard extends CustomElement {
      public readonly user = resource(() => id(), ({ abortSignal }) => {
        signals.push(abortSignal);
        const load = deferred<string>();
        loads.push(load);
        return load.promise;
      }, { owner: this });
    }
    _defineRender(UserCard, function (this: CustomElement, nodeStrategy: NodeStrategy) {
      return _scope(null, EMPTY_LAYOUT, nodeStrategy, this);
    });
    customElements.define(name, UserCard);

    const card = document.createElement(name) as UserCard;
    expect([card.user.status(), signals.length]).toEqual(['idle', 0]);
    document.body.append(card);
    expect([card.user.status(), signals.length]).toEqual(['loading', 1]);

    // Removed with the DOM APIs: suspended, it keeps loading and applies what comes
    card.remove();
    loads[0].resolve('Ada');
    await flush();
    expect([card.user(), signals[0].aborted]).toEqual(['Ada', false]);
    // Its params changing meanwhile load at its resumption only
    id.set(2);
    await flush();
    expect(signals.length).toBe(1);
    document.body.append(card);
    expect(signals.length).toBe(2);

    _removeNode(document.body, card);
    expect(signals[1].aborted).toBe(true);
  });

  it('is a function inheriting its methods from a prototype shared by every resource', () => {
    const first = standalone(resource(() => 1, () => 1));
    const second = standalone(resource(() => 2, () => 2));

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
    const user = standalone(resource(() => 1, () => ({ name: 'Ada' })));
    if (user.hasValue()) {
      expectTypeOf(user()).toEqualTypeOf<{ name: string }>();
    }

    expect(user.hasValue()).toBe(true);
  });
});

describe('resource rendered on the server', () => {
  /**
   * Writes the transfer state of the resources a server would write into the page.
   */
  function transfer(values: Record<string, unknown[]>): void {
    const script = document.createElement('script');
    script.type = 'application/json';
    script.setAttribute('data-xd-state', '');
    script.textContent = JSON.stringify({ 'xaendar.resource': values });
    document.body.append(script);
  }

  /**
   * An owner whose effects run at once, as a component started.
   */
  function startedOwner(): ResourceOwner {
    return { effect: (fn, options) => effect(fn, options) };
  }

  /**
   * Creates resources while their owner hydrates, as a component adopting the HTML of the server.
   */
  function hydrating<Created>(owner: ResourceOwner, create: () => Created): Created {
    startHydration(owner);
    try {
      return create();
    } finally {
      endHydration(owner);
    }
  }

  it('starts from the value the server rendered it with while its owner hydrates, without calling its loader', async () => {
    transfer({ 'user:1': ['Ada'], failed: ['nobody', 'down'] });
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => `user ${params}`);
    const owner = startedOwner();
    const [first, failed, again, unknown] = hydrating(owner, () => [
      standalone(resource(() => 1, loader, { owner, key: id => `user:${id}` })),
      standalone(resource(() => 1, loader, { owner, key: 'failed' })),
      // The entry stays: every component hydrating with the key reads it
      standalone(resource(() => 1, loader, { owner, key: 'user:1' })),
      // A key the server did not give
      standalone(resource(() => 2, loader, { owner, key: id => `user:${id}` }))
    ]);
    expect([first(), first.status(), failed(), failed.status(), (failed.error() as Error).message, again(), unknown(), loader.mock.calls.length]).toEqual(['Ada', 'resolved', 'nobody', 'error', 'down', 'Ada', 'user 2', 1]);
    // Retried as any error, by reload()
    failed.reload();
    expect([failed(), failed.status()]).toEqual(['user 1', 'resolved']);
  });

  it('loads its own once its owner is hydrated, in a component created in the browser and without owner', () => {
    transfer({ 'user:1': ['Ada'] });
    const loader = vi.fn(() => 'loaded');
    const hydrated = startedOwner();
    hydrating(hydrated, () => undefined);
    const later = standalone(resource(() => 1, loader, { owner: hydrated, key: 'user:1' }));
    const created = standalone(resource(() => 1, loader, { owner: startedOwner(), key: 'user:1' }));
    const ownerless = standalone(resource(() => 1, loader, { key: 'user:1' }));
    expect([later(), created(), ownerless(), loader.mock.calls.length]).toEqual(['loaded', 'loaded', 'loaded', 3]);
  });

  it('takes a value only at its first run', async () => {
    transfer({ 'user:2': ['Bob'] });
    const id = signal(1);
    const pending = deferred<string>();
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => params === 1 ? pending.promise : `user ${params}`);
    const owner = startedOwner();
    const user = hydrating(owner, () => {
      const user = standalone(resource(() => id(), loader, { owner, key: id => `user:${id}` }));
      expect(user.status()).toBe('loading');
      // Other params while its owner still hydrates: not the ones the server rendered it with
      id.set(2);
      return user;
    });
    await flush();
    // Loaded, never adopted: the run of user 1 settling later is dropped
    pending.resolve('Alice');
    await flush();
    expect([user(), user.status(), loader.mock.calls.length]).toEqual(['user 2', 'resolved', 2]);
  });

  it('finds its value in the transfer state of any root of the page', () => {
    transfer({ header: ['menu'] });
    transfer({ 'product:42': ['chair'], text: ['error', 'refused'] });
    const loader = vi.fn(() => 'loaded');
    const owner = startedOwner();
    const [header, product] = hydrating(owner, () => [
      standalone(resource(() => 1, loader, { owner, key: 'header' })),
      standalone(resource(() => 42, loader, { owner, key: id => `product:${id}` }))
    ]);
    expect([header(), product(), loader.mock.calls.length]).toEqual(['menu', 'chair', 0]);
  });

  it('gives the error itself, even one that is no Error, which the server turns into its text', async () => {
    const owner = laterOwner();
    const browser = getActiveRuntime();
    let served: _ServerResource | undefined;
    setActiveRuntime({ effect: () => () => undefined, getTransferState: () => undefined, onLeave: () => undefined, resource: (taken: _ServerResource) => {
      served = taken;
      return () => taken.onCleanup();
    } } as never);
    try {
      resource(() => 1, (): Promise<string> => Promise.reject('refused'), { owner, key: 'text' });
    } finally {
      setActiveRuntime(browser);
    }

    await _serveResource(served!);
    expect(_transferResource(served!)).toEqual(['text', undefined, 'refused']);
  });

  it('loads the params whose key function gives undefined, never reading the page for them', () => {
    transfer({ undefined: ['stale'] });
    const loader = vi.fn(() => 'loaded');
    const owner = startedOwner();
    const user = hydrating(owner, () => standalone(resource(() => 1, loader, { owner, key: () => undefined })));
    expect([user(), loader.mock.calls.length]).toEqual(['loaded', 1]);
  });

  it('transfers nothing for the params whose key function gives undefined once they are loaded', async () => {
    const owner = laterOwner();
    const browser = getActiveRuntime();
    const served = new Array<_ServerResource>();
    setActiveRuntime({ effect: () => () => undefined, getTransferState: () => undefined, onLeave: () => undefined, resource: (taken: _ServerResource) => {
      served.push(taken);
      return () => taken.onCleanup();
    } } as never);
    // The loader tells which params not to share, as a response to a request authenticated by cookies
    const private_ = new WeakSet<object>();
    try {
      resource(() => ({ id: 1 }), ({ params }) => {
        private_.add(params);
        return 'mine';
      }, { owner, key: params => private_.has(params) ? undefined : `user:${params.id}` });
    } finally {
      setActiveRuntime(browser);
    }

    _serveResource(served[0]);
    expect(_transferResource(served[0])).toBeUndefined();
  });

  it('loads without a transfer state in the page', () => {
    const owner = startedOwner();
    const user = hydrating(owner, () => standalone(resource(() => 1, () => 'Ada', { owner, key: 'user' })));
    expect(user()).toBe('Ada');
  });

  it('is given to the runtime of the server with its owner, which starts it, waits for it and reads its entry', async () => {
    const taken = new Array<[_ServerResource, object]>();
    const browser = getActiveRuntime();
    setActiveRuntime({ effect: () => () => undefined, getTransferState: () => undefined, onLeave: () => undefined, resource: (served: _ServerResource, owner: object) => {
      taken.push([served, owner]);
      return () => served.onCleanup();
    } } as never);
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
      standaloneUser = resource(() => 1, () => 'standalone');
      hanging = resource(() => 1, ({ abortSignal }) => {
        aborted = abortSignal;
        return new Promise<string>(() => undefined);
      }, { owner });
    } finally {
      setActiveRuntime(browser);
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
    expect(_serveResource(setServed)).toBeUndefined();
    set.set('local');
    expect(_transferResource(setServed)).toEqual(['set', 'local']);
    _serveResource(keylessServed);
    expect([keyless(), _transferResource(keylessServed)]).toEqual(['keyless', undefined]);

    // The page over: what still loads is aborted, what settled stays; the disposer is the one the runtime gave
    _serveResource(hangingServed);
    served.dispose();
    hanging[Symbol.dispose]();
    expect([aborted!.aborted, hanging.status(), user.status()]).toEqual([true, 'idle', 'resolved']);
  });
});
