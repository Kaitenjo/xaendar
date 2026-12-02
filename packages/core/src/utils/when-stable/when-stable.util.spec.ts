// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('../../signals/signal/signal');
const { effect } = await import('../../signals/effect/effect');
const { whenStable } = await import('./when-stable.util');

afterEach(() => {
  vi.useRealTimers();
});

describe('whenStable()', () => {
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
});
