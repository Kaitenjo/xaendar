// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

/**
 * What the elements run, and whether the motion is reduced.
 */
const state = vi.hoisted(() => ({ end: 300, reduced: false }));

vi.mock('../../utils/css-animation/css-animation.utils', async importOriginal => Object.assign({}, await importOriginal<object>(), {
  prefersReducedMotion: () => state.reduced,
  readAnimationTimes: () => ({ duration: state.end, end: state.end, names: new Set() })
}));

const { _rowsObserver } = await import('@xaendar/core');
const { playClasses } = await import('../../utils/css-animation/css-animation.utils');
const { RowMotion } = await import('./row-motion.model');

/**
 * The height of a row, and the place of the list in the window.
 */
const HEIGHT = 20;
let listTop = 100;

/**
 * The rows without a box, as the ones with `display: none`.
 */
const hidden = new Set<Element>();

/**
 * The lists of the test, removed after it.
 */
const lists = new Array<Element>();

/**
 * A box of the window.
 */
function box(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height } as DOMRect;
}

/**
 * Creates a list whose rows are laid out one below the other, each one followed with the move given.
 */
function setup(moves: ReadonlyArray<unknown>, { root = false, ignoreReducedMotion = false, tags = ['ul', 'li'] } = {}) {
  const host = document.createElement(tags[0]);
  const parent: HTMLElement | ShadowRoot = root ? host.attachShadow({ mode: 'open' }) : host;
  document.body.append(host);
  lists.push(host);
  host.getBoundingClientRect = () => box(10, listTop, 100, 1000);
  const add = (move: unknown): HTMLElement => {
    const row = document.createElement(tags[1]);
    parent.append(row);
    row.getBoundingClientRect = () => hidden.has(row)
      ? box(0, 0, 0, 0)
      : box(10, listTop + [...parent.children].indexOf(row) * HEIGHT, 100, HEIGHT);
    motions.set(row, RowMotion.add(row, { move: () => move as string, ignoreReducedMotion: () => ignoreReducedMotion }));
    return row;
  };
  const motions = new Map<HTMLElement, ReturnType<typeof RowMotion.add>>();
  const rows = moves.map(add);
  return { host, parent, rows, add, motions, change: (left = false) => _rowsObserver(parent)!.rowsChange(left) };
}

/**
 * Records the classes, the transition and the translation of an element each time its class is applied.
 */
function starts(element: HTMLElement): string[] {
  const seen = new Array<string>();
  const { classList, style } = element;
  const layout = lists[0] as HTMLElement;
  const measure = layout.getBoundingClientRect;
  // The layout read between the two writes finds the element where it was
  layout.getBoundingClientRect = () => {
    if (style.translate) {
      seen.push(`${style.transition} ${style.translate} ${classList.contains('slide')}`);
    }

    return measure.call(layout);
  };

  return seen;
}

const microtask = () => Promise.resolve();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame'] });
});

afterEach(() => {
  vi.useRealTimers();
  lists.splice(0).forEach(list => list.remove());
  hidden.clear();
  listTop = 100;
  state.end = 300;
  state.reduced = false;
});

