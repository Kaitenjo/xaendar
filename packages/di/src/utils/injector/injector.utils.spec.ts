// @vitest-environment happy-dom
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Provide } from '../../decorators/provide/provide.decorator';
import { DIToken } from '../../models/di-token/di-token.model';
import type { InitializerProvider } from '../../types/initializer-provider.type';
import type { InjectionNode } from '../../types/injection-node.type';
import type { Provider } from '../../types/provider.type';
import { CONNECTED, createInjector, defineClassProviders, defineRootClass, DEV_SERVER, DISPOSED, disposeProviders, INITIALIZED, inject, injectInto, inspectProviders, isForgotten, MERGE, OPTIONAL, provideInitializer, provideRoot, provideRootInitializer, resetRoot, SELF, SKIP_SELF, STATE, toFlags, waitForInitializers } from './injector.utils';

// `DEV_MODE` read through a getter, so that a spec checks what a build for production leaves out
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));

// `SERVER` read through a getter too, so that a spec checks what the bundle of the browser leaves out
const server = vi.hoisted(() => ({ value: true }));
vi.mock('../build-flags/build-flags.utils', () => ({ get SERVER() {
  return server.value;
} }));

let tags = 0;

/**
 * Defines a custom element whose elements declare providers, and connects one to the document.
 */
function connect(providers?: readonly (Provider | InitializerProvider)[], parent: ParentNode = document.body): HTMLElement {
  const Element = class extends HTMLElement {};
  if (providers) {
    defineClassProviders(Element, providers);
  }

  customElements.define(`x-element-${tags++}`, Element);
  const element = new Element();
  parent.append(element);
  return element;
}

/**
 * A connected element below another one.
 */
function child(parent: ParentNode): HTMLElement {
  const element = document.createElement('div');
  parent.append(element);
  return element;
}

/**
 * Lets the promises settled so far run their callbacks.
 */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

/**
 * A promise with the functions settling it.
 */
function deferred(): PromiseWithResolvers<void> {
  return Promise.withResolvers<void>();
}

class Counter {
  public static created = 0;
  public readonly id = ++Counter.created;
}

const API_URL = new DIToken<string>('API_URL');

afterEach(() => {
  resetRoot();
  document.body.replaceChildren();
});

