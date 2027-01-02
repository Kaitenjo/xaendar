// @vitest-environment happy-dom
import type { ContextCache } from '@xaendar/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  // Keeps the HTMLElement and the customElements of happy-dom, which the browser side needs
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { signal } = await import('@xaendar/reactivity');
const { compile, createRegistry } = await import('@xaendar/compiler');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { loadServerHtml, observeHydration } = await import('@xaendar/ssr/testing');
const { i18nExtension } = await import('../constants/i18n-extension.constant');
const { pluralCategory } = await import('../../utils/plural-category/plural-category.utils');
const { setLocale } = await import('../../utils/locale/locale.utils');
const { formatNumber } = await import('../../utils/format-number/format-number.utils');
const { CustomElement } = core;
const { renderToString, _defineServerRender } = ssr;

/**
 * The runtime helpers the code of both generators imports, given to it as parameters, and the one of the extension.
 */
const helpers: Record<string, unknown> = Object.assign({ _pluralCategory: pluralCategory }, core, ssr);
const extensions = createRegistry([i18nExtension]);
const noImports = { getOrInsert: () => Promise.reject(new Error('No import')), getImport: () => Promise.reject(new Error('No import')), set: () => undefined } as unknown as ContextCache;

/**
 * Evaluates the code of a template, the imports of the runtime helpers given as parameters.
 */
function evaluate<Render>(code: string): Render {
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

/**
 * A page of the tests: what the templates read.
 */
const initial: { count: number | null } = { count: 1 };

class Page extends CustomElement {
  public count = signal<number | null>(initial.count);
  public total = signal(10);
  public name = signal('Ada');
  public clicks = 0;
  public format = (value: number): string => formatNumber(value);

  public go(): void {
    this.clicks++;
  }
}

let run = 0;
const flush = () => new Promise<void>(resolve => setTimeout(resolve));
const signals = ['count', 'total', 'name'];

/**
 * Registers a class of the component for each side from a template compiled for a locale with a catalog.
 */
async function register(template: string, locale: string, catalog: Record<string, string>) {
  const extensionOptions = { '@xaendar/i18n': { locale, catalog } };
  const name = `page-${++run}`;
  const Server = class extends Page { };
  customElements.define(`server-${name}`, Server);
  _defineServerRender(Server, evaluate(await compileServer(template, { signals, cache: noImports, extensions, extensionOptions })));

  const Client = class extends Page { };
  core._defineRender(Client, evaluate(await compile(template, { signals, cache: noImports, extensions, extensionOptions })) as never);
  return { Server, define: () => customElements.define(`client-${name}`, Client), tag: `client-${name}` };
}

/**
 * Renders a template in the browser alone.
 */
async function mount(template: string, locale: string, catalog: Record<string, string>): Promise<Page> {
  const { define, tag } = await register(template, locale, catalog);
  define();
  const element = document.createElement(tag) as Page;
  document.body.append(element);
  return element;
}

/**
 * Renders a template on the server, and puts its HTML in the document, to hydrate when the page is defined.
 */
async function serve(template: string, locale: string, catalog: Record<string, string>) {
  const { Server, define } = await register(template, locale, catalog);
  const html = await renderToString(Server);
  // The line break after a <pre> is dropped by the parser of HTML, not by the one of happy-dom
  const host = loadServerHtml(html.replaceAll('server-', 'client-').replaceAll('<pre>\n', '<pre>')) as Page;
  return { html, host, root: host.shadowRoot!, define };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  initial.count = 1;
});

afterEach(() => {
  document.body.innerHTML = '';
  setLocale(undefined);
  vi.restoreAllMocks();
});

