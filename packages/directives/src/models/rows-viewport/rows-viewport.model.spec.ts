// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VirtualWindow as VirtualWindowType } from '../virtual-window/virtual-window.model';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { effect, signal } = await import('@xaendar/reactivity');
const { VirtualWindow } = await import('../virtual-window/virtual-window.model');
const { ROW_LISTS } = await import('../../utils/row-list/row-list.utils');
const { RovingFocus } = await import('../roving-focus/roving-focus.model');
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
 * element, which a view of 100 px scrolls: an element around it, the element itself or the page. With `cells` each row is
 * the one of a grid, whose first cell holds the number.
 */
async function setup({ count = 1000, by = 'around' as 'around' | 'itself' | 'page', measure = false, overscan = 0, gap = 0, options = {}, tag = 'ul', cells = 0, disabled = (_: number): boolean => false } = {}) {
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
      if (!kept.has(item)) {
        row.setAttribute('aria-disabled', String(disabled(item)));
        if (cells) {
          row.setAttribute('role', 'row');
          row.replaceChildren(...range(0, cells - 1).map(cell => {
            const element = document.createElement('i');
            element.setAttribute('role', 'gridcell');
            element.textContent = cell ? '' : String(item);
            return element;
          }));
        }
      }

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
 * Moves the focus among the rows of a list with the keys, as `@@rovingFocus` on an element does.
 */
function rove(container: HTMLElement, options = {}) {
  const group = new RovingFocus(container, { items: 'li', orientation: 'vertical', wrap: true, ...options });
  stops.push(() => group.destroy());
  return async (key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    container.addEventListener('keydown', () => group.handleEvent(event), { once: true });
    document.activeElement!.dispatchEvent(event);
    // A long run of disabled rows is rendered a view at a time
    for (let i = 0; i < 20; i++) {
      await settle();
    }

    return event.defaultPrevented;
  };
}

/**
 * Tells what holds the focus: the number of a row, with the position of the cell in a grid, or the text of anything else.
 */
const focus = () => {
  const element = document.activeElement!;
  const row = element.closest('[role="row"]');
  return row ? `${row.textContent}:${[...row.children].indexOf(element)}` : element.tagName === 'LI' ? element.textContent : element.tagName;
};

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

  it.each([false, true])('gives the focus to the rows not rendered as the keys reach them, with measure %s', async measure => {
    const { list, heights, shown } = await setup({ measure });
    heights.set(500, 30);
    const press = rove(list);
    const events = new Array<string>();
    list.addEventListener('focusin', ({ target }) => events.push((target as HTMLElement).tagName));
    (list.children[0] as HTMLElement).focus();

    await press('End');
    expect(focus()).toBe('999');
    await press('ArrowDown');
    expect(focus()).toBe('0');
    await press('ArrowUp');
    expect(focus()).toBe('999');
    await press('Home');
    expect(focus()).toBe('0');
    // The list never holds it on the way
    expect(events).toEqual(Array.from({ length: 5 }, () => 'LI'));

    for (let i = 1; i <= 15; i++) {
      expect(await press('ArrowDown')).toBe(true);
      expect(focus()).toBe(String(i));
    }

    expect(shown()).not.toContain(0);
    for (let i = 14; i >= 0; i--) {
      await press('ArrowUp');
      expect(focus()).toBe(String(i));
    }
  });

  it('keeps in view the row focused while the rows around it are measured, not the one scrolled to before', async () => {
    const { heights, list, placeOf, state } = await setup({ measure: true, overscan: 3 });
    range(0, 999).forEach(item => heights.set(item, 10 + item % 5 * 10));
    const press = rove(list);
    (list.children[0] as HTMLElement).focus();

    for (let i = 1; i <= 30; i++) {
      await press('ArrowDown');
      await resize();
      await frame();
      expect(focus()).toBe(String(i));
      expect(placeOf(i)).toBeGreaterThanOrEqual(0);
      expect(placeOf(i)! + heights.get(i)!).toBeLessThanOrEqual(state.height);
    }
  });

  it('stays on the last row, and on the first one, without wrap', async () => {
    const { list } = await setup();
    const press = rove(list, { wrap: false });
    (list.children[0] as HTMLElement).focus();

    await press('ArrowUp');
    expect(focus()).toBe('0');
    await press('End');
    await press('ArrowDown');
    expect(focus()).toBe('999');
  });

  it('goes past the disabled rows, however many they are', async () => {
    const { list } = await setup({ count: 200, disabled: item => (item > 20 && item < 90) || item > 150 });
    const press = rove(list);
    (list.children[0] as HTMLElement).focus();

    await press('End');
    expect(focus()).toBe('150');
    await press('ArrowDown');
    expect(focus()).toBe('0');
    await press('ArrowUp');
    expect(focus()).toBe('150');
    for (let item = 149; item >= 90; item--) {
      await press('ArrowUp');
    }

    expect(focus()).toBe('90');
    await press('ArrowUp');
    expect(focus()).toBe('20');
    await press('ArrowDown');
    expect(focus()).toBe('90');
  });

  describe('search', () => {
    /**
     * Searches a list as `@@typeahead` does, from the item holding the focus: the items are named by their number.
     */
    const searcher = (list: HTMLElement, viewport: InstanceType<typeof RowsViewport>, options = {}, container = list) => {
      const group = new RovingFocus(container, { items: 'li', orientation: 'vertical', wrap: true, ...options });
      stops.push(() => group.destroy());
      return async (start: string, skip = 1) => {
        const isSearched = viewport.search(group, document.activeElement as HTMLElement, skip, text => text.startsWith(start));
        for (let i = 0; i < 20; i++) {
          await settle();
        }

        return isSearched;
      };
    };
    const options = { text: (item: number) => `n${item}` };

    it('gives the focus to the first item with the text, rendered or not, going round', async () => {
      const { list, viewport } = await setup({ options });
      const search = searcher(list, viewport);
      (list.children[0] as HTMLElement).focus();

      expect(await search('n70')).toBe(true);
      expect(focus()).toBe('70');
      await search('n70');
      expect(focus()).toBe('700');
      await search('n70', 0);
      expect(focus()).toBe('700');
      await search('n1');
      expect(focus()).toBe('1');
      // Nothing to find, or nothing else
      await search('n1000');
      expect(focus()).toBe('1');
      await search('n999');
      await search('n999');
      expect(focus()).toBe('999');
    });

    it('passes over the items disabled, going back to the one it left when all are', async () => {
      const { list, viewport, shown } = await setup({ options, disabled: item => (item >= 50 && item < 60) || item === 500 || item >= 800 });
      const search = searcher(list, viewport);
      (list.children[2] as HTMLElement).focus();

      await search('n5');
      expect(focus()).toBe('5');
      await search('n5');
      expect(focus()).toBe('501');
      await search('n8');
      expect(focus()).toBe('8');
      await search('n99');
      expect(focus()).toBe('99');
      await search('n999');
      expect(focus()).toBe('99');
      expect(shown()).toContain(99);
    });

    it('goes on from the row that left the focus to the list, and from the first one without it', async () => {
      const { list, scroll, viewport, items } = await setup({ options });
      const search = searcher(list, viewport);
      list.tabIndex = -1;
      list.focus();
      await search('n2', 0);
      expect(focus()).toBe('2');

      (list.children[2] as HTMLElement).focus();
      await scroll(5000);
      expect(focus()).toBe('UL');
      await search('n2');
      expect(focus()).toBe('20');

      await scroll(5000);
      items.set([]);
      await settle();
      expect(await search('n2')).toBe(true);
      expect(focus()).toBe('UL');
    });

    it('keeps the column of a grid', async () => {
      const { list, viewport } = await setup({ options, cells: 3 });
      const search = searcher(list, viewport, { items: 'i', orientation: 'both' });
      (list.children[0].children[1] as HTMLElement).focus();

      await search('n600');
      expect(focus()).toBe('600:1');
      await search('n600', 0);
      expect(focus()).toBe('600:1');
    });

    it('is left to the group without a text, telling it once in development when rows are missing, and without a layout', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const short = await setup({ count: 2 });
      (short.list.children[0] as HTMLElement).focus();
      expect(await searcher(short.list, short.viewport)('n1')).toBe(false);
      expect(warn).not.toHaveBeenCalled();

      const { list, scroll, viewport } = await setup();
      const search = searcher(list, viewport);
      (list.children[0] as HTMLElement).focus();
      expect(await search('n1')).toBe(false);
      expect(await search('n1')).toBe(false);
      expect(warn.mock.calls).toEqual([[expect.stringContaining('give virtualRows the text of an item'), list]]);

      const last = await setup();
      await last.scroll(1e6);
      (last.list.lastElementChild as HTMLElement).focus();
      await searcher(last.list, last.viewport)('n1');
      expect(warn).toHaveBeenCalledTimes(2);
      warn.mockRestore();
      await scroll(0);

      const hidden = await setup({ options });
      hidden.state.shown = false;
      await resize();
      await frame();
      (hidden.list.children[0] as HTMLElement).focus();
      expect(await searcher(hidden.list, hidden.viewport)('n1')).toBe(false);
    });
  });

  it('goes back to the row it left when the ones after it are all disabled, without wrap', async () => {
    const { list } = await setup({ count: 200, disabled: item => item > 5 });
    const press = rove(list, { wrap: false });
    (list.children[5] as HTMLElement).focus();

    await press('ArrowDown');
    expect(focus()).toBe('5');
  });

  it('leaves the focus on the list when no row is left to take it', async () => {
    let isDisabled = false;
    const { list } = await setup({ count: 200, disabled: () => isDisabled });
    const press = rove(list);
    (list.children[0] as HTMLElement).focus();
    isDisabled = true;

    await press('End');
    expect(focus()).toBe('UL');
    await press('ArrowDown');
    expect(focus()).toBe('UL');
  });

  it('keeps the column in a grid, entered from its header as well', async () => {
    const { list, scroll, view } = await setup({ cells: 3 });
    const header = document.createElement('div');
    header.setAttribute('role', 'row');
    header.innerHTML = '<b role="gridcell" tabindex="0">a</b><b role="gridcell" tabindex="0">b</b><b role="gridcell" tabindex="0"></b>';
    view.prepend(header);
    const press = rove(view, { items: '[role="gridcell"]', orientation: 'both' });
    const cell = (row: number, column: number) => list.children[row].children[column] as HTMLElement;
    cell(9, 1).focus();

    await press('ArrowDown');
    expect(focus()).toBe('10:1');
    await press('End');
    expect(focus()).toBe('10:2');
    await press('ArrowRight');
    expect(focus()).toBe('11:0');
    await press('End', { ctrlKey: true });
    expect(focus()).toBe('999:2');
    await press('Home', { ctrlKey: true });
    expect(focus()).toBe('ab:0');

    await scroll(5000);
    (header.children[1] as HTMLElement).focus();
    await press('ArrowDown');
    expect(focus()).toBe('0:1');
    await press('ArrowUp');
    expect(focus()).toBe('ab:1');
    await press('ArrowUp');
    expect(focus()).toBe('999:0');
  });

  it('goes round to the next row, or to the next column, when a single row is rendered', async () => {
    const { list, state } = await setup({ cells: 2, options: { initial: 1 } });
    state.height = 1;
    dispatchEvent(new Event('resize'));
    await settle();
    expect(list.children).toHaveLength(1);
    const press = rove(list, { items: '[role="gridcell"]', orientation: 'both' });
    (list.children[0].children[1] as HTMLElement).focus();

    await press('ArrowRight');
    expect(focus()).toBe('1:0');
    await press('ArrowDown');
    expect(focus()).toBe('2:0');
  });

  it('goes on from the row that held the focus as it went out of view', async () => {
    const { items, list, scroll, shown, viewport, window } = await setup();
    const press = rove(list);
    (list.children[3] as HTMLElement).focus();
    await scroll(5000);
    expect(focus()).toBe('UL');

    // The keys of no use to the group are the browser's
    for (const init of [{ key: 'ArrowRight' }, { key: 'ArrowDown', ctrlKey: true }, { key: 'ArrowDown', altKey: true }, { key: 'PageDown' }]) {
      expect(await press(init.key, init)).toBe(false);
    }

    expect(shown()).toContain(500);
    expect(await press('ArrowDown')).toBe(true);
    expect(focus()).toBe('4');

    await scroll(5000);
    await press('End');
    expect(focus()).toBe('999');

    // The row in view again, and a list now shorter
    await scroll(0);
    await scroll(9900);
    await press('ArrowUp');
    expect(focus()).toBe('998');
    await scroll(0);
    items.set(range(0, 49));
    viewport.follow(window as unknown as VirtualWindowType);
    await settle();
    await press('ArrowUp');
    expect(focus()).toBe('49');
  });

  it('takes the focus of a row removed, the arrows going to the ones that were beside it', async () => {
    const { items, list, viewport, window } = await setup();
    const change = async (next: number[]) => {
      items.set(next);
      viewport.follow(window as unknown as VirtualWindowType);
      await settle();
    };
    const press = rove(list, { wrap: false });
    (list.children[3] as HTMLElement).focus();
    await change(items().filter(item => item !== 3));
    expect(focus()).toBe('UL');
    await press('ArrowDown');
    expect(focus()).toBe('4');

    await change(items().filter(item => item !== 4));
    await press('ArrowUp');
    expect(focus()).toBe('2');

    // Past the end of a list now shorter, then empty
    await press('End');
    await change(range(0, 499));
    expect(focus()).toBe('UL');
    await press('ArrowUp');
    expect(focus()).toBe('499');
    await change([]);
    expect(focus()).toBe('UL');
    await press('ArrowUp');
    expect(focus()).toBe('UL');
    await change(range(0, 9));
    await press('Home');
    expect(focus()).toBe('0');
  });

  it('goes on from the item that held the focus wherever the change of the items takes it, and leaves the focus given elsewhere', async () => {
    const { items, list, scroll, viewport, window } = await setup();
    const change = async (next: number[], then = () => undefined as void) => {
      items.set(next);
      viewport.follow(window as unknown as VirtualWindowType);
      await Promise.resolve().then(then);
      await settle();
    };
    const press = rove(list);
    (list.children[3] as HTMLElement).focus();
    await change([...range(1000, 1099), ...items()]);
    expect(focus()).toBe('UL');
    await press('ArrowDown');
    expect(focus()).toBe('4');

    await scroll(5000);
    await change(items().slice(50));
    await press('ArrowUp');
    expect(focus()).toBe('3');

    const other = document.body.appendChild(document.createElement('button'));
    await change(items().filter(item => item !== 3), () => other.focus());
    expect(focus()).toBe('BUTTON');
  });

  it('goes on from the same cell of the row that held the focus', async () => {
    const { list, scroll } = await setup({ cells: 3 });
    const press = rove(list, { items: '[role="gridcell"]', orientation: 'both' });
    (list.children[3].children[2] as HTMLElement).focus();

    await scroll(5000);
    await press('ArrowDown');
    expect(focus()).toBe('4:2');
  });

  it('has no row to go on from when the list took the focus by itself, or is another one', async () => {
    const { list, scroll, viewport } = await setup();
    const press = rove(list);
    list.tabIndex = 0;
    list.focus();
    expect(await press('ArrowDown')).toBe(false);
    expect(focus()).toBe('UL');

    (list.children[3] as HTMLElement).focus();
    await scroll(5000);
    viewport.follow(new VirtualWindow(() => range(0, 99), { size: 10 }) as unknown as VirtualWindowType);
    await settle();
    expect(await press('ArrowDown')).toBe(false);
  });

  it('leaves the focus to the rows rendered while the list is not laid out', async () => {
    const { list, state } = await setup();
    state.shown = false;
    dispatchEvent(new Event('resize'));
    const press = rove(list);
    (list.children[0] as HTMLElement).focus();

    await press('End');
    expect(focus()).toBe('9');
  });

  it('is the list of its element until it is destroyed', async () => {
    const { list, viewport } = await setup();
    expect(ROW_LISTS.get(list)).toBe(viewport);

    viewport.release();
    expect(ROW_LISTS.get(list)).toBe(viewport);
    viewport.destroy();
    expect(ROW_LISTS.has(list)).toBe(false);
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
