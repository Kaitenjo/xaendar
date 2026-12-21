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
const { signal } = await import('@xaendar/core/signals');
const { compile, createRegistry } = await import('@xaendar/compiler');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { loadServerHtml, observeHydration } = await import('@xaendar/ssr/testing');
const { i18nExtension } = await import('../constants/i18n-extension.constant');
const { pluralCategory } = await import('../../utils/plural-category/plural-category.utils');
const { setLocale } = await import('../../utils/locale/locale.utils');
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
 * What a page starts with, which a test sets before it renders it on either side.
 */
const initial: { count: number | null | undefined, gender: string | null | undefined } = { count: 1, gender: 'female' };

/**
 * A page of the tests: the number and the text the templates select on.
 */
class Page extends CustomElement {
  public count = signal<number | null | undefined>(initial.count);
  public gender = signal<string | null | undefined>(initial.gender);
  public total = signal(10);
}

let run = 0;
const flush = () => new Promise<void>(resolve => setTimeout(resolve));
const signals = ['count', 'gender', 'total'];

/**
 * Registers a class of the component for each side from a template, the HTML of the server being put into the document
 * with the tag of the browser (see {@link load}).
 */
async function register(template: string) {
  const name = `page-${++run}`;
  const Server = class extends Page { };
  customElements.define(`server-${name}`, Server);
  _defineServerRender(Server, evaluate(await compileServer(template, { signals, cache: noImports, extensions })));

  const Client = class extends Page { };
  core._defineRender(Client, evaluate(await compile(template, { signals, cache: noImports, extensions })) as never);
  return { Server, define: () => customElements.define(`client-${name}`, Client), tag: `client-${name}` };
}

/**
 * Renders a template in the browser alone, as a page not rendered on the server is.
 */
async function mount(template: string): Promise<Page> {
  const { define, tag } = await register(template);
  define();
  const element = document.createElement(tag) as Page;
  document.body.append(element);
  return element;
}

/**
 * Renders a template on the server, and puts its HTML in the document as a page loading it does: nothing is hydrated until
 * the page is defined.
 */
async function serve(template: string) {
  const { Server, define } = await register(template);
  const html = await renderToString(Server);
  const host = loadServerHtml(html.replaceAll('server-', 'client-')) as Page;
  return { html, host, root: host.shadowRoot!, rendered: host.shadowRoot!.textContent, define };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  initial.count = 1;
  initial.gender = 'female';
});

afterEach(() => {
  document.body.innerHTML = '';
  setLocale(undefined);
  vi.restoreAllMocks();
});

const ALL = '@plural (count()) { @case (0) { none } @zero { zero } @one { one } @two { two } @few { few } @many { many } @other { other } }';

