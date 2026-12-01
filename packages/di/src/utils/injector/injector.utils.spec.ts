// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import type { Provider } from '../../types/provider.type';
import { defineClassProviders, defineRootClass, disposeProviders, inject, injectInto, OPTIONAL, provide, provideRoot, resetRoot, SELF, SKIP_SELF, toFlags } from './injector.utils';

let tags = 0;

/**
 * Defines a custom element whose elements declare providers, and connects one to the document.
 */
function connect(providers?: readonly Provider[], parent: ParentNode = document.body): HTMLElement {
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

  it('finds no ancestor not defined without a registry', () => {
    vi.stubGlobal('customElements', undefined);
    try {
      const node = { parentNode: { localName: 'x-alone', parentNode: null } } as unknown as Node;
      expect(() => inject(node, API_URL)).toThrow('No provider of DIToken(API_URL) for the node: <x-alone>');
    } finally {
      vi.unstubAllGlobals();
    }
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

describe('providers', () => {
  it('creates a value with a factory receiving the node providing it', () => {
    const factory = vi.fn((owner: Node) => (owner as Element).localName);
    const page = connect([{ token: API_URL, factory }]);
    expect(inject(child(page), API_URL)).toBe(page.localName);
    expect(inject(page, API_URL)).toBe(page.localName);
    expect(factory).toHaveBeenCalledOnce();
  });

  it('creates an instance of a class for another token', () => {
    abstract class Logger {}
    class ConsoleLogger extends Logger {}
    const page = connect([{ token: Logger, class: ConsoleLogger }]);
    expect(inject(page, Logger)).toBeInstanceOf(ConsoleLogger);
  });

  it('gives the value of an existing token, looked up from the node declaring it', () => {
    abstract class Store {}
    class CartStore extends Store {}
    const page = connect([CartStore]);
    const section = connect([{ token: Store, existing: CartStore }], page);
    expect(inject(child(section), Store)).toBe(inject(page, CartStore));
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
    abstract class First {}
    abstract class Second {}
    const page = connect([{ token: First, existing: Second }, { token: Second, existing: First }]);
    expect(() => inject(page, First)).toThrow('Circular dependency: First → Second → First');
  });

  it('rejects a provider that is neither a class nor an object with a token and one way to have the value', () => {
    const message = 'The provider at index 1 is neither a class nor an object with a token and one of value, class, factory and existing';
    expect(() => provideRoot([Counter, { value: 1 }] as unknown as readonly Provider[])).toThrow(message);
    expect(() => provideRoot([Counter, { token: API_URL, value: '', factory: () => '' }] as unknown as readonly Provider[])).toThrow(message);
    expect(() => provideRoot([Counter, null] as unknown as readonly Provider[])).toThrow(message);
    expect(() => provideRoot([Counter, { token: API_URL }] as unknown as readonly Provider[])).toThrow(message);
    expect(() => defineClassProviders(class {}, [Counter, {}] as unknown as readonly Provider[])).toThrow(message);
    expect(() => provide(document.body, [Counter, {}] as unknown as readonly Provider[])).toThrow(message);
  });
});

describe('provide', () => {
  it('gives a node providers after the ones of its class, keeping the values created', () => {
    const page = connect([Counter, { token: API_URL, value: 'class' }]);
    const counter = inject(page, Counter);
    provide(page, [{ token: API_URL, value: 'own' }]);
    expect(inject(page, API_URL)).toBe('own');
    expect(inject(page, Counter)).toBe(counter);
    const NAME = new DIToken<string>('NAME');
    provide(page, [{ token: NAME, value: 'page' }]);
    expect(inject(page, NAME)).toBe('page');
    expect(inject(page, Counter)).toBe(counter);
  });

  it('gives providers to a node whose class declares none', () => {
    const section = child(document.body);
    provide(section, [{ token: API_URL, value: '/section' }]);
    expect(inject(child(section), API_URL)).toBe('/section');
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

  it('lets a provider of the root win over the factory of a token', () => {
    const THEME = new DIToken('THEME', { factory: () => 'light' });
    provideRoot([{ token: THEME, value: 'dark' }]);
    expect(inject(document, THEME)).toBe('dark');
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
    abstract class Logger {}
    class ConsoleLogger extends Logger {}
    provideRoot([ConsoleLogger, { token: Logger, existing: ConsoleLogger }]);
    expect(inject(document, Logger)).toBe(inject(document, ConsoleLogger));
  });

  it('names the tokens of a circular dependency of the root, and creates again a value whose creation threw', () => {
    const FIRST: DIToken<unknown> = new DIToken('FIRST', { factory: () => inject(SECOND) });
    const SECOND: DIToken<unknown> = new DIToken('SECOND', { factory: () => inject(FIRST) });
    expect(() => inject(document, FIRST)).toThrow('Circular dependency: DIToken(FIRST) → DIToken(SECOND) → DIToken(FIRST)');
    expect(() => inject(document, FIRST)).toThrow('Circular dependency');
  });

  it('forgets its providers and values once reset', () => {
    provideRoot([Counter]);
    const value = inject(document, Counter);
    provideRoot([{ token: API_URL, value: '/api' }]);
    expect(inject(document, Counter)).toBe(value);
    resetRoot();
    provideRoot([Counter]);
    expect(inject(document, Counter)).not.toBe(value);
    resetRoot();
    expect(inject(document, Counter, { optional: true })).toBeUndefined();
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

describe('toFlags', () => {
  it('converts the options of an injection', () => {
    expect(toFlags(undefined)).toBe(0);
    expect(toFlags({})).toBe(0);
    expect(toFlags({ optional: true, self: true, skipSelf: true })).toBe(OPTIONAL | SELF | SKIP_SELF);
  });
});

describe('injectInto', () => {
  it('looks up from a node with the flags given', () => {
    const page = connect([{ token: API_URL, value: '/api' }]);
    expect(injectInto(child(page), API_URL, 0)).toBe('/api');
    expect(injectInto(page, API_URL, SKIP_SELF | OPTIONAL)).toBeUndefined();
  });
});
