// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findScroller } from './scroller.utils';

/**
 * Creates an element inside another one, scrolling as told.
 */
function create(parent: Node, overflow = 'visible'): HTMLElement {
  const element = document.createElement('div');
  element.style.overflowY = overflow;
  return parent.appendChild(element);
}

/**
 * Lays out an element, from the top of a window 500 px high.
 */
function layOut(element: Element, clientHeight: number, scrollHeight = clientHeight): void {
  vi.stubGlobal('innerHeight', 500);
  element.getBoundingClientRect = () => ({ top: 0, bottom: clientHeight }) as DOMRect;
  Object.defineProperties(element, { clientHeight: { configurable: true, value: clientHeight }, scrollHeight: { configurable: true, value: scrollHeight } });
}

describe('findScroller', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
    document.body.removeAttribute('style');
    document.documentElement.removeAttribute('style');
  });

  it('finds the element itself, or the nearest one around it that scrolls', () => {
    const outer = create(document.body, 'scroll');
    const hidden = create(outer, 'hidden');
    const inner = create(hidden);

    expect(findScroller(inner)).toBe(outer);
    inner.style.overflowY = 'auto';
    expect(findScroller(inner)).toBe(inner);
  });

  it('goes through the shadow roots and the slots', () => {
    const outer = create(document.body, 'auto');
    const host = create(outer);
    const root = host.attachShadow({ mode: 'open' });
    const inside = create(root);
    expect(findScroller(inside)).toBe(outer);

    const view = create(root, 'auto');
    view.append(document.createElement('slot'));
    const slotted = create(host);
    Object.defineProperty(slotted, 'assignedSlot', { value: view.firstChild });
    expect(findScroller(slotted)).toBe(view);
  });

  it('goes through a form with a field named like the parent of a node', () => {
    const outer = create(document.body, 'auto');
    const form = outer.appendChild(document.createElement('form'));
    const inner = create(form);
    for (const name of ['parentNode', 'assignedSlot']) {
      Object.defineProperty(form, name, { configurable: true, value: form.appendChild(document.createElement('input')) });
    }

    expect(findScroller(inner)).toBe(outer);
  });

  it('leaves out an element grown with its content past the window, whose overflow is the one of its overflow-x', () => {
    const outer = create(document.body, 'auto');
    const wrapper = create(outer, 'auto');
    const inner = create(wrapper);
    layOut(inner, 20000);
    // Something of the last row goes past it, as an open menu
    layOut(wrapper, 20000, 20200);
    expect(findScroller(inner)).toBe(outer);

    // Higher than the window by its own height, or lower with everything in view
    layOut(wrapper, 600, 20000);
    expect(findScroller(inner)).toBe(wrapper);
    layOut(inner, 500);
    layOut(wrapper, 500);
    expect(findScroller(inner)).toBe(wrapper);
  });

  it('leaves out the element itself when it grows with its rows', () => {
    const list = create(document.body, 'auto');
    layOut(list, 20000);
    expect(findScroller(list)).toBeNull();
    layOut(list, 600, 20000);
    expect(findScroller(list)).toBe(list);
  });

  it('finds none when only the page scrolls, the one taking the overflow of the body included', () => {
    document.body.style.overflowY = 'auto';
    // The initial value, which happy-dom does not give
    document.documentElement.style.overflow = 'visible';
    expect(findScroller(create(document.body))).toBeNull();
  });

  it('finds the body scrolling by itself, as the root has an overflow of its own', () => {
    const inner = create(document.body);
    document.documentElement.style.overflowY = 'hidden';
    expect(findScroller(inner)).toBeNull();

    document.body.style.overflowY = 'auto';
    expect(findScroller(inner)).toBe(document.body);
    document.documentElement.style.overflow = 'clip visible';
    expect(findScroller(inner)).toBe(document.body);
  });
});
