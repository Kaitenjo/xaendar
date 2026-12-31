// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exposeSharedElement, forgetSharedName, hasSharedName, toSharedStyle } from './shared-element.utils';

/**
 * Renders an element inside as many shadow roots as given, each host in the root of the one before.
 */
function render(depth: number): { element: HTMLElement, hosts: HTMLElement[] } {
  const hosts = new Array<HTMLElement>();
  let parent: Node = document.body;
  for (let i = 0; i < depth; i++) {
    const host = document.createElement('section');
    parent.appendChild(host);
    hosts.push(host);
    parent = host.attachShadow({ mode: 'open' });
  }

  const element = document.createElement('img');
  parent.appendChild(element);
  return { element, hosts };
}

describe('toSharedStyle', () => {
  it('declares the name, any text or number written as an identifier', () => {
    const nameOf = (name: string | number) => toSharedStyle(name)!.replace('--xd-shared-element: ', '');

    expect(nameOf('photo-3_b')).toBe('photo-3_b');
    expect(nameOf('caffè')).toBe('caffè');
    expect(nameOf(12)).toBe('\\31 2');
    expect(nameOf('-1')).toBe('-\\31 ');
    expect(nameOf('-')).toBe('\\-');
    expect(nameOf('a b;c')).toBe('a\\20 b\\3b c');
  });

  it('declares nothing without a name', () => {
    expect([null, undefined, ''].map(toSharedStyle)).toEqual([undefined, undefined, undefined]);
    expect(hasSharedName(0)).toBe(true);
  });
});

describe('exposeSharedElement', () => {
  beforeEach(() => {
    document.adoptedStyleSheets = [];
    document.body.replaceChildren();
  });

  it('exposes a form whatever the names of its fields', () => {
    const form = document.body.appendChild(document.createElement('form'));
    for (const name of ['ownerDocument', 'getRootNode']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }

    exposeSharedElement(form);

    expect(document.adoptedStyleSheets).toHaveLength(1);
  });

  it('adopts in the document one stylesheet naming the elements, kept among the ones of the application', () => {
    const own = new CSSStyleSheet();
    document.adoptedStyleSheets = [own];

    exposeSharedElement(render(0).element);
    exposeSharedElement(render(1).element);
    const [, sheet] = document.adoptedStyleSheets;
    expect(document.adoptedStyleSheets).toEqual([own, sheet]);

    // Replaced by the application, they get it again with the next element
    document.adoptedStyleSheets = [own];
    exposeSharedElement(render(0).element);
    expect(document.adoptedStyleSheets).toEqual([own, sheet]);
  });

  it('adopts the same stylesheet in every shadow root around the element, kept among the ones of the component', () => {
    const { element, hosts } = render(3);
    const own = new CSSStyleSheet();
    hosts[1].shadowRoot!.adoptedStyleSheets = [own];

    exposeSharedElement(element);
    exposeSharedElement(element);

    const [sheet] = document.adoptedStyleSheets;
    expect(hosts.map(host => host.shadowRoot!.adoptedStyleSheets)).toEqual([[sheet], [own, sheet], [sheet]]);
    expect(hosts[0].shadowRoot!.adoptedStyleSheets[0]).toBe(sheet);
  });

  it('exports the part from every shadow root around the element but the one the document reaches', () => {
    const { element, hosts } = render(3);

    exposeSharedElement(element);

    expect(hosts.map(host => host.getAttribute('exportparts'))).toEqual([null, 'xd-shared-element', 'xd-shared-element']);
  });

  it('keeps the parts a host exports, and adds the one of the shared elements once', () => {
    const { element, hosts: [, host] } = render(2);
    host.setAttribute('exportparts', 'title, icon: badge');
    const setAttribute = vi.spyOn(host, 'setAttribute');

    exposeSharedElement(element);
    exposeSharedElement(element);

    expect(host.getAttribute('exportparts')).toBe('title, icon: badge, xd-shared-element');
    expect(setAttribute).toHaveBeenCalledOnce();
  });
});

describe('forgetSharedName', () => {
  it('takes the name from the element, leaving the rest of its style', () => {
    const { element } = render(0);
    element.setAttribute('style', `color: red; ${toSharedStyle('photo')}`);

    forgetSharedName(element);

    expect(element.style.getPropertyValue('--xd-shared-element')).toBe('');
    expect(element.style.getPropertyValue('color')).toBe('red');
  });

  it('forgets the name of a form with a field named style, which the browser gives in place of its style', () => {
    const form = document.createElement('form');
    form.setAttribute('style', `${toSharedStyle('order')}`);
    const { style } = form;
    vi.spyOn(form, 'style', 'get').mockReturnValue(document.createElement('select') as unknown as CSSStyleDeclaration);

    forgetSharedName(form);
    expect(style.getPropertyValue('--xd-shared-element')).toBe('');
  });
});
