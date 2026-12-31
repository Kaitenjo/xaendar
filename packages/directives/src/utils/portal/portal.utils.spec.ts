// @vitest-environment happy-dom
import { _defineRender, _releasePlacedNode, _scope, CustomElement, WebComponent } from '@xaendar/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closePortal, movePortal, openPortal, PORTAL_TAG, resolvePortalTarget, resumePortal, suspendPortal } from './portal.utils';

let counter = 0;

/**
 * Creates a component recording its destruction, its suspension and its resumption.
 */
function createComponent() {
  const calls: string[] = [];
  const selector = `x-portal-${counter++}`;

  @WebComponent({ selector, templateUrl: './x.html' })
  class Component extends CustomElement {
    public onDestroy(): void {
      calls.push('destroy');
    }

    public onDisconnect(): void {
      calls.push('disconnect');
    }

    public onConnect(): void {
      calls.push('connect');
    }
  }
  _defineRender(Component, () => _scope(null, { size: 5, nodes: 5 } as never));

  return { element: document.createElement(selector), calls };
}

/**
 * Renders an element in the shadow root of a host adopting a stylesheet, as a component renders it.
 */
function renderInComponent() {
  const host = document.body.appendChild(document.createElement('div'));
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  root.adoptedStyleSheets = [sheet];
  const element = root.appendChild(document.createElement('aside'));
  return { host, root, sheet, element };
}

describe('openPortal', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('moves the element into the shadow root of a holder appended to the target, adopting the stylesheets of its component', () => {
    const { root, sheet, element } = renderInComponent();
    const target = document.body.appendChild(document.createElement('section'));

    const { holder, placeholder } = openPortal(element, target);

    expect(holder.localName).toBe(PORTAL_TAG);
    expect(root.firstChild).toBe(placeholder);
    expect(target.lastChild).toBe(holder);
    expect(holder.shadowRoot!.firstChild).toBe(element);
    expect(root.contains(element)).toBe(false);
    const [holderSheet, componentSheet] = holder.shadowRoot!.adoptedStyleSheets;
    expect(componentSheet).toBe(sheet);
    expect(holderSheet.cssRules[0].cssText).toContain('display: contents');
    // One sheet for every holder
    expect(openPortal(document.body.appendChild(document.createElement('p')), target).holder.shadowRoot!.adoptedStyleSheets).toEqual([holderSheet]);
  });

  it('makes the content find the services from the place it is written in, also while it leaves', () => {
    const OWNER = Symbol.for('xaendar.owner');
    const { root, element } = renderInComponent();
    const portal = openPortal(element, document.body);
    const holder = portal.holder as unknown as Record<symbol, unknown>;
    expect(holder[OWNER]).toBe(portal.placeholder);
    expect((globalThis as Record<symbol, unknown>)[OWNER]).toBe(true);

    _releasePlacedNode(element);
    closePortal(element, portal);

    expect(portal.placeholder.parentNode).toBeNull();
    expect(holder[OWNER]).toBe(root);
  });

  it('keeps the place of the content as it leaves when nothing holds it any more', () => {
    const { root, element } = renderInComponent();
    const portal = openPortal(element, document.body);
    root.replaceChildren();
    _releasePlacedNode(element);
    closePortal(element, portal);

    expect((portal.holder as unknown as Record<symbol, unknown>)[Symbol.for('xaendar.owner')]).toBe(portal.placeholder);
  });

  it('moves the element with moveBefore where the browser has it, so that its components stay connected', () => {
    const { element } = renderInComponent();
    const moveBefore = vi.fn(function (this: ParentNode, node: Node) {
      this.appendChild(node);
    });
    Object.defineProperty(ShadowRoot.prototype, 'moveBefore', { configurable: true, value: moveBefore });
    Object.defineProperty(Element.prototype, 'moveBefore', { configurable: true, value: moveBefore });

    try {
      const { holder, placeholder } = openPortal(element, document.body);
      movePortal(holder, document.body.appendChild(document.createElement('section')));
      closePortal(element, { holder, placeholder });
    } finally {
      delete (ShadowRoot.prototype as Partial<ShadowRoot>).moveBefore;
      delete (Element.prototype as Partial<Element>).moveBefore;
    }

    expect(moveBefore).toHaveBeenCalledTimes(3);
    expect(moveBefore).toHaveBeenCalledWith(element, null);
    expect(moveBefore).toHaveBeenLastCalledWith(element, expect.any(Comment));
  });

  it('takes the element out of a form whatever the names of its fields', () => {
    const form = document.body.appendChild(document.createElement('form'));
    const element = form.appendChild(document.createElement('aside'));
    Object.defineProperty(form, 'insertBefore', { configurable: true, value: document.createElement('input') });

    const { holder, placeholder } = openPortal(element, document.body);

    expect(holder.shadowRoot!.firstChild!.firstChild).toBe(element);
    expect(placeholder.parentNode).toBe(form);
  });

  it('moves a form into another one whatever the names of their fields', () => {
    const element = document.body.appendChild(document.createElement('form'));
    const target = document.body.appendChild(document.createElement('form'));
    for (const [form, name] of [[element, 'getRootNode'], [element, 'parentNode'], [target, 'append']] as const) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }

    const { holder, placeholder } = openPortal(element, target);

    expect(holder.shadowRoot!.firstChild!.firstChild).toBe(element);
    expect(holder.parentNode).toBe(target);
    expect(placeholder.parentNode).toBe(document.body);
  });

  it('never takes the child of an element straight to a shadow root, nor back from one, which crashes Chromium with the focus in it', () => {
    const { root, element } = renderInComponent();
    const box = root.appendChild(document.createElement('div'));
    box.append(element);

    const portal = openPortal(element, document.body);

    const place = element.parentElement!;
    expect(place.localName).toBe(PORTAL_TAG);
    expect(place.parentNode).toBe(portal.holder.shadowRoot);
    expect(portal.holder.shadowRoot!.adoptedStyleSheets[0].cssRules[1].cssText).toMatch(/^xd-portal \{ display: contents !important/);
    closePortal(element, portal);
    expect([...box.childNodes]).toEqual([element]);
  });

  it('keeps the focus in the element wherever it goes, where the browser takes it away from a node it moves', () => {
    const { root, element } = renderInComponent();
    const field = element.appendChild(document.createElement('input'));
    field.focus();
    const focus = vi.spyOn(field, 'focus');
    const { insertBefore } = Node.prototype;
    vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <Inserted extends Node>(this: Node, node: Inserted, reference: Node | null) {
      if (node.contains(element)) {
        field.blur();
      }

      return insertBefore.call(this, node, reference) as Inserted;
    });

    const { holder, placeholder } = openPortal(element, document.body);
    expect(holder.shadowRoot!.activeElement).toBe(field);
    movePortal(holder, document.body.appendChild(document.createElement('section')));
    expect(holder.shadowRoot!.activeElement).toBe(field);
    closePortal(element, { holder, placeholder });

    expect(root.activeElement).toBe(field);
    expect(focus.mock.calls).toEqual(Array(3).fill([{ preventScroll: true }]));
  });

  it('appends an element that is not in the document', () => {
    const element = document.createElement('aside');

    expect(openPortal(element, document.body).holder.shadowRoot!.firstChild).toBe(element);
  });
});

