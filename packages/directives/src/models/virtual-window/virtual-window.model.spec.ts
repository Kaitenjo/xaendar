import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('@xaendar/reactivity');
const { VirtualWindow } = await import('./virtual-window.model');

/**
 * The numbers from 0 on.
 */
const range = (length: number) => Array.from({ length }, (_, index) => index);

describe('VirtualWindow', () => {
  it('renders the first rows, twenty by default, with the room of the others', () => {
    const window = new VirtualWindow(() => range(100), { size: 10 });
    expect(window.rows()).toEqual(range(20));
    expect(window.room()).toEqual({ before: 0, after: 800 });

    expect(new VirtualWindow(() => range(100), { size: 10, initial: 3 }).rows()).toEqual([0, 1, 2]);
    expect(new VirtualWindow(() => range(2), { size: 10 }).room()).toEqual({ before: 0, after: 0 });
  });

  it('renders the rows in view and the ones around them, telling when they change', () => {
    const window = new VirtualWindow(() => range(100), { size: 10, overscan: 2 });

    expect(window.show(50, 59)).toBe(true);
    expect(window.rows()).toEqual(range(100).slice(48, 62));
    expect(window.room()).toEqual({ before: 480, after: 380 });
    expect(window.show(50, 59)).toBe(false);
    expect(window.show(50, 60)).toBe(true);
    expect(window.show(1, 60)).toBe(true);
    expect(window.start()).toBe(0);
  });

  it('follows the items, whose room is never the one of rows it has not', () => {
    const items = signal(range(100));
    const window = new VirtualWindow(() => items(), { size: 10 });
    window.show(90, 99);
    expect(window.room()).toEqual({ before: 850, after: 0 });

    items.set(range(5));
    expect(window.rows()).toEqual([]);
    expect(window.room()).toEqual({ before: 50, after: 0 });
    expect([window.offsetOf(3), window.offsetOf(50)]).toEqual([30, 50]);
    expect(window.indexAt(1000)).toBe(4);
  });

  it('keeps the heights measured with their items, wherever they go', () => {
    const items = signal(['a', 'b', 'c']);
    const window = new VirtualWindow(() => items(), { size: 10, measure: true });

    expect(window.setHeight(1, 25)).toBe(true);
    expect(window.setHeight(1, 25.05)).toBe(false);
    expect(window.setHeight(0, 10)).toBe(false);
    expect([window.firstMeasured(0, 3), window.firstMeasured(1, 3), window.firstMeasured(2, 3)]).toEqual([0, 1, 2]);
    expect([1, 2, 3].map(index => window.offsetOf(index))).toEqual([10, 35, 45]);

    items.set(['b', 'x', 'a']);
    expect([1, 2, 3].map(index => window.offsetOf(index))).toEqual([25, 35, 45]);
    expect(window.setHeight(0, 5)).toBe(true);
    expect(window.offsetOf(1)).toBe(5);
  });

  it('tells the items by the key given, and none out of the list', () => {
    const items = signal([{ id: 1 }, { id: 2 }]);
    const window = new VirtualWindow(() => items(), { size: 10, measure: true, track: ({ id }, index) => `${id}:${index}` });
    window.setHeight(1, 30);
    items.set([{ id: 1 }, { id: 2 }]);

    expect(window.offsetOf(2)).toBe(40);
    expect([-1, 0, 1, 2].map(index => window.keyOf(index))).toEqual([undefined, '1:0', '2:1', undefined]);
  });

  it('gives up the heights of the items gone once they are many more than the ones of the list', () => {
    const items = signal(range(1200));
    const window = new VirtualWindow(() => items(), { size: 10, measure: true });
    for (let i = 0; i < 1200; i++) {
      window.setHeight(i, 20);
    }

    items.set([0, 1]);
    expect(window.offsetOf(2)).toBe(40);
    items.set(range(4));
    expect(window.offsetOf(4)).toBe(60);
  });

  it('scrolls to a row once the list is shown, and at once while it is', () => {
    const window = new VirtualWindow(() => range(10), { size: 10 });
    const scroller = { scrollTo: vi.fn() };

    window.scrollTo(3, { block: 'end' });
    window.attach(scroller);
    expect(scroller.scrollTo).toHaveBeenCalledExactlyOnceWith(3, { block: 'end' });

    window.scrollTo(5, {});
    expect(scroller.scrollTo).toHaveBeenLastCalledWith(5, {});
    window.attach(undefined);
    window.attach(scroller);
    expect(scroller.scrollTo).toHaveBeenCalledTimes(2);
  });

  it('rejects a height that is not one', () => {
    for (const size of [0, -1, NaN, Infinity]) {
      expect(() => new VirtualWindow(() => [], { size })).toThrow('virtualRows needs the height of a row in pixels as "size"');
    }
  });
});
