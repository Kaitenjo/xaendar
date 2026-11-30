// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { movePortal, openPortal, PORTAL_TAG, resolvePortalTarget } from './portal.utils';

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

    const holder = openPortal(element, target);

    expect(holder.localName).toBe(PORTAL_TAG);
    expect(target.lastChild).toBe(holder);
    expect(holder.shadowRoot!.firstChild).toBe(element);
    expect(root.contains(element)).toBe(false);
    const [holderSheet, componentSheet] = holder.shadowRoot!.adoptedStyleSheets;
    expect(componentSheet).toBe(sheet);
    expect(holderSheet.cssRules[0].cssText).toContain('display: contents');
    // One sheet for every holder
    expect(openPortal(document.body.appendChild(document.createElement('p')), target).shadowRoot!.adoptedStyleSheets).toEqual([holderSheet]);
  });

  it('moves the element with moveBefore where the browser has it, so that its components stay connected', () => {
    const { element } = renderInComponent();
    const moveBefore = vi.fn(function (this: ParentNode, node: Node) {
      this.appendChild(node);
    });
    Object.defineProperty(ShadowRoot.prototype, 'moveBefore', { configurable: true, value: moveBefore });
    Object.defineProperty(Element.prototype, 'moveBefore', { configurable: true, value: moveBefore });

    try {
      const holder = openPortal(element, document.body);
      movePortal(holder, document.body.appendChild(document.createElement('section')));
    } finally {
      delete (ShadowRoot.prototype as Partial<ShadowRoot>).moveBefore;
      delete (Element.prototype as Partial<Element>).moveBefore;
    }

    expect(moveBefore).toHaveBeenCalledTimes(2);
    expect(moveBefore).toHaveBeenCalledWith(element, null);
  });

  it('appends an element that is not in the document', () => {
    const element = document.createElement('aside');

    expect(openPortal(element, document.body).shadowRoot!.firstChild).toBe(element);
  });
});

describe('movePortal', () => {
  it('moves the holder into another target, and leaves it where it is in the same one', () => {
    const holder = document.body.appendChild(document.createElement(PORTAL_TAG));
    const target = document.body.appendChild(document.createElement('section'));
    const append = vi.spyOn(target, 'append');

    movePortal(holder, target);
    movePortal(holder, target);

    expect(holder.parentNode).toBe(target);
    expect(append).toHaveBeenCalledTimes(1);
  });
});

describe('resolvePortalTarget', () => {
  it('gives the body, the element given, or the first element a selector matches', () => {
    const overlays = document.body.appendChild(document.createElement('div'));
    overlays.id = 'overlays';

    expect(resolvePortalTarget(undefined)).toBe(document.body);
    expect(resolvePortalTarget(overlays)).toBe(overlays);
    expect(resolvePortalTarget('#overlays')).toBe(overlays);
  });

  it('throws for a selector matching nothing', () => {
    expect(() => resolvePortalTarget('#missing')).toThrow('The target "#missing" of @@portal matches no element of the document');
  });
});