describe('a template compiled with a catalog', () => {
  it('translates the attributes of the elements of a message and the values they hold, null an empty text, without a catalog entry too, in the browser alone, on the server and hydrated', async () => {
    const attributes = '<p i18n="@@links">Read <a href="/t" i18n.title="@@about" title="Terms">terms</a> or <b i18n.title="@@pay" title="{ `Pay ${ count() } to ${ name() }` }">pay</b></p><i i18n.title="@@left" title="{ `${ count() } left` }"></i>';
    const translated = { links: '<2>paga</2> o <1>termini</1>', about: 'Termini', pay: '{name}: `{count}` \\\\ ${count}' };
    const alone = await mount(attributes, 'it', translated);
    const served = await serve(attributes, 'it', translated);
    const report = observeHydration(served.root);
    served.define();
    await flush();
    expect(report()).toEqual({ mismatches: [], errors: [] });

    for (const page of [alone, served.host]) {
      const read = () => [...page.shadowRoot!.querySelectorAll<HTMLElement>('a, b, i')].map(({ title }) => title);
      expect(read()).toEqual(['Ada: `1` \\ $1', 'Termini', '1 left']);
      page.count.set(null);
      await flush();
      expect(read()).toEqual(['Ada: `` \\ $', 'Termini', ' left']);
    }
  });

  const template = '<h1 i18n="@@title" i18n.title="@@hint" title="Welcome">Hello, { name() }! Open <a href="/x" (click)="go()">the page</a> or <b>{ total() }</b></h1>';
  const catalog = { title: '<2>{total}</2> o <1>{name}, apri la pagina</1>: ciao!', hint: 'Benvenuto' };
  const html = '<b>10</b> o <a href="/x">Ada, apri la pagina</a>: ciao!';

  it('renders the translated message the same in the browser alone, on the server and hydrated, the elements keeping their listeners', async () => {
    const alone = await mount(template, 'it', catalog);
    const served = await serve(template, 'it', catalog);
    const report = observeHydration(served.root);
    served.define();
    await flush();

    for (const root of [alone.shadowRoot!, served.root]) {
      const heading = root.querySelector('h1')!;
      expect(heading.innerHTML).toBe(html);
      expect(heading.getAttribute('title')).toBe('Benvenuto');
    }

    expect(served.html).toContain('<h1 title="Benvenuto">');
    expect(report()).toEqual({ mismatches: [], errors: [] });
    expect(console.warn).not.toHaveBeenCalled();

    served.root.querySelector('a')!.dispatchEvent(new Event('click'));
    alone.shadowRoot!.querySelector('a')!.dispatchEvent(new Event('click'));
    expect(served.host.clicks).toBe(1);
    expect(alone.clicks).toBe(1);
  });

  it('keeps the bindings reading signals: the interpolations the translation moved follow them', async () => {
    const served = await serve(template, 'it', catalog);
    const bold = served.root.querySelector('b')!;
    served.define();
    await flush();

    served.host.total.set(11);
    served.host.name.set('Grace');
    await flush();

    expect(served.root.querySelector('b')).toBe(bold);
    expect(served.root.querySelector('h1')!.innerHTML).toBe('<b>11</b> o <a href="/x">Grace, apri la pagina</a>: ciao!');
  });

  it('renders the whitespace a translation writes in a <pre>, in the browser alone, on the server and hydrated', async () => {
    const receipt = '<pre i18n="@@receipt">Coffee  { total() }</pre>';
    const translation = { receipt: 'Caffè      {total}\nCornetto    2\n' };
    const alone = await mount(receipt, 'it', translation);
    const served = await serve(receipt, 'it', translation);
    const report = observeHydration(served.root);
    served.define();
    await flush();

    for (const root of [alone.shadowRoot!, served.root]) {
      expect(root.querySelector('pre')!.textContent).toBe('Caffè      10\nCornetto    2\n');
    }

    expect(report()).toEqual({ mismatches: [], errors: [] });
    expect((await serve(receipt, 'it', { receipt: '\nCaffè {total}' })).html).toContain('<pre>\n\nCaffè ');
  });

  it('renders the template as written for a message with no translation, which the build may report', async () => {
    const alone = await mount(template, 'it', {});

    expect(alone.shadowRoot!.querySelector('h1')!.textContent).toBe('Hello, Ada! Open the page or 10');
    expect(alone.shadowRoot!.querySelector('h1')!.getAttribute('title')).toBe('Welcome');
  });
});

