import { describe, expect, it, vi } from 'vitest';
import { CLEANUP } from '../../costants';
import type { Binding } from '../../types/binding.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('@xaendar/reactivity');
const { _scope, EMPTY_LAYOUT, refresh } = await import('../context/context.util');
const { bindWhen, unbindWhen } = await import('./when-binding.util');

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

describe('bindWhen', () => {
  it('runs the callback with the block, and again when a signal it read changes, the context holding its effect', async () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const ready = signal(false);
    const run = { name: 'block' };
    const callback = vi.fn((_run: typeof run) => {
      ready();
    });

    const cleanup = bindWhen(context, callback, run, undefined);
    expect(callback).toHaveBeenCalledExactlyOnceWith(run, undefined, undefined);
    expect(context[CLEANUP]).toBe(cleanup);

    ready.set(true);
    await flush();
    expect(callback).toHaveBeenCalledTimes(2);
  });

  it('holds nothing for an expression reading neither a signal nor a variable', () => {
    const context = _scope(null, EMPTY_LAYOUT);

    expect(bindWhen(context, () => undefined, {}, undefined)).toBeNull();
    expect(context[CLEANUP]).toBeNull();
  });

  it('holds the binding of an expression reading variables of the template, run again when one of them changes', () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const callback = vi.fn();
    const run = {};

    const cleanup = bindWhen(context, callback, run, [3]) as Binding;
    expect(cleanup).toMatchObject({ callback, first: run, reads: [3], effect: expect.any(Number) });
    expect(context[CLEANUP]).toBe(cleanup);

    refresh(context, [3]);
    expect(callback).toHaveBeenCalledTimes(2);
  });
});

describe('unbindWhen', () => {
  it('stops the effect of an expression reading signals, which the context no longer holds', async () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const ready = signal(false);
    const callback = vi.fn(() => {
      ready();
    });
    const cleanup = bindWhen(context, callback, {}, undefined);

    unbindWhen(context, cleanup);
    ready.set(true);
    await flush();

    expect(callback).toHaveBeenCalledOnce();
    expect(context[CLEANUP]).toBeNull();
  });

  it('stops the binding of an expression reading variables, with the effect it holds, if any', async () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const ready = signal(false);
    const reading = vi.fn(() => {
      ready();
    });
    const plain = vi.fn();
    const withEffect = bindWhen(context, reading, {}, [1]);
    const withoutEffect = bindWhen(context, plain, {}, [1]);

    unbindWhen(context, withEffect);
    unbindWhen(context, withoutEffect);
    ready.set(true);
    refresh(context, [1]);
    await flush();

    expect(reading).toHaveBeenCalledOnce();
    expect(plain).toHaveBeenCalledOnce();
    expect(context[CLEANUP]).toBeNull();
  });

  it('reports the error of the unwatched callback of a signal the expression read, the block that fired going on', () => {
    const context = _scope(null, EMPTY_LAYOUT);
    const ready = signal(true, { unwatched: () => { throw new Error('closing'); } });
    const cleanup = bindWhen(context, () => { ready(); }, {}, undefined);
    const queue = vi.spyOn(globalThis, 'queueMicrotask').mockReturnValue();

    unbindWhen(context, cleanup);
    const [[report]] = queue.mock.calls;
    queue.mockRestore();

    expect(report).toThrow('closing');
  });

  it('does nothing for an expression the context holds nothing for', () => {
    const context = _scope(null, EMPTY_LAYOUT);

    unbindWhen(context, null);

    expect(context[CLEANUP]).toBeNull();
  });
});
