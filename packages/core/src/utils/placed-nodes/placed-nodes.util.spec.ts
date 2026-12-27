// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { _DISCARD_KEY, CLEANUP, HEADER, LEAVE_HANDLER } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { LeaveHandler } from '../../types/leave-handler.type';
import { _scope, clear, ELEMENT_LAYOUT, EMPTY_LAYOUT, isLeaving, trackNode } from '../context/context.util';
import { markLeavingScope } from '../leaving/leaving.util';
import { _placeNode, _releasePlacedNode } from './placed-nodes.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Renders an element at the top of a scope held by another one, as the branch of a block, registering the handler, if
 * any, on it as `onLeave` does.
 */
function render(handler?: LeaveHandler) {
  const holder = _scope(null, EMPTY_LAYOUT);
  const scope: _Context = _scope(holder, ELEMENT_LAYOUT);
  const parent = document.createElement('div');
  const element: Element & Partial<Record<typeof LEAVE_HANDLER, LeaveHandler>> = parent.appendChild(document.createElement('p'));
  trackNode(element, parent, scope, HEADER);
  if (handler) {
    element[LEAVE_HANDLER] = handler;
    markLeavingScope(scope);
  }

  return { holder, scope, parent, element };
}

/**
 * Places an element elsewhere, in a holder appended to a target of the document, as `@@portal` does.
 */
function place(element: Element) {
  const target = document.body.appendChild(document.createElement('main'));
  const placed = target.appendChild(document.createElement('xd-portal'));
  placed.appendChild(element);
  _placeNode(element, placed);
  return { target, placed };
}

describe('_placeNode', () => {
  afterEach(() => document.body.replaceChildren());

  // First: no node is placed before
  it('releases no node while none is placed, and leaves where it is a node moved elsewhere without being placed', () => {
    const { scope, element } = render();
    const other = document.createElement('section');
    other.appendChild(element);

    clear(scope);

    expect(element.parentNode).toBe(other);
    expect(_releasePlacedNode(element)).toBe(false);
  });

  it('removes the node standing for a node placed elsewhere at the top of a cleared scope, taking charge of it', () => {
    const { scope, element } = render();
    const { target, placed } = place(element);

    clear(scope);

    expect(placed.parentNode).toBeNull();
    expect(target.childNodes).toHaveLength(0);
    expect(element.parentNode).toBe(placed);
    expect(_releasePlacedNode(element)).toBe(false);
  });

  it('leaves where it is a node moved elsewhere without being placed, also once another one is', () => {
    const { scope, element } = render();
    const other = document.createElement('section');
    other.appendChild(element);

    clear(scope);

    expect(element.parentNode).toBe(other);
  });

  it('keeps the node standing for a placed node while the node leaves, then removes it', async () => {
    let resolve!: () => void;
    const handler = vi.fn(() => new Promise<void>(settle => resolve = settle));
    const { holder, scope, parent, element } = render(handler);
    const { target, placed } = place(element);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledExactlyOnceWith(element);
    expect(isLeaving(element)).toBe(true);
    expect(placed.parentNode).toBe(target);
    expect(holder[CLEANUP]).toEqual(expect.objectContaining({ node: element, removed: placed, parentNode: target }));
    expect(_releasePlacedNode(element)).toBe(false);
    expect(parent.childNodes).toHaveLength(0);

    resolve();
    await flush();
    expect(placed.parentNode).toBeNull();
    expect(isLeaving(element)).toBe(false);
  });

  it('removes at once the node standing for a placed node whose handler returns no promise', () => {
    const handler = vi.fn();
    const { holder, scope, element } = render(handler);
    const { placed } = place(element);

    clear(scope, true, holder);

    expect(handler).toHaveBeenCalledOnce();
    expect(placed.parentNode).toBeNull();
  });

  it.each(['the node standing for it', 'its target'])('takes charge of a placed node also when %s is out of the document, destroying the components it holds', taken => {
    const handler = vi.fn(() => new Promise<void>(() => { }));
    const { holder, scope, element } = render(handler);
    const { target, placed } = place(element);
    const discarded = vi.fn();
    Object.assign(element.appendChild(document.createElement('x-inner')), { [_DISCARD_KEY]: discarded });
    (taken === 'its target' ? target : placed).remove();

    clear(scope, true, holder);

    expect(discarded).toHaveBeenCalledOnce();
    // No exit is played out of the page
    expect(handler).not.toHaveBeenCalled();
    expect(placed.parentNode).toBeNull();
    expect(_releasePlacedNode(element)).toBe(false);
  });

  it('leaves a placed node to the directive placing it when the scope does not remove its nodes', () => {
    const kept = render();
    const { target } = place(kept.element);
    clear(kept.scope, false);
    expect(target.childNodes).toHaveLength(1);
    expect(_releasePlacedNode(kept.element)).toBe(true);
    expect(_releasePlacedNode(kept.element)).toBe(false);
  });
});
