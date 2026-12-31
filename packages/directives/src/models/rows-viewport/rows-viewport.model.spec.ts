// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VirtualWindow as VirtualWindowType } from '../virtual-window/virtual-window.model';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { effect, signal } = await import('@xaendar/reactivity');
const { VirtualWindow } = await import('../virtual-window/virtual-window.model');
const { RowsViewport } = await import('./rows-viewport.model');

/**
 * What the page observes: happy-dom lays nothing out, so nothing changes size but by {@link resize}.
 */
const observers = new Array<FakeResizeObserver>();

/**
 * The `ResizeObserver` of the tests.
 */
class FakeResizeObserver {
  public readonly targets = new Set<Element>();
  public constructor(public readonly callback: () => void) {
    observers.push(this);
  }

  public observe(target: Element): void {
    this.targets.add(target);
  }

  public unobserve(target: Element): void {
    this.targets.delete(target);
  }

  public disconnect(): void {
    this.targets.clear();
  }
}

/**
 * The effects of the lists, stopped after each test.
 */
const stops = new Array<() => void>();

/**
 * The frames requested, run by {@link frame}.
 */
let frames = new Array<() => void>();

/**
 * A box of the window.
 */
const box = (top: number, height: number) => ({ top, bottom: top + height, height }) as DOMRect;

/**
 * Lets the effects and the microtasks run.
 */
const settle = async () => {
  for (let i = 0; i < 40; i++) {
    await Promise.resolve();
  }
};

/**
 * Runs the next frame.
 */
const frame = async () => {
  const run = frames;
  frames = [];
  run.forEach(callback => callback());
  await settle();
};

/**
 * Tells that something changed size.
 */
const resize = async () => {
  observers.forEach(observer => observer.callback());
  await settle();
};

/**
 * Lays out a list of numbers, 10 px each but the ones of `heights`, 100 px below the top of the window and 5 px inside its
 * element, which a view of 100 px scrolls: an element around it, the element itself or the page.
 */
async function setup({ count = 1000, by = 'around' as 'around' | 'itself' | 'page', measure = false, overscan = 0, gap = 0, options = {}, tag = 'ul' } = {}) {
  const heights = new Map<number, number>();
  const items = signal(Array.from({ length: count }, (_, index) => index));
  const window = new VirtualWindow(() => items(), Object.assign({ size: 10, measure, overscan, initial: 3 }, options));
  const view = document.createElement('div');
  const list = document.createElement(tag);
  const state = { shown: true, scrollTop: 0, height: 100 };
  const scroller = by === 'page' ? document.documentElement : by === 'itself' ? list : view;
  if (by !== 'page') {
    scroller.style.overflowY = 'auto';
  }

  document.body.append(view);
  view.append(list);
  const heightOf = (item: number) => (heights.get(item) ?? 10);
  // As the browser does, a scroll past the end of a list now shorter is brought back to it
  const scrollTop = () => state.scrollTop = state.shown ? Math.max(0, Math.min(state.scrollTop, contentHeight() - state.height)) : state.scrollTop;
  Object.defineProperty(scroller, 'scrollTop', { configurable: true, get: scrollTop, set: (top: number) => state.scrollTop = top });
  Object.defineProperty(scroller, 'scrollHeight', { configurable: true, get: () => contentHeight() });
  Object.defineProperty(scroller, 'clientHeight', { configurable: true, get: () => state.shown ? state.height : 0 });
  const contentHeight = () => {
    const { before, after } = window.room();
    return before + Array.from(list.children, row => heightOf(Number(row.textContent)) + gap).reduce((sum, height) => sum + height, 0) + after + 10;
  };
  const scrollBy = vi.fn(({ top }: ScrollToOptions) => {
    state.scrollTop = scrollTop() + top!;
    scrollTop();
  });
  Object.assign(scroller, { scrollBy });
  vi.stubGlobal('innerHeight', state.height);
  // The page scrolls the list from the top of the window, the others from 100
  const top = by === 'page' ? 0 : 100;
  view.getBoundingClientRect = () => box(top, 100);
  const edge = () => by === 'itself' ? top : top - scrollTop();
  list.getBoundingClientRect = () => box(edge(), by === 'itself' ? 100 : contentHeight());
  list.getClientRects = () => (state.shown ? [box(0, 1)] : []) as unknown as DOMRectList;
  const render = effect(() => {
    const rows = window.rows();
    const kept = new Map(Array.from(list.children, row => [Number(row.textContent), row]));
    kept.forEach((row, item) => rows.includes(item) || row.remove());
    rows.forEach((item, position) => {
      const row = kept.get(item) ?? Object.assign(document.createElement('li'), { textContent: String(item), tabIndex: 0 });
      row.getBoundingClientRect = () => {
        const index = [...list.children].indexOf(row);
        const above = [...list.children].slice(0, index).reduce((sum, { textContent }) => sum + heightOf(Number(textContent)) + gap, 0);
        return state.shown ? box(top - scrollTop() + 5 + window.room().before + above, heightOf(item)) : box(0, 0);
      };
      if (list.children[position] !== row) {
        list.insertBefore(row, list.children[position] ?? null);
      }
    });
  });
  stops.push(render);
  const viewport = new RowsViewport(list);
  viewport.follow(window as unknown as VirtualWindowType);
  await settle();
  const event = by === 'page' ? document : scroller;
  const scroll = async (to: number) => {
    state.scrollTop = to;
    event.dispatchEvent(new Event('scroll'));
    await settle();
  };
  stops.push(() => viewport.release());
  // Where a row is in the view, `undefined` when it is not rendered
  const placeOf = (item: number) => {
    const row = [...list.children].find(({ textContent }) => textContent === String(item));
    return row && row.getBoundingClientRect().top - top;
  };
  return { contentHeight, heights, items, list, placeOf, scroll, scrollBy, scroller, state, view, viewport, window, shown: () => Array.from(list.children, row => Number(row.textContent)) };
}