describe('inject from a node', () => {
  it('gives the value of a provider of an ancestor, created once for every node below it', () => {
    const page = connect([Counter]);
    const first = child(child(page));
    const second = child(page);
    const value = inject(first, Counter);
    expect(value).toBeInstanceOf(Counter);
    expect(inject(second, Counter)).toBe(value);
    expect(inject(page, Counter)).toBe(value);
  });

  it('gives the providers of a node to the node itself, passed over with skipSelf', () => {
    const outer = connect([{ token: API_URL, value: 'outer' }]);
    const inner = connect([{ token: API_URL, value: 'inner' }], outer);
    expect(inject(inner, API_URL)).toBe('inner');
    expect(inject(inner, API_URL, { skipSelf: true })).toBe('outer');
  });

  it('looks only at the node the search starts from with self', () => {
    const outer = connect([{ token: API_URL, value: 'outer' }]);
    const inner = connect([Counter], outer);
    expect(() => inject(inner, API_URL, { self: true })).toThrow(`No provider of DIToken(API_URL) for <${inner.localName}>`);
    expect(inject(inner, API_URL, { self: true, optional: true })).toBeUndefined();
    expect(inject(inner, API_URL, { self: true, skipSelf: true })).toBe('outer');
    expect(inject(document, API_URL, { self: true, skipSelf: true, optional: true })).toBeUndefined();
  });

  it('goes up from a shadow root to its host', () => {
    const host = connect([{ token: API_URL, value: '/api' }]);
    const root = host.attachShadow({ mode: 'open' });
    expect(inject(child(child(root)), API_URL)).toBe('/api');
  });

  it('finds the providers of the parent an element is declared in, not the ones around the slot showing it', () => {
    const host = connect();
    const root = host.attachShadow({ mode: 'open' });
    const around = connect([{ token: API_URL, value: 'around the slot' }], root);
    around.append(document.createElement('slot'));
    const projected = child(host);
    expect(inject(projected, API_URL, { optional: true })).toBeUndefined();
  });

  it('throws for a node not connected, whose providers are not above it yet', () => {
    const element = document.createElement('div');
    expect(() => inject(element, API_URL)).toThrow('<div> injects DIToken(API_URL) before being connected: the providers are found above it, once it is in its tree');
  });

  it('names the token, the node and the first ancestor not defined yet when no provider gives the token', () => {
    const pending = document.createElement('x-defined-later');
    document.body.append(pending);
    expect(() => inject(child(pending), Counter)).toThrow('No provider of Counter for <div>: <x-defined-later>, above it, is not defined yet, and once it is the value can be injected with inject(node, token)');
    expect(() => inject(child(connect()), Counter)).toThrow(/^No provider of Counter for <div>$/);
    expect(() => inject(document, API_URL)).toThrow(/^No provider of DIToken\(API_URL\) for the document$/);
    expect(() => inject({ nodeType: 11, parentNode: null } as unknown as Node, API_URL)).toThrow(/^No provider of DIToken\(API_URL\) for the node$/);
  });

  it('finds an ancestor not defined in the registry of its scope', () => {
    const scoped = { localName: 'x-scoped', parentNode: null, customElementRegistry: { get: () => undefined } };
    const node = { parentNode: scoped } as unknown as Node;
    expect(() => inject(node, API_URL)).toThrow('<x-scoped>, above it, is not defined yet');
  });

  it('names an ancestor not defined where there is no registry', () => {
    vi.stubGlobal('customElements', undefined);
    try {
      const node = { parentNode: { localName: 'x-alone', parentNode: null } } as unknown as Node;
      expect(() => inject(node, API_URL)).toThrow('No provider of DIToken(API_URL) for the node: <x-alone>');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('types the value as always there only when no option may leave it out', () => {
    const received: { readonly optional?: boolean } = { optional: true };
    const standalone = document.body.isConnected;
    // @ts-expect-error a condition: undefined where nobody gives it
    const conditional: string = inject(document.body, API_URL, { optional: standalone });
    // @ts-expect-error options received from elsewhere
    const forwarded: string = inject(document.body, API_URL, received);
    const load = (options?: { readonly optional?: boolean }): string | undefined => inject(document.body, API_URL, options);
    expect([conditional, forwarded, load({ optional: true })]).toEqual([undefined, undefined, undefined]);

    provideRoot([{ token: API_URL, value: '/root' }]);
    const given: string[] = [inject(document.body, API_URL), inject(document.body, API_URL, { optional: false })];
    expect(given).toEqual(['/root', '/root']);
  });

  it('passes over a node without a class', () => {
    const node = Object.assign(Object.create(null), { parentNode: document.body }) as Node;
    provideRoot([{ token: API_URL, value: '/root' }]);
    expect(inject(node, API_URL)).toBe('/root');
  });
});

describe('inject in a provider', () => {
  it('looks up from the node providing the value being created, its own providers included', () => {
    class Service {
      public readonly url = inject(API_URL);
      public readonly parentUrl = inject(API_URL, { skipSelf: true, optional: true });
    }

    const page = connect([{ token: API_URL, value: '/page' }]);
    const section = connect([Service, { token: API_URL, value: '/section' }], page);
    const service = inject(child(section), Service);
    expect(service.url).toBe('/section');
    expect(service.parentUrl).toBe('/page');
  });

  it('throws while no provider creates a value', () => {
    expect(() => inject(Counter)).toThrow('inject(Counter) is called while no provider creates a value');
    expect(() => inject(API_URL)).toThrow('inject(DIToken(API_URL)) is called while no provider creates a value');
  });
});

describe('the error of a token nobody gives to a value being created', () => {
  const MISSING = new DIToken<string>('MISSING');
  class ApiClient {
    public readonly url = inject(MISSING);
  }
  class OrderService {
    public readonly api = inject(ApiClient);
  }

  it('names the values that led to it, from the root and from a node', async () => {
    await provideRoot([ApiClient]);
    const element = connect([OrderService]);
    expect(() => inject(element, OrderService)).toThrow(new Error('No provider of DIToken(MISSING) for the document (OrderService → ApiClient → DIToken(MISSING))'));
    const outer = connect([ApiClient, { token: API_URL, factory: () => inject(ApiClient).url }]);
    expect(() => inject(outer, API_URL)).toThrow(new Error(`No provider of DIToken(MISSING) for <${outer.localName}> (DIToken(API_URL) → ApiClient → DIToken(MISSING))`));
    // Nothing of what failed is left to the next one
    expect(() => inject(element, MISSING)).toThrow(new Error(`No provider of DIToken(MISSING) for <${element.localName}>`));
  });

  it('names the alias that led to it', () => {
    const element = connect([{ token: API_URL, existing: MISSING }]);
    expect(() => inject(element, API_URL)).toThrow(new Error(`No provider of DIToken(MISSING) for <${element.localName}> (DIToken(API_URL) → DIToken(MISSING))`));
  });

  it('tells them before the ancestor not defined yet', () => {
    const pending = document.createElement('x-not-defined-above');
    document.body.append(pending);
    const element = connect([ApiClient], pending);
    expect(() => inject(element, ApiClient)).toThrow(`for <${element.localName}> (ApiClient → DIToken(MISSING)): <x-not-defined-above>, above it, is not defined yet`);
  });
});

describe('the signals the code of the providers reads', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('are out of the effect injecting, starting or disposing of the providers', () => {
    let tracked = true;
    vi.stubGlobal('Signal', { subtle: { untrack: (run: () => unknown) => {
      tracked = false;
      try {
        return run();
      } finally {
        tracked = true;
      }
    } } });
    const read: string[] = [];
    const reads = (name: string) => read.push(`${name} ${tracked}`);
    class Session {
      constructor() {
        reads('constructor');
      }

      public [Symbol.dispose](): void {
        reads('dispose');
      }
    }

    const page = connect([Session, { token: API_URL, factory: () => {
      reads('factory');
      return '/api';
    } }, provideInitializer(() => void reads('initializer'))]);
    inject(page, Session);
    inject(page, API_URL);
    disposeProviders(page);

    expect(read.toSorted()).toEqual(['constructor false', 'dispose false', 'factory false', 'initializer false']);
  });
});

describe('providers', () => {
  it('creates a value with a factory receiving the node providing it', () => {
    const factory = vi.fn((owner: Node) => (owner as Element).localName);
    const page = connect([{ token: API_URL, factory }]);
    expect(inject(child(page), API_URL)).toBe(page.localName);
    expect(inject(page, API_URL)).toBe(page.localName);
    expect(factory).toHaveBeenCalledOnce();
  });

  it('creates an instance of a class for another token', () => {
    class Logger {}
    class ConsoleLogger extends Logger {}
    const page = connect([{ token: Logger, class: ConsoleLogger }]);
    expect(inject(page, Logger)).toBeInstanceOf(ConsoleLogger);
  });

  it('gives the value of an existing token, looked up from the node declaring it', () => {
    class Store {}
    class CartStore extends Store {}
    const page = connect([CartStore]);
    const section = connect([{ token: Store, existing: CartStore }], page);
    expect(inject(child(section), Store)).toBe(inject(page, CartStore));
  });

  it('gives through an existing token the value its token gives now, never one disposed of', () => {
    class Store {}
    class CartStore extends Store {}
    const page = connect([CartStore]);
    const section = connect([{ token: Store, existing: CartStore }, { token: new DIToken<number>('other'), value: 1 }], page);
    const alone = connect([{ token: Store, existing: CartStore }], page);
    const first = inject(page, CartStore);
    expect(inject(section, Store)).toBe(first);
    expect(inject(alone, Store)).toBe(first);
    disposeProviders(page);
    const second = inject(page, CartStore);
    expect(second).not.toBe(first);
    expect(inject(section, Store)).toBe(second);
    expect(inject(alone, Store)).toBe(second);
  });

  it('stops at a document whose form is named parentNode, and reads the parent of a form whose control is', () => {
    const URL_TOKEN = new DIToken<string>('url');
    const MISSING = new DIToken<string>('missing');
    const page = connect([{ token: URL_TOKEN, value: '/api' }]);
    const form = document.createElement('form');
    const input = document.createElement('input');
    form.append(input);
    page.append(form);
    Object.defineProperty(form, 'parentNode', { value: input, configurable: true });
    Object.defineProperty(document, 'parentNode', { value: form, configurable: true });
    try {
      expect(inject(input, URL_TOKEN)).toBe('/api');
      expect(inject(input, MISSING, { optional: true })).toBeUndefined();
    } finally {
      delete (document as { parentNode?: unknown }).parentNode;
    }
  });

  it('reads the parent of a form of an iframe, no node of this page, when its control is named parentNode', () => {
    const TOKEN = new DIToken<string>('TOKEN');
    const page = connect([{ token: TOKEN, value: 'page' }]);
    // A form of happy-dom reads its controls through its class, which this one is taken: an element stands for it
    const form = page.appendChild(document.createElement('div'));
    const input = form.appendChild(document.createElement('input'));
    const prototype = Object.getPrototypeOf(form) as object;
    // The window of an iframe has classes of its own, whose nodes the accessor of this page reads all the same
    Object.setPrototypeOf(form, { localName: 'form', nodeType: 1 });
    Object.defineProperty(form, 'parentNode', { value: input, configurable: true });
    try {
      expect(inject(input, TOKEN)).toBe('page');
    } finally {
      Object.setPrototypeOf(form, prototype);
      delete (form as { parentNode?: unknown }).parentNode;
    }
  });

  it('reads the properties of a node the accessors of this page refuse', () => {
    const node = new Proxy({ parentNode: document.body }, {
      get: (target, name) => {
        if (typeof name === 'symbol' && name.description === 'parentNode') {
          throw new TypeError('Illegal invocation');
        }

        return Reflect.get(target, name) as unknown;
      }
    }) as unknown as Node;
    provideRoot([{ token: API_URL, value: '/root' }]);
    expect(inject(node, API_URL)).toBe('/root');
  });

  it('reads the class and the connection of a form whose controls are named constructor and isConnected', async () => {
    const page = connect([{ token: API_URL, value: '/api' }]);
    const input = document.createElement('input');
    Object.defineProperty(page, 'constructor', { value: input });
    Object.defineProperty(page, 'isConnected', { value: input });
    page.append(input);
    expect(inject(input, API_URL)).toBe('/api');
    const injector = createInjector([], page);
    expect(inject(injector, API_URL)).toBe('/api');
    const loaded = Promise.withResolvers<void>();
    const last = vi.fn();
    const form = connect([provideInitializer(() => loaded.promise), provideInitializer(last)]);
    Object.defineProperty(form, 'isConnected', { value: input });
    form.remove();
    page.remove();
    loaded.resolve();
    await flush();
    expect(last).not.toHaveBeenCalled();
    expect(() => inject(page, API_URL)).toThrow('before being connected');
    expect(() => inject(injector, API_URL)).toThrow('before being connected');
  });

  it('gives a form out of its document, whose control is named ownerDocument, the root of the document', () => {
    const factory = vi.fn(() => 'made');
    const TOKEN = new DIToken<string>('TOKEN', { factory });
    const form = document.createElement('form');
    const input = form.appendChild(document.createElement('input'));
    Object.defineProperty(form, 'ownerDocument', { value: input });
    // As a node of a DOM that does not tell whether it is connected
    Object.defineProperty(form, 'isConnected', { value: undefined });
    expect(inject(form, TOKEN)).toBe('made');
    expect(factory).toHaveBeenCalledExactlyOnceWith(document);
  });

  it('reads what a form and a document are when their elements are named localName and nodeType', () => {
    const URL_TOKEN = new DIToken<string>('url');
    const MISSING = new DIToken<string>('missing');
    const page = connect([{ token: URL_TOKEN, value: '/api' }]);
    const form = document.createElement('form');
    const input = document.createElement('input');
    const image = document.createElement('img');
    form.append(input);
    page.append(form, image);
    Object.defineProperty(form, 'localName', { value: input, configurable: true });
    Object.defineProperty(form, 'parentNode', { value: input, configurable: true });
    Object.defineProperty(document, 'nodeType', { value: image, configurable: true });
    Object.defineProperty(document, 'parentNode', { value: form, configurable: true });
    try {
      expect(inject(input, URL_TOKEN)).toBe('/api');
      expect(inject(input, MISSING, { optional: true })).toBeUndefined();
      expect(inject(document, MISSING, { optional: true, self: true })).toBeUndefined();
      Object.defineProperty(form, 'nodeType', { value: input, configurable: true });
      delete (form as { localName?: unknown }).localName;
      delete (form as { parentNode?: unknown }).parentNode;
      Object.defineProperty(form, 'parentNode', { value: input, configurable: true });
      expect(inject(input, URL_TOKEN)).toBe('/api');
    } finally {
      delete (document as { nodeType?: unknown }).nodeType;
      delete (document as { parentNode?: unknown }).parentNode;
    }
  });

  it('looks up from the owner of an element added elsewhere in the page, once one has it', async () => {
    const LIST = new DIToken<readonly string[]>('list');
    const OWNER = Symbol.for('xaendar.owner');
    const loaded = deferred();
    const order = new Array<string>();
    const page = connect([{ token: API_URL, value: 'page' }, { token: LIST, value: ['page'] }, provideInitializer(() => loaded.promise)]);
    const place = page.attachShadow({ mode: 'open' }).appendChild(document.createComment('portal'));
    // The holder of a portal, never defined, whose shadow root holds the content
    const holder = document.body.appendChild(document.createElement('xd-portal'));
    (holder as unknown as Record<symbol, Node>)[OWNER] = place;
    const content = holder.attachShadow({ mode: 'open' });
    const inside = child(content);
    try {
      expect(inject(inside, API_URL, { optional: true })).toBeUndefined();
      (globalThis as Record<symbol, unknown>)[OWNER] = true;
      expect(inject(inside, API_URL)).toBe('page');
      expect(inject(inside, API_URL, { skipSelf: true })).toBe('page');
      expect(inject(inside, LIST, { merge: true })).toEqual(['page']);
      expect(inspectProviders(inside).map(({ node }) => node)).toEqual([page]);
      expect(() => inject(inside, new DIToken('missing'))).toThrow(/^No provider of DIToken\(missing\) for <div>$/);
      connect([provideInitializer(() => order.push('inside'))], content);
      expect(order).toEqual([]);
      loaded.resolve();
      await flush();
      expect(order).toEqual(['inside']);
    } finally {
      delete (globalThis as Record<symbol, unknown>)[OWNER];
    }
  });

  it('warns, in development, of an ancestor passed by before its class, which provides the token, was defined', async () => {
    const URL_TOKEN = new DIToken<string>('url', { factory: () => 'root' });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const Page = class extends HTMLElement {};
    defineClassProviders(Page, [{ token: URL_TOKEN, value: 'page' }]);
    const [pageTag, plainTag] = [`x-element-${tags++}`, `x-element-${tags++}`];
    const page = document.createElement(pageTag);
    const plain = document.createElement(plainTag);
    const above = connect([{ token: API_URL, value: 'above' }]);
    // A container never defined, and a name with a hyphen that is not the one of a custom element
    above.append(page);
    page.append(plain);
    plain.append(document.createElement('x-never-defined'), document.createElement('font-face'));
    const counter = child(plain.lastElementChild!);
    try {
      expect(inject(counter, URL_TOKEN)).toBe('root');
      expect(inject(counter, URL_TOKEN)).toBe('root');
      expect(inject(counter, URL_TOKEN, { skipSelf: true })).toBe('root');
      expect(inject(counter, API_URL)).toBe('above');
      customElements.define(plainTag, class extends HTMLElement {});
      customElements.define(pageTag, Page);
      await flush();
      expect(warn.mock.calls).toEqual([[expect.stringMatching(new RegExp(`^<div> injected DIToken\\(url\\) before <${pageTag}>, which provides it, was defined`))]]);
      expect(inject(counter, URL_TOKEN)).toBe('page');
      await flush();
      expect(warn).toHaveBeenCalledOnce();
    } finally {
      warn.mockRestore();
    }
  });

  it('warns of such an ancestor for an optional injection, a merge and a value given further up, not in production', async () => {
    const LIST = new DIToken<readonly string[]>('list');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const pass = async (use: (node: HTMLElement) => void): Promise<number> => {
      const Page = class extends HTMLElement {};
      defineClassProviders(Page, [{ token: API_URL, value: 'page' }, { token: LIST, value: ['page'] }]);
      const tag = `x-element-${tags++}`;
      const page = document.createElement(tag);
      connect([{ token: API_URL, value: 'above' }]).append(page);
      use(child(page));
      customElements.define(tag, Page);
      await flush();
      const { length } = warn.mock.calls;
      warn.mockClear();
      return length;
    };
    try {
      expect(await pass(node => expect(inject(node, LIST, { optional: true })).toBeUndefined())).toBe(1);
      expect(await pass(node => expect(inject(node, LIST, { merge: true })).toEqual([]))).toBe(1);
      expect(await pass(node => expect(inject(node, LIST, { merge: true, skipSelf: true })).toEqual([]))).toBe(1);
      expect(await pass(node => expect(inject(node, API_URL)).toBe('above'))).toBe(1);
      devMode.value = false;
      expect(await pass(node => expect(inject(node, API_URL)).toBe('above'))).toBe(0);
    } finally {
      devMode.value = true;
      warn.mockRestore();
    }
  });

  it('starts the initializers below a form and a document whose elements are named localName and shadowRoot', () => {
    const MISSING = new DIToken<string>('missing');
    const initializer = vi.fn();
    const form = document.createElement('form');
    const image = document.createElement('img');
    document.body.append(form);
    for (const node of [form, document]) {
      Object.defineProperty(node, 'localName', { value: image, configurable: true });
      Object.defineProperty(node, 'shadowRoot', { value: image, configurable: true });
    }

    try {
      const element = connect([provideInitializer(initializer)], form);
      expect(initializer).toHaveBeenCalledOnce();
      expect(() => inject(element, MISSING)).toThrow(`No provider of DIToken(missing) for <${element.localName}>`);
    } finally {
      delete (document as { localName?: unknown }).localName;
      delete (document as { shadowRoot?: unknown }).shadowRoot;
    }
  });

  it('reads the parent the server gives an element of an emulated DOM, in no tree of it, but never a control of a form', () => {
    const URL_TOKEN = new DIToken<string>('url');
    const page = connect([{ token: URL_TOKEN, value: '/api' }]);
    const element = document.createElement('div');
    const form = document.createElement('form');
    const input = document.createElement('input');
    form.append(input);
    Object.defineProperty(element, 'parentNode', { value: page, configurable: true });
    Object.defineProperty(form, 'parentNode', { value: input, configurable: true });
    Object.defineProperty(element, 'isConnected', { value: true });
    Object.defineProperty(input, 'isConnected', { value: true });
    expect(inject(element, URL_TOKEN)).toBe('/api');
    expect(inject(input, URL_TOKEN, { optional: true })).toBeUndefined();
    server.value = false;
    expect(inject(element, URL_TOKEN, { optional: true })).toBeUndefined();
    server.value = true;
  });

  it('reads the parent of a form that is no node of the DOM as a property', () => {
    const URL_TOKEN = new DIToken<string>('url');
    const page = connect([{ token: URL_TOKEN, value: '/api' }]);
    expect(inject({ localName: 'form', parentNode: page } as unknown as Node, URL_TOKEN)).toBe('/api');
    expect(inject({ localName: 'form' } as unknown as Node, URL_TOKEN, { optional: true })).toBeUndefined();
  });

  it('reads the parent of a node as a property where the DOM has no accessor for it, or no class of the nodes, as the one of the server', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'parentNode')!;
    const form = document.body.appendChild(document.createElement('form'));
    class Page {}
    Object.defineProperty(form, 'parentNode', { value: Object.assign(new Page(), { nodeType: 1 }), configurable: true });
    Object.defineProperty(Node.prototype, 'parentNode', { value: null, writable: true, configurable: true });
    try {
      for (const nodes of [Node, undefined]) {
        vi.stubGlobal('Node', nodes);
        vi.resetModules();
        const di = await import('./injector.utils');
        di.defineClassProviders(Page as never, [{ token: API_URL, value: '/api' }]);
        expect(di.inject(form, API_URL)).toBe('/api');
      }
    } finally {
      vi.unstubAllGlobals();
      Object.defineProperty(Node.prototype, 'parentNode', descriptor);
      delete (form as { parentNode?: unknown }).parentNode;
    }
  });

  it('reads the kind of a provider by what it holds, an undefined field of another kind written by plain code passed over', () => {
    class Logger {
      public [Symbol.dispose] = vi.fn();
    }

    const page = connect([
      { token: API_URL, factory: () => 'made', value: undefined } as never,
      { token: Logger, class: Logger, existing: undefined } as never,
      { token: Counter, value: undefined, factory: undefined } as never
    ]);
    const logger = inject(page, Logger);

    expect(inject(page, API_URL)).toBe('made');
    expect(logger).toBeInstanceOf(Logger);
    expect(inject(page, Counter)).toBeUndefined();
    disposeProviders(page);
    expect(logger[Symbol.dispose]).toHaveBeenCalledOnce();
  });

  it('lets the provider given last win for the same token', () => {
    const page = connect([{ token: API_URL, value: 'first' }, { token: API_URL, value: 'last' }]);
    expect(inject(page, API_URL)).toBe('last');
  });

  it('gives a subclass the providers of its parent classes before its own', () => {
    const Parent = class extends HTMLElement {};
    defineClassProviders(Parent, [Counter, { token: API_URL, value: 'parent' }]);
    const Child = class extends Parent {};
    defineClassProviders(Child, [{ token: API_URL, value: 'child' }]);
    const Grandchild = class extends Child {};
    customElements.define(`x-element-${tags++}`, Grandchild);
    const element = new Grandchild();
    document.body.append(element);
    expect(inject(element, API_URL)).toBe('child');
    expect(inject(element, Counter)).toBeInstanceOf(Counter);
  });

  it('creates again a value whose creation threw', () => {
    let fails = true;
    const page = connect([{ token: API_URL, factory: () => {
      if (fails) {
        throw new Error('not yet');
      }

      return '/api';
    } }]);
    expect(() => inject(page, API_URL)).toThrow('not yet');
    fails = false;
    expect(inject(page, API_URL)).toBe('/api');
  });

  it('names the tokens of a circular dependency', () => {
    const FIRST = new DIToken<unknown>('FIRST');
    class Second {
      public readonly first = inject(FIRST);
    }

    const page = connect([{ token: FIRST, factory: () => inject(Second) }, Second]);
    expect(() => inject(page, FIRST)).toThrow('Circular dependency: DIToken(FIRST) → Second → DIToken(FIRST)');
    expect(() => inject(page, Second)).toThrow('Circular dependency: Second → DIToken(FIRST) → Second');
  });

  it('names an existing token depending on itself', () => {
    class First {}
    class Second {}
    const page = connect([{ token: First, existing: Second }, { token: Second, existing: First }]);
    expect(() => inject(page, First)).toThrow('Circular dependency: First → Second → First');
  });
});

