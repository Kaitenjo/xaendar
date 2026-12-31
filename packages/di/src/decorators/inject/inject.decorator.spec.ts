// @vitest-environment happy-dom
import type { AccessorDecorator } from '@xaendar/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import { disposeProviders, provideRoot, resetRoot } from '../../utils/injector/injector.utils';
import { Provide } from '../provide/provide.decorator';
import { Inject } from './inject.decorator';

type Accessor<Value> = {
  /**
   * Initializes the accessor of an element, as its construction does.
   */
  attach(element: Node, initialValue?: Value): void;
  /**
   * Reads the accessor of an element.
   */
  read(element: Node): Value;
  /**
   * Assigns the accessor of an element.
   */
  write(element: Node, value: Value): void;
};

const API_URL = new DIToken<string>('API_URL');
let tags = 0;

/**
 * Applies a decorator to an accessor backed by a storage per element, as the private field of a real accessor: the
 * transform of the specs does not support the syntax of the decorators.
 */
function decorate<Value>(decorator: AccessorDecorator<Node, Value>): Accessor<Value> {
  const storage = new WeakMap<object, unknown>();
  const target = {
    get(this: object) {
      return storage.get(this);
    },
    set(this: object, value: unknown) {
      storage.set(this, value);
    }
  };
  const decorated = decorator(target as never, { name: 'value', metadata: {} } as never) as { get(this: Node): Value, init(this: Node, value: Value | undefined): Value };
  return {
    attach: (element, initialValue) => storage.set(element, decorated.init.call(element, initialValue)),
    read: element => decorated.get.call(element),
    write: (element, value) => target.set.call(element, value)
  };
}

/**
 * Connects an element of a custom element declaring providers, with a child.
 */
function connect(providers: Parameters<typeof Provide>[0]): { page: HTMLElement, badge: HTMLElement } {
  const Page = class extends HTMLElement {};
  Provide(providers)(Page);
  customElements.define(`x-page-${tags++}`, Page);
  const page = new Page();
  const badge = document.createElement('div');
  page.append(badge);
  document.body.append(page);
  return { page, badge };
}

afterEach(() => {
  resetRoot();
  document.body.replaceChildren();
});

