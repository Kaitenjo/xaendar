// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { DIToken } from '../../models/di-token/di-token.model';
import { inject, resetRoot } from '../../utils/injector/injector.utils';
import { Provide } from './provide.decorator';

const API_URL = new DIToken<string>('API_URL');

afterEach(() => {
  resetRoot();
  document.body.replaceChildren();
});

describe('Provide', () => {
  it('declares the providers of the elements of a class, given to the nodes below them', () => {
    class ShopPage extends HTMLElement {}
    Provide([{ token: API_URL, value: '/api' }])(ShopPage);
    customElements.define('shop-page', ShopPage);
    const page = new ShopPage();
    const badge = document.createElement('div');
    page.append(badge);
    document.body.append(page);
    expect(inject(badge, API_URL)).toBe('/api');
  });

  it('takes an abstract class, whose subclasses inherit the providers', () => {
    abstract class BasePage extends HTMLElement {
      protected abstract readonly heading: string;
    }
    Provide([{ token: API_URL, value: '/base' }])(BasePage);
    class NewsPage extends BasePage {
      protected readonly heading = 'News';
    }
    customElements.define('news-page', NewsPage);
    expect(inject(document.body.appendChild(new NewsPage()), API_URL)).toBe('/base');
  });
});