describe('root', () => {
  it('gives the values of the providers of the root, of the factory of a token, and of a class created at the root', () => {
    class RootService {}
    defineRootClass(RootService);
    const THEME = new DIToken('THEME', { factory: (document: Node) => document.nodeType });
    provideRoot([{ token: API_URL, value: '/root' }]);
    const element = child(document.body);
    expect(inject(element, API_URL)).toBe('/root');
    expect(inject(element, THEME)).toBe(9);
    expect(inject(element, RootService)).toBe(inject(document, RootService));
    expect(() => inject(element, new DIToken('NOT_PROVIDED'))).toThrow('No provider of DIToken(NOT_PROVIDED) for <div>');
  });

  it('finds with self the providers of the root a root value asks for, and nothing above it with skipSelf', () => {
    const A = new DIToken<string>('A');
    const B = new DIToken<string>('B');
    const X = new DIToken<string>('X');
    const PLUGINS = new DIToken<string[], true>('PLUGINS', { multi: true });
    provideRoot([
      { token: A, value: 'a' },
      { token: B, factory: () => `${inject(A, { self: true })}b` },
      { token: X, factory: () => inject(X, { optional: true, skipSelf: true }) ?? 'created' },
      { token: PLUGINS, value: 'root', multi: true }
    ]);

    expect(inject(document, B)).toBe('ab');
    expect(inject(document, X)).toBe('created');
    expect(inject(document, PLUGINS, { merge: true, self: true })).toEqual(['root']);
    expect(inject(document, PLUGINS, { merge: true, skipSelf: true })).toEqual([]);
    expect(inject(document, PLUGINS, { merge: true })).toEqual(['root']);
    expect(() => inject(document, A, { skipSelf: true })).toThrow('No provider of DIToken(A)');
  });

  it('finds nothing with self and skipSelf for a value of a node without parent, as an element the server constructs out of a page', () => {
    const Element = class extends HTMLElement {};
    defineClassProviders(Element, [{ token: API_URL, factory: () => inject(API_URL, { self: true, skipSelf: true, optional: true }) ?? 'none' }]);
    customElements.define(`x-element-${tags++}`, Element);
    const element = new Element();
    // The server DOM tells no connection
    Object.defineProperty(element, 'isConnected', { value: undefined });

    expect(inject(element, API_URL)).toBe('none');
  });

  it('lets a provider of the root win over the factory of a token', () => {
    const THEME = new DIToken('THEME', { factory: () => 'light' });
    provideRoot([{ token: THEME, value: 'dark' }]);
    expect(inject(document, THEME)).toBe('dark');
  });

  it('rejects providers of a token whose value the document created before, giving none of them', () => {
    class RootService {}
    defineRootClass(RootService);
    const THEME = new DIToken('THEME', { factory: () => 'light' });
    const other = document.implementation.createHTMLDocument('other');
    inject(other, THEME);
    inject(document, API_URL, { optional: true });
    provideRoot([{ token: THEME, value: 'dark' }]);
    expect(inject(document, THEME)).toBe('dark');
    resetRoot();
    expect(inject(document, THEME)).toBe('light');
    expect(inject(document, RootService)).toBeInstanceOf(RootService);
    const service = { token: RootService, value: new RootService() };
    const message = (name: string) => `${name} has a value at the root of the document already, created before provideRoot() gave its provider: call provideRoot() before anything injects it, as the application starts`;
    expect(() => provideRoot([{ token: API_URL, value: '/api' }, service, { token: THEME, value: 'dark' }])).toThrow(new TypeError(message('RootService')));
    expect(() => provideRoot([{ token: THEME, value: 'dark' }])).toThrow(message('DIToken(THEME)'));
    expect(inject(document, API_URL, { optional: true })).toBeUndefined();
    expect(inject(document, THEME)).toBe('light');
  });

  it('creates the values of the root once per document', () => {
    provideRoot([Counter]);
    const other = document.implementation.createHTMLDocument('other');
    const first = inject(child(document.body), Counter);
    expect(inject(child(other.body), Counter)).not.toBe(first);
    expect(inject(document, Counter)).toBe(first);
  });

  it('gives a node out of a document the root of its owner document, else the one of the nodes without a document', () => {
    provideRoot([Counter]);
    const owned = { parentNode: null, ownerDocument: document } as unknown as Node;
    expect(inject(owned, Counter)).toBe(inject(document, Counter));
    const detached = { parentNode: null } as unknown as Node;
    const value = inject(detached, Counter);
    expect(value).not.toBe(inject(document, Counter));
    expect(inject({ parentNode: null } as unknown as Node, Counter)).toBe(value);
  });

  it('creates the value of an existing token of the root', () => {
    class Logger {}
    class ConsoleLogger extends Logger {}
    provideRoot([ConsoleLogger, { token: Logger, existing: ConsoleLogger }]);
    const first = inject(document, ConsoleLogger);
    expect(inject(document, Logger)).toBe(first);
    disposeProviders(document);
    expect(inject(document, Logger)).toBe(inject(document, ConsoleLogger));
    expect(inject(document, Logger)).not.toBe(first);
  });

  it('names the tokens of a circular dependency of the root, and creates again a value whose creation threw', () => {
    const FIRST: DIToken<unknown> = new DIToken('FIRST', { factory: () => inject(SECOND) });
    const SECOND: DIToken<unknown> = new DIToken('SECOND', { factory: () => inject(FIRST) });
    expect(() => inject(document, FIRST)).toThrow('Circular dependency: DIToken(FIRST) → DIToken(SECOND) → DIToken(FIRST)');
    expect(() => inject(document, FIRST)).toThrow('Circular dependency');
  });

  it('is given its providers once, and forgets them and its values once reset', () => {
    provideRoot([Counter]);
    const value = inject(document, Counter);
    expect(() => provideRoot([{ token: API_URL, value: '/api' }])).toThrow('provideRoot() is called once, as the application starts: the root already has its providers (a test calls resetRoot() once over)');
    expect(inject(document, Counter)).toBe(value);
    resetRoot();
    provideRoot([Counter]);
    expect(inject(document, Counter)).not.toBe(value);
    resetRoot();
    expect(inject(document, Counter, { optional: true })).toBeUndefined();
  });

  it('is given its providers again on the development server, which evaluates the entry of the server again', async () => {
    const dev = globalThis as Record<symbol, unknown>;
    dev[Symbol.for('xaendar.devServer')] = 'http://localhost:5173';
    try {
      const pending = Promise.withResolvers<void>();
      const calls: string[] = [];
      void provideRoot([Counter, provideInitializer(() => pending.promise), provideInitializer(() => { calls.push('first'); })]);
      expect(inject(document, Counter)).toBeInstanceOf(Counter);
      await provideRoot([{ token: API_URL, value: '/api' }, provideInitializer(() => { calls.push('second'); })]);
      expect(inject(document, API_URL)).toBe('/api');
      expect(inject(document, Counter, { optional: true })).toBeUndefined();
      pending.resolve();
      await pending.promise;
      await Promise.resolve();
      expect(calls).toEqual(['second']);
    } finally {
      delete dev[Symbol.for('xaendar.devServer')];
    }
  });
});

describe('disposeProviders', () => {
  /**
   * A value counting how many times it is disposed of.
   */
  class Resource {
    public disposed = 0;

    public [Symbol.dispose](): void {
      this.disposed++;
    }
  }

  it('disposes of the values a node created, which are created again afterwards', () => {
    const received = new Resource();
    const RECEIVED = new DIToken<Resource>('RECEIVED');
    const FACTORY = new DIToken<Resource>('FACTORY');
    const NOTHING = new DIToken<undefined>('NOTHING');
    const page = connect([Resource, { token: RECEIVED, value: received }, { token: FACTORY, factory: () => new Resource() }, { token: Counter, existing: Resource }, { token: API_URL, value: '/api' }, { token: NOTHING, factory: () => undefined }]);
    const resource = inject(page, Resource);
    const fromFactory = inject(page, FACTORY);
    expect(inject(page, NOTHING)).toBeUndefined();
    expect(inject(page, Counter)).toBe(resource);
    inject(page, RECEIVED);
    disposeProviders(page);
    expect(resource.disposed).toBe(1);
    expect(fromFactory.disposed).toBe(1);
    expect(received.disposed).toBe(0);
    expect(inject(page, Resource)).not.toBe(resource);
    disposeProviders(child(page));
  });

  it('disposes of the values the root of a document created', () => {
    const received = new Resource();
    const RECEIVED = new DIToken<Resource>('RECEIVED');
    provideRoot([Resource, { token: RECEIVED, value: received }]);
    const resource = inject(document, Resource);
    inject(document, RECEIVED);
    disposeProviders(document);
    expect(resource.disposed).toBe(1);
    expect(received.disposed).toBe(0);
    expect(inject(document, Resource)).not.toBe(resource);
  });

  it('records the values of a node it forgets after creating them, the arrays of the multiple tokens and their elements included, and only those', () => {
    const received = new Resource();
    const callback = () => undefined;
    const RECEIVED = new DIToken<Resource>('RECEIVED');
    const FACTORY = new DIToken<Resource>('FACTORY');
    const CALLBACK = new DIToken<() => undefined>('CALLBACK');
    const EMPTY = new DIToken<null>('EMPTY');
    const PLUGINS = new DIToken<readonly Resource[], true>('PLUGINS', { multi: true });
    const page = connect([Resource, { token: RECEIVED, value: received }, { token: FACTORY, factory: () => new Resource() }, { token: CALLBACK, factory: () => callback }, { token: EMPTY, factory: () => null }, { token: PLUGINS, class: Resource }, { token: PLUGINS, value: received }]);
    const resource = inject(page, Resource);
    const fromFactory = inject(page, FACTORY);
    const plugins = inject(page, PLUGINS);
    inject(page, RECEIVED);
    inject(page, CALLBACK);
    inject(page, EMPTY);
    const single = connect([Resource]);
    const lone = inject(single, Resource);
    expect(isForgotten(resource)).toBe(false);

    disposeProviders(page);
    disposeProviders(single);

    expect([resource, fromFactory, callback, plugins, plugins[0], lone].map(isForgotten)).toEqual([true, true, true, true, true, true]);
    expect([received, null, undefined, '/api'].map(isForgotten)).toEqual([false, false, false, false]);
    expect(isForgotten(inject(page, Resource))).toBe(false);
  });

  it('records the values of the root it forgets after creating them, the arrays of the multiple tokens and their elements included', () => {
    const received = new Resource();
    const RECEIVED = new DIToken<Resource>('RECEIVED');
    const PLUGINS = new DIToken<readonly Resource[], true>('PLUGINS', { multi: true });
    const DEFAULTED = new DIToken<readonly string[], true>('DEFAULTED', { multi: true, factory: () => ['default'] });
    provideRoot([Resource, { token: RECEIVED, value: received }, { token: PLUGINS, class: Resource }, { token: PLUGINS, value: received }]);
    const resource = inject(document, Resource);
    const plugins = inject(document, PLUGINS);
    const defaulted = inject(document, DEFAULTED);
    inject(document, RECEIVED);

    disposeProviders(document);

    expect([resource, plugins, plugins[0], defaulted].map(isForgotten)).toEqual([true, true, true, true]);
    expect(isForgotten(received)).toBe(false);
  });

  it('no longer counts as forgotten an object a provider gives again, as a constant of a module a factory returns', () => {
    const shared = { url: '/api' };
    const CONFIG = new DIToken<{ url: string }>('CONFIG');
    const page = connect([{ token: CONFIG, factory: () => shared }]);
    inject(page, CONFIG);
    disposeProviders(page);
    expect(isForgotten(shared)).toBe(true);

    expect(inject(page, CONFIG)).toBe(shared);
    expect(isForgotten(shared)).toBe(false);

    disposeProviders(page);
    expect(inject(connect([{ token: CONFIG, value: shared }]), CONFIG)).toBe(shared);
    expect(isForgotten(shared)).toBe(false);
  });

  it('throws what a disposal throws once every value is disposed of', () => {
    class Failing {
      public [Symbol.dispose](): void {
        throw new Error('failed');
      }
    }

    class AlsoFailing extends Failing {}
    const page = connect([Failing, Resource]);
    inject(page, Failing);
    const resource = inject(page, Resource);
    expect(() => disposeProviders(page)).toThrow('failed');
    expect(resource.disposed).toBe(1);

    const section = connect([Failing, AlsoFailing]);
    inject(section, Failing);
    inject(section, AlsoFailing);
    expect(() => disposeProviders(section)).toThrow(AggregateError);
  });
});

