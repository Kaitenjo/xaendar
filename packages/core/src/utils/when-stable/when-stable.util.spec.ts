// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('@xaendar/reactivity');
const { effect } = await import('@xaendar/reactivity');
const { whenStable } = await import('./when-stable.util');
const { resource } = await import('@xaendar/reactivity');
const { _testResources: testResources } = await import('@xaendar/reactivity');

/**
 * Gives a promise with the functions settling it.
 */
const deferred = <Value>() => Promise.withResolvers<Value>();

afterEach(() => {
  vi.useRealTimers();
});

describe('whenStable()', () => {
  it('resolves during a loop of effects, which is reported', async () => {
    const errors = new Array<string>();
    const queue = globalThis.queueMicrotask;
    const microtasks = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(task => queue(() => {
      try {
        task();
      } catch (error) {
        errors.push((error as Error).message);
      }
    }));
    const looping = signal(false);
    const ping = signal(0);
    const pong = signal(0);
    const stops = [
      effect(() => { looping() && pong.set(ping() + 1); }),
      effect(() => { looping() && ping.set(pong() + 1); })
    ];

    looping.set(true);
    await whenStable();

    expect(errors).toEqual([expect.stringContaining('Effects never settle')]);
    stops.forEach(stop => stop());
    await whenStable();
    microtasks.mockRestore();
  });

  it('resolves once the effects a change scheduled ran, the ones they scheduled included', async () => {
    const count = signal(0);
    const double = signal(0);
    const seen = new Array<number>();
    const first = effect(() => double.set(count() * 2));
    const second = effect(() => {
      seen.push(double());
    });

    count.set(2);
    await whenStable();

    expect(seen.at(-1)).toBe(4);
    first();
    second();
  });

  it('resolves while the fake timers of the test runner are installed', async () => {
    vi.useFakeTimers();

    await expect(whenStable()).resolves.toBeUndefined();
  });

  it('waits for no resource outside of the tests, before @xaendar/core/testing lets it', async () => {
    const pending = deferred<string>();
    const user = resource(() => 1, () => pending.promise, { owner: null });

    await whenStable();

    expect(user.status()).toBe('loading');
    user[Symbol.dispose]();
  });

  describe('in the tests', () => {
    it('waits for the resources loading, then for the loads their values start and what they update', async () => {
      testResources();
      // Twice: the registry is kept
      testResources();
      const id = signal(0);
      const seen = new Array<string>();
      const user = resource(() => id() || undefined, ({ params }) => new Promise<string>(resolve => setTimeout(() => resolve(`user ${params}`), 5)), { owner: null });
      const posts = resource(() => user(), ({ params }) => new Promise<string>(resolve => setTimeout(() => resolve(`posts of ${params}`), 5)), { owner: null });
      const watcher = effect(() => {
        seen.push(posts() ?? 'none');
      });

      id.set(1);
      await whenStable();

      expect([user(), posts(), seen.at(-1)]).toEqual(['user 1', 'posts of user 1', 'posts of user 1']);
      watcher();
      user[Symbol.dispose]();
      posts[Symbol.dispose]();
    });

    it('waits only for the effects with resources: false, the state of a resource loading read', async () => {
      testResources();
      const pending = deferred<string>();
      const id = signal(0);
      const user = resource(() => id() || undefined, () => pending.promise, { owner: null });

      id.set(1);
      await whenStable({ resources: false });
      expect(user.status()).toBe('loading');

      pending.resolve('Ada');
      await whenStable();
      expect([user.status(), user()]).toEqual(['resolved', 'Ada']);
      user[Symbol.dispose]();
    });

    it('waits for no run its own loader aborted by writing the resource', async () => {
      testResources();
      const id = signal(0);
      const user = resource(() => id() || undefined, (): Promise<string> => {
        user.set('local');
        return new Promise<string>(() => undefined);
      }, { owner: null });

      id.set(1);
      await whenStable();

      expect([user.status(), user()]).toEqual(['local', 'local']);
      user[Symbol.dispose]();
    });

    it('waits for no run aborted, whatever its loader does, nor a resource failing', async () => {
      testResources();
      const id = signal(1);
      const user = resource(() => id(), ({ params }) => params === 1 ? new Promise<string>(() => undefined) : Promise.reject(new Error('down')), { owner: null });

      id.set(2);
      await whenStable();
      expect([user.status(), (user.error() as Error).message]).toEqual(['error', 'down']);

      // Disposed while loading for good: its run is aborted
      id.set(1);
      await whenStable({ resources: false });
      user[Symbol.dispose]();
      await whenStable();
      expect(user.status()).toBe('idle');
    });
  });
});