describe('@plural', () => {
  describe.each<[string, Array<[number | null, string]>]>([
    ['en', [[0, 'none'], [1, 'one'], [2, 'other'], [5, 'other'], [null, '']]],
    ['it', [[0, 'none'], [1, 'one'], [2, 'other'], [5, 'other'], [null, '']]],
    ['ru', [[0, 'none'], [1, 'one'], [2, 'few'], [5, 'many'], [null, '']]],
    ['ar', [[0, 'none'], [1, 'one'], [2, 'two'], [5, 'few'], [null, '']]]
  ])('in %s', (locale, expectations) => {
    it.each(expectations)('renders %s as the same text in the browser alone, on the server and hydrated', async (count, expected) => {
      setLocale(locale);
      initial.count = count;
      const alone = await mount(ALL);
      const served = await serve(ALL);
      served.define();

      expect(alone.shadowRoot!.textContent).toBe(expected);
      expect(served.rendered).toBe(expected);
      expect(served.root.textContent).toBe(expected);
      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  it('writes the position of the branch among the branches in canonical order in the marker of the server, and none for no value', async () => {
    const template = '@plural (count()) { @other { other } @one { one } @case (0) { none } }<hr />';

    initial.count = 0;
    expect((await serve(template)).html).toContain('<!--xd-switch:0-->none<!--/xd-switch-->');
    initial.count = 1;
    expect((await serve(template)).html).toContain('<!--xd-switch:1-->one<!--/xd-switch-->');
    initial.count = 7;
    expect((await serve(template)).html).toContain('<!--xd-switch:2-->other<!--/xd-switch-->');
    initial.count = undefined;
    expect((await serve(template)).html).toContain('<!--xd-switch--><!--/xd-switch-->');
  });

  it('renders elements and interpolations in a branch, and keeps the ones of the branch while the number changes inside it', async () => {
    const page = await mount('<p>@plural (count()) { @one { One <i>item</i> } @other { { count() } items, <b>{ total() }</b> in total } }</p>');
    const root = page.shadowRoot!;

    expect(root.querySelector('p')!.textContent).toBe('One item');

    page.count.set(2);
    await flush();
    const bold = root.querySelector('b')!;
    expect(root.querySelector('p')!.textContent).toBe('2 items, 10 in total');

    page.count.set(5);
    page.total.set(20);
    await flush();
    expect(root.querySelector('b')).toBe(bold);
    expect(root.querySelector('p')!.textContent).toBe('5 items, 20 in total');

    page.count.set(1);
    await flush();
    expect(root.querySelector('b')).toBeNull();
    expect(root.querySelector('p')!.textContent).toBe('One item');

    page.count.set(null);
    await flush();
    expect(root.querySelector('p')!.textContent).toBe('');
  });

  it('selects again when the locale changes, whatever the number', async () => {
    setLocale('en');
    const page = await mount('@plural (count()) { @few { few } @many { many } @other { other } }');
    page.count.set(5);
    await flush();
    expect(page.shadowRoot!.textContent).toBe('other');

    setLocale('ru');
    await flush();
    expect(page.shadowRoot!.textContent).toBe('many');

    setLocale('ar');
    await flush();
    expect(page.shadowRoot!.textContent).toBe('few');
  });

  it('adopts the nodes the server rendered instead of creating them, and goes on reacting', async () => {
    initial.count = 5;
    const served = await serve('<p>@plural (count()) { @one { One <i>item</i> } @other { { count() } items, <b>{ total() }</b> in total } }</p>');
    const bold = served.root.querySelector('b')!;
    const paragraph = served.root.querySelector('p')!;
    const report = observeHydration(served.root);

    served.define();
    await flush();

    expect(served.root.querySelector('p')).toBe(paragraph);
    expect(served.root.querySelector('b')).toBe(bold);
    expect(report()).toEqual({ mismatches: [], errors: [] });
    expect(console.warn).not.toHaveBeenCalled();
    // The last block of its parent has no anchor to close it
    expect(paragraph.innerHTML).toBe('5 items, <b>10</b> in total');

    served.host.count.set(7);
    served.host.total.set(11);
    await flush();
    expect(served.root.querySelector('b')).toBe(bold);
    expect(paragraph.textContent).toBe('7 items, 11 in total');

    served.host.count.set(1);
    await flush();
    expect(paragraph.textContent).toBe('One item');
  });

  it('adopts a block that rendered nothing, and renders a branch once there is a number', async () => {
    initial.count = null;
    const served = await serve('<p>@plural (count()) { @one { one } @other { other } }</p><b>after</b>');
    const report = observeHydration(served.root);
    const bold = served.root.querySelector('b');

    served.define();
    await flush();
    expect(report()).toEqual({ mismatches: [], errors: [] });
    expect(served.root.querySelector('p')!.textContent).toBe('');

    served.host.count.set(1);
    await flush();
    expect(served.root.querySelector('p')!.textContent).toBe('one');
    expect(served.root.querySelector('b')).toBe(bold);
  });
});

describe('@select', () => {
  const template = '@select (gender()) { @case (\'female\') { She } @case (\'male\') { <b>He</b> } @other { They } }';

  it.each<[string | null | undefined, string]>([
    ['female', 'She'],
    ['male', 'He'],
    ['Female', 'They'],
    ['', 'They'],
    ['other', 'They'],
    [null, ''],
    [undefined, '']
  ])('renders %s as the same text in the browser alone, on the server and hydrated', async (gender, expected) => {
    initial.gender = gender;
    const alone = await mount(template);
    const served = await serve(template);
    served.define();

    expect(alone.shadowRoot!.textContent).toBe(expected);
    expect(served.rendered).toBe(expected);
    expect(served.root.textContent).toBe(expected);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('selects again when the value changes, and adopts what the server rendered', async () => {
    initial.gender = 'male';
    const served = await serve(template);
    const bold = served.root.querySelector('b')!;
    const report = observeHydration(served.root);

    served.define();
    await flush();
    expect(served.root.querySelector('b')).toBe(bold);
    expect(report()).toEqual({ mismatches: [], errors: [] });

    served.host.gender.set('female');
    await flush();
    expect(served.root.textContent).toBe('She');
    expect(served.root.querySelector('b')).toBeNull();

    served.host.gender.set(undefined);
    await flush();
    expect(served.root.textContent).toBe('');

    served.host.gender.set('x');
    await flush();
    expect(served.root.textContent).toBe('They');
  });
});