/**
 * The numbers from one to another, included.
 */
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback));
  vi.stubGlobal('cancelAnimationFrame', () => frames = []);
});

afterEach(() => {
  stops.splice(0).reverse().forEach(stop => stop());
  document.body.replaceChildren();
  for (const name of ['scrollTop', 'clientHeight', 'scrollBy']) {
    Reflect.deleteProperty(document.documentElement, name);
  }

  observers.length = 0;
  frames = [];
  vi.unstubAllGlobals();
});

describe('RowsViewport', () => {
  it.each(['around', 'itself', 'page'] as const)('renders the rows in view as what scrolls does: %s', async by => {
    const { scroll, shown } = await setup({ by });
    expect(shown()).toEqual(range(0, 9));

    await scroll(505);
    expect(shown()).toEqual(range(50, 60));
    await scroll(9900);
    expect(shown()).toEqual(range(989, 999));
  });

  it('renders the rows in view again as the view changes height, in a frame of its own, and as the window does', async () => {
    const { shown, state } = await setup({ overscan: 1 });
    state.height = 200;
    await resize();
    expect(shown()).toEqual(range(0, 10));
    await frame();
    expect(shown()).toEqual(range(0, 20));

    state.height = 50;
    dispatchEvent(new Event('resize'));
    await settle();
    expect(shown()).toEqual(range(0, 5));
    await resize();
    expect(frames).toEqual([]);
  });

  it.each(['items', 'window', 'view'])('follows the page once an element around the list grew with it, told by the change of its %s', async told => {
    const { contentHeight, items, list, scroll, shown, view, viewport, window } = await setup({ by: 'page', count: 5 });
    view.style.overflowY = 'auto';
    let grown = told === 'items';
    Object.defineProperty(view, 'clientHeight', { get: () => grown ? contentHeight() : 60 });
    const change = async (next: number[]) => {
      items.set(next);
      viewport.follow(window as unknown as VirtualWindowType);
      await settle();
    };
    await change(range(0, 5));
    expect(observers[0].targets).toEqual(new Set([list, view]));

    await change(range(0, 999));
    if (!grown) {
      expect(observers[0].targets).toEqual(new Set([list, view]));
      grown = true;
      if (told === 'window') {
        dispatchEvent(new Event('resize'));
        await settle();
      } else {
        await resize();
        await frame();
      }
    }

    expect(observers[0].targets).toEqual(new Set([list, document.documentElement]));
    await scroll(505);
    expect(shown()).toEqual(range(50, 60));
  });

  it('follows a list that is a form whatever the names of its fields, and gives it the focus of a row gone', async () => {
    const { list, scroll, shown } = await setup({ tag: 'form' });
    for (const name of ['hasAttribute', 'contains', 'firstElementChild', 'focus']) {
      Object.defineProperty(list, name, { configurable: true, value: document.createElement('input') });
    }

    (list.children[0] as HTMLElement).focus();
    await scroll(505);

    expect(shown()).toEqual(range(50, 60));
    expect(document.activeElement).toBe(list);
  });

  it('keeps the rows it has while the list is not laid out', async () => {
    const { scroll, shown, state } = await setup();
    state.shown = false;
    await scroll(500);
    expect(shown()).toEqual(range(0, 9));

    state.shown = true;
    await resize();
    await frame();
    expect(shown()).toEqual(range(49, 59));
  });

  it('keeps the heights of the rows measured, with their gaps, and the rows in view where they are', async () => {
    const { heights, placeOf, scroll, state, window } = await setup({ measure: true, gap: 2, overscan: 2 });
    range(0, 200).forEach(item => heights.set(item, 10 + item % 7));
    await scroll(1000);
    const item = window.indexAt(state.scrollTop - 5) + 3;
    const place = placeOf(item)!;

    await scroll(state.scrollTop - 40);
    expect(placeOf(item)).toBeCloseTo(place + 40);
    await scroll(state.scrollTop - 40);
    expect(placeOf(item)).toBeCloseTo(place + 80);
    expect(window.offsetOf(item + 1) - window.offsetOf(item)).toBe(12 + item % 7);
  });

  it('observes the rows rendered to measure them, keeping the ones in view in place as one above changes', async () => {
    const { heights, list, placeOf, scroll, scroller } = await setup({ measure: true, overscan: 2 });
    await frame();
    await scroll(500);
    await frame();
    expect(observers[0].targets).toEqual(new Set([list, scroller, ...list.children]));

    const place = placeOf(52)!;
    heights.set(48, 90);
    expect(placeOf(52)).toBe(place + 80);
    await resize();
    expect(placeOf(52)).toBe(place);
    await frame();
    expect(placeOf(52)).toBe(place);
  });

  it('measures nothing while the rows are not the ones expected, nor the ones without a box', async () => {
    const { heights, list, scroll, state, window } = await setup({ measure: true });
    list.append(document.createElement('li'));
    heights.set(0, 50);
    await resize();
    expect(window.offsetOf(1)).toBe(10);

    list.lastChild!.remove();
    state.shown = false;
    await resize();
    expect(window.offsetOf(1)).toBe(10);
    state.shown = true;
    await resize();
    await scroll(0);
    expect(window.offsetOf(1)).toBe(50);
  });

  it('keeps the rows in view where they are when items are added or removed above them, not at the top', async () => {
    const { items, placeOf, scroll, scrollBy, shown, viewport, window } = await setup();
    const change = async (next: number[]) => {
      items.set(next);
      viewport.follow(window as unknown as VirtualWindowType);
      await settle();
    };
    await scroll(505);
    const place = placeOf(55);

    await change([-2, -1, ...items()]);
    expect(placeOf(55)).toBe(place);
    await change(items().slice(2));
    expect(placeOf(55)).toBe(place);
    expect(scrollBy).toHaveBeenCalledTimes(2);

    // Added below, or the items changed altogether: nothing to follow
    await change([...items(), 1000]);
    await change(range(2000, 2500));
    expect(scrollBy).toHaveBeenCalledTimes(2);

    await scroll(0);
    await change([1, ...items()]);
    expect(shown()[0]).toBe(1);
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });

  it('keeps them there as well when the list keeps only its last items, or is filtered, and not when it is sorted', async () => {
    const { items, placeOf, scroll, scrollBy, viewport, window } = await setup();
    const change = async (next: number[]) => {
      items.set(next);
      viewport.follow(window as unknown as VirtualWindowType);
      await settle();
    };
    await scroll(505);
    const place = placeOf(55)!;
    await change([...items().slice(10), ...range(1000, 1009)]);
    expect(placeOf(55)).toBe(place);
    await change([...range(-5, -1), ...items().slice(0, -5)]);
    expect(placeOf(55)).toBe(place);

    // The first row in view, 50, goes too: the next one stays
    const next = placeOf(51)!;
    await change(items().filter(item => item % 2 || item > 60));
    expect(placeOf(51)).toBe(next);

    scrollBy.mockClear();
    await change(items().toReversed());
    await change([]);
    await change(range(0, 999));
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('keeps them there when a filter leaves the list shorter than its scroll', async () => {
    const { items, placeOf, scroll, viewport, window } = await setup();
    await scroll(5005);
    const place = placeOf(500);
    items.set(items().filter(item => item % 5 === 0));
    viewport.follow(window as unknown as VirtualWindowType);
    await settle();
    expect(place).toBe(0);
    expect(placeOf(500)).toBe(place);
  });

  it('keeps them there when the height measured of a row above is lost with its item', async () => {
    const { heights, items, placeOf, scroll, viewport, window } = await setup({ measure: true, overscan: 2 });
    heights.set(3, 50);
    await resize();
    await scroll(505);
    const place = placeOf(50);
    expect(place).toBe(40);
    const change = async (next: number[]) => {
      items.set(next);
      viewport.follow(window as unknown as VirtualWindowType);
      await settle();
    };
    await change(items().with(3, -3));
    expect(placeOf(50)).toBe(place);

    // A row above changes height, and the items change before the next frame
    heights.set(44, 30);
    await resize();
    await change([...items(), 1000]);
    expect(placeOf(50)).toBe(place);
  });

  it('brings a row to the edge of the view asked for', async () => {
    const { placeOf, scrollBy, scroller, shown, window } = await setup();
    const to = async (index: number, options = {}) => {
      window.scrollTo(index, options);
      await settle();
    };

    await to(500);
    expect(placeOf(500)).toBe(0);
    await to(300, { block: 'end' });
    expect(placeOf(300)).toBe(90);
    await to(300, { block: 'center' });
    expect(placeOf(300)).toBe(45);
    await to(302, { block: 'nearest' });
    expect(placeOf(302)).toBe(65);
    await to(320, { block: 'nearest' });
    expect(placeOf(320)).toBe(90);
    await to(310, { block: 'nearest' });
    expect(placeOf(310)).toBe(0);
    await to(5000, { behavior: 'smooth' });
    expect(shown().at(-1)).toBe(999);
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 6890, behavior: 'smooth' });
    expect(scrollBy.mock.calls.slice(0, -1).every(([{ behavior }]) => behavior === 'instant')).toBe(true);

    scroller.style.scrollPaddingTop = '20px';
    scroller.style.scrollPaddingBottom = '30px';
    await to(100);
    expect(placeOf(100)).toBe(20);
    await to(200, { block: 'end' });
    expect(placeOf(200)).toBe(60);
  });

  it('scrolls to a row whose neighbors turn out to be higher, then lets the list scroll', async () => {
    const { heights, placeOf, scroll, shown, state, window } = await setup({ measure: true, overscan: 3 });
    range(0, 999).forEach(item => heights.set(item, 10 + item % 5 * 10));

    window.scrollTo(600, { block: 'end', behavior: 'smooth' });
    await settle();
    expect(placeOf(600)).toBe(90);

    await scroll(state.scrollTop + 200);
    expect(shown()).not.toContain(600);
  });

  it('keeps the row scrolled to in its place as the rows change height, until the user scrolls or the items change', async () => {
    const { heights, items, placeOf, scroll, state, viewport, window } = await setup({ measure: true, overscan: 2 });
    window.scrollTo(999, { block: 'end' });
    await settle();
    expect(placeOf(999)).toBe(90);

    // An image loaded, the last row included, then a keyboard taking half of the view
    heights.set(997, 60);
    heights.set(999, 40);
    await resize();
    expect(placeOf(999)).toBe(60);
    await frame();
    expect(placeOf(999)).toBe(60);
    state.height = 50;
    await resize();
    expect(placeOf(999)).toBe(10);
    await frame();
    state.height = 100;
    dispatchEvent(new Event('resize'));
    await settle();
    expect(placeOf(999)).toBe(60);

    // Another item at its index: the rows in view stay, not the index
    items.set([-1, ...items()]);
    viewport.follow(window as unknown as VirtualWindowType);
    await settle();
    expect(placeOf(999)).toBe(60);

    window.scrollTo(1000, { block: 'end' });
    await settle();
    await scroll(state.scrollTop - 30);
    const place = placeOf(996)!;
    heights.set(999, 80);
    await resize();
    await frame();
    expect(placeOf(996)).toBe(place);
  });

  it('scrolls to an item added just before, and to a row asked for before the list is shown', async () => {
    const { items, placeOf, scroll, state, viewport, window } = await setup();
    items.set([...items(), 1000]);
    window.scrollTo(1000, { block: 'end' });
    await settle();
    expect(placeOf(1000)).toBe(90);

    state.shown = false;
    window.scrollTo(400, {});
    await settle();
    state.shown = true;
    await resize();
    await frame();
    expect(placeOf(400)).toBe(0);

    viewport.release();
    window.scrollTo(700, {});
    viewport.refresh();
    await settle();
    expect(placeOf(700)).toBe(0);
    await scroll(0);
    expect(placeOf(0)).toBe(5);
  });

  it('takes the focus of the row going out of view, and leaves any other', async () => {
    const { list, scroll } = await setup();
    const focused = () => document.activeElement;
    (list.children[2] as HTMLElement).focus();
    await scroll(10);
    expect(focused()!.textContent).toBe('2');

    await scroll(500);
    expect(focused()).toBe(list);
    expect(list.tabIndex).toBe(-1);

    await scroll(1000);
    expect(focused()).toBe(list);
    list.tabIndex = 0;
    (list.children[0] as HTMLElement).focus();
    await scroll(3000);
    expect(focused()).toBe(list);
    expect(list.tabIndex).toBe(0);
  });

  it('leaves the focus held in another component where it is', async () => {
    const { list, scroll, shown, view } = await setup();
    const host = document.body.appendChild(document.createElement('div'));
    host.attachShadow({ mode: 'open' }).append(view);
    const other = document.body.appendChild(document.createElement('div'));
    other.attachShadow({ mode: 'open' }).appendChild(document.createElement('input')).focus();

    await scroll(500);
    expect(shown()).toEqual(range(49, 59));
    expect(document.activeElement).toBe(other);
    expect(list.hasAttribute('tabindex')).toBe(false);
  });

  it('stops following a list released, or out of the document, and the one another list replaces', async () => {
    const { list, scroll, shown, viewport, window } = await setup();
    await scroll(500);
    scroll(700);
    viewport.release();
    viewport.release();
    await settle();
    await resize();
    const rows = shown();
    await scroll(0);
    expect(shown()).toEqual(rows);
    expect(observers[0].targets.size).toBe(0);

    const parent = list.parentNode!;
    list.remove();
    viewport.refresh();
    await settle();
    expect(observers[0].targets.size).toBe(0);
    parent.append(list);
    viewport.refresh();
    viewport.refresh();
    await settle();
    expect(shown()).toEqual(range(0, 9));

    const other = new VirtualWindow(() => range(0, 9), { size: 50 });
    const attach = vi.spyOn(window, 'attach');
    viewport.follow(other as unknown as VirtualWindowType);
    await settle();
    expect(attach).toHaveBeenCalledWith(undefined);
    expect(other.end()).toBe(7);
  });

  it('waits for the rows of an empty list', async () => {
    const { items, shown, viewport, window } = await setup({ count: 0 });
    expect(shown()).toEqual([]);

    items.set(range(0, 99));
    viewport.follow(window as unknown as VirtualWindowType);
    await settle();
    expect(shown()).toEqual(range(0, 10));
  });
});
