import { loadSignals } from '@xaendar/signals';
import type { NoArgsVoidFunction } from '@xaendar/types';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { setReactivityHost } from '../../utils/reactivity-host/reactivity-host.util';
import { computed } from '../computed/computed';
import { debounced } from '../debounced/debounced';
import { effect } from '../effect/effect';
import { resource } from '../resource/resource';
import { signal } from '../signal/signal';
import type { EffectOptions } from '../types/effect-options.type';
import { until } from './until';

loadSignals();

/**
 * Lets the queued microtasks run.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/**
 * Tells how a promise stands: what it gave, what it rejected with, or that it waits.
 */
const standing = (promise: Promise<unknown>): Promise<unknown> => Promise.race([
  promise.then(value => ({ value }), error => ({ error })),
  settled().then(() => 'waiting')
]);

/**
 * A signal telling whether something follows it.
 */
function followed<Value>(initial: Value) {
  const state = { live: false };
  const source = signal(initial, { watched: () => void (state.live = true), unwatched: () => void (state.live = false) });
  return { source, state };
}

afterEach(() => setReactivityHost(undefined));

describe('until', () => {
  it('gives the value there is already, and follows nothing any more', async () => {
    const { source, state } = followed<string>('Ada');
    expect(await until(source)).toBe('Ada');
    expect(state.live).toBe(false);
  });

  it('gives the first truthy value, then stops following its source', async () => {
    const { source, state } = followed<{ name: string } | undefined>(undefined);
    const user = until(source);
    expectTypeOf(user).toEqualTypeOf<Promise<{ name: string }>>();
    expect([await standing(user), state.live]).toEqual(['waiting', true]);
    source.set({ name: 'Ada' });
    expect([await user, state.live]).toEqual([{ name: 'Ada' }, false]);
  });

  it('takes a function reading signals, and a signal following another one', async () => {
    const rows = signal<number[]>([]);
    const some = until(() => rows().length > 0);
    expectTypeOf(some).toEqualTypeOf<Promise<true>>();
    const text = signal('');
    const typed = until(debounced(text, 1));
    rows.set([1]);
    text.set('ab');
    expect([await some, await typed]).toEqual([true, 'ab']);
  });

  it('rejects with what its source throws, at once or later', async () => {
    const count = signal(0);
    const checked = computed(() => {
      if (count() > 1) {
        throw new Error('too many');
      }

      return false;
    });
    const later = until(checked);
    expect(await standing(later)).toBe('waiting');
    count.set(2);
    await expect(later).rejects.toThrow('too many');
    await expect(until(checked)).rejects.toThrow('too many');
  });

  it('rejects with the reason of its abortSignal, leaving neither an effect nor a listener', async () => {
    const reason = new Error('left');
    await expect(until(signal('Ada'), { abortSignal: AbortSignal.abort(reason) })).rejects.toBe(reason);

    const { source, state } = followed(false);
    const controller = new AbortController();
    const removed = vi.spyOn(controller.signal, 'removeEventListener');
    const waiting = until(source, { abortSignal: controller.signal });
    controller.abort(reason);
    await expect(waiting).rejects.toBe(reason);
    expect([state.live, removed.mock.calls.length]).toEqual([false, 1]);

    const over = new AbortController();
    const listening = vi.spyOn(over.signal, 'removeEventListener');
    expect(await until(signal(1), { abortSignal: over.signal })).toBe(1);
    expect(listening).toHaveBeenCalledOnce();
    over.abort();
  });

  it('runs on a server too, where effect() does nothing', async () => {
    setReactivityHost({ effect: () => () => undefined });
    expect(await until(signal('Ada'))).toBe('Ada');
    expect(await standing(until(signal('')))).toBe('waiting');
  });

  describe('a resource', () => {
    it('gives what it loads, an empty value included, never the default one', async () => {
      const rows = resource(() => 1, async () => new Array<number>(), { owner: null, defaultValue: [0] });
      const loaded = until(rows);
      expectTypeOf(loaded).toEqualTypeOf<Promise<number[]>>();
      expect(await loaded).toEqual([]);

      const guest = resource(() => 1, async (): Promise<string | undefined> => undefined, { owner: null });
      expectTypeOf(until(guest)).toEqualTypeOf<Promise<string | undefined>>();
      expect(await standing(until(guest))).toEqual({ value: undefined });
      guest.set('Ada');
      expect(await until(guest.asReadonly())).toBe('Ada');
    });

    it('waits for its params, for a reload() and for the new params of a keepValue', async () => {
      const id = signal<number | undefined>(undefined);
      const user = resource(() => id(), async ({ params }) => `user ${params}`, { owner: null, keepValue: true });
      const first = until(user);
      expect(await standing(first)).toBe('waiting');
      id.set(1);
      expect(await first).toBe('user 1');
      id.set(2);
      // Told before the resource knows its new params
      expect([user.status(), await until(user)]).toEqual(['resolved', 'user 2']);
      user.reload();
      expect([user.status(), await until(user)]).toEqual(['reloading', 'user 2']);
    });

    it('rejects with its error', async () => {
      const down = new Error('down');
      await expect(until(resource(() => 1, () => Promise.reject(down), { owner: null }))).rejects.toBe(down);
    });

    it('rejects once it is disposed, loading or without params, unless it holds what was waited for', async () => {
      const message = 'until(): this resource never loads: it was disposed, or its owner is null on a server';
      const loading = resource(() => 1, () => new Promise(() => undefined), { owner: null });
      const idle = resource(() => undefined, () => 1, { owner: null });
      const waits = [until(loading), until(idle)];
      loading[Symbol.dispose]();
      idle[Symbol.dispose]();
      await expect(waits[0]).rejects.toThrow(message);
      await expect(waits[1]).rejects.toThrow(message);
      await expect(until(idle)).rejects.toThrow(message);

      const loaded = resource(() => 1, () => 'Ada', { owner: null });
      loaded[Symbol.dispose]();
      expect(await until(loaded)).toBe('Ada');
    });

    it('rejects once the one of an owner is disposed, not once its owner is destroyed, which may come back', async () => {
      const disposed = resource(() => undefined, () => 1, { owner: { effect } });
      const wait = until(disposed);
      expect(await standing(wait)).toBe('waiting');
      disposed[Symbol.dispose]();
      await expect(wait).rejects.toThrow('it was disposed');

      let destroy!: () => void;
      const owned = resource(() => undefined, () => 1, { owner: { effect: (fn, options) => destroy = effect(fn, options) } });
      const waiting = until(owned);
      destroy();
      expect(await standing(waiting)).toBe('waiting');
    });

    it('follows nothing when it is aborted before it started', async () => {
      const controller = new AbortController();
      const user = resource(() => 1, () => 'Ada', { owner: null });
      const read = vi.fn(() => 'resolved');
      Object.defineProperty(user, 'status', { value: read });
      const waiting = until(user, { abortSignal: controller.signal });
      controller.abort(new Error('left'));
      await expect(waiting).rejects.toThrow('left');
      await settled();
      expect(read).not.toHaveBeenCalled();
    });

    it('waits for the one of an owner not connected yet', async () => {
      let start!: () => void;
      const owner = {
        effect(fn: NoArgsVoidFunction, options?: EffectOptions): () => void {
          start = () => void effect(fn, options);
          return () => undefined;
        }
      };
      const user = until(resource(() => 1, () => 'Ada', { owner }));
      expect(await standing(user)).toBe('waiting');
      start();
      expect(await user).toBe('Ada');
    });

    it('rejects at once the one without owner of a server, which loads nothing', async () => {
      setReactivityHost({ effect: () => () => undefined });
      await expect(until(resource(() => 1, () => 1, { owner: null }))).rejects.toThrow('only the resources of the components load');
    });

    it('rejects with a short message in production', async () => {
      vi.stubGlobal('__XAENDAR_DEV__', false);
      vi.resetModules();
      try {
        const production = await import('./until');
        const user = (await import('../resource/resource')).resource(() => undefined, () => 1, { owner: null });
        user[Symbol.dispose]();
        await expect(production.until(user)).rejects.toThrow(/^until: never loads$/);
      } finally {
        vi.unstubAllGlobals();
        vi.resetModules();
      }
    });
  });
});