describe('RowMotion', () => {
  it('starts from where they were the rows a change moved, with the class of move, removed once their transition is over', async () => {
    const { parent, rows: [a, b, c], change } = setup(['slide', 'slide', 'slide']);
    const seen = starts(a);

    change();
    parent.append(a);
    expect(a.className).toBe('');
    await microtask();

    expect(seen).toEqual(['none 0px -40px false']);
    expect(a.style.translate).toBe('');
    expect(a.style.transition).toBe('');
    expect([a, b, c].map(row => row.className)).toEqual(['slide', 'slide', 'slide']);

    vi.advanceTimersByTime(399);
    expect(a.className).toBe('slide');
    vi.advanceTimersByTime(1);
    expect([a, b, c].map(row => row.className)).toEqual(['', '', '']);
  });

  it('moves with each of the classes of a text, removed together, or left to a row leaving meanwhile', async () => {
    const { parent, rows: [a, b], change } = setup(['slide slow', ' slide\tslow ']);

    change();
    parent.append(a);
    await microtask();
    expect([a.className, b.className]).toEqual(['slide slow', 'slide slow']);
    change();
    parent.append(b);
    await microtask();
    expect([a.className, b.className]).toEqual(['slide slow', 'slide slow']);

    playClasses(b, ['fade', 'slow']);
    vi.advanceTimersByTime(400);
    expect([a.className, b.className]).toEqual(['', 'slide slow fade']);
  });

  it('takes the classes of the move running from a row about to leave, whose end then changes nothing, never the animation of a function', async () => {
    const cancel = vi.fn();
    const { parent, rows: [a, b], motions, change } = setup(['slide slow', () => ({ cancel })]);
    a.classList.add('card');

    motions.get(a)!.release(a);
    expect(a.className).toBe('card');

    change();
    parent.append(a);
    await microtask();
    expect(a.className).toBe('card slide slow');
    motions.get(a)!.release(a);
    motions.get(b)!.release(b);
    expect(a.className).toBe('card');
    expect(cancel).not.toHaveBeenCalled();

    a.classList.add('slow');
    vi.advanceTimersByTime(400);
    expect(a.className).toBe('card slow');
  });

  it('moves the rows of a form, themselves forms, and lets them go, whatever the names of their fields, which the browser gives in place of their members', async () => {
    const { host, parent, rows: [a], motions, change } = setup(['slide', 'slide'], { tags: ['form', 'form'] });
    const measure = vi.spyOn(HTMLFormElement.prototype, 'getBoundingClientRect').mockImplementation(host.getBoundingClientRect);
    onTestFinished(() => measure.mockRestore());
    const field = document.createElement('input');
    Object.defineProperty(host, 'getBoundingClientRect', { configurable: true, value: field });
    Object.defineProperty(a, 'classList', { configurable: true, value: field });

    change();
    parent.append(a);
    await microtask();
    expect(a.className).toBe('slide');

    motions.get(a)!.release(a);
    expect(a.className).toBe('');
  });

  it('puts back the transition and the translation the style of the row declares', async () => {
    const { parent, rows: [a], change } = setup(['slide', 'slide']);
    a.style.transition = 'color 1s';
    a.style.translate = '1px 2px';

    change();
    parent.append(a);
    await microtask();
    expect([a.style.transition, a.style.translate]).toEqual(['color 1s', '1px 2px']);

    change();
    parent.prepend(a);
    await microtask();
    expect([a.style.transition, a.style.translate]).toEqual(['color 1s', '1px 2px']);
  });

  it('gives the function of move how far the row was, and cancels the animation it returned when the row moves again', async () => {
    const animation = { cancel: vi.fn() };
    const move = vi.fn(() => animation);
    const { parent, rows: [a, b], change } = setup([move, vi.fn()]);

    change();
    parent.append(a);
    await microtask();
    expect(move.mock.calls).toEqual([[a, { x: 0, y: -HEIGHT }]]);
    expect(b.className).toBe('');

    change();
    expect(animation.cancel).not.toHaveBeenCalled();
    parent.prepend(a);
    await microtask();
    expect(animation.cancel).toHaveBeenCalledOnce();
    expect(move).toHaveBeenLastCalledWith(a, { x: 0, y: HEIGHT });
  });

  it('keeps the class of a row moving again until its last transition is over', async () => {
    const { parent, rows: [a], change } = setup(['slide', 'slide']);
    change();
    parent.append(a);
    await microtask();
    vi.advanceTimersByTime(200);

    change();
    parent.prepend(a);
    await microtask();
    vi.advanceTimersByTime(300);
    expect(a.className).toBe('slide');
    vi.advanceTimersByTime(100);
    expect(a.className).toBe('');
  });

  it('removes at once a class running no transition, and moves at once a row whose move is now empty', async () => {
    let move = 'slide';
    const { parent, rows: [a], change } = setup(['slide']);
    const row = document.createElement('li');
    parent.append(row);
    let top = 0;
    row.getBoundingClientRect = () => box(10, listTop + top, 100, HEIGHT);
    RowMotion.add(row, { move: () => move, ignoreReducedMotion: () => false });
    state.end = 0;

    change();
    top = 50;
    await microtask();
    expect(row.className).toBe('');
    expect(a.className).toBe('');

    move = '';
    state.end = 300;
    change();
    top = 0;
    await microtask();
    expect(row.className).toBe('');
  });

  it('takes several changes as one, from the places last painted, moving the rows once', async () => {
    const move = vi.fn();
    const { parent, rows: [a], change } = setup([move, '', '']);

    change();
    parent.append(a);
    change(true);
    parent.insertBefore(a, parent.children[1]);
    await microtask();
    vi.runAllTimers();

    expect(move.mock.calls).toEqual([[a, { x: 0, y: -HEIGHT }]]);
  });

  it('waits for the next frame when a row that waited to leave is removed', async () => {
    const move = vi.fn();
    const { rows: [a, b], change } = setup(['', move]);

    change(true);
    a.remove();
    await microtask();
    expect(move).not.toHaveBeenCalled();

    vi.advanceTimersToNextFrame();
    expect(move.mock.calls).toEqual([[b, { x: 0, y: HEIGHT }]]);
  });

  it('does not move the rows of a list moving with the page, nor the ones that stay, the new ones and the ones not rendered', async () => {
    const stays = vi.fn();
    const appears = vi.fn();
    const disappears = vi.fn();
    const created = vi.fn();
    const { parent, rows: [, second, third], add, change } = setup([stays, appears, disappears]);
    hidden.add(second);

    change();
    listTop = 300;
    hidden.delete(second);
    hidden.add(third);
    const row = add(created);
    parent.insertBefore(row, second);
    await microtask();

    for (const move of [stays, appears, disappears, created]) {
      expect(move).not.toHaveBeenCalled();
    }
  });

  it('puts in place at once a row whose places are both out of the window', async () => {
    const leaves = vi.fn();
    const passes = vi.fn();
    const { rows: [, , row], parent, change } = setup([leaves, '', passes]);
    listTop = innerHeight - HEIGHT;

    change();
    parent.insertBefore(row, parent.children[1]);
    await microtask();
    // The second place is right below the window
    expect(passes).not.toHaveBeenCalled();

    change();
    parent.prepend(row);
    await microtask();
    expect(passes).toHaveBeenCalledOnce();
    expect(leaves).toHaveBeenCalledOnce();
  });

  it('moves nothing when the motion is to be reduced, unless told to ignore it', async () => {
    state.reduced = true;
    const move = vi.fn();
    const ignoring = vi.fn();
    const list = setup([move, '']);
    const other = setup([ignoring, ''], { ignoreReducedMotion: true });

    list.change();
    other.change();
    list.parent.append(list.rows[0]);
    other.parent.append(other.rows[0]);
    await microtask();

    expect(move).not.toHaveBeenCalled();
    expect(ignoring).toHaveBeenCalledOnce();
  });

  it('follows the rows of a shadow root, from the edge of its host', async () => {
    const move = vi.fn();
    const { parent, rows: [a], change } = setup([move, ''], { root: true });

    change();
    parent.append(a);
    await microtask();

    expect(move.mock.calls).toEqual([[a, { x: 0, y: -HEIGHT }]]);
  });

  it('moves nothing in a list removed from the document before the change is rendered', async () => {
    const move = vi.fn();
    const { host, parent, rows: [a], change } = setup([move, '']);

    change();
    parent.append(a);
    host.remove();
    await microtask();

    expect(move).not.toHaveBeenCalled();
  });

  it('stops observing the node once its last row is removed', () => {
    const { parent, rows: [a, b], motions } = setup(['slide', 'slide']);

    motions.get(a)!.remove(a);
    expect(_rowsObserver(parent)).toBe(motions.get(b));
    motions.get(b)!.remove(b);

    expect(_rowsObserver(parent)).toBeUndefined();
  });
});
