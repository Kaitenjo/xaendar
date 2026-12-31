// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _DISCARD_KEY } from '../../costants';
import { _removeNode } from '../node-removal/node-removal.util';
import { reportError } from '../report-error/report-error.util';
import { loadBuiltInElements } from './load-built-in-elements.util';

vi.mock('../report-error/report-error.util', () => ({ reportError: vi.fn() }));

/** The prototypes and the objects the function and the polyfill change, put back after each test. */
const changed = [Node, Element, CharacterData, Document, DocumentFragment].map(klass => klass.prototype as object).concat(customElements);

describe('loadBuiltInElements', () => {
  let descriptors: PropertyDescriptorMap[];
  let NativeObserver: typeof MutationObserver;
  /** The nodes the polyfill was told of as inserted, `-` before the ones removed. */
  let told: string[];
  /** The shadow roots the polyfill observes. */
  let observed: ShadowRoot[];
  /** The observer of the polyfill. */
  let observer: MutationObserver | undefined;

  const name = (node: Node) => (node as Element).id || node.nodeName;

  /** Follows the document and the shadow roots `attachShadow` creates, as `@ungap/custom-elements` does. */
  const polyfill = vi.fn(async () => {
    const created = observer = new MutationObserver(records => records.forEach(({ addedNodes, removedNodes }) => {
      told.push(...Array.from(removedNodes, node => `-${name(node)}`), ...Array.from(addedNodes, name));
    }));
    created.observe(document, { childList: true, subtree: true });
    const { attachShadow } = Element.prototype;
    Element.prototype.attachShadow = function (init) {
      const root = attachShadow.call(this, init);
      created.observe(root, { childList: true, subtree: true });
      observed.push(root);
      return root;
    };
  });

  /** Adds to a node an element with a shadow root holding some HTML, as the parser reads it from the page. */
  const addServerElement = (parent: ParentNode, id: string, html: string) => {
    const element = document.createElement('div');
    element.id = id;
    element.attachShadow({ mode: 'open' }).innerHTML = html;
    parent.append(element);
    return element;
  };

  beforeEach(() => {
    descriptors = changed.map(target => Object.getOwnPropertyDescriptors(target));
    NativeObserver = globalThis.MutationObserver;
    told = [];
    observed = [];
    polyfill.mockClear();
    vi.mocked(reportError).mockClear();
    document.body.replaceChildren();
    // As Safari, where the element created with an `is` is a plain one
    const createElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => createElement(tag));
  });

  afterEach(() => {
    observer?.disconnect();
    changed.forEach((target, i) => {
      Reflect.ownKeys(target).forEach(key => key in descriptors[i] || Reflect.deleteProperty(target, key));
      Object.defineProperties(target, descriptors[i]);
    });
    vi.restoreAllMocks();
  });

  it('loads nothing in a browser supporting the customized built-in elements', async () => {
    const { attachShadow } = Element.prototype;
    vi.mocked(document.createElement).mockReturnValue({ outerHTML: '<br is="xd-br">' } as HTMLElement);

    await loadBuiltInElements(polyfill);

    expect(polyfill).not.toHaveBeenCalled();
    expect(Element.prototype.attachShadow).toBe(attachShadow);
  });

  it('gives the polyfill the shadow roots of the page as they are, nested ones included, once each', async () => {
    const outer = addServerElement(document.body, 'outer', '<button id="copy"></button>');
    const inner = addServerElement(outer.shadowRoot!, 'inner', '<i id="deep"></i>');

    await loadBuiltInElements(polyfill);

    expect(observed).toEqual([outer.shadowRoot, inner.shadowRoot]);
    expect(told).toEqual(['HTML', 'copy', 'inner', 'deep']);
    expect(outer.shadowRoot!.innerHTML).toContain('copy');
    const created = document.createElement('div');
    const root = created.attachShadow({ mode: 'open' });
    expect(root.childNodes).toHaveLength(0);
    expect(observed).toEqual([outer.shadowRoot, inner.shadowRoot, root]);
  });

  it('tells the nodes of the shadow roots again at the definition of a customized built-in element, only then', async () => {
    addServerElement(document.body, 'outer', '<button id="copy"></button>');
    const define = vi.spyOn(customElements, 'define').mockImplementation(() => undefined);
    await loadBuiltInElements(polyfill);
    told = [];
    class Copy extends HTMLElement {}

    customElements.define('x-plain', Copy);
    expect(told).toEqual([]);

    customElements.define('x-copy', Copy, { extends: 'button' });
    expect(told).toEqual(['HTML', 'copy']);
    expect(define.mock.calls).toEqual([['x-plain', Copy, undefined], ['x-copy', Copy, { extends: 'button' }]]);
    expect(observed).toHaveLength(1);
  });

  it('tells the polyfill what a method of the DOM inserted and removed before it returns', async () => {
    await loadBuiltInElements(polyfill);
    told = [];
    const element = document.createElement('p');
    element.id = 'p';

    expect(document.body.appendChild(element)).toBe(element);
    expect(told).toEqual(['p']);
    element.remove();
    expect(told).toEqual(['p', '-p']);
    document.body.replaceChildren(element, 'text');
    expect(told).toEqual(['p', '-p', 'p', '#text']);
  });

  it('tells the nodes inside the shadow roots of an element inserted, moved or removed, at any depth', async () => {
    await loadBuiltInElements(polyfill);
    const parent = document.createElement('section');
    const outer = addServerElement(parent, 'outer', '<button id="copy"></button>');
    addServerElement(outer.shadowRoot!, 'inner', '<i id="deep"></i>');
    told = [];

    document.body.append(document.createElement('hr'), parent);
    expect(told).toEqual(['HR', 'SECTION', 'copy', 'inner', 'deep']);
    told = [];

    document.body.prepend(parent);
    expect(told).toEqual(['-SECTION', 'SECTION', '-copy', '-inner', '-deep', 'copy', 'inner', 'deep']);
    told = [];

    parent.remove();
    expect(told).toEqual(['-SECTION', '-copy', '-inner', '-deep']);
  });

  it('does not tell as inserted a node put into one taken out of the document, but once that one is back', async () => {
    await loadBuiltInElements(polyfill);
    const container = document.body.appendChild(document.createElement('section'));
    const element = container.appendChild(document.createElement('p'));
    const record = (addedNodes: Node[], removedNodes: Node[]) => ({ type: 'childList', addedNodes, removedNodes }) as unknown as MutationRecord;
    container.remove();
    told = [];
    // happy-dom records nothing in a node taken out of the document: the record of the browser is given by hand
    vi.spyOn(observer!, 'takeRecords').mockReturnValueOnce([record([element], [element])]);

    container.append(element);
    expect(told).toEqual(['-P']);

    document.body.append(container);
    expect(told).toEqual(['-P', 'SECTION']);
  });

  it('destroys the suspended components of a node the framework removes, of whose insertion the polyfill was not told', async () => {
    await loadBuiltInElements(polyfill);
    const discarded = vi.fn();
    const add = () => Object.assign(document.body.appendChild(document.createElement('p')), { [_DISCARD_KEY]: discarded });

    add().remove();
    expect(discarded).not.toHaveBeenCalled();
    document.body.append('text');
    _removeNode(document.body, document.body.lastChild!);

    _removeNode(document.body, add());
    expect(discarded).toHaveBeenCalledOnce();
  });

  it('tells the nodes inside the shadow roots of a form whatever the names of its fields', async () => {
    await loadBuiltInElements(polyfill);
    const form = document.createElement('form');
    addServerElement(form, 'outer', '<button id="copy"></button>');
    for (const name of ['querySelectorAll', 'shadowRoot']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }
    told = [];

    document.body.append(form);
    expect(told).toEqual(['FORM', 'copy']);
  });

  it('reports the error of an element, which stops neither the method inserting it nor the elements of the other shadow roots', async () => {
    const error = new Error('broken');
    const seen = new Array<string>();
    await loadBuiltInElements(async () => {
      observer = new MutationObserver(records => records.forEach(({ addedNodes }) => {
        seen.push(...Array.from(addedNodes, name));
        if (seen.includes('outer')) {
          throw error;
        }
      }));
      observer.observe(document, { childList: true, subtree: true });
    });
    const parent = document.createElement('section');
    const outer = addServerElement(parent, 'outer', '<button id="copy"></button>');
    seen.length = 0;

    expect(() => document.body.append(outer)).not.toThrow();

    expect(seen).toEqual(['outer', 'copy']);
    expect(reportError).toHaveBeenCalledWith(error);
  });

  it('observes again as the browser does once the polyfill is loaded, or fails to load', async () => {
    await loadBuiltInElements(polyfill);
    expect(globalThis.MutationObserver).toBe(NativeObserver);

    await expect(loadBuiltInElements(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(globalThis.MutationObserver).toBe(NativeObserver);
  });

  it('runs in place only the observers the polyfill created as it loaded', async () => {
    const later = vi.fn();
    let Observer!: typeof MutationObserver;
    await loadBuiltInElements(async () => {
      Observer = globalThis.MutationObserver;
    });
    new Observer(later).observe(document, { childList: true, subtree: true });

    document.body.append('text');
    expect(later).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(later).toHaveBeenCalledOnce());
  });

  it('gives the polyfill the shadow roots the parser creates after it: of a part of a streamed page as it is inserted, of the rest at its end', async () => {
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    await loadBuiltInElements(polyfill);
    readyState.mockReturnValue('interactive');

    const part = document.createElement('div');
    attachServerRoot(part, 'part');
    document.body.append(part);
    expect(observed).toEqual([part.shadowRoot]);
    expect(told).toContain('part');

    // Read by the parser with its element already told
    const last = document.createElement('div');
    document.body.append(last);
    attachServerRoot(last, 'last');
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(observed).toEqual([part.shadowRoot, last.shadowRoot]);
    expect(told).toContain('last');
  });

  /** Gives an element a shadow root as the parser does, with no call of the `attachShadow` the page sees. */
  function attachServerRoot(element: Element, id: string): void {
    const root = descriptors[changed.indexOf(Element.prototype)].attachShadow.value.call(element, { mode: 'open' }) as ShadowRoot;
    root.innerHTML = `<b id="${id}"></b>`;
  }
});
