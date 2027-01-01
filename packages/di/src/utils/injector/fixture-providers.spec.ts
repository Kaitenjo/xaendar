// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Inject } from '../../decorators/inject/inject.decorator';
import { DIToken } from '../../models/di-token/di-token.model';
import type { FixtureProviders } from '../../types/fixture-providers.type';
import type { InitializerProvider } from '../../types/initializer-provider.type';
import type { InjectorProvidersOf } from '../../types/injector-providers-of.type';
import type { Provider } from '../../types/provider.type';
import { createInjector, defineClassProviders, defineRootClass, inject, OWNER, provideInitializer, provideOn, provideRoot, resetRoot } from './injector.utils';

/**
 * The map core writes the providers of a fixture in.
 */
const fixtures = (globalThis as unknown as Record<symbol, Map<Node, FixtureProviders>>)[Symbol.for('xaendar.fixtureProviders')];

let tags = 0;

/**
 * Creates an element of a class declaring providers, in the parent given, the ones of a fixture given to it before it
 * connects, as `createFixture` of `@xaendar/core/testing` does.
 */
function mount<const Values extends readonly unknown[] = []>(declared: readonly (Provider | InitializerProvider)[], given?: InjectorProvidersOf<Values>, parent: Node = document.body): HTMLElement {
  const Element = class extends HTMLElement {};
  defineClassProviders(Element, declared);
  customElements.define(`x-fixture-${tags++}`, Element);
  const element = new Element();
  if (given) {
    fixtures.set(element, { providers: given, injectors: new Map() });
  }

  parent.appendChild(element);
  return element;
}

/**
 * Takes the providers of a fixture away and disposes of their values, as the destruction of the fixture does.
 */
function destroy(element: HTMLElement): void {
  const { injectors } = fixtures.get(element)!;
  fixtures.delete(element);
  injectors.forEach(injector => injector[Symbol.dispose]());
}

const API_URL = new DIToken<string>('API_URL');
const PLUGINS = new DIToken<readonly string[], true>('PLUGINS', { multi: true });

class Cart {
  public readonly kind: string = 'real';
  public readonly url = inject(API_URL, { optional: true });
}

class FakeCart extends Cart {
  public static disposed = 0;
  public override readonly kind = 'fake';

  public [Symbol.dispose](): void {
    FakeCart.disposed++;
  }
}

class Orders {
  public readonly cart = inject(Cart);
}

afterEach(() => {
  fixtures.clear();
  FakeCart.disposed = 0;
  resetRoot();
  document.body.replaceChildren();
});

