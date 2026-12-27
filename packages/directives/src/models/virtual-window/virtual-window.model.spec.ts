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

  it('tells how far some rows went as the items changed, unless they are gone or in another order', () => {
    const items = signal(range(10));
    const window = new VirtualWindow(() => items(), { size: 10, measure: true });
    window.setHeight(1, 30);
    const places = window.placesOf(4, 6);
    expect([...places]).toEqual([[4, 60], [5, 70], [6, 80]]);
    expect(window.placesOf(8, 20).size).toBe(2);
    const shift = (next: number[]) => {
      items.set(next);
      return window.shiftOf(places, 4, next.length - 10);
    };

    expect(shift([...range(10).slice(2), 10, 11])).toBe(-40);
    expect(shift([1, 5, 6])).toBe(-40);
    expect(shift([0, 0, ...range(10)])).toBe(20);
    expect(shift([6, 5, 4])).toBe(0);
    expect(shift([1, 2])).toBe(0);
    expect(shift([])).toBe(0);
  });

  it('takes the nearest ones for the rows of items nothing tells from one another', () => {
    const lines = Array.from({ length: 100 }, (_, index) => `line ${index % 25}`);
    const items = signal(lines);
    const window = new VirtualWindow(() => items(), { size: 10 });
    const places = window.placesOf(48, 52);
    expect([...places]).toEqual([['line 23', 480], ['line 24', 490], ['line 0', 500], ['line 1', 510], ['line 2', 520]]);
    expect(window.placesOf(48, 75).get('line 23')).toBe(480);

    items.set([...items().slice(3), 'line 0', 'line 1', 'line 2']);
    expect(window.shiftOf(places, 48, 0)).toBe(-30);
    items.set(lines);
    expect(window.shiftOf(places, 48, 25)).toBe(0);
    items.set([...lines.slice(0, 20), ...lines]);
    expect(window.shiftOf(places, 48, 20)).toBe(200);
  });

  it('reads the items again only when they change', () => {
    const items = signal(range(10));
    const read = vi.fn(() => items().filter(item => item % 2));
    const window = new VirtualWindow(read, { size: 10 });
    expect([window.rows(), window.room(), window.keyOf(1), window.offsetOf(9)]).toEqual([[1, 3, 5, 7, 9], { before: 0, after: 0 }, 3, 50]);
    expect(read).toHaveBeenCalledTimes(1);

    items.set(range(4));
    expect(window.rows()).toEqual([1, 3]);
    expect(read).toHaveBeenCalledTimes(2);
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