describe('a @plural compiled for a locale', () => {
  const template = '<p>@plural (count(), \'@@cart\') { @one { One item } @other { { count() } items, <b>{ total() }</b> } }</p>';
  const russian = { cart: '{count, plural, one {{count} товар} few {{count} товара, <1>{total}</1>} many {{count} товаров, <1>{total}</1>} other {{count} товара, <1>{total}</1>}}' };

  it.each<[number, string]>([[1, '1 товар'], [2, '2 товара, 10'], [5, '5 товаров, 10'], [21, '21 товар'], [22, '22 товара, 10'], [0, '0 товаров, 10']])('renders %s as %s, in the browser alone, on the server and hydrated, whatever the locale of the page', async (count, expected) => {
    // The locale of the page is not the one of the build: the block does not read it
    setLocale('en');
    initial.count = count;
    const alone = await mount(template, 'ru', russian);
    const served = await serve(template, 'ru', russian);
    const report = observeHydration(served.root);
    served.define();
    await flush();

    expect(alone.shadowRoot!.textContent).toBe(expected);
    expect(served.root.textContent).toBe(expected);
    expect(report()).toEqual({ mismatches: [], errors: [] });
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('does not select again when the locale of the page changes: it is the one of the build', async () => {
    setLocale('en');
    initial.count = 2;
    const page = await mount(template, 'ru', russian);
    expect(page.shadowRoot!.textContent).toBe('2 товара, 10');

    setLocale('ar');
    await flush();
    expect(page.shadowRoot!.textContent).toBe('2 товара, 10');
  });

  it('selects again when the number changes, keeping the element of the branch it stays in, and adopts what the server rendered', async () => {
    initial.count = 5;
    const served = await serve(template, 'ru', russian);
    const bold = served.root.querySelector('b')!;
    served.define();
    await flush();

    served.host.count.set(7);
    served.host.total.set(11);
    await flush();
    expect(served.root.querySelector('b')).toBe(bold);
    expect(served.root.textContent).toBe('7 товаров, 11');

    served.host.count.set(21);
    await flush();
    expect(served.root.textContent).toBe('21 товар');
  });
});

describe('a build in one locale', () => {
  const template = '<p>{ format(1234.5) }</p>';

  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.removeAttribute('lang');
  });

  /**
   * Makes `locale()` detect again: it caches what it detected until the locale is set.
   */
  function detectAgain(): void {
    setLocale('en');
    setLocale(undefined);
  }

  it('formats on the server with the locale of the build, which has no document, and in the browser with the lang of its page, the same text hydrating', async () => {
    // The server: no document to read the lang of, the build gives the locale
    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'de', dir: 'ltr', base: '/de/' });
    vi.stubGlobal('document', undefined);
    vi.stubGlobal('navigator', { language: 'en-US' });
    detectAgain();
    const { Server, define } = await register(template, 'de', {});
    const html = await renderToString(Server);
    vi.unstubAllGlobals();

    // The browser: the page of the build says it with its lang, whatever the language of the browser
    document.documentElement.lang = 'de';
    detectAgain();
    const host = loadServerHtml(html.replaceAll('server-', 'client-')) as Page;
    const report = observeHydration(host.shadowRoot!);
    define();
    await flush();
    const alone = await mount(template, 'de', {});

    expect(html).toContain('1.234,5');
    expect(host.shadowRoot!.querySelector('p')!.textContent).toBe('1.234,5');
    expect(alone.shadowRoot!.querySelector('p')!.textContent).toBe('1.234,5');
    expect(report()).toEqual({ mismatches: [], errors: [] });
  });

  it('formats in the language of the page without the build, and follows setLocale', async () => {
    document.documentElement.lang = 'de';
    detectAgain();
    const alone = await mount(template, 'de', {});

    expect(alone.shadowRoot!.querySelector('p')!.textContent).toBe('1.234,5');
    setLocale('en');
    await flush();
    expect(alone.shadowRoot!.querySelector('p')!.textContent).toBe('1,234.5');
  });
});
