// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { inject, resetRoot } from '../../utils/injector/injector.utils';
import { ProvideIn } from './provide-in.decorator';

afterEach(() => {
  resetRoot();
});

describe('ProvideIn', () => {
  it('declares a class the root creates when no provider gives it', () => {
    class CartService {}
    ProvideIn('root')(CartService);
    const cart = inject(document, CartService);
    expect(cart).toBeInstanceOf(CartService);
    expect(inject(document.body, CartService)).toBe(cart);
  });

  it('declares nothing for another scope', () => {
    class LocalService {}
    ProvideIn('page' as 'root')(LocalService);
    expect(inject(document, LocalService, { optional: true })).toBeUndefined();
  });
});
