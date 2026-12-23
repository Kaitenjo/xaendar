/*
  The locale of a request (`RenderOptions.locale`) read by everything `renderPage` runs: the guards and the titles of the
  router, the templates and `locale` of `@xaendar/i18n`, the pages rendered at the same time each in its own.
*/
import type { ContextCache } from '@xaendar/compiler';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ServerRenderFunction } from '../types/server-render-function.type';

const KEY = Symbol.for('xaendar.locale');

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { provideRoot, resetRoot } = await import('@xaendar/di');
const { formatNumber, locale, startI18n, _translate } = await import('@xaendar/i18n');
// the outlet extends the `HTMLElement` of the server DOM: imported once it is installed, as an entry of the server does
const { defineRouterOutlet, provideRouter, withGuards, withTitle } = await import('@xaendar/router');
const { compileServer } = await import('@xaendar/ssr-compiler');

/**
 * Compiles a template for the server and evaluates its code, the imports of the runtime helpers given as parameters.
 */
async function compile(source: string): Promise<ServerRenderFunction> {
  const code = await compileServer(source, { signals: [], shadowingMembers: [], customElements: ['xd-router-outlet'], templateDir: '/', cache: {} as ContextCache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers)) as ServerRenderFunction;
}

/**
 * Waits for some turns of the event loop, for the pages rendered at the same time to interleave.
 */
const turns = async (count: number): Promise<void> => {
  for (let i = 0; i < count; i++) {
    await new Promise(resolve => setTimeout(resolve));
  }
};

class AppElement extends core.CustomElement {
  public text = (): string => `${_translate('hello', 'Hello')} ${formatNumber(1234.5)}`;
}
class CartElement extends core.CustomElement {
  public text = (): string => _translate('cart', 'Cart');
}
customElements.define('app-locale', AppElement);
customElements.define('cart-page', CartElement);

/**
 * What the guard read after its `await`, by the locale of the page.
 */
const guarded = new Array<string>();

beforeAll(async () => {
  ssr._defineServerRender(AppElement, await compile('<p>{ text() }</p><xd-router-outlet></xd-router-outlet>'));
  ssr._defineServerRender(CartElement, await compile('<h1>{ text() }</h1>'));
  defineRouterOutlet();
  await startI18n({
    sourceLocale: 'en',
    locales: {
      it: () => Promise.resolve({ default: { hello: 'Ciao', cart: 'Carrello' } }),
      ar: () => Promise.resolve({ default: { hello: 'مرحبا' } })
    }
  });
  await provideRoot(provideRouter([{
    path: 'cart',
    canActivate: [async () => {
      // Each locale waits differently: the pages rendered at the same time interleave
      await turns(locale() === 'it' ? 3 : 1);
      guarded.push(locale());
      return true;
    }],
    load: async () => {
      await turns(1);
      return CartElement;
    },
    title: () => _translate('cart', 'Cart')
  }], withGuards(), withTitle(title => `${title} · ${locale()}`)));

  return () => resetRoot();
});

afterEach(() => {
  guarded.length = 0;
});

describe('renderPage in a locale', () => {
  it('gives nothing to a page rendered without one: the locale is the one of the server, and nothing is installed', async () => {
    const page = await ssr.renderPage(AppElement, undefined, { url: '/' });

    expect(page.html).toContain('Hello 1,234.5');
    expect([page.lang, page.dir]).toEqual([undefined, undefined]);
    expect(KEY in globalThis).toBe(false);
  });

  it('renders the pages of two locales at the same time without mixing them, also after an await', async () => {
    const render = (tag: string) => ssr.renderPage(AppElement, undefined, { url: '/cart', locale: tag });

    const [italian, english, again] = await Promise.all([render('it'), render('en'), render('it')]);

    for (const page of [italian, again]) {
      expect(page.html).toContain('Ciao 1234,5');
      expect(page.html).toContain('<h1><!---->Carrello</h1>');
      expect(page).toMatchObject({ title: 'Carrello · it', lang: 'it', dir: 'ltr' });
    }

    expect(english.html).toContain('Hello 1,234.5');
    expect(english.html).toContain('<h1><!---->Cart</h1>');
    expect(english).toMatchObject({ title: 'Cart · en', lang: 'en', dir: 'ltr' });
    // The English page went on while the Italian ones waited
    expect(guarded).toEqual(['en', 'it', 'it']);
    expect(locale()).toBe('en');
  });

  it('writes the language and the direction of the locale, in its canonical form', async () => {
    const page = await ssr.renderPage(AppElement, undefined, { url: '/', locale: 'AR' });

    expect(page.html).toContain('مرحبا');
    expect([page.lang, page.dir]).toEqual(['ar', 'rtl']);
  });

  it('wins over the locale the bundle was built for', async () => {
    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'ar', dir: 'rtl', base: '/ar/' });

    try {
      expect(await ssr.renderPage(AppElement, undefined, { url: '/', base: '/', locale: 'it' })).toMatchObject({ lang: 'it', dir: 'ltr' });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects a locale that is not a language tag', async () => {
    await expect(ssr.renderPage(AppElement, undefined, { url: '/', locale: 'it IT' })).rejects.toThrow('The locale "it IT" of the page is not a language tag');
  });
});