describe('a node with a single provider', () => {
  class Resource {
    public disposed = 0;

    public [Symbol.dispose](): void {
      this.disposed++;
    }
  }

  it('keeps the value without an array, an undefined one included, created once', () => {
    const factory = vi.fn(() => undefined);
    const NOTHING = new DIToken<undefined>('NOTHING');
    const page = connect([{ token: NOTHING, factory }]);
    expect(inject(page, NOTHING)).toBeUndefined();
    expect(inject(child(page), NOTHING)).toBeUndefined();
    expect(factory).toHaveBeenCalledOnce();
    const state = Object.getOwnPropertySymbols(page).find(key => key.description === 'state')!;
    expect(typeof (page as unknown as Record<symbol, unknown>)[state]).toBe('symbol');
  });

  it('disposes of the value a class created, not one received', () => {
    const created = connect([Resource]);
    const resource = inject(created, Resource);
    disposeProviders(created);
    expect(resource.disposed).toBe(1);
    expect(inject(created, Resource)).not.toBe(resource);

    const received = new Resource();
    const RECEIVED = new DIToken<Resource>('RECEIVED');
    const given = connect([{ token: RECEIVED, value: received }]);
    inject(given, RECEIVED);
    disposeProviders(given);
    expect(received.disposed).toBe(0);
  });
});

describe('multiple tokens', () => {
  const VALIDATORS = new DIToken<readonly string[], true>('VALIDATORS', { multi: true });

  it('gives the array of the elements the closest node gives, in the order of its providers, the same for every injection', () => {
    class Length {
      public readonly name = 'length';
    }

    const outer = connect([{ token: VALIDATORS, value: 'outer' }]);
    const inner = connect([{ token: VALIDATORS, value: 'required' }, { token: VALIDATORS, factory: () => 'email' }, { token: VALIDATORS, existing: API_URL }, { token: API_URL, value: 'url' }], outer);
    const values = inject(child(inner), VALIDATORS);
    expect(values).toEqual(['required', 'email', 'url']);
    expect(Object.isFrozen(values)).toBe(true);
    expect(inject(inner, VALIDATORS)).toBe(values);
    expect(inject(child(outer), VALIDATORS)).toEqual(['outer']);
    const LENGTHS = new DIToken<readonly Length[], true>('LENGTHS', { multi: true });
    const lengths = connect([{ token: LENGTHS, class: Length }, { token: VALIDATORS, value: 'length' }]);
    expect(inject(lengths, LENGTHS)[0]).toBeInstanceOf(Length);
    expect(inject(lengths, VALIDATORS)).toEqual(['length']);
  });

  it('adds an element with multi: true on the provider of a token that is not multiple', () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    const page = connect([{ token: TAGS, value: 'news', multi: true }, { token: TAGS, value: 'sport', multi: true }]);
    expect(inject(page, TAGS)).toEqual(['news', 'sport']);
  });

  it('gives the elements of the root, or the whole array of the factory of the token', () => {
    const DEFAULTED = new DIToken<readonly string[], true>('DEFAULTED', { multi: true, factory: () => ['default'] });
    expect(inject(document, DEFAULTED)).toEqual(['default']);
    provideRoot([{ token: VALIDATORS, value: 'root' }, { token: VALIDATORS, value: 'other' }]);
    const values = inject(child(document.body), VALIDATORS);
    expect(values).toEqual(['root', 'other']);
    expect(inject(document, VALIDATORS)).toBe(values);
  });

  it('names an element depending on its own token', () => {
    const page = connect([{ token: VALIDATORS, factory: () => inject(VALIDATORS)[0] }]);
    expect(() => inject(page, VALIDATORS)).toThrow('Circular dependency: DIToken(VALIDATORS) → DIToken(VALIDATORS)');
  });

  it('rejects the providers of a token giving both elements and the whole value', () => {
    const TAGS = new DIToken<readonly string[]>('TAGS');
    const message = 'The providers of DIToken(TAGS) give both elements of its array and its whole value: give multi: true to all of them, or to none';
    expect(() => provideRoot([{ token: TAGS, value: ['a'] }, { token: TAGS, value: 'b', multi: true }])).toThrow(message);
    expect(() => provideRoot([{ token: TAGS, value: 'b', multi: true }, Counter, { token: TAGS, value: ['a'] }])).toThrow(message);
    const Parent = class extends HTMLElement {};
    defineClassProviders(Parent, [{ token: TAGS, value: ['a'] }]);
    expect(() => defineClassProviders(class extends Parent {}, [{ token: TAGS, value: 'b', multi: true } as Provider])).toThrow(message);
  });

  it('disposes of each element a class or a factory created, the ones of the root included', () => {
    class Resource {
      public disposed = 0;

      public [Symbol.dispose](): void {
        this.disposed++;
      }
    }

    const RESOURCES = new DIToken<readonly Resource[], true>('RESOURCES', { multi: true });
    const received = new Resource();
    const page = connect([{ token: RESOURCES, class: Resource }, { token: RESOURCES, value: received }]);
    const [created] = inject(page, RESOURCES);
    disposeProviders(page);
    expect([created.disposed, received.disposed]).toEqual([1, 0]);
    expect(inject(page, RESOURCES)[0]).not.toBe(created);

    provideRoot([{ token: RESOURCES, value: received }, { token: RESOURCES, factory: () => new Resource() }, Counter]);
    const [, fromFactory] = inject(document, RESOURCES);
    inject(document, Counter);
    disposeProviders(document);
    expect([fromFactory.disposed, received.disposed]).toEqual([1, 0]);
  });

  it('keeps the elements of the root created before one threw, creating only the next ones at the next injection', () => {
    class Resource {
      public disposed = 0;

      public [Symbol.dispose](): void {
        this.disposed++;
      }
    }

    const RESOURCES = new DIToken<readonly Resource[], true>('RESOURCES', { multi: true });
    const first = vi.fn(() => new Resource());
    let fails = 2;
    const second = vi.fn(() => {
      if (fails-- > 0) {
        throw new Error('Not yet');
      }

      return new Resource();
    });
    provideRoot([{ token: RESOURCES, factory: first }, { token: RESOURCES, factory: second }]);
    expect(() => inject(document, RESOURCES)).toThrow('Not yet');
    expect(() => inject(document, RESOURCES)).toThrow('Not yet');
    const values = inject(document, RESOURCES);
    expect([first.mock.calls.length, second.mock.calls.length]).toEqual([1, 3]);
    expect(values).toEqual([first.mock.results[0].value, second.mock.results[2].value]);
    expect(Object.isFrozen(values)).toBe(true);
    expect(inject(document, RESOURCES)).toBe(values);
  });

  it('disposes of the elements of the root created before one threw', () => {
    class Resource {
      public disposed = 0;

      public [Symbol.dispose](): void {
        this.disposed++;
      }
    }

    const RESOURCES = new DIToken<readonly Resource[], true>('RESOURCES', { multi: true });
    const received = new Resource();
    const created = new Resource();
    provideRoot([{ token: RESOURCES, value: received }, { token: API_URL, value: 'url' }, { token: RESOURCES, factory: () => created }, { token: RESOURCES, factory: () => { throw new Error('Unavailable'); } }]);
    expect(() => inject(document, RESOURCES)).toThrow('Unavailable');
    disposeProviders(document);
    expect([received.disposed, created.disposed]).toEqual([0, 1]);
    expect(() => inject(document, RESOURCES)).toThrow('Unavailable');
  });

  it('forgets an element of the root whose creation threw first', () => {
    const fails = vi.fn(() => {
      throw new Error('Unavailable');
    });
    provideRoot([{ token: VALIDATORS, factory: fails }, { token: VALIDATORS, value: 'other' }]);
    expect(() => inject(document, VALIDATORS)).toThrow('Unavailable');
    expect(() => inject(document, VALIDATORS)).toThrow('Unavailable');
    expect(fails).toHaveBeenCalledTimes(2);
    disposeProviders(document);
  });
});

describe('merge', () => {
  const TAGS = new DIToken<readonly string[]>('TAGS');
  const PLUGINS = new DIToken<readonly string[], true>('PLUGINS', { multi: true });

  it('merges the values of every level into one array, the farthest first, the root included', () => {
    provideRoot([{ token: TAGS, value: ['root'] }, { token: PLUGINS, value: 'root' }]);
    const outer = connect([{ token: TAGS, value: ['outer', 'page'] }, { token: PLUGINS, value: 'outer' }, { token: PLUGINS, value: 'page' }]);
    const middle = connect(undefined, outer);
    const inner = connect([{ token: TAGS, value: ['inner'] }, { token: PLUGINS, value: 'inner' }], middle);
    expect(inject(child(inner), TAGS, { merge: true })).toEqual(['root', 'outer', 'page', 'inner']);
    expect(inject(child(inner), PLUGINS, { merge: true })).toEqual(['root', 'outer', 'page', 'inner']);
    expect(inject(inner, PLUGINS, { merge: true, skipSelf: true })).toEqual(['root', 'outer', 'page']);
    expect(inject(inner, PLUGINS, { merge: true, self: true })).toEqual(['inner']);
    expect(inject(middle, PLUGINS, { merge: true, self: true })).toEqual([]);
  });

  it('gives an empty array when no level gives the token, and a value that is not an array as one element', () => {
    expect(inject(child(document.body), TAGS, { merge: true })).toEqual([]);
    provideRoot([{ token: TAGS, value: ['root'] }]);
    expect(inject(child(document.body), TAGS, { merge: true })).toEqual(['root']);
    const NAME = new DIToken<string>('NAME');
    const page = connect([{ token: NAME, value: 'page' }]);
    expect(injectInto(child(page), NAME, MERGE)).toEqual(['page']);
    resetRoot();
    provideRoot([{ token: NAME, value: 'root' }]);
    expect(injectInto(child(page), NAME, MERGE)).toEqual(['root', 'page']);
  });

  it('merges while a provider creates a value', () => {
    const page = connect([{ token: TAGS, value: ['page'] }, { token: API_URL, factory: () => inject(TAGS, { merge: true }).join() }]);
    expect(inject(page, API_URL)).toBe('page');
  });
});

describe('toFlags', () => {
  it('converts the options of an injection', () => {
    expect(toFlags(undefined)).toBe(0);
    expect(toFlags({})).toBe(0);
    expect(toFlags({ optional: true, self: true, skipSelf: true, merge: true })).toBe(OPTIONAL | SELF | SKIP_SELF | MERGE);
  });
});

describe('injectInto', () => {
  it('looks up from a node with the flags given', () => {
    const page = connect([{ token: API_URL, value: '/api' }]);
    expect(injectInto(child(page), API_URL, 0)).toBe('/api');
    expect(injectInto(page, API_URL, SKIP_SELF | OPTIONAL)).toBeUndefined();
  });
});

