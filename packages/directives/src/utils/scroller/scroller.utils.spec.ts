// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { findScroller } from './scroller.utils';

/**
 * Creates an element inside another one, scrolling as told.
 */
function create(parent: Node, overflow = 'visible'): HTMLElement {
  const element = document.createElement('div');
  element.style.overflowY = overflow;
  return parent.appendChild(element);
}

describe('findScroller', () => {
  afterEach(() => document.body.replaceChildren());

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

  it('finds none when only the page scrolls, whatever the overflow of the body', () => {
    document.body.style.overflowY = 'auto';
    expect(findScroller(create(document.body))).toBeNull();
    document.body.removeAttribute('style');
  });
});
