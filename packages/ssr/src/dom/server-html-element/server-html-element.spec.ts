import { describe, expect, it, vi } from 'vitest';
import { ServerCustomElementRegistry } from '../server-custom-element-registry/server-custom-element-registry';
import { ServerHTMLElement } from './server-html-element';

const registry = new ServerCustomElementRegistry();
vi.stubGlobal('customElements', registry);

class CardElement extends ServerHTMLElement {
  public static observedAttributes = ['title'];
  public changes = new Array<[string, string | null, string | null]>();

  public attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    this.changes.push([name, oldValue, newValue]);
  }
}
registry.define('card-element', CardElement as unknown as CustomElementConstructor);

class PlainElement extends ServerHTMLElement { }
registry.define('plain-element', PlainElement as unknown as CustomElementConstructor);

describe('ServerHTMLElement', () => {
  it('takes the tag name its class is defined with', () => {
    expect(new CardElement().localName).toBe('card-element');
  });

  it('takes the tag a customized built-in element extends, as in a browser', () => {
    class FrameElement extends ServerHTMLElement { }
    registry.define('frame-element', FrameElement as unknown as CustomElementConstructor, { extends: 'iframe' });

    expect(new FrameElement().localName).toBe('iframe');
    expect(registry.getName(FrameElement as unknown as CustomElementConstructor)).toBe('frame-element');
  });

  it('throws when its class is not defined, as an illegal constructor', () => {
    expect(() => new (class extends ServerHTMLElement { })()).toThrow(new TypeError('Illegal constructor'));
  });

  it('attaches one shadow root, held by shadowRoot when it is open', () => {
    const open = new CardElement();
    const root = open.attachShadow({ mode: 'open' });
    const closed = new PlainElement();

    expect(root).toEqual({ nodeType: 11, parentNode: null, host: open, mode: 'open', delegatesFocus: false, slotAssignment: 'named', serializable: false, clonable: false, adoptedStyleSheets: [] });
    expect(open.shadowRoot).toBe(root);
    expect(closed.attachShadow({ mode: 'closed' }).mode).toBe('closed');
    expect(closed.shadowRoot).toBeNull();
    expect(() => open.attachShadow({ mode: 'open' })).toThrow(expect.objectContaining({ name: 'NotSupportedError' }));
  });

  it('attaches its internals once, which give its shadow root, a closed one included', () => {
    const element = new PlainElement();
    const internals = element.attachInternals();
    expect(internals.shadowRoot).toBeNull();

    const root = element.attachShadow({ mode: 'closed' });
    expect(internals.shadowRoot).toBe(root);
    expect(() => element.attachShadow({ mode: 'closed' })).toThrow(expect.objectContaining({ name: 'NotSupportedError' }));
    expect(() => element.attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('already attached') }));
  });

  it('gives no internals to a customized built-in element, nor to a class refusing them, as in a browser', () => {
    class LinkElement extends ServerHTMLElement { }
    registry.define('link-element', LinkElement as unknown as CustomElementConstructor, { extends: 'a' });
    class ClosedElement extends ServerHTMLElement {
      public static disabledFeatures = ['internals'];
    }
    registry.define('closed-element', ClosedElement as unknown as CustomElementConstructor);

    expect(() => new LinkElement().attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('customized built-in') }));
    expect(() => new ClosedElement().attachInternals()).toThrow(expect.objectContaining({ name: 'NotSupportedError', message: expect.stringContaining('disabledFeatures') }));
  });

  it('keeps the options of its shadow root', () => {
    const root = new CardElement().attachShadow({ mode: 'open', delegatesFocus: true, slotAssignment: 'manual', serializable: true, clonable: true });

    expect(root).toMatchObject({ delegatesFocus: true, slotAssignment: 'manual', serializable: true, clonable: true });
  });

  it('calls attributeChangedCallback for the attributes its class observes', () => {
    const element = new CardElement();
    element.setAttribute('title', 'a');
    element.setAttribute('id', 'b');
    element.removeAttribute('title');

    expect(element.changes).toEqual([['title', null, 'a'], ['title', 'a', null]]);
  });

  it('calls no attributeChangedCallback when an attribute the element does not have is removed, as a browser', () => {
    const element = new CardElement();
    element.removeAttribute('title');
    element.toggleAttribute('title', false);

    expect(element.changes).toEqual([]);
  });

  it('writes the attributes of a class observing none or without the callback', () => {
    const element = new PlainElement();
    element.setAttribute('title', 'a');
    element.removeAttribute('title');

    expect(element.hasAttribute('title')).toBe(false);
  });
});