describe('Inject', () => {
  it('looks the value up the first time the accessor is read, then keeps it', () => {
    const factory = vi.fn(() => '/api');
    const { badge } = connect([{ token: API_URL, factory }]);
    const url = decorate(Inject(API_URL));
    url.attach(badge);
    expect(factory).not.toHaveBeenCalled();
    expect(url.read(badge)).toBe('/api');
    expect(url.read(badge)).toBe('/api');
    expect(factory).toHaveBeenCalledOnce();
  });

  it('ignores the initializer of the accessor', () => {
    const { badge } = connect([{ token: API_URL, value: '/api' }]);
    const url = decorate(Inject(API_URL));
    url.attach(badge, '/initial');
    expect(url.read(badge)).toBe('/api');
  });

  it('keeps the value assigned to the accessor', () => {
    const { badge } = connect([{ token: API_URL, value: '/api' }]);
    const url = decorate(Inject(API_URL));
    url.attach(badge);
    url.write(badge, '/moved');
    expect(url.read(badge)).toBe('/moved');
  });

  it('keeps undefined for an optional token no provider gives', () => {
    const { badge } = connect([]);
    const url = decorate(Inject(API_URL, { optional: true }));
    url.attach(badge);
    expect(url.read(badge)).toBeUndefined();
    provideRoot([{ token: API_URL, value: '/root' }]);
    expect(url.read(badge)).toBeUndefined();
  });

  it('throws at the declaration for a token of a module not evaluated yet', () => {
    expect(() => Inject(undefined as never)).toThrow(new TypeError('@Inject is given no token: it comes from a module not evaluated yet, when two modules import each other, as the one of a component and the one of a child of its template. Declare the token in a module of its own'));
  });

  it('types the value as always there only when no option may leave it out', () => {
    const standalone = document.body.isConnected;
    const { badge } = connect([]);
    const url = decorate(Inject(API_URL, { optional: standalone }));
    url.attach(badge);
    // @ts-expect-error undefined where nobody gives it
    const text: string = url.read(badge);
    expect(text).toBeUndefined();
  });

  it('looks up as its options tell', () => {
    provideRoot([{ token: API_URL, value: '/root' }]);
    const { page } = connect([{ token: API_URL, value: '/page' }]);
    const url = decorate(Inject(API_URL, { skipSelf: true }));
    url.attach(page);
    expect(url.read(page)).toBe('/root');
  });

  describe('once its provider disposed of the value', () => {
    /**
     * A service counting its instances, telling whether it is disposed of.
     */
    class CartService {
      public static created = 0;
      public readonly id = ++CartService.created;
      public disposed = false;

      public [Symbol.dispose](): void {
        this.disposed = true;
      }
    }

    // First of the specs disposing of providers: the merged arrays are read before any value is forgotten
    it('merges the levels again with merge: true once a value merged is disposed of, keeping a merged array holding none', () => {
      const CARTS = new DIToken<readonly CartService[], true>('CARTS', { multi: true });
      const TAGS = new DIToken<readonly string[], true>('TAGS', { multi: true });
      const { page, badge } = connect([{ token: CARTS, class: CartService }, { token: TAGS, value: 'sale' }]);
      const carts = decorate(Inject(CARTS, { merge: true }));
      const tags = decorate(Inject(TAGS, { merge: true }));
      carts.attach(badge);
      tags.attach(badge);
      const first = carts.read(badge);
      const merged = tags.read(badge);
      expect(carts.read(badge)).toBe(first);

      page.remove();
      disposeProviders(page);
      expect(carts.read(badge)).toBe(first);
      document.body.append(page);

      const second = carts.read(badge);
      expect(first[0].disposed).toBe(true);
      expect(second).not.toBe(first);
      expect(second[0].disposed).toBe(false);
      expect(carts.read(badge)).toBe(second);
      expect(tags.read(badge)).toBe(merged);
    });

    it('looks the value up again at the next read while the element is connected, as a provider moved and disposed of when disconnected', () => {
      const { page, badge } = connect([CartService]);
      const cart = decorate(Inject(CartService));
      cart.attach(badge);
      const first = cart.read(badge);

      page.remove();
      disposeProviders(page);
      expect(cart.read(badge)).toBe(first);
      document.body.append(page);

      const second = cart.read(badge);
      expect(first.disposed).toBe(true);
      expect(second).not.toBe(first);
      expect(second.disposed).toBe(false);
      expect(cart.read(badge)).toBe(second);
    });

    it('keeps it out of the page for a form whose control is named isConnected', () => {
      const { page, badge } = connect([CartService]);
      const cart = decorate(Inject(CartService));
      cart.attach(badge);
      const first = cart.read(badge);
      Object.defineProperty(badge, 'isConnected', { value: document.createElement('input') });
      page.remove();
      disposeProviders(page);
      expect(cart.read(badge)).toBe(first);
      document.body.append(page);
      expect(cart.read(badge)).not.toBe(first);
    });

    it('keeps a value received or taken from another token, which a disposal does not forget, and a value assigned', () => {
      const config = { url: '/api' };
      const CONFIG = new DIToken<{ url: string }>('CONFIG');
      const ALIAS = new DIToken<{ url: string }>('ALIAS');
      const { page, badge } = connect([{ token: CONFIG, value: config }, { token: ALIAS, existing: CONFIG }, CartService]);
      const received = decorate(Inject(CONFIG));
      const aliased = decorate(Inject(ALIAS));
      const cart = decorate(Inject(CartService));
      const assigned = new CartService();
      for (const accessor of [received, aliased, cart]) {
        accessor.attach(badge);
      }

      expect(received.read(badge)).toBe(config);
      expect(aliased.read(badge)).toBe(config);
      cart.read(badge);
      cart.write(badge, assigned);
      disposeProviders(page);

      expect(received.read(badge)).toBe(config);
      expect(aliased.read(badge)).toBe(config);
      expect(cart.read(badge)).toBe(assigned);
    });
  });

  it('throws when the accessor is read before the element is connected', () => {
    const element = document.createElement('cart-badge');
    const url = decorate(Inject(API_URL));
    url.attach(element);
    expect(() => url.read(element)).toThrow('<cart-badge> injects DIToken(API_URL) before being connected');
    document.body.append(element);
    expect(() => url.read(element)).toThrow('No provider of DIToken(API_URL) for <cart-badge>');
  });
});
