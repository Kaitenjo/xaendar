// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { inject, resetRoot } from '../../utils/injector/injector.utils';
import { Injectable } from './injectable.decorator';

afterEach(() => {
  resetRoot();
});

describe('Injectable', () => {
  it('declares a class the root creates when no provider gives it', () => {
    class CartService {}
    Injectable({ root: true })(CartService);
    const cart = inject(document, CartService);
    expect(cart).toBeInstanceOf(CartService);
    expect(inject(document.body, CartService)).toBe(cart);
  });

  it('declares nothing without root', () => {
    class LocalService {}
    Injectable({ root: false })(LocalService);
    expect(inject(document, LocalService, { optional: true })).toBeUndefined();
  });
});