describe('closePortal', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('puts the element back in its place and removes the holder, while its template still renders it', () => {
    const { root, element } = renderInComponent();
    const after = root.appendChild(document.createElement('footer'));
    const portal = openPortal(element, document.body);

    closePortal(element, portal);

    expect([...root.childNodes]).toEqual([element, after]);
    expect(portal.holder.isConnected).toBe(false);
  });

  it('removes the holder with an element that was not in the document', () => {
    const element = document.createElement('aside');
    const portal = openPortal(element, document.body);

    closePortal(element, portal);

    expect(element.parentNode).toBe(portal.holder.shadowRoot);
    expect(document.body.childNodes).toHaveLength(0);
  });

  it('destroys the components of the holder it removes, as the framework removes its nodes', () => {
    const { element, calls } = createComponent();
    const portal = openPortal(element, document.body);

    closePortal(element, portal);

    expect(calls).toEqual(['destroy']);
  });

  it('leaves the holder to the scope that took charge of it, removing only the placeholder', () => {
    const { root, element } = renderInComponent();
    const portal = openPortal(element, document.body);
    // As the scope of the template does when it removes the element
    _releasePlacedNode(element);

    closePortal(element, portal);

    expect(root.childNodes).toHaveLength(0);
    expect(portal.holder.parentNode).toBe(document.body);
  });
});

describe('suspendPortal and resumePortal', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('takes the holder out of the target, suspending its components, and puts it back at the end of the target, resuming them', () => {
    const { element, calls } = createComponent();
    const target = document.body.appendChild(document.createElement('section'));
    const { holder } = openPortal(element, target);

    suspendPortal(holder);
    expect(holder.isConnected).toBe(false);
    target.append(document.createElement('p'));
    resumePortal(holder, target);
    resumePortal(holder, target);

    expect(target.lastChild).toBe(holder);
    expect(calls).toEqual(['disconnect', 'connect']);
  });
});

describe('movePortal', () => {
  it('moves the holder into another target, and leaves it where it is in the same one', () => {
    const holder = document.body.appendChild(document.createElement(PORTAL_TAG));
    const target = document.body.appendChild(document.createElement('section'));
    const insertBefore = vi.spyOn(target, 'insertBefore');

    movePortal(holder, target);
    movePortal(holder, target);

    expect(holder.parentNode).toBe(target);
    expect(insertBefore).toHaveBeenCalledTimes(1);
  });
});

describe('resolvePortalTarget', () => {
  it('gives the body, the element given, or the first element a selector matches', () => {
    const overlays = document.body.appendChild(document.createElement('div'));
    overlays.id = 'overlays';

    expect(resolvePortalTarget(undefined)).toBe(document.body);
    expect(resolvePortalTarget(null)).toBe(document.body);
    expect(resolvePortalTarget(overlays)).toBe(overlays);
    expect(resolvePortalTarget('#overlays')).toBe(overlays);
  });

  it('throws for an element of another document', () => {
    const { body } = document.implementation.createHTMLDocument();
    expect(() => resolvePortalTarget(body)).toThrow('The target <body> of @@portal is in another document');
  });

  it('throws for a selector matching nothing', () => {
    expect(() => resolvePortalTarget('#missing')).toThrow('The target "#missing" of @@portal matches no element of the document');
  });
});