describe('the providers of a fixture', () => {
  it('replace the ones of its component and of everything below it, with one value', () => {
    const component = mount([Cart], [{ token: Cart, class: FakeCart }]);
    const nested = mount([Cart], undefined, component.attachShadow({ mode: 'open' }));
    const slotted = mount([], undefined, component);
    const fake = inject(component, Cart);
    expect(fake).toBeInstanceOf(FakeCart);
    expect([inject(nested, Cart), inject(slotted, Cart), inject(nested.appendChild(document.createElement('p')), Cart)]).toEqual([fake, fake, fake]);
    expect(inject(nested, Cart)).toBe(fake);
  });

  it('are seen by nobody else, and by another fixture with a value of its own', () => {
    const providers = [{ token: Cart, class: FakeCart }] as const;
    const outside = mount([Cart]);
    const first = mount([Cart], providers, outside);
    const second = mount([Cart], providers, outside);
    expect(inject(outside, Cart).kind).toBe('real');
    expect(inject(first, Cart)).not.toBe(inject(second, Cart));

    destroy(first);
    expect(FakeCart.disposed).toBe(1);
    expect(inject(first, Cart).kind).toBe('real');
    expect(inject(second, Cart).kind).toBe('fake');
  });

  it('give a token nobody declares, and the ones of the root without leaving anything there', async () => {
    await provideRoot([Cart]);
    const component = mount([], [{ token: Cart, class: FakeCart }, { token: API_URL, value: '/fake' }]);
    expect(inject(component, API_URL)).toBe('/fake');
    expect(inject(component, Cart).kind).toBe('fake');
    expect(inject(document, Cart).kind).toBe('real');
    expect(inject(document, API_URL, { optional: true })).toBeUndefined();
  });

  it('create their values as the providers of the component do, injecting from it and from the list', () => {
    const factory = vi.fn((_owner: Node) => inject(API_URL));
    const LABEL = new DIToken<string>('LABEL');
    const outer = mount([{ token: LABEL, value: 'outer' }]);
    const component = mount([{ token: API_URL, value: '/component' }, { token: LABEL, value: 'inner' }], [FakeCart, { token: PLUGINS, multi: true, factory }], outer);
    const inner = mount([{ token: API_URL, value: '/inner' }], undefined, component);
    expect(inject(inner, FakeCart).url).toBe('/component');
    expect(inject(inner, PLUGINS)).toEqual(['/component']);
    expect(factory).toHaveBeenCalledExactlyOnceWith(component);

    const above = mount([{ token: LABEL, value: 'inner' }], [{ token: API_URL, factory: () => inject(LABEL, { skipSelf: true }) }, { token: Cart, class: FakeCart }], outer);
    expect(inject(above, Cart).url).toBe('outer');
  });

  it('are found by a service of the root listed with them, and not by the one of the root', async () => {
    await provideRoot([Orders, Cart]);
    const alone = mount([], [{ token: Cart, class: FakeCart }]);
    expect(inject(alone, Orders).cart.kind).toBe('real');
    const listed = mount([], [Orders, { token: Cart, class: FakeCart }]);
    expect(inject(listed, Orders).cart).toBe(inject(listed, Cart));
    expect(inject(listed, Cart).kind).toBe('fake');
  });

  it('are found by the values the nodes below create, by their initializers and through an alias', () => {
    const ALIAS = new DIToken<Cart>('ALIAS');
    const initialized = vi.fn();
    const component = mount([Cart, Orders, { token: ALIAS, existing: Cart }, provideInitializer(() => initialized(inject(Cart).kind))], [{ token: Cart, class: FakeCart }]);
    expect(initialized).toHaveBeenCalledExactlyOnceWith('fake');
    expect(inject(component, Orders).cart.kind).toBe('fake');
    expect(inject(component, ALIAS)).toBe(inject(component, Cart));
  });

  it('give the value of another token with existing, from the list or from the component', () => {
    const component = mount([Cart, FakeCart], [{ token: Cart, existing: FakeCart }]);
    expect(inject(component, Cart)).toBe(inject(component, FakeCart));
  });

  it('replace the ones of an injector out of the DOM given to a node below', () => {
    const component = mount([], [{ token: Cart, class: FakeCart }]);
    const node = component.appendChild(document.createElement('div'));
    provideOn(node, createInjector([Cart, Orders], component));
    expect(inject(node, Cart).kind).toBe('fake');
    expect(inject(node, Orders).cart.kind).toBe('fake');

    // Its parent is out of the fixture, and what it creates is looked up from its parent
    const elsewhere = createInjector([Cart, Orders], document);
    provideOn(node, elsewhere);
    expect(inject(node, Cart).kind).toBe('fake');
    expect(inject(node, Orders).cart.kind).toBe('real');
  });

  it('are found from a node shown elsewhere as from the component showing it', () => {
    const component = mount([], [{ token: Cart, class: FakeCart }]);
    const holder = globalThis as Record<symbol, unknown>;
    const given = holder[OWNER];
    holder[OWNER] = true;
    const dialog = document.createElement('div');
    Object.defineProperty(dialog, OWNER, { value: component });
    document.body.append(dialog);
    expect(inject(dialog, Cart).kind).toBe('fake');
    holder[OWNER] = given;
  });

  it('start above the component with skipSelf, and replace the nodes below it', () => {
    const outer = mount([Cart]);
    const component = mount([Cart], [{ token: Cart, class: FakeCart }], outer);
    const nested = mount([Cart], undefined, component);
    expect(inject(component, Cart, { skipSelf: true })).toBe(inject(outer, Cart));
    expect(inject(nested, Cart, { skipSelf: true })).toBe(inject(component, Cart));
  });

  it('are found with self where the node gives the token', () => {
    const component = mount([], [{ token: Cart, class: FakeCart }]);
    const declaring = mount([Cart], undefined, component);
    const silent = mount([], undefined, component);
    const linked = mount([], undefined, component);
    provideOn(linked, createInjector([Orders], createInjector([Cart], document)));
    expect(inject(component, Cart, { self: true }).kind).toBe('fake');
    expect(inject(declaring, Cart, { self: true }).kind).toBe('fake');
    expect(inject(linked, Cart, { self: true }).kind).toBe('fake');
    expect(inject(silent, Cart, { self: true, optional: true })).toBeUndefined();
    provideOn(linked, createInjector([Orders], document));
    expect(inject(linked, Cart, { self: true, optional: true })).toBeUndefined();
  });

  it('take the place of every level of a multiple token, and of a merge', async () => {
    await provideRoot([{ token: PLUGINS, value: 'root', multi: true }]);
    const LIST = new DIToken<readonly string[]>('LIST');
    const component = mount(
      [{ token: PLUGINS, value: 'a', multi: true }, { token: PLUGINS, value: 'b', multi: true }, { token: LIST, value: ['a'] }],
      [{ token: PLUGINS, value: 'fake', multi: true }, { token: LIST, value: ['x', 'y'] }]
    );
    const nested = mount([{ token: PLUGINS, value: 'c', multi: true }], undefined, component);
    expect(inject(nested, PLUGINS)).toEqual(['fake']);
    expect(inject(nested, PLUGINS, { merge: true })).toEqual(['fake']);
    expect(inject(nested, LIST, { merge: true })).toEqual(['x', 'y']);
    expect(inject(nested, LIST, { merge: true })).not.toBe(inject(nested, LIST));
    expect(inject(nested, LIST, { merge: true, self: true })).toEqual([]);
    expect(inject(component, PLUGINS, { merge: true, skipSelf: true })).toEqual(['root']);

    const undefinedList = mount([], [{ token: LIST, factory: () => undefined as never }]);
    expect(inject(undefinedList, LIST, { merge: true })).toEqual([undefined]);
  });

  it('give the closest fixture when one is inside another, token by token', () => {
    const outer = mount([], [{ token: API_URL, value: 'outer' }, { token: Cart, class: FakeCart }]);
    const inner = mount([], [{ token: API_URL, value: 'inner' }], outer);
    expect(inject(inner, API_URL)).toBe('inner');
    expect(inject(inner, Cart)).toBe(inject(outer, Cart));
    expect(inject(outer, API_URL)).toBe('outer');
  });

  it('are read by the accessors of @Inject', () => {
    const component = mount([Cart], [{ token: Cart, class: FakeCart }]);
    let stored: unknown;
    const decorate = Inject(Cart) as unknown as (target: object, context: object) => { get(this: object): Cart, init(this: object, value: undefined): unknown };
    const { get, init } = decorate({ get: () => stored, set: (value: unknown) => stored = value }, { name: 'cart', metadata: {} });
    stored = init.call(component, undefined);
    expect(get.call(component)).toBe(inject(component, Cart));
  });

  it('tell a circular dependency, a token nobody gives and an initializer, which the types refuse', () => {
    const component = mount([], [{ token: Cart, factory: () => inject(Cart) }, { token: API_URL, existing: new DIToken<string>('MISSING') }]);
    expect(() => inject(component, Cart)).toThrow('Circular dependency: Cart → Cart');
    expect(() => inject(component, API_URL)).toThrow(`No provider of DIToken(MISSING) for <${component.localName}> (DIToken(API_URL) → DIToken(MISSING))`);
    // @ts-expect-error: an initializer
    const refused = mount([], [provideInitializer(() => undefined)]);
    expect(() => inject(refused, Cart)).toThrow(TypeError);
  });

  it('keep the values of each copy of the package apart', async () => {
    const component = mount([], [{ token: Cart, factory: () => new (class extends Cart {})() }]);
    const first = inject(component, Cart);
    vi.resetModules();
    const other = await import('./injector.utils');
    const LATE = new DIToken<object>('LATE');
    fixtures.set(component, { providers: [{ token: LATE, factory: () => ({}) }], injectors: new Map() });
    expect(other.inject(component, LATE)).not.toBe(inject(component, LATE));
    expect(fixtures.get(component)!.injectors.size).toBe(2);
    expect(first).toBeInstanceOf(Cart);
  });

  it('create again a value of the root made from a token they give, one for the fixture, disposed of with it', () => {
    const SOURCE = Symbol.for('xaendar.fixtureSource');
    const CLIENT = Object.assign(new DIToken<{ readonly node: Node, readonly url: string }>('CLIENT', { factory: node => ({ node, url: inject(node, API_URL, { optional: true }) ?? 'none' }) }), { [SOURCE]: API_URL });
    const disposed = vi.fn();
    class Client {
      public static readonly [SOURCE] = API_URL;
      public readonly client = inject(CLIENT);

      public [Symbol.dispose](): void {
        disposed();
      }
    }

    defineRootClass(Client);
    const element = mount([], [{ token: API_URL, value: 'fake' }]);
    const child = mount([], undefined, element);
    const other = mount([], [{ token: PLUGINS, value: 'a' }]);
    expect(inject(child, CLIENT)).toEqual({ node: element, url: 'fake' });
    expect(inject(child, Client).client).toBe(inject(element, CLIENT));
    expect(inject(element, Client)).toBe(inject(child, Client));
    expect(inject(element, Client, { self: true })).toBe(inject(child, Client));
    for (const outside of [other, document]) {
      expect(inject(outside, Client).client).toEqual({ node: document, url: 'none' });
    }

    const real = inject(document, Client);
    destroy(element);
    expect(disposed).toHaveBeenCalledOnce();
    expect(inject(child, Client)).toBe(real);
  });
});
