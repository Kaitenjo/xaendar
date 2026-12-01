// @vitest-environment happy-dom
import type { AccessorDecorator } from '@xaendar/types';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import { provideRoot, resetRoot } from '../../utils/injector/injector.utils';
import { Providers } from '../providers/providers.decorator';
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
function connect(providers: Parameters<typeof Providers>[0]): { page: HTMLElement, badge: HTMLElement } {
  const Page = class extends HTMLElement {};
  Providers(providers)(Page);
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

  it('looks up as its options tell', () => {
    provideRoot([{ token: API_URL, value: '/root' }]);
    const { page } = connect([{ token: API_URL, value: '/page' }]);
    const url = decorate(Inject(API_URL, { skipSelf: true }));
    url.attach(page);
    expect(url.read(page)).toBe('/root');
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
