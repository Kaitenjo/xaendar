// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import type { Provider } from '../../types/provider.type';
import type { InitializerProvider } from '../../types/initializer-provider.type';
import type { InjectionNode } from '../../types/injection-node.type';
import { defineClassProviders, defineRootClass, disposeProviders, inject, injectInto, MERGE, OPTIONAL, provide, provideInitializer, provideRoot, resetRoot, SELF, SKIP_SELF, STATE, toFlags } from './injector.utils';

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

  it('rejects a provider that is neither a class nor an object with a token and one way to have the value', () => {
    const message = 'The provider at index 1 is neither a class, an object with a token and one of value, class, factory and existing, nor an initializer';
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
    class Logger {}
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

  it('keeps its value when the node gets more providers', () => {
    const page = connect([Counter]);
    const counter = inject(page, Counter);
    provide(page, [{ token: API_URL, value: '/api' }]);
    expect(inject(page, Counter)).toBe(counter);
    expect(inject(page, API_URL)).toBe('/api');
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

  it('keeps the elements created when a node gets new providers', () => {
    const page = connect([{ token: VALIDATORS, factory: () => 'first' }, Counter]);
    const counter = inject(page, Counter);
    expect(inject(page, VALIDATORS)).toEqual(['first']);
    provide(page, [{ token: VALIDATORS, value: 'second' }]);
    expect(inject(page, VALIDATORS)).toEqual(['first', 'second']);
    expect(inject(page, Counter)).toBe(counter);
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
    expect(() => provide(child(document.body), [{ token: TAGS, value: ['a'] }, { token: TAGS, value: 'b', multi: true }])).toThrow(message);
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

  it('runs the initializers of a node once, in their order, before the lookup goes on', () => {
    const owners = new Array<Node>();
    const page = connect([
      Store,
      provideInitializer(owner => {
        owners.push(owner);
        inject(Store).log.push('first');
      }),
      { token: API_URL, value: '/api' },
      provideInitializer(() => inject(Store).log.push(inject(API_URL)))
    ]);
    const store = inject(child(page), Store);
    expect(store.log).toEqual(['first', '/api']);
    expect(owners).toEqual([page]);
    inject(page, API_URL);
    inject(child(page), Store);
    expect(store.log).toEqual(['first', '/api']);
  });

  it('runs them the first time a lookup looks at the providers of the node, for whatever token', () => {
    const initializer = vi.fn();
    const page = connect([provideInitializer(initializer)]);
    provideRoot([{ token: API_URL, value: '/api' }]);
    expect(initializer).not.toHaveBeenCalled();
    expect(inject(child(page), API_URL)).toBe('/api');
    expect(inject(page, Counter, { optional: true })).toBeUndefined();
    expect(initializer).toHaveBeenCalledOnce();
  });

  it('keeps the initializers out of the providers: they give no value and take no slot', () => {
    const page = connect([Counter, provideInitializer(() => inject(Counter))]);
    const counter = inject(page, Counter);
    expect((page as InjectionNode)[STATE]).toBe(counter);
    const empty = connect([provideInitializer(vi.fn())]);
    inject(empty, API_URL, { optional: true });
    expect((empty as InjectionNode)[STATE]).toBeUndefined();
  });

  it('runs the ones of the parent classes first', () => {
    const order = new Array<string>();
    const Parent = class extends HTMLElement {};
    defineClassProviders(Parent, [provideInitializer(() => order.push('parent'))]);
    const Child = class extends Parent {};
    defineClassProviders(Child, [provideInitializer(() => order.push('child'))]);
    customElements.define(`x-element-${tags++}`, Child);
    const element = new Child();
    document.body.append(element);
    inject(element, API_URL, { optional: true });
    expect(order).toEqual(['parent', 'child']);
  });

  it('runs the ones given to a node afterwards at the next lookup, and never runs one again, not even once disposed of', () => {
    const order = new Array<string>();
    const page = connect([Counter, provideInitializer(() => order.push('class'))]);
    const counter = inject(page, Counter);
    provide(page, [provideInitializer(() => order.push('node'))]);
    expect(inject(page, Counter)).toBe(counter);
    expect(order).toEqual(['class', 'node']);
    disposeProviders(page);
    expect(inject(page, Counter)).not.toBe(counter);
    expect(order).toEqual(['class', 'node']);
  });

  it('gives what an initializer throws to the lookup, never runs it again, and runs the ones after it at the next lookup', () => {
    const failing = vi.fn(() => {
      throw new Error('failed');
    });
    const last = vi.fn();
    const page = connect([provideInitializer(vi.fn()), provideInitializer(failing), provideInitializer(last)]);
    expect(() => inject(page, API_URL, { optional: true })).toThrow('failed');
    expect(last).not.toHaveBeenCalled();
    inject(page, API_URL, { optional: true });
    inject(page, API_URL, { optional: true });
    expect(failing).toHaveBeenCalledOnce();
    expect(last).toHaveBeenCalledOnce();
  });

  it('runs the initializers of the root once per document, with the document, the first time a lookup reaches it', () => {
    const owners = new Array<Node>();
    provideRoot([
      Store,
      provideInitializer(owner => {
        owners.push(owner);
        inject(Store).log.push('first');
      }),
      provideInitializer(() => inject(Store).log.push('second'))
    ]);
    const store = inject(child(document.body), Store);
    expect(store.log).toEqual(['first', 'second']);
    expect(owners).toEqual([document]);
    inject(document, Store);
    const other = document.implementation.createHTMLDocument();
    expect(inject(other, Store)).not.toBe(store);
    expect(owners).toEqual([document, other]);
    expect(store.log).toEqual(['first', 'second']);
  });

  it('runs the ones given to the root afterwards at the next lookup, never again once the document is disposed of, again once reset', () => {
    const order = new Array<string>();
    provideRoot([provideInitializer(() => order.push('first'))]);
    inject(document, API_URL, { optional: true });
    provideRoot([{ token: API_URL, value: '/api' }, provideInitializer(() => order.push('second'))]);
    expect(inject(document, API_URL)).toBe('/api');
    disposeProviders(document);
    inject(document, API_URL);
    expect(order).toEqual(['first', 'second']);
    resetRoot();
    provideRoot([provideInitializer(() => order.push('reset'))]);
    inject(document, API_URL, { optional: true });
    expect(order).toEqual(['first', 'second', 'reset']);
  });

  it('gives what an initializer of the root throws to the lookup, and never runs it again', () => {
    const failing = vi.fn(() => {
      throw new Error('failed');
    });
    const last = vi.fn();
    provideRoot([provideInitializer(failing), provideInitializer(last)]);
    expect(() => inject(document, API_URL, { optional: true })).toThrow('failed');
    inject(document, API_URL, { optional: true });
    expect(failing).toHaveBeenCalledOnce();
    expect(last).toHaveBeenCalledOnce();
  });

  it('rejects an entry that is neither a provider nor an initializer', () => {
    const message = 'The provider at index 0 is neither a class, an object with a token and one of value, class, factory and existing, nor an initializer';
    expect(() => provideRoot([{ initializer: 'start' }] as never)).toThrow(message);
    expect(() => provideRoot([null] as never)).toThrow(message);
  });
});
