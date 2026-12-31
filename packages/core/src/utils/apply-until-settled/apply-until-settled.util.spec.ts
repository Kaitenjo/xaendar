// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { MAX_BLOCK_RENDERS } from '../../costants';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { applyUntilSettled } = await import('./apply-until-settled.util');
const { effect, signal } = await import('@xaendar/reactivity');

/**
 * Waits for the effects queued.
 */
const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/**
 * Shows an expression in an effect, whose runs it counts.
 */
function setup(read: () => number, write: (value: number) => boolean): { runs: () => number; shown: number[] } {
  const shown = new Array<number>();
  let runs = 0;
  effect(() => {
    runs++;
    applyUntilSettled(read, value => {
      shown.push(value);
      return write(value);
    }, () => 'endless');
  });
  return { runs: () => runs, shown };
}

describe('applyUntilSettled', () => {
  it('computes the expression once while nothing it reads changes, then once per change', async () => {
    const count = signal(0);
    const read = vi.fn(() => count());
    const { shown } = setup(read, () => true);
    expect(read).toHaveBeenCalledTimes(1);

    count.set(1);
    await flush();
    expect(read).toHaveBeenCalledTimes(2);
    expect(shown).toEqual([0, 1]);
  });

  it('shows again the value the content changed, without another run of the effect, and keeps following it', async () => {
    const count = signal(0);
    const { runs, shown } = setup(() => count(), value => {
      if (value === 0) {
        count.set(1);
      }

      return true;
    });
    await flush();
    expect(shown).toEqual([0, 1]);
    expect(runs()).toBe(1);

    count.set(2);
    await flush();
    expect(shown).toEqual([0, 1, 2]);
  });

  it('does not make the effect depend on what the content reads', async () => {
    const other = signal(0);
    const { runs } = setup(() => 0, () => other() === 0);
    other.set(1);
    await flush();
    expect(runs()).toBe(1);
  });

  it('does not compute the expression again when nothing was rendered', () => {
    const count = signal(0);
    const read = vi.fn(() => count());
    setup(read, () => {
      count.set(1);
      return false;
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('throws the message given once the content keeps changing the expression', () => {
    const count = signal(0);
    const show = vi.fn((value: number) => {
      count.set(value + 1);
      return true;
    });
    expect(() => applyUntilSettled(() => count(), show, () => 'endless')).toThrow(new Error('endless'));
    expect(show).toHaveBeenCalledTimes(MAX_BLOCK_RENDERS);
  });
});
