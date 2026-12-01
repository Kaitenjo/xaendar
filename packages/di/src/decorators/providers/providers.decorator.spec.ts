// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import { inject, resetRoot } from '../../utils/injector/injector.utils';
import { Providers } from './providers.decorator';

const API_URL = new DIToken<string>('API_URL');

afterEach(() => {
  resetRoot();
  document.body.replaceChildren();
});

describe('Providers', () => {
  it('declares the providers of the elements of a class, given to the nodes below them', () => {
    class ShopPage extends HTMLElement {}
    Providers([{ token: API_URL, value: '/api' }])(ShopPage);
    customElements.define('shop-page', ShopPage);
    const page = new ShopPage();
    const badge = document.createElement('div');
    page.append(badge);
    document.body.append(page);
    expect(inject(badge, API_URL)).toBe('/api');
  });

  it('rejects a provider that is neither a class nor an object with a token and one way to have the value', () => {
    expect(() => Providers([{ token: API_URL }] as never)(class extends HTMLElement {})).toThrow(TypeError);
  });
});