describe('provideInitializer', () => {
  class Store {
    public readonly log = new Array<string>();
  }

  /**
   * Starts a node as the DOM of the server does, through the function `@xaendar/di` installs on `globalThis`.
   */
  function serverConnect(node: object, run?: <Result>(fn: () => Result) => Result): Promise<void> | undefined {
    return (globalThis as Record<symbol, (node: object, run?: <Result>(fn: () => Result) => Result) => Promise<void> | undefined>)[Symbol.for('xaendar.connected')](node, run);
  }

  /**
   * An element as the server starts it: in the tree of its page, without a `connectedCallback` telling it.
   */
  function inPage(element: HTMLElement): HTMLElement {
    return Object.defineProperty(element, 'isConnected', { value: true });
  }

  it('calls the initializers of an element once, in their order, as it is connected, whether a value is injected or not', () => {
    const owners = new Array<Node>();
    const log = new Array<string>();
    const page = connect([
      Store,
      provideInitializer(owner => {
        owners.push(owner);
        inject(Store).log.push('first');
      }),
      { token: API_URL, value: '/api' },
      provideInitializer(() => inject(Store).log.push(inject(API_URL)))
    ]);
    expect(owners).toEqual([page]);
    const store = inject(child(page), Store);
    expect(store.log).toEqual(['first', '/api']);
    // Moved, it is not started again
    document.body.append(page);
    page.remove();
    document.body.append(page);
    expect(store.log).toEqual(['first', '/api']);
    expect(log).toEqual([]);
  });

  it('is never started by a lookup, only by its connection', () => {
    const initializer = vi.fn();
    const Element = class extends HTMLElement {};
    defineClassProviders(Element, [provideInitializer(initializer)]);
    customElements.define(`x-element-${tags++}`, Element);
    const page = new Element();
    expect(() => inject(page, API_URL, { optional: true })).toThrow('before being connected');
    expect(initializer).not.toHaveBeenCalled();
    document.body.append(page);
    expect(initializer).toHaveBeenCalledOnce();
  });

  it('calls them before the connectedCallback of the class, its own or the one it inherits', () => {
    const order = new Array<string>();
    const Base = class extends HTMLElement {
      public connectedCallback(): void {
        order.push('base');
      }
    };
    const Own = class extends Base {
      public override connectedCallback(): void {
        order.push('own');
      }
    };
    defineClassProviders(Own, [provideInitializer(() => order.push('own initializer'))]);
    const Inherited = class extends Base {};
    defineClassProviders(Inherited, [provideInitializer(() => order.push('inherited initializer'))]);
    customElements.define(`x-element-${tags++}`, Own);
    customElements.define(`x-element-${tags++}`, Inherited);
    document.body.append(new Own(), new Inherited());
    expect(order).toEqual(['own initializer', 'own', 'inherited initializer', 'base']);
  });

  it('keeps the initializers out of the providers: they give no value and take no slot', () => {
    const page = connect([Counter, provideInitializer(() => inject(Counter))]);
    expect((page as InjectionNode)[STATE]).toBe(inject(page, Counter));
    const empty = connect([provideInitializer(vi.fn())]);
    expect((empty as InjectionNode)[STATE]).toBeUndefined();
  });

  it('calls the ones of the parent classes first, once, a subclass declaring none of its own included', () => {
    const order = new Array<string>();
    const Parent = class extends HTMLElement {};
    defineClassProviders(Parent, [provideInitializer(() => order.push('parent'))]);
    const Child = class extends Parent {};
    defineClassProviders(Child, [provideInitializer(() => order.push('child'))]);
    const Plain = class extends Child {};
    customElements.define(`x-element-${tags++}`, Child);
    customElements.define(`x-element-${tags++}`, Plain);
    document.body.append(new Child(), new Plain());
    expect(order).toEqual(['parent', 'child', 'parent', 'child']);
  });

  it('rejects a class holding initializers already defined, whose connectedCallback was read', () => {
    const Element = class extends HTMLElement {};
    customElements.define(`x-element-${tags++}`, Element);
    expect(() => defineClassProviders(Element, [{ token: API_URL, value: '/api' }, provideInitializer(vi.fn())])).toThrow(`holds initializers or waits for them, and is already defined as <x-element-${tags - 1}>`);
  });

  it('rejects a second list of providers for a class, which would replace the first one', () => {
    const Element = class extends HTMLElement {};
    defineClassProviders(Element, [{ token: API_URL, value: '/api' }]);

    expect(() => defineClassProviders(Element, [provideInitializer(vi.fn())])).toThrow(new TypeError(`${Element.name} already has its providers: @Provide gives them once, in one list, before any element of the class or of its subclasses is looked up`));
  });

  it('rejects the providers of a class given once an element of a subclass was looked up, which keeps the ones it read', () => {
    const Parent = class extends HTMLElement {};
    const Child = class extends Parent {};
    customElements.define(`x-element-${tags++}`, Child);
    const child = new Child();
    document.body.append(child);
    expect(inject(child, API_URL, { optional: true })).toBeUndefined();

    expect(() => defineClassProviders(Parent, [{ token: API_URL, value: '/api' }])).toThrow(new TypeError(`${Parent.name} already has its providers: @Provide gives them once, in one list, before any element of the class or of its subclasses is looked up`));
  });

  it('calls them again at the next connection once the providers are disposed of', () => {
    const initializer = vi.fn();
    const page = connect([Counter, provideInitializer(initializer)]);
    page.remove();
    disposeProviders(page);
    expect(initializer).toHaveBeenCalledOnce();
    document.body.append(page);
    expect(initializer).toHaveBeenCalledTimes(2);
  });

  it('throws what an initializer throws from the connection, which stops the ones after it for good', () => {
    const failing = vi.fn(() => {
      throw new Error('failed');
    });
    const last = vi.fn();
    const Element = class extends HTMLElement {};
    defineClassProviders(Element, [provideInitializer(failing), provideInitializer(last)]);
    customElements.define(`x-element-${tags++}`, Element);
    const page = new Element();
    expect(() => document.body.append(page)).toThrow('failed');
    page.remove();
    document.body.append(page);
    expect(failing).toHaveBeenCalledOnce();
    expect(last).not.toHaveBeenCalled();
  });

  it('awaits an asynchronous initializer before calling the next one, which a rejection stops', async () => {
    const first = deferred();
    const order = new Array<string>();
    const Element = class extends HTMLElement {};
    defineClassProviders(Element, [
      provideInitializer(() => {
        order.push('first');
        return first.promise;
      }),
      provideInitializer(() => order.push('second')),
      provideInitializer(() => Promise.reject(new Error('failed'))),
      provideInitializer(() => order.push('last')),
      waitForInitializers()
    ]);
    customElements.define(`x-element-${tags++}`, Element);
    // Started as the server does, which gives the promise of an element waiting for its injectors
    const pending = serverConnect(inPage(new Element()));
    expect(order).toEqual(['first']);
    first.resolve();
    await expect(pending).rejects.toThrow('failed');
    expect(order).toEqual(['first', 'second']);
  });

  it('rejects with what an initializer called after a promise throws', async () => {
    const Element = class extends HTMLElement {};
    defineClassProviders(Element, [
      provideInitializer(() => Promise.resolve()),
      provideInitializer(() => {
        throw new Error('thrown');
      }),
      waitForInitializers()
    ]);
    customElements.define(`x-element-${tags++}`, Element);
    await expect(serverConnect(inPage(new Element()))).rejects.toThrow('thrown');
  });

  it('starts the injectors below once the asynchronous initializers above are over, the root included', async () => {
    const root = deferred();
    const parent = deferred();
    const order = new Array<string>();
    void provideRoot([provideInitializer(() => {
      order.push('root');
      return root.promise;
    })]);
    const page = connect([
      provideInitializer(() => {
        order.push('parent');
        return parent.promise;
      }),
      provideInitializer(() => order.push('parent last'))
    ]);
    const shadowRoot = page.attachShadow({ mode: 'open' });
    connect([provideInitializer(() => order.push('child'))], child(shadowRoot));
    expect(order).toEqual(['root']);
    root.resolve();
    await flush();
    expect(order).toEqual(['root', 'parent']);
    parent.resolve();
    await flush();
    expect(order).toEqual(['root', 'parent', 'parent last', 'child']);
    // Over, they let the ones connected later start at once
    connect([provideInitializer(() => order.push('late'))], shadowRoot);
    expect(order).toEqual(['root', 'parent', 'parent last', 'child', 'late']);
  });

  it('never starts the injectors below one that failed', async () => {
    const below = vi.fn();
    const Failing = class extends HTMLElement {};
    defineClassProviders(Failing, [provideInitializer(() => {
      throw new Error('failed');
    })]);
    customElements.define(`x-element-${tags++}`, Failing);
    const failing = new Failing();
    expect(() => document.body.append(failing)).toThrow('failed');
    connect([provideInitializer(below)], failing);
    const Rejecting = class extends HTMLElement {};
    defineClassProviders(Rejecting, [provideInitializer(() => Promise.reject(new Error('rejected'))), waitForInitializers()]);
    customElements.define(`x-element-${tags++}`, Rejecting);
    const rejecting = inPage(new Rejecting());
    const Below = class extends HTMLElement {};
    defineClassProviders(Below, [provideInitializer(below)]);
    customElements.define(`x-element-${tags++}`, Below);
    const element = inPage(new Below());
    rejecting.append(element);
    const pending = serverConnect(rejecting);
    expect(serverConnect(element)).toBeUndefined();
    await expect(pending).rejects.toThrow('rejected');
    await flush();
    expect(below).not.toHaveBeenCalled();
  });

  it('waits for a host of a shadow root not defined yet, a component the server rendered, not for any other element', async () => {
    const order = new Array<string>();
    const name = `x-element-${tags++}`;
    const host = document.createElement(name);
    const shadowRoot = host.attachShadow({ mode: 'open' });
    document.body.append(host);
    // A container never defined, a shadow root on a native element, a component without initializers
    const container = child(shadowRoot);
    const native = document.createElement(`x-container-${tags++}`);
    container.append(native);
    const plain = document.createElement('section');
    native.append(plain);
    const PlainComponent = class extends HTMLElement {};
    customElements.define(`x-element-${tags++}`, PlainComponent);
    const component = new PlainComponent();
    plain.attachShadow({ mode: 'open' }).append(component);
    connect([provideInitializer(() => order.push('child'))], component.attachShadow({ mode: 'open' }));
    expect(order).toEqual([]);
    const Host = class extends HTMLElement {};
    defineClassProviders(Host, [provideInitializer(() => order.push('host'))]);
    customElements.define(name, Host);
    await flush();
    expect(order).toEqual(['host', 'child']);
    // Defined without initializers, the host lets the ones below start
    const other = `x-element-${tags++}`;
    const plainHost = document.createElement(other);
    plainHost.attachShadow({ mode: 'open' });
    document.body.append(plainHost);
    connect([provideInitializer(() => order.push('below'))], plainHost.shadowRoot as ShadowRoot);
    customElements.define(other, class extends HTMLElement {});
    await flush();
    expect(order).toEqual(['host', 'child', 'below']);
  });

  it('looks a host up in its own registry, and rejects with what the root it reaches once defined throws', async () => {
    const page = { nodeType: 9, parentNode: null };
    void provideRoot([provideInitializer(owner => {
      if (owner === (page as unknown)) {
        throw new Error('root failed');
      }
    })]);
    let defined = false;
    const registry = { get: () => defined ? class {} : undefined, whenDefined: () => Promise.resolve().then(() => defined = true) };
    const host = { nodeType: 1, localName: 'x-server-host', shadowRoot: {}, customElementRegistry: registry, parentNode: page };
    const initializer = vi.fn();
    const ServerElement = class {
      public readonly nodeType = 1;
      public readonly parentNode = { nodeType: 11, parentNode: null, host };
    };
    defineClassProviders(ServerElement as never, [provideInitializer(initializer), waitForInitializers()]);
    await expect(serverConnect(new ServerElement())).rejects.toThrow('root failed');
    expect(initializer).not.toHaveBeenCalled();
  });

  it('lets an element removed while it waits for a host never defined be collected', async () => {
    const waiting = Promise.withResolvers<CustomElementConstructor>();
    const registry = { get: () => undefined, whenDefined: () => waiting.promise };
    const host = { nodeType: 1, localName: 'x-server-host', shadowRoot: {}, customElementRegistry: registry, parentNode: null };
    const initializer = vi.fn();
    const ServerElement = class {
      public readonly nodeType = 1;
      public readonly parentNode = host;
    };
    defineClassProviders(ServerElement as never, [provideInitializer(initializer)]);
    const connected = (): WeakRef<object> => {
      const element = new ServerElement();
      void serverConnect(element);
      return new WeakRef(element);
    };
    const removed = connected();
    // What a `WeakRef` is created with is kept until the task ends
    await new Promise(resolve => setTimeout(resolve));
    setFlagsFromString('--expose-gc');
    (runInNewContext('gc') as () => void)();
    expect(removed.deref()).toBeUndefined();
    // Defined after all, the host resumes nothing
    waiting.resolve(HTMLElement);
    await flush();
    expect(initializer).not.toHaveBeenCalled();
  });

  it('starts the injectors below one started again while a host above is not defined, waiting for its first start', async () => {
    const tag = `x-late-host-${tags++}`;
    const host = document.body.appendChild(document.createElement(tag));
    host.attachShadow({ mode: 'open' });
    const order = new Array<string>();
    const panel = connect([provideInitializer(() => void order.push('panel'))], host);
    connect([provideInitializer(() => void order.push('child'))], panel);
    disposeProviders(panel);
    panel.remove();
    host.append(panel);
    customElements.define(tag, class extends HTMLElement {});
    await flush();
    expect(order).toEqual(['panel', 'child']);
  });

  it('waits for the next host not defined yet once the first one is', async () => {
    const outer = `x-outer-host-${tags++}`;
    const inner = `x-inner-host-${tags++}`;
    const host = document.body.appendChild(document.createElement(outer));
    host.attachShadow({ mode: 'open' });
    const below = host.appendChild(document.createElement(inner));
    below.attachShadow({ mode: 'open' });
    const initializer = vi.fn();
    connect([provideInitializer(initializer)], below);
    customElements.define(inner, class extends HTMLElement {});
    await flush();
    expect(initializer).not.toHaveBeenCalled();
    customElements.define(outer, class extends HTMLElement {});
    await flush();
    expect(initializer).toHaveBeenCalledOnce();
  });

  it('starts an element moved while it waits once the injectors above its new place are over', async () => {
    const host = document.body.appendChild(document.createElement(`x-never-defined-${tags++}`));
    host.attachShadow({ mode: 'open' });
    const loading = deferred();
    const loaded = deferred();
    const page = connect([provideInitializer(() => loading.promise)]);
    const next = connect([provideInitializer(() => loaded.promise)]);
    const initializer = vi.fn();
    const element = connect([provideInitializer(initializer)], host);
    page.append(element);
    await flush();
    next.append(element);
    loading.resolve();
    await flush();
    expect(initializer).not.toHaveBeenCalled();
    loaded.resolve();
    await flush();
    expect(initializer).toHaveBeenCalledOnce();
  });

  it('starts an element moved out of an injector that is never over, with the ones below it', async () => {
    const pending = connect([provideInitializer(() => new Promise(() => undefined))]);
    const below = vi.fn();
    const initializer = vi.fn();
    const element = connect([provideInitializer(initializer)], pending);
    connect([provideInitializer(below)], element);
    await flush();
    expect(initializer).not.toHaveBeenCalled();
    document.body.append(element);
    await flush();
    expect(initializer).toHaveBeenCalledExactlyOnceWith(element);
    expect(below).toHaveBeenCalledOnce();
  });

  it('calls no more initializers of an injector ended or started again while one is pending', async () => {
    const first = deferred();
    const initializer = vi.fn(() => first.promise);
    const last = vi.fn();
    const page = connect([provideInitializer(initializer), provideInitializer(last)]);
    page.remove();
    disposeProviders(page);
    document.body.append(page);
    expect(initializer).toHaveBeenCalledTimes(2);
    page.remove();
    disposeProviders(page);
    first.resolve();
    await flush();
    expect(last).not.toHaveBeenCalled();
  });

  it('calls no initializer of an element removed while it waits for the injector above, and starts it at its next connection', async () => {
    const loaded = deferred();
    const connected = new Array<boolean>();
    const names = new Array<string>();
    const NAME = new DIToken<string>('NAME', { factory: () => 'root' });
    const page = connect([{ token: NAME, value: 'page' }, provideInitializer(() => loaded.promise)]);
    const panel = connect([provideInitializer(owner => {
      connected.push(owner.isConnected);
      names.push(inject(NAME));
    })], page);
    panel.remove();
    loaded.resolve();
    await flush();
    expect(connected).toEqual([]);
    expect((panel as InjectionNode)[INITIALIZED]).toBeUndefined();
    page.append(panel);
    expect(connected).toEqual([true]);
    expect(names).toEqual(['page']);
  });

  it('starts no injector of an element removed before the browser tells it of its connection, but at its next one', () => {
    const NAME = new DIToken<string>('NAME', { factory: () => 'root' });
    const page = connect([{ token: NAME, value: 'page' }]);
    const log = new Array<string>();
    const Plain = class extends HTMLElement {
      public connectedCallback(): void {
        log.push('connected');
      }

      public disconnectedCallback(): void {
        log.push('disconnected');
      }
    };
    const Waiting = class extends Plain {};
    const starting = provideInitializer(() => void log.push(inject(NAME)));
    Provide([starting])(Plain);
    Provide([waitForInitializers()])(Waiting);
    for (const [Element, late, connected] of [[Plain, ['connected', 'disconnected'], ['page', 'connected']], [Waiting, [], ['page', 'connected']]] as const) {
      customElements.define(`x-element-${tags++}`, Element);
      const element = new Element();
      // As the browser calls them for an element another one removes in its `connectedCallback`
      element.connectedCallback();
      element.disconnectedCallback();
      expect(log.splice(0)).toEqual(late);
      page.append(element);
      expect(log.splice(0)).toEqual(connected);
    }
  });

  it('calls none of the initializers left of an element removed during an asynchronous one, all of them again once it is back', async () => {
    const pending = new Array<PromiseWithResolvers<void>>();
    const last = vi.fn();
    const load = vi.fn(() => {
      pending.push(deferred());
      return pending.at(-1)!.promise;
    });
    const element = connect([provideInitializer(load), provideInitializer(last)]);
    element.remove();
    pending[0].resolve();
    await flush();
    expect(last).not.toHaveBeenCalled();
    document.body.append(element);
    expect(load).toHaveBeenCalledTimes(2);
    pending[1].resolve();
    await flush();
    expect(last).toHaveBeenCalledOnce();
    // With none left to call, it is over: back in the page, it is not started again
    const loaded = connect([provideInitializer(load)]);
    loaded.remove();
    pending[2].resolve();
    await flush();
    document.body.append(loaded);
    expect(load).toHaveBeenCalledTimes(3);
    expect((loaded as InjectionNode)[INITIALIZED]).toBe(true);
  });

  it('starts the injectors below one ended while pending once it starts again, at once when connected, else at their next connection', async () => {
    const pending = new Array<PromiseWithResolvers<void>>();
    const initializer = vi.fn(() => {
      pending.push(deferred());
      return pending.at(-1)!.promise;
    });
    const below = vi.fn();
    const page = connect([provideInitializer(initializer)]);
    const element = connect([provideInitializer(below)], page);
    page.remove();
    disposeProviders(page);
    document.body.append(page);
    pending[0].resolve();
    await flush();
    expect(below).not.toHaveBeenCalled();
    pending[1].resolve();
    await flush();
    expect(below).toHaveBeenCalledTimes(1);
    expect((element as InjectionNode)[INITIALIZED]).toBe(true);
    // Removed with the one above, the one below ends too, and starts again with it
    const removed = connect([provideInitializer(initializer)]);
    const inner = connect([provideInitializer(below)], removed);
    removed.remove();
    disposeProviders(removed);
    pending[2].resolve();
    await flush();
    expect(below).toHaveBeenCalledTimes(1);
    expect((inner as InjectionNode)[INITIALIZED]).toBeUndefined();
    document.body.append(removed);
    pending[3].resolve();
    await flush();
    expect(below).toHaveBeenCalledTimes(2);
  });

  it('starts the root again for an element connected while the root ended pending, not for one ended too', async () => {
    const pending = new Array<PromiseWithResolvers<void>>();
    const initializer = vi.fn(() => {
      pending.push(deferred());
      return pending.at(-1)!.promise;
    });
    const below = vi.fn();
    void provideRoot([provideInitializer(initializer)]);
    connect([provideInitializer(below)]);
    // Ended itself, it starts at its next connection only
    disposeProviders(connect([provideInitializer(below)]));
    disposeProviders(document);
    pending[0].resolve();
    await flush();
    expect(initializer).toHaveBeenCalledTimes(2);
    expect(below).not.toHaveBeenCalled();
    pending[1].resolve();
    await flush();
    expect(below).toHaveBeenCalledTimes(1);
  });

  it('calls the initializers of the root of the document at once, with the document, once', async () => {
    const owners = new Array<Node>();
    const ready = provideRoot([
      Store,
      provideInitializer(owner => {
        owners.push(owner);
        inject(Store).log.push('first');
      }),
      provideInitializer(() => inject(Store).log.push('second'))
    ]);
    expect(owners).toEqual([document]);
    await expect(ready).resolves.toBeUndefined();
    const store = inject(child(document.body), Store);
    expect(store.log).toEqual(['first', 'second']);
    connect([provideInitializer(vi.fn())]);
    expect(owners).toEqual([document]);
  });

  it('takes the initializers of the root alone in provideRoot, not in the providers of a class', async () => {
    const owners = new Array<Node>();
    const initializer = provideRootInitializer(async owner => owners.push(owner));
    await provideRoot([Store, initializer, provideInitializer(owner => owners.push(owner))]);
    expect(owners).toEqual([document, document]);
    // @ts-expect-error an initializer of the root in the providers of a class
    expect(Provide([Store, initializer])).toBeTypeOf('function');
    // @ts-expect-error an initializer written by hand, which would bring nothing to start it
    expect(Provide([{ initializer: () => undefined }])).toBeTypeOf('function');
    resetRoot();
    // @ts-expect-error the root holds no connection
    await expect(provideRoot([waitForInitializers()])).resolves.toBeUndefined();
  });

  it('refuses in development an initializer nothing starts, written by hand or created by another copy of the package', async () => {
    vi.resetModules();
    const other = await import('./injector.utils');
    const define = (): void => other.defineClassProviders(class Page extends HTMLElement {}, [provideInitializer(() => undefined)]);
    expect(define).toThrow(TypeError);
    expect(define).toThrow('Page is given an initializer nothing starts: create it with provideInitializer(), or with provideRootInitializer() for the root alone, of the same copy of @xaendar/di. Two copies of @xaendar/di run on this page');
    expect(() => other.provideRoot([{ initializer: () => undefined } as never])).toThrow('provideRoot() is given an initializer nothing starts');
    devMode.value = false;
    expect(define).not.toThrow();
    await expect(other.provideRoot([provideRootInitializer(() => undefined)])).resolves.toBeUndefined();
    devMode.value = true;
  });

  it('settles the promise of provideRoot once the asynchronous initializers of the root are over', async () => {
    const first = deferred();
    const second = vi.fn();
    const ready = provideRoot([provideInitializer(() => first.promise), provideInitializer(second)]);
    let settled = false;
    void ready.then(() => settled = true);
    await flush();
    expect(settled).toBe(false);
    first.resolve();
    await ready;
    expect(second).toHaveBeenCalledOnce();
  });

  it('rejects the promise of provideRoot with what an initializer of the root throws, which stops the ones after it', async () => {
    const last = vi.fn();
    await expect(provideRoot([
      provideInitializer(() => {
        throw new Error('failed');
      }),
      provideInitializer(last)
    ])).rejects.toThrow('failed');
    resetRoot();
    await expect(provideRoot([provideInitializer(() => Promise.reject(new Error('rejected'))), provideInitializer(last)])).rejects.toThrow('rejected');
    expect(last).not.toHaveBeenCalled();
  });

  it('starts the root of another document before the first of its elements holding initializers', () => {
    const owners = new Array<Node>();
    void provideRoot([provideInitializer(owner => owners.push(owner))]);
    const other = document.implementation.createHTMLDocument();
    inject(other, API_URL, { optional: true });
    expect(owners).toEqual([document]);
    // A document without a browsing context connects no custom element: the function of the server starts them
    const page = connect([provideInitializer(owner => owners.push(owner))], other.body);
    serverConnect(page);
    serverConnect(connect([provideInitializer(vi.fn())], other.body));
    expect(owners).toEqual([document, other, page]);
  });

  it('starts no root without a document, nor without initializers of the root', async () => {
    vi.stubGlobal('document', undefined);
    const initializer = vi.fn();
    try {
      await provideRoot([provideInitializer(initializer)]);
    } finally {
      vi.unstubAllGlobals();
    }

    expect(initializer).not.toHaveBeenCalled();
    resetRoot();
    await provideRoot([Counter]);
    connect([provideInitializer(vi.fn())]);
    expect(inject(document, Counter)).toBeInstanceOf(Counter);
  });

  it('calls no more initializers of the root once it is reset, and the ones given then', async () => {
    const first = deferred();
    const last = vi.fn();
    void provideRoot([provideInitializer(() => first.promise), provideInitializer(last)]);
    resetRoot();
    const second = vi.fn();
    void provideRoot([provideInitializer(second)]);
    first.resolve();
    await flush();
    expect(last).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it('calls every initializer of the server through the function it is given, the ones after a promise and after the root too', async () => {
    const log = new Array<string>();
    let running = '';
    const run = <Result>(fn: () => Result): Result => {
      running = 'page';
      try {
        return fn();
      } finally {
        running = '';
      }
    };
    // The document of happy-dom, which provideRoot starts at once, is left out
    const record = (name: string) => (owner: object) => {
      if (owner !== document) {
        log.push(`${name} ${running}`);
      }
    };
    const loaded = deferred();
    const page = { nodeType: 9, parentNode: null };
    void provideRoot([provideInitializer(owner => owner === page ? loaded.promise : undefined), provideInitializer(record('root'))]);
    const ServerElement = class {
      public readonly nodeType = 1;
      public parentNode: object | null = page;
    };
    defineClassProviders(ServerElement as never, [provideInitializer(() => Promise.resolve()), provideInitializer(record('element')), waitForInitializers()]);
    const root = serverConnect(page, run);
    // Started while the root waits, the element calls its initializers once it is over
    const element = serverConnect(new ServerElement(), run);
    loaded.resolve();
    await root;
    await element;
    expect(log).toEqual(['root page', 'element page']);
  });

  it('starts the root of a document of the server, then its elements, through the function on globalThis', async () => {
    const order = new Array<string>();
    const loaded = deferred();
    const page = { nodeType: 9, parentNode: null };
    void provideRoot([provideInitializer(owner => {
      order.push(`root ${owner.nodeType}`);
      return owner === page ? loaded.promise : undefined;
    })]);
    order.length = 0;
    const ServerElement = class {
      public readonly nodeType = 1;
      public parentNode: object | null = null;
    };
    defineClassProviders(ServerElement as never, [provideInitializer(() => order.push('element'))]);
    const started = serverConnect(page);
    expect(order).toEqual(['root 9']);
    loaded.resolve();
    await expect(started).resolves.toBeUndefined();
    const shadowRoot = { nodeType: 11, parentNode: null, host: { nodeType: 1, parentNode: page } };
    const element = new ServerElement();
    element.parentNode = shadowRoot;
    expect(serverConnect(element)).toBeUndefined();
    expect(serverConnect(element)).toBeUndefined();
    expect(serverConnect(new ServerElement())).toBeUndefined();
    expect(order).toEqual(['root 9', 'element', 'root 9', 'element']);
  });

  it('writes what the initializers of an element of the server not waiting for them reject with, which would end Node unhandled', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new Error('backend down');
    const ServerElement = class {
      public readonly nodeType = 1;
      public readonly parentNode = { nodeType: 9, parentNode: null };
    };
    defineClassProviders(ServerElement as never, [provideInitializer(() => Promise.reject(failure))]);
    try {
      expect(serverConnect(new ServerElement())).toBeUndefined();
      await flush();
      expect(error).toHaveBeenCalledWith(failure);
    } finally {
      error.mockRestore();
    }
  });

  describe('waitForInitializers', () => {
    /**
     * What the specs use of the process of Node, whose types they do not load.
     */
    type NodeProcess = {
      listeners(event: string): Array<(reason: unknown) => void>;
      removeAllListeners(event: string): void;
      on(event: string, listener: (reason: unknown) => void): void;
      off(event: string, listener: (reason: unknown) => void): void;
    };

    /**
     * Collects the rejections left unhandled while code runs, which a browser reports: the ones of Vitest put back after.
     */
    async function unhandled(run: () => Promise<void>): Promise<unknown[]> {
      const { process } = globalThis as unknown as { process: NodeProcess };
      const reasons = new Array<unknown>();
      const listeners = process.listeners('unhandledRejection');
      const listener = (reason: unknown): void => {
        reasons.push(reason);
      };
      process.removeAllListeners('unhandledRejection');
      process.on('unhandledRejection', listener);
      try {
        await run();
        await new Promise(resolve => setTimeout(resolve, 10));
      } finally {
        process.off('unhandledRejection', listener);
        for (const previous of listeners) {
          process.on('unhandledRejection', previous);
        }
      }

      return reasons;
    }

    /**
     * Defines a custom element logging its connections and disconnections, its own or inherited.
     */
    function defineLogged(log: string[], providers: readonly (Provider | InitializerProvider)[], inherited = false): new () => HTMLElement {
      const Base = class extends HTMLElement {
        public connectedCallback(): void {
          log.push('connected');
        }

        public disconnectedCallback(): void {
          log.push('disconnected');
        }
      };
      const Element = inherited ? class extends Base {} : class extends HTMLElement {
        public connectedCallback(): void {
          log.push('connected');
        }

        public disconnectedCallback(): void {
          log.push('disconnected');
        }
      };
      defineClassProviders(Element, [...providers, waitForInitializers()]);
      customElements.define(`x-element-${tags++}`, Element);
      return Element;
    }

    it('connects an element once its initializers are over, at once when they are', async () => {
      const loaded = deferred();
      const log = new Array<string>();
      const Element = defineLogged(log, [provideInitializer(() => {
        log.push('init');
        return loaded.promise;
      }), provideInitializer(() => log.push('init last'))]);
      const element = new Element();
      document.body.append(element);
      expect(log).toEqual(['init']);
      loaded.resolve();
      await flush();
      expect(log).toEqual(['init', 'init last', 'connected']);
      element.remove();
      document.body.append(element);
      expect(log).toEqual(['init', 'init last', 'connected', 'disconnected', 'connected']);
    });

    it('neither connects nor disconnects an element removed while it waits, and connects it once if inserted again', async () => {
      const loaded = deferred();
      const log = new Array<string>();
      const Element = defineLogged(log, [provideInitializer(() => loaded.promise)], true);
      const element = new Element();
      document.body.append(element);
      element.remove();
      document.body.append(element);
      document.body.append(element);
      loaded.resolve();
      await flush();
      expect(log).toEqual(['connected']);
      const removed = new Element();
      document.body.append(removed);
      removed.remove();
      await flush();
      expect(log).toEqual(['connected']);
    });

    it('disposes of what the providers of an element removed while it waits created, not of the ones of an element moved', async () => {
      const log = new Array<string>();
      let created = 0;
      class Connection {
        public readonly id = ++created;

        public [Symbol.dispose](): void {
          log.push(`closed ${this.id}`);
        }
      }
      const loaded = deferred();
      const Element = defineLogged(log, [Connection, provideInitializer(() => {
        log.push(`opened ${inject(Connection).id}`);
        return loaded.promise;
      })]);
      const element = new Element();
      document.body.append(element);
      const page = document.createElement('div');
      document.body.append(page);
      page.append(element);
      await flush();
      expect(log).toEqual(['opened 1']);
      element.remove();
      expect(log).toEqual(['opened 1']);
      await flush();
      expect(log).toEqual(['opened 1', 'closed 1']);
      // Inserted again, it starts again
      page.append(element);
      loaded.resolve();
      await flush();
      expect(log).toEqual(['opened 1', 'closed 1', 'opened 2', 'connected']);
      // Connected, its class disposes of them
      element.remove();
      await flush();
      expect(log).toEqual(['opened 1', 'closed 1', 'opened 2', 'connected', 'disconnected']);
    });

    it('disposes of the values of an element removed after an initializer failed, which starts again if inserted again', async () => {
      const log = new Array<string>();
      class Connection {
        public [Symbol.dispose](): void {
          log.push('closed');
        }
      }
      let offline = true;
      const Element = defineLogged(log, [Connection, provideInitializer(async () => {
        inject(Connection);
        if (offline) {
          throw new Error('offline');
        }
      })]);
      const element = new Element();
      const reasons = await unhandled(async () => {
        document.body.append(element);
      });
      expect(reasons).toEqual([new Error('offline')]);
      element.remove();
      await flush();
      expect(log).toEqual(['closed']);
      offline = false;
      document.body.append(element);
      await flush();
      expect(log).toEqual(['closed', 'connected']);
    });

    it('waits for the injectors above an element without initializers of its own', async () => {
      const loaded = deferred();
      const log = new Array<string>();
      const page = connect([provideInitializer(() => loaded.promise)]);
      const Element = defineLogged(log, []);
      page.append(new Element());
      expect(log).toEqual([]);
      loaded.resolve();
      await flush();
      expect(log).toEqual(['connected']);
      page.append(new Element());
      expect(log).toEqual(['connected', 'connected']);
    });

    it('connects at once an element connected before and moved below an injector pending, as one with initializers of its own', () => {
      for (const own of [[], [provideInitializer(() => undefined)]]) {
        const log = new Array<string>();
        const pending = connect([provideInitializer(() => deferred().promise)]);
        const element = new (defineLogged(log, own))();
        document.body.append(element);
        expect(log).toEqual(['connected']);
        pending.append(element);
        expect(log).toEqual(['connected', 'disconnected', 'connected']);
      }
    });

    it('waits through a subclass declaring its own providers without asking for it', async () => {
      const loaded = deferred();
      const log = new Array<string>();
      const Parent = defineLogged(log, [provideInitializer(() => loaded.promise)]);
      const Child = class extends Parent {};
      defineClassProviders(Child, [provideInitializer(() => log.push('child init'))]);
      customElements.define(`x-element-${tags++}`, Child);
      document.body.append(new Child());
      expect(log).toEqual([]);
      loaded.resolve();
      await flush();
      expect(log).toEqual(['child init', 'connected']);
    });

    it('holds the callbacks of a subclass declaring its own providers, and rejects one declaring its callbacks without', async () => {
      const loaded = deferred();
      const log = new Array<string>();
      const Parent = defineLogged(log, [provideInitializer(() => loaded.promise)]);
      const Child = class extends Parent {
        public connectedCallback(): void {
          (Parent.prototype as unknown as { connectedCallback(): void }).connectedCallback.call(this);
          log.push('child connected');
        }

        public disconnectedCallback(): void {
          (Parent.prototype as unknown as { disconnectedCallback(): void }).disconnectedCallback.call(this);
          log.push('child disconnected');
        }
      };
      defineClassProviders(Child, []);
      customElements.define(`x-element-${tags++}`, Child);
      const element = new Child();
      document.body.append(element);
      element.remove();
      document.body.append(element);
      expect(log).toEqual([]);
      loaded.resolve();
      await flush();
      expect(log).toEqual(['connected', 'child connected']);
      element.remove();
      expect(log).toEqual(['connected', 'child connected', 'disconnected', 'child disconnected']);
      // Without callbacks of its own, a subclass needs no providers
      const Plain = class extends Parent {};
      customElements.define(`x-element-${tags++}`, Plain);
      document.body.append(new Plain());
      await flush();
      expect(log).toEqual(['connected', 'child connected', 'disconnected', 'child disconnected', 'connected']);
      const Connecting = class extends Parent {
        public connectedCallback(): void {
          log.push('too early');
        }
      };
      customElements.define(`x-element-${tags++}`, Connecting);
      // The browser calls the callback of the subclass: only the one holding the connection tells it
      expect(() => Parent.prototype.connectedCallback.call(inPage(new Connecting()))).toThrow(new TypeError('Connecting declares its own connectedCallback and extends a class waiting for its injectors: apply @Provide to it, @Provide([]) at least, so that its callbacks wait for them too'));
      const Disconnecting = class extends Plain {
        public disconnectedCallback(): void {
          log.push('never connected');
        }
      };
      customElements.define(`x-element-${tags++}`, Disconnecting);
      expect(() => document.body.append(new Disconnecting())).toThrow('Disconnecting declares its own disconnectedCallback');
    });

    it('never connects an element whose initializers, or the ones above it, failed, reporting the error', async () => {
      const log = new Array<string>();
      const reasons = await unhandled(async () => {
        const Failing = defineLogged(log, [provideInitializer(() => Promise.reject(new Error('rejected')))]);
        const failing = new Failing();
        document.body.append(failing);
        await flush();
        failing.append(new (defineLogged(log, []))());
        failing.remove();
        document.body.append(failing);
      });
      expect(log).toEqual([]);
      // Connected again, each one reports it again
      const failed = (tag: number) => `The initializers of <x-element-${tag}>, or of the injectors above it, failed: it waits for them to connect, so it is never connected`;
      expect(reasons.map(reason => (reason as Error).message).sort()).toEqual(['rejected', failed(tags - 1), failed(tags - 1), failed(tags - 2)].sort());
    });

    it('tells it with a short message in a build for production', async () => {
      devMode.value = false;
      try {
        const reasons = await unhandled(async () => {
          const failing = new (defineLogged([], [provideInitializer(() => Promise.reject(new Error('rejected')))]))();
          document.body.append(failing);
          await flush();
          failing.append(new (defineLogged([], []))());
        });
        expect(reasons.map(reason => (reason as Error).message).sort()).toEqual([`<x-element-${tags - 1}>: initializers failed`, 'rejected']);
      } finally {
        devMode.value = true;
      }
    });

    it('neither connects nor disconnects an element whose initializer throws at once', async () => {
      const log = new Array<string>();
      const reasons = await unhandled(async () => {
        const Throwing = defineLogged(log, [provideInitializer(() => {
          throw new Error('at once');
        })]);
        const throwing = new Throwing();
        expect(() => document.body.append(throwing)).toThrow('at once');
        throwing.remove();
        document.body.append(throwing);
        throwing.remove();
        await flush();
      });
      expect(log).toEqual([]);
      expect(reasons.map(reason => (reason as Error).message)).toEqual([`The initializers of <x-element-${tags - 1}>, or of the injectors above it, failed: it waits for them to connect, so it is never connected`]);
    });

    it('neither connects nor disconnects an element without initializers when the root starting with it throws at once', async () => {
      const log = new Array<string>();
      let calls = 0;
      await provideRoot([provideInitializer(() => {
        if (calls++) {
          throw new Error('root at once');
        }
      })]);
      // The root of the document starts again with its next element
      disposeProviders(document);
      const Waiting = defineLogged(log, []);
      const waiting = new Waiting();

      expect(() => document.body.append(waiting)).toThrow('root at once');
      waiting.remove();
      expect(log).toEqual([]);
    });

    it('connects the elements below an injector ended while pending once it is over again, without failing', async () => {
      const pending = new Array<PromiseWithResolvers<void>>();
      const initializer = (): Promise<void> => {
        pending.push(deferred());
        return pending.at(-1)!.promise;
      };
      const log = new Array<string>();
      const Own = defineLogged(log, [provideInitializer(() => log.push('init'))]);
      const Plain = defineLogged(log, []);
      const reasons = await unhandled(async () => {
        // Started again, it is waited for again (happy-dom connects the children first: the browser, the parent first)
        const page = connect([provideInitializer(initializer)]);
        page.append(new Own());
        page.remove();
        disposeProviders(page);
        document.body.append(page);
        pending[0].resolve();
        await flush();
        expect(log).toEqual([]);
        pending[1].resolve();
        await flush();
        expect(log).toEqual(['init', 'connected']);
        // Ended while connected, it is not waited for anymore
        const ended = connect([provideInitializer(initializer)]);
        ended.append(new Own(), new Plain());
        disposeProviders(ended);
        pending[2].resolve();
        await flush();
        expect(log).toEqual(['init', 'connected', 'init', 'connected', 'connected']);
        // Removed with it, they connect at their next connection
        const removed = connect([provideInitializer(initializer)]);
        removed.append(new Own(), new Plain());
        removed.remove();
        disposeProviders(removed);
        pending[3].resolve();
        await flush();
        expect(log).toEqual(['init', 'connected', 'init', 'connected', 'connected']);
        document.body.append(removed);
        pending[4].resolve();
        await flush();
      });
      expect(reasons).toEqual([]);
      expect(log).toEqual(['init', 'connected', 'init', 'connected', 'connected', 'init', 'connected', 'connected']);
    });

    it('gives the server the promise an element waiting for its injectors renders after', async () => {
      const loaded = deferred();
      const Plain = class {
        public readonly nodeType = 1;
        public readonly parentNode = { nodeType: 9, parentNode: null };
      };
      defineClassProviders(Plain as never, [provideInitializer(() => loaded.promise)]);
      const plain = new Plain();
      const Waiting = class {
        public readonly nodeType = 1;
        public readonly parentNode = plain;
      };
      defineClassProviders(Waiting as never, [waitForInitializers()]);
      expect(serverConnect(plain)).toBeUndefined();
      const waiting = serverConnect(new Waiting());
      expect(waiting).toBeInstanceOf(Promise);
      loaded.resolve();
      await expect(waiting).resolves.toBeUndefined();
      expect(serverConnect(new Waiting())).toBeUndefined();
    });
  });
});

describe('a provider of another shape', () => {
  /**
   * Declares a provider the types refuse, as plain JavaScript can write it.
   */
  const declare = (provider: unknown) => () => defineClassProviders(class extends HTMLElement {}, [provider as Provider]);

  it('throws for one without a token', () => {
    expect(declare({ value: '/api' })).toThrow(new TypeError('A provider has no token: { value }. A class or a token which is undefined comes from a module not evaluated yet, when two modules import each other: declare it in a module of its own'));
    expect(declare({ token: undefined, value: '/api' })).toThrow('A provider has no token: { token, value }.');
    expect(declare(undefined)).toThrow('A provider has no token: undefined.');
    expect(declare(null)).toThrow('A provider has no token: null.');
  });

  it('throws for one with no way to have its value, or more than one', () => {
    expect(declare({ token: API_URL })).toThrow(new TypeError('The provider of DIToken(API_URL) is { token }: give it one of value, class, factory and existing, the last three not undefined'));
    expect(declare({ token: API_URL, useValue: '/api' })).toThrow('The provider of DIToken(API_URL) is { token, useValue }: ');
    expect(declare({ token: API_URL, class: undefined })).toThrow('The provider of DIToken(API_URL) is { token, class }: ');
    expect(declare({ token: API_URL, value: '/api', factory: () => '/other' })).toThrow('The provider of DIToken(API_URL) is { token, value, factory }: ');
  });

  it('accepts an undefined value, and the other ways written as undefined', () => {
    expect(declare({ token: API_URL, value: undefined })).not.toThrow();
    expect(declare({ token: API_URL, value: undefined, class: undefined, factory: () => '/api', existing: undefined })).not.toThrow();
  });

  it('is told to the root and to an injector out of the DOM too', () => {
    expect(() => provideRoot([{ token: API_URL } as never])).toThrow(TypeError);
    expect(() => createInjector([{ token: API_URL } as never], document)).toThrow(TypeError);
  });
});

describe('two copies of the package on a page', () => {
  const COPIES = Symbol.for('xaendar.diCopies');
  const holder = globalThis as Record<symbol, unknown>;
  const twoCopies = /Two copies of @xaendar\/di run on this page, and neither sees the providers of the other: .+ \(npm ls @xaendar\/di shows them\)$/;

  /**
   * Evaluates the package again, as a second copy installed beside the first one is.
   */
  async function anotherCopy(): Promise<typeof import('./injector.utils')> {
    vi.resetModules();
    return import('./injector.utils');
  }

  beforeEach(() => {
    delete holder[COPIES];
  });

  afterEach(() => {
    delete holder[COPIES];
    delete holder[DEV_SERVER];
    resetRoot();
    document.body.replaceChildren();
  });

  it('is told by the errors of the one that does not find what the other gives', async () => {
    const other = await anotherCopy();
    class Service {}
    provideRoot([Service]);
    expect(() => other.inject(document.body, Service)).toThrow(twoCopies);
    expect(() => other.inject(Service)).toThrow(twoCopies);
    expect(() => inject(document.body, Counter)).toThrow(/^No provider of Counter for <body>$/);
  });

  it('is told to the one given the initializer or the class of the root of the other', async () => {
    const other = await anotherCopy();
    const third = await anotherCopy();
    class Service {}
    other.defineRootClass(Service);
    expect(() => inject(document.body, Service)).toThrow(twoCopies);

    delete holder[COPIES];
    const initializer = other.provideRootInitializer(() => undefined);
    expect(() => third.provideRoot([initializer as never])).toThrow(twoCopies);
  });

  it('is not told on the dev server, which evaluates the package again', async () => {
    holder[DEV_SERVER] = true;
    const other = await anotherCopy();
    class Service {}
    provideRoot([Service]);
    expect(() => other.inject(document.body, Service)).toThrow(/^No provider of Service for <body>$/);
  });
});

describe('a build for production', () => {
  afterEach(() => {
    devMode.value = true;
    resetRoot();
    document.body.replaceChildren();
  });

  it('throws the errors with a short message, naming the token and the node', async () => {
    devMode.value = false;
    const TOKEN = new DIToken<number>('TOKEN');
    expect(() => inject(TOKEN)).toThrow(new Error('inject(DIToken(TOKEN)): no provider creating'));
    expect(() => injectInto(document.createElement('div'), TOKEN, 0)).toThrow(new Error('<div> injects DIToken(TOKEN): not connected'));
    expect(() => inject(child(document.body), TOKEN)).toThrow(new Error('No provider of DIToken(TOKEN) for <div>'));

    const Element = class extends HTMLElement {};
    defineClassProviders(Element, []);
    expect(() => defineClassProviders(Element, [])).toThrow(new TypeError(`${Element.name}: providers already given`));

    const ROOT = new DIToken<number>('ROOT', { factory: () => 1 });
    inject(document, ROOT);
    expect(() => provideRoot([{ token: ROOT, value: 2 }])).toThrow(new TypeError('DIToken(ROOT): root value already created'));
    resetRoot();
    await provideRoot([]);
    expect(() => provideRoot([])).toThrow(new Error('provideRoot(): called twice'));
  });

  it('does not look for the element not defined yet above a node no provider gives a token to', () => {
    devMode.value = false;
    const TOKEN = new DIToken<number>('TOKEN');
    const pending = document.createElement('x-never-defined');
    document.body.append(pending);
    expect(() => inject(child(pending), TOKEN)).toThrow(new Error('No provider of DIToken(TOKEN) for <div>'));
  });

  it('reads no providers of a fixture, whose map it does not create', async () => {
    const holder = globalThis as Record<symbol, unknown>;
    const KEY = Symbol.for('xaendar.fixtureProviders');
    const fixtures = holder[KEY];
    delete holder[KEY];
    devMode.value = false;
    vi.resetModules();
    const production = await import('./injector.utils');
    expect(holder[KEY]).toBeUndefined();

    const element = child(document.body);
    holder[KEY] = new Map([[element, { providers: [{ token: API_URL, value: '/fake' }], injectors: new Map() }]]);
    expect(production.injectInto(element, API_URL, OPTIONAL)).toBeUndefined();
    holder[KEY] = fixtures;
  });

  it('does not name the values that led to a token nobody gives', () => {
    devMode.value = false;
    const element = connect([{ token: API_URL, existing: new DIToken<string>('MISSING') }]);
    expect(() => inject(element, API_URL)).toThrow(new Error(`No provider of DIToken(MISSING) for <${element.localName}>`));
  });

  it('leaves out the checks of the declarations', () => {
    devMode.value = false;
    const MANY = new DIToken<number>('MANY');
    expect(() => connect([{ token: MANY } as never])).not.toThrow();
    expect(() => defineRootClass(class {})).not.toThrow();
    expect(() => connect([{ token: MANY, value: 1, multi: true }, { token: MANY, value: 2 }])).not.toThrow();

    const Defined = class extends HTMLElement {};
    customElements.define(`x-element-${tags++}`, Defined);
    expect(() => defineClassProviders(Defined, [provideInitializer(() => undefined)])).not.toThrow();
  });

  it('does not check the callbacks of a subclass of a class waiting for its injectors', () => {
    devMode.value = false;
    const Waiting = class extends HTMLElement {};
    defineClassProviders(Waiting, [waitForInitializers()]);
    const Sub = class extends Waiting {
      public connectedCallback(): void {}
    };
    customElements.define(`x-element-${tags++}`, Sub);
    expect(() => document.body.append(new Sub())).not.toThrow();
  });
});

describe('the bundle of the browser', () => {
  const hooks = globalThis as Record<symbol, unknown>;
  const installed = { connected: hooks[CONNECTED], disposed: hooks[DISPOSED] };

  afterEach(() => {
    server.value = true;
    hooks[CONNECTED] = installed.connected;
    hooks[DISPOSED] = installed.disposed;
    resetRoot();
    document.body.replaceChildren();
  });

  it('gives the rendering on the server nothing to call, the browser connecting the elements itself', () => {
    server.value = false;
    delete hooks[CONNECTED];
    delete hooks[DISPOSED];
    const ROOT = new DIToken<number>('ROOT', { factory: () => 1 });
    const initializer = vi.fn();
    const element = connect([Counter, provideInitializer(initializer)]);
    expect(initializer).toHaveBeenCalledExactlyOnceWith(element);
    expect(inject(element, Counter)).toBeInstanceOf(Counter);
    expect(inject(element, ROOT)).toBe(1);
    expect([hooks[CONNECTED], hooks[DISPOSED]]).toEqual([undefined, undefined]);
  });
});

describe('the module evaluated again', () => {
  const hooks = globalThis as Record<symbol, unknown>;
  const installed = { connected: hooks[CONNECTED], disposed: hooks[DISPOSED] };
  const previous = { connected: vi.fn(), disposed: vi.fn() };

  beforeEach(() => {
    hooks[CONNECTED] = previous.connected;
    hooks[DISPOSED] = previous.disposed;
  });

  afterEach(() => {
    delete hooks[DEV_SERVER];
    hooks[CONNECTED] = installed.connected;
    hooks[DISPOSED] = installed.disposed;
    resetRoot();
    document.body.replaceChildren();
  });

  /**
   * Creates what installs both functions: an initializer, and a value to dispose of.
   */
  const install = () => connect([Counter, provideInitializer(() => undefined)]);

  it('keeps the functions the DOM of the server already calls', () => {
    install();

    expect(hooks[CONNECTED]).toBe(previous.connected);
    expect(hooks[DISPOSED]).toBe(previous.disposed);
  });

  it('gives its own on the dev server, whose restart leaves the ones of the evaluation before', () => {
    hooks[DEV_SERVER] = 'http://localhost:5173';

    install();

    expect(hooks[CONNECTED]).not.toBe(previous.connected);
    expect(hooks[DISPOSED]).toBe(disposeProviders);
  });
});
