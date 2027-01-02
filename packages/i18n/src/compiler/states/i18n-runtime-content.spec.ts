// @vitest-environment happy-dom
/*
  The content of the messages in a build holding every locale: the text, the elements, `@plural` and `@select`, rendered in
  the browser, on the server and hydrated, compared with a build in each locale.
*/
import type { ContextCache } from '@xaendar/compiler';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  // Keeps the HTMLElement and the customElements of happy-dom, which the browser side needs
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const i18n = await import('@xaendar/i18n');
const { signal } = await import('@xaendar/reactivity');
const { compile, createRegistry } = await import('@xaendar/compiler');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { hydrateFixture } = await import('@xaendar/ssr/testing');
const { compileCatalog, i18nExtension } = await import('../index');
const { CustomElement } = core;

const helpers: Record<string, unknown> = Object.assign({ _pluralCategory: i18n.pluralCategory }, core, ssr, i18n);
const extensions = createRegistry([i18nExtension]);

/**
 * The translations of every message of the tests, by locale: the source is `en`.
 */
const CATALOGS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  it: {
    field: 'Nome <1/> bene',
    hint: 'Anna "Rossi"',
    links: '<2>paga</2> o leggi i <1>termini</1>',
    about: 'Termini \\{ x \\}',
    pay: 'A {name} `paga` ${count}, {count}',
    counted: '{count, plural, one {Un <1>a</1>} other {<2>b</2> {count}}}',
    plain: '  Ciao   a tutti ',
    receipt: '\nCaffè   <1>2,50</1>\nTè      <2>{count}</2>\n',
    files: '{count, plural, one { 1   file} other {{count}   file }}',
    hello: '{name}, ciao! Hai {count} articoli',
    twice: 'Totale {count}, ancora {count}',
    escaped: 'Prezzo \\{lordo\\} \\< {count} & netto',
    form: 'Il tuo nome <1/> prego: <2>invia</2>',
    around: '<1/> il tuo nome',
    terms: 'Leggi <1>le condizioni di {name}</1> e <2/>, <3>{count}</3>.',
    lines: 'Leggi <1>le condizioni</1>',
    moved: '<2>Invia</2> dopo <1/>',
    nested: '<1>Apri <2>il file {name}</2></1> ora',
    inside: 'Vai <1>al <2>carrello</2> di {name}</1>',
    again: '{count} e {count}: <1>x</1> {count}',
    texts: 'Leggi <1>la guida</1>',
    swapped: '<2>due</2> e <1>uno</1>',
    items: '{count, plural, =0 {nessuno} one {{count} articolo} other {{count} articoli}}',
    rich: '{count, plural, one {<1>un</1> articolo} other {<2>{count}</2> articoli, <3>{total}</3> euro}}',
    who: '{gender, select, female {Lei <1>paga</1>} other {<1>Qualcuno</1> <2>paga</2>}}',
    row: 'Riga {INTERPOLATION}, {item}: <1>{item}</1>',
    blocks: 'Testo <1>forte</1>'
  },
  ru: {
    items: '{count, plural, =0 {ничего} one {{count} товар} few {{count} товара} many {{count} товаров} other {{count} товара}}',
    rich: '{count, plural, one {<2>{count}</2> товар} few {<2>{count}</2> товара за <3>{total}</3>} many {<3>{total}</3> за <2>{count}</2> товаров} other {<1>часть</1> товара}}'
  }
};

/**
 * What the components rendered by the messages went through.
 */
const log = new Array<string>();

/**
 * `<x-field>`, a component the messages hold.
 */
class Field extends CustomElement {
  public label = signal('');

  constructor() {
    super();
    log.push('create');
  }

  public override onConnect(): void {
    log.push('connect');
  }

  public override onDisconnect(): void {
    log.push('disconnect');
  }

  public override onDestroy(): void {
    log.push('destroy');
  }
}
customElements.define('x-field', Field);

/**
 * What a page starts with, which a test sets before it renders it on either side.
 */
const initial: { count: number | null, gender: string | null } = { count: 1, gender: 'female' };

/**
 * A page of the tests.
 */
class Page extends CustomElement {
  public count = signal<number | null>(initial.count);
  public gender = signal<string | null>(initial.gender);
  public total = signal(10);
  public name = signal('Ada <b>');
  public user = signal<{ readonly name: string } | null>(null);
  public items = signal(['a', 'b']);
  public shown = signal(true);
  public clicked = new Array<string>();
  public reads = 0;

  public read(): number {
    this.reads++;
    return this.total();
  }

  public pick(value: string): void {
    this.clicked.push(value);
  }
}

const signals = ['count', 'gender', 'total', 'name', 'user', 'items', 'shown', 'label'];
const metadata = { type: 'component', selector: 'x-field', properties: new Map() };
const cache = { getOrInsert: () => Promise.resolve(metadata), getImport: () => Promise.resolve(metadata), set: () => undefined } as unknown as ContextCache;
const IMPORT = '@import { Field } from \'./field\';';
const runtime = { mode: 'runtime', sourceLocale: 'en', catalogs: CATALOGS, missing: 'ignore' };

/**
 * Evaluates the code of a template, the imports of the runtime helpers given as parameters.
 */
function evaluate<Render>(code: string): Render {
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

let run = 0;
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Defines a page rendering a template on both sides, compiled with the options of the extension.
 */
async function define(template: string, options: unknown = runtime): Promise<typeof Page> {
  const compiled = { templateDir: '/', signals, cache, extensions, extensionOptions: { '@xaendar/i18n': options } };
  const Class = class extends Page { };
  ssr._defineServerRender(Class, evaluate(await compileServer(template, compiled)));
  core._defineRender(Class, evaluate(String(await compile(template, compiled))));
  customElements.define(`message-page-${++run}`, Class);
  return Class;
}

/**
 * Renders a page in the browser alone.
 */
function mount(Class: typeof Page) {
  const element = new Class();
  document.body.append(element);
  const root = element.shadowRoot!;
  return { element, root, query: <Found extends Element = HTMLElement>(selector: string): Found => root.querySelector<Found>(selector)! };
}

/**
 * Renders a template of a build holding every locale in the browser alone.
 */
const open = async (template: string) => mount(await define(template));

/**
 * The HTML without the markers of the blocks and of the texts, which the two kinds of build write differently, the script
 * recording the events and the name of the page.
 */
const strip = (html: string): string => html.replace(/<!--[^>]*-->|<script>.*<\/script>/gs, '').replace(/message-page-\d+/g, 'page');

beforeAll(async () => {
  const locales = Object.fromEntries(Object.entries(CATALOGS).map(([locale, catalog]) => [locale, () => Promise.resolve({ default: compileCatalog(catalog) })]));
  await i18n.startI18n({ sourceLocale: 'en', locales }, { locale: 'en' });
  core._defineRender(Field, evaluate(String(await compile('<i>{ label() }</i>', { templateDir: '/', signals, cache, extensions }))));
  ssr._defineServerRender(Field, evaluate(await compileServer('<i>{ label() }</i>', { templateDir: '/', signals, cache, extensions })));
});

beforeEach(async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  initial.count = 1;
  initial.gender = 'female';
  log.length = 0;
  await i18n.setLocale('en');
});

afterEach(() => {
  expect(console.warn).not.toHaveBeenCalled();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/**
 * The value of an attribute holding values.
 */
const PAY = '{ `Pay ${ count() } to ${ name() }` }';

const RICH = '<p>@plural (count(), \'@@rich\') { @one { <i>One</i> item } @other { <b>{ count() }</b> items, <u>{ total() }</u> dollars } }</p>';
const ITEMS = '@plural (count(), \'@@items\') { @case (0) { none } @one { { count() } item } @other { { count() } items } }';

describe('a build holding every locale renders what a build in each locale does', () => {
  it.each<[string, string]>([
    ['a text', '<p i18n="@@plain">Hello\n      everyone</p>'],
    ['an attribute inside a message, its element in the same place', '<p i18n="@@field">Name <input i18n.placeholder="@@hint" placeholder="Ann Smith" /> ok</p>'],
    ['attributes inside a message, their elements moved', `<p i18n="@@links">Read the <a href="/t" i18n.title="@@about" title="Terms of { x }">terms</a> or <b i18n.title="@@pay" title="${PAY}">pay</b></p>`],
    ['an attribute with values', `<button i18n.aria-label="@@pay" aria-label="${PAY}">x</button>`],
    ['an attribute writing a value twice', '<button i18n.title="@@twice" title="{ `Total ${ count() } and ${ count() }` }">x</button>'],
    ['an attribute writing a value twice, with no translation', '<button i18n.title="@@untranslated" title="{ `${ name() } and ${ name() } of ${ count() }` }">x</button>'],
    ['an attribute with values and no translation', `<button i18n.title="@@untranslated" title="{ \`  At  \${ count() } \\\`x\\\` \` }">x</button>`],
    ['attributes inside a @plural', '@plural (count(), \'@@counted\') { @one { One <a href="/" i18n.title="@@hint" title="Ann Smith">x</a> } @other { { count() } <a href="/" i18n.title="@@hint" title="Ann Smith">y</a> } }'],
    ['a text with whitespace at its ends', '<p>a<span i18n="@@plain"> Hello  everyone </span>b</p>'],
    ['interpolations', '<p i18n="@@hello">Hello, { name() }! You have { count() } items</p>'],
    ['an interpolation written twice', '<p i18n="@@twice">Total { count() } and { count() }</p>'],
    ['characters of HTML and of the catalogs', '<p i18n="@@escaped">Price \\ &lt; { count() } &amp; net</p>'],
    ['an interpolation written twice among elements', '<p i18n="@@again">{ count() } of <b>x</b> and { count() }</p>'],
    ['elements', `${IMPORT}<p i18n="@@form">Your name <input type="text" /> and <button>send</button></p>`],
    ['elements in another order', '<p i18n="@@moved">Write <input type="text" /> then <button>send</button></p>'],
    ['elements in the same places', '<p i18n="@@terms">Read { name() }\'s <a href="/">terms</a> and <br />, <b>{ count() }</b>.</p>'],
    ['elements on lines of their own', '<p i18n="@@lines">\n  Read\n  <a href="/">\n    the terms\n  </a>\n</p>'],
    ['elements among whitespace the page shows', '<pre i18n="@@untranslated">Read\n  <a href="/">the\n  terms</a>\n  now</pre>'],
    ['whitespace the page shows', '<pre i18n="@@plain">Hello\n  everyone</pre>'],
    ['elements among whitespace the page shows, translated', '<pre i18n="@@receipt">Coffee  <b>2.50</b>\nTea     <i>{ count() }</i></pre>'],
    ['a plural among whitespace the page shows', '<pre>@plural (count(), \'@@files\') { @one {1  file} @other {{ count() }  files} }</pre>'],
    ['nested elements', '<p i18n="@@nested"><a href="/">Open <b>the file { name() }</b></a> now</p>'],
    ['elements the translation nests', '<p i18n="@@inside">Go <a href="/">to</a> the <b>cart</b> of { name() }</p>'],
    ['a @plural of texts', `<p>${ITEMS}</p>, ${ITEMS}!`],
    ['a @plural with elements', `${RICH}`],
    ['a @plural with elements between other nodes', `<hr />a ${RICH.slice(3, -4)} b<hr />`],
    ['a @select', '@select (gender(), \'@@who\') { @case (\'female\') { She <b>pays</b> } @other { They <b>pay</b> } }']
  ])('%s', async (_name, template) => {
    const Runtime = await define(template);
    for (const locale of ['en', 'it', 'ru']) {
      const Build = await define(template, { locale, catalog: locale === 'en' ? {} : CATALOGS[locale], missing: 'ignore' });
      for (const count of [0, 1, 3, 5, 1.5, null]) {
        initial.count = count;
        initial.gender = count === 3 ? null : count === 5 ? 'x' : 'female';
        await i18n.setLocale(locale);
        const expected = mount(Build).root;
        const { root } = mount(Runtime);

        expect(root.textContent).toBe(expected.textContent);
        expect(strip(root.innerHTML)).toBe(strip(expected.innerHTML));
        expect(strip(await ssr.renderToString(Runtime, undefined, { locale }))).toBe(strip(await ssr.renderToString(Build, undefined, { locale })));
      }
    }
  });
});

describe('the content of a message, when the locale changes', () => {
  it('imports the names only a message reads, on both sides, and renders each element once', async () => {
    const template = '@import { format } from \'./format\';<p i18n="@@form">Your name <x-field label="{ format(count()) }"></x-field> and <button>{ format(1) }</button></p>';
    const symbols = { ...cache, getImport: () => Promise.resolve({ type: 'symbol', modulePath: '/format.ts', reactive: false }) } as unknown as ContextCache;
    const compiled = { templateDir: '/', signals, cache: symbols, extensions, extensionOptions: { '@xaendar/i18n': { ...runtime, catalogs: { it: { form: '<2>{format}</2> <1/>' } } } } };

    for (const code of [String(await compile(template, compiled)), await compileServer(template, compiled)]) {
      expect(code).toContain('import { format as __import_format } from \'/format.ts\';');
      expect(code).toContain('() => __import_format(1)');
      expect(code.match(/tagName: 'x-field'|<x-field/g)).toHaveLength(1);
    }
  });

  it('changes the text in place, and runs only its bindings for a signal they read', async () => {
    const { element, query } = await open('<p i18n="@@hello">Hello, { name() }! You have { count() } items</p><i>{ read() }</i>');
    const [text] = query('p').childNodes;

    expect(query('p').textContent).toBe('Hello, Ada <b>! You have 1 items');
    await i18n.setLocale('it');
    await flush();
    expect(query('p').textContent).toBe('Ada <b>, ciao! Hai 1 articoli');
    element.count.set(2);
    await flush();
    expect(query('p').textContent).toBe('Ada <b>, ciao! Hai 2 articoli');
    expect(query('p').childNodes).toHaveLength(1);
    expect(query('p').firstChild).toBe(text);
    expect(element.reads).toBe(1);
  });

  it('keeps an input focused, with its value, where the language writes the text around it elsewhere', async () => {
    const { query } = await open('<p i18n="@@around">Your name <input type="text" /> please</p>');
    const input = query<HTMLInputElement>('input');
    input.value = 'Ada';
    input.focus();
    expect((input.getRootNode() as ShadowRoot).activeElement).toBe(input);

    await i18n.setLocale('it');
    await flush();
    expect(query('p').innerHTML.replace(/<!--.*?-->/g, '')).toBe('<input type="text"> il tuo nome');
    expect(query('input')).toBe(input);
    expect(input.value).toBe('Ada');
    expect((input.getRootNode() as ShadowRoot).activeElement).toBe(input);
  });

  it('keeps the elements every language writes in the same places as they are, and changes only the texts around and inside them', async () => {
    const template = '<p i18n="@@terms">Read { name() }\'s <a href="/" (click)="pick(name())">terms</a> and <br />, <b>{ count() }</b>.</p>';
    const { element, root, query } = await open(template);
    const nodes = [...query('p').childNodes];
    expect(root.textContent).toBe('Read Ada <b>\'s terms and , 1.');

    await i18n.setLocale('it');
    expect(root.textContent).toBe('Leggi le condizioni di Ada <b> e , 1.');
    expect([...query('p').childNodes]).toEqual(nodes);

    element.name.set('Bo');
    element.count.set(2);
    await flush();
    query('a').click();
    expect(root.textContent).toBe('Leggi le condizioni di Bo e , 2.');
    expect(element.clicked).toEqual(['Bo']);
  });

  it('moves the elements a language writes in another order with moveBefore, which keeps the state of the browser', async () => {
    const { query } = await open('<p i18n="@@moved">Write <input type="text" /> then <button>send</button></p>');
    const input = query<HTMLInputElement>('input');
    const button = query('button');
    input.value = 'Ada';
    const moveBefore = vi.fn((node: Node, reference: Node | null) => query('p').insertBefore(node, reference));
    Object.assign(query('p'), { moveBefore });

    await i18n.setLocale('it');
    await flush();
    expect(query('p').innerHTML.replace(/<!--.*?-->/g, '')).toBe('<button>Invia</button> dopo <input type="text">');
    expect([query('input'), query('button')]).toEqual([input, button]);
    expect(input.value).toBe('Ada');
    expect(moveBefore.mock.calls.map(([node]) => node)).toContain(input);

    await i18n.setLocale('en');
    await flush();
    expect(query('p').textContent).toBe('Write  then send');
    expect([query('input'), query('button')]).toEqual([input, button]);
  });

  it('leaves the element holding the focus where it is, moving the others around it', async () => {
    const { query } = await open('<p i18n="@@moved">Write <input type="text" /> then <button>send</button></p>');
    const input = query<HTMLInputElement>('input');
    input.focus();
    const insertBefore = vi.spyOn(query('p'), 'insertBefore');

    await i18n.setLocale('it');
    await flush();

    expect(query('p').innerHTML.replace(/<!--.*?-->/g, '')).toBe('<button>Invia</button> dopo <input type="text">');
    expect(insertBefore.mock.calls.map(([node]) => node)).not.toContain(input);
    expect((input.getRootNode() as ShadowRoot).activeElement).toBe(input);
  });

  it('keeps a component where it is while only the texts change', async () => {
    const { query } = await open(`${IMPORT}<p i18n="@@texts">Read <x-field></x-field></p>`.replace('<x-field></x-field>', '<x-field>the guide</x-field>'));
    const field = query('x-field');
    expect(log).toEqual(['create']);

    await i18n.setLocale('it');
    await flush();
    expect(query('p').textContent).toBe('Leggi la guida');
    expect(query('x-field')).toBe(field);
    expect(log).toEqual(['create']);
  });

  it('never destroys a component it moves, also where the DOM disconnects it before inserting it again, as happy-dom does', async () => {
    const { query } = await open(`${IMPORT}<p i18n="@@swapped"><x-field>one</x-field> and <x-field>two</x-field></p>`);
    const fields = [...query('p').children];
    fields.forEach(field => (field as Field).label.set('kept'));

    await i18n.setLocale('it');
    await flush();
    expect(query('p').textContent).toBe('due e uno');
    expect([...query('p').children]).toEqual([fields[1], fields[0]]);
    // The other one stays where it is
    expect(log).toEqual(['create', 'create', 'disconnect', 'connect']);
    expect(fields.map(field => field.shadowRoot!.textContent)).toEqual(['kept', 'kept']);
  });

  it('renders the elements a language nests in another one, and the interpolations it moves there', async () => {
    const { element, query } = await open('<p i18n="@@inside">Go <a (click)="pick(\'a\')">to</a> the <b>cart</b> of { name() }</p>');
    const link = query('a');
    expect(query('p').innerHTML.replace(/<!--.*?-->/g, '')).toBe('Go <a>to</a> the <b>cart</b> of Ada &lt;b&gt;');

    await i18n.setLocale('it');
    await flush();
    expect(query('p').innerHTML.replace(/<!--.*?-->/g, '')).toBe('Vai <a>al <b>carrello</b> di Ada &lt;b&gt;</a>');
    expect(query('a')).toBe(link);
    query('b').click();
    expect(element.clicked).toEqual(['a']);
    element.name.set('Bo');
    await flush();
    expect(link.textContent).toBe('al carrello di Bo');
  });

  it('reads the variables of the template holding the message, the implicit ones of a @for included', async () => {
    const template = '@for (item of items(); track item) { <p i18n="@@row">{ item }: row { $index + 1 } of <b title="{ item }" (click)="pick(item)">{ item }</b></p> }';
    const { element, root } = await open(template);
    const texts = () => [...root.querySelectorAll('p')].map(({ textContent }) => textContent);
    const [first] = root.querySelectorAll('b');
    expect(texts()).toEqual(['a: row 1 of a', 'b: row 2 of b']);

    await i18n.setLocale('it');
    element.items.set(['c', 'a']);
    await flush();
    expect(texts()).toEqual(['Riga 1, c: c', 'Riga 2, a: a']);
    expect(root.querySelectorAll('b')[1]).toBe(first);
    first.click();
    expect(element.clicked).toEqual(['a']);
  });

  it.each([
    ['an @if', '@if (shown()) { MESSAGE }'],
    ['a <template>', '<template part()>MESSAGE</template>@render part()'],
    ['a @try', '@try { MESSAGE } @catch { failed }'],
    ['a @defer', '@defer (when shown()) { MESSAGE } @placeholder { … }'],
    ['a @client', '@client { MESSAGE }']
  ])('follows it inside %s', async (_name, template) => {
    const { query } = await open(template.replace('MESSAGE', '<p i18n="@@blocks">Text <b>strong</b></p>'));
    await vi.waitFor(() => expect(query('p').textContent).toBe('Text strong'));
    const bold = query('b');

    await i18n.setLocale('it');
    await flush();
    expect(query('p').textContent).toBe('Testo forte');
    expect(query('b')).toBe(bold);
  });

  it('gives an element ref to the element and to what it holds', async () => {
    const { element, query } = await open('<p i18n="@@texts">Read <a #link (click)="pick(link.tagName)" (keyup)="link.remove()">the guide</a></p>');
    query('a').click();
    expect(element.clicked).toEqual(['A']);
    query('a').dispatchEvent(new Event('keyup'));
    expect(query('a')).toBeNull();
  });
});

describe('a @plural and a @select', () => {
  it('follow the number and the locale, a text with the forms of each language', async () => {
    const { element, query } = await open(`<p>${ITEMS}</p>`);
    const texts = async () => {
      const written = new Array<string | null>();
      for (const count of [0, 1, 2, 5, 1.5, null]) {
        element.count.set(count);
        await flush();
        written.push(query('p').textContent);
      }
      return written;
    };

    expect(await texts()).toEqual(['none', '1 item', '2 items', '5 items', '1.5 items', '']);
    await i18n.setLocale('ru');
    expect(await texts()).toEqual(['ничего', '1 товар', '2 товара', '5 товаров', '1.5 товара', '']);
  });

  it('keep an element several branches write, and create and destroy the others', async () => {
    const { element, query } = await open(RICH);
    const texts = () => query('p').textContent;
    expect(texts()).toBe('One item');

    element.count.set(2);
    await flush();
    const count = query('b');
    const total = query('u');
    expect(query('i')).toBeNull();
    expect(texts()).toBe('2 items, 10 dollars');

    await i18n.setLocale('ru');
    await flush();
    expect(texts()).toBe('2 товара за 10');
    // Another order of the same elements
    element.count.set(5);
    element.total.set(20);
    await flush();
    expect(texts()).toBe('20 за 5 товаров');
    expect([query('b'), query('u')]).toEqual([count, total]);

    element.count.set(1);
    await flush();
    expect(texts()).toBe('1 товар');
    expect(query('b')).toBe(count);
    expect(query('u')).toBeNull();

    element.count.set(null);
    await flush();
    expect(texts()).toBe('');
  });

  it('evaluate only the branch selected, and the selector once', async () => {
    const template = '@select (kind(), \'@@evaluated\') { @case (\'user\') { { user()!.name } } @other { nobody } }<p>@select (kind(), \'@@evaluatedRich\') { @case (\'user\') { <b>{ user()!.name }</b> } @other { nobody } }</p>';
    const Class = await define(template);
    let evaluated = 0;
    const kind = signal('none');
    Object.assign(Class.prototype, { kind: () => (evaluated++, kind()) });
    const element = new Class();
    document.body.append(element);
    const root = element.shadowRoot!;

    expect(root.textContent).toBe('nobodynobody');
    element.user.set({ name: 'Ada' });
    evaluated = 0;
    kind.set('user');
    await flush();
    expect(root.textContent).toBe('AdaAda');
    // Once by the text, and twice by the `@for`, which reads its items again after it renders them
    expect(evaluated).toBe(3);
  });

  it('keep the element of a @select while the key and the locale change', async () => {
    const { element, root, query } = await open('@select (gender(), \'@@who\') { @case (\'female\') { She <b>pays</b> } @other { They <i>pay</i> } }');
    expect(root.textContent).toBe('She pays');
    const bold = query('b');

    await i18n.setLocale('it');
    await flush();
    expect(root.textContent).toBe('Lei paga');
    expect(query('b')).toBe(bold);
    element.gender.set('x');
    await flush();
    expect(root.textContent).toBe('Qualcuno paga');
    expect(query('b')).toBe(bold);
    element.gender.set(null);
    await flush();
    expect(root.textContent).toBe('');
  });
});

describe('the server', () => {
  it('renders each page in the locale of its request, the ones rendered at the same time included', async () => {
    const Class = await define(`<p i18n="@@moved">Write <input /> then <button>send</button></p>${RICH}`);
    initial.count = 5;
    const pages = await Promise.all(['en', 'it', 'ru', 'it'].map(locale => ssr.renderToString(Class, undefined, { locale })));

    expect(pages.map(html => strip(html).replace(/<\/?(?:page|template)[^>]*>/g, ''))).toEqual([
      '<p>Write <input> then <button>send</button></p><p><b>5</b> items, <u>10</u> dollars</p>',
      '<p><button>Invia</button> dopo <input></p><p><b>5</b> articoli, <u>10</u> euro</p>',
      '<p>Write <input> then <button>send</button></p><p><u>10</u> за <b>5</b> товаров</p>',
      '<p><button>Invia</button> dopo <input></p><p><b>5</b> articoli, <u>10</u> euro</p>'
    ]);
  });
});

describe('the hydration', () => {
  const template = `${IMPORT}<p i18n="@@swapped"><x-field>one</x-field> and <b>two</b></p><p i18n="@@hello">Hello, { name() }! You have { count() } items</p><p i18n="@@nested"><a href="/">Open <s>the file { name() }</s></a> now</p>${RICH.replace('<p>', '<p class="rich">')}${ITEMS}<hr />`;

  it.each([
    ['en', 'one and twoHello, Ada <b>! You have 5 itemsOpen the file Ada <b> now5 items, 10 dollars5 items'],
    ['it', 'due e unoAda <b>, ciao! Hai 5 articoliApri il file Ada <b> ora5 articoli, 10 euro5 articoli'],
    ['ru', 'one and twoHello, Ada <b>! You have 5 itemsOpen the file Ada <b> now10 за 5 товаров5 товаров']
  ])('adopts the nodes the server rendered in %s, then follows the locale', async (locale, expected) => {
    initial.count = 5;
    const Class = await define(template);
    await i18n.setLocale(locale);
    const { element, report } = await hydrateFixture(Class, undefined, { locale });
    const root = element.shadowRoot!;
    const nodes = ['x-field', 'b', 'a', 's', '.rich b', '.rich u'].map(selector => root.querySelector(selector));

    expect(report).toEqual({ mismatches: [], errors: [] });
    expect(root.textContent).toBe(expected);

    await i18n.setLocale(locale === 'it' ? 'en' : 'it');
    await flush();
    expect(root.textContent).toBe(locale === 'it' ? 'one and twoHello, Ada <b>! You have 5 itemsOpen the file Ada <b> now5 items, 10 dollars5 items' : 'due e unoAda <b>, ciao! Hai 5 articoliApri il file Ada <b> ora5 articoli, 10 euro5 articoli');
    expect(['x-field', 'b', 'a', 's', '.rich b', '.rich u'].map(selector => root.querySelector(selector))).toEqual(nodes);
    element.count.set(1);
    await flush();
    expect(root.querySelector('.rich')!.textContent).toBe(locale === 'it' ? 'One item' : 'un articolo');
  });
});

describe('the attributes of a message, hydrated in a build holding every locale', () => {
  const template = `<p i18n="@@links">Read the <a href="/t" i18n.title="@@about" title="Terms of { x }">terms</a> or <b i18n.title="@@pay" title="${PAY}">pay</b></p><button i18n.title="@@pay" title="${PAY}">x</button>`;
  const ENGLISH = ['terms: Terms of { x }', 'pay: Pay 5 to Ada <b>', 'x: Pay 5 to Ada <b>'];
  const ITALIAN = ['paga: A Ada <b> `paga` $5, 5', 'termini: Termini { x }', 'x: A Ada <b> `paga` $5, 5'];

  it.each([['en', 'it', ENGLISH, ITALIAN], ['it', 'en', ITALIAN, ENGLISH]])('follow the locale from %s, and the values, in the elements of the server', async (from, to, before, after) => {
    initial.count = 5;
    const Class = await define(template);
    await i18n.setLocale(from);
    const { element, report } = await hydrateFixture(Class, undefined, { locale: from });
    const root = element.shadowRoot!;
    const elements = ['a', 'b', 'button'].map(selector => root.querySelector(selector));
    const read = () => [...root.querySelectorAll<HTMLElement>('a, b, button')].map(({ textContent, title }) => `${textContent}: ${title}`);

    expect(read()).toEqual(before);
    await i18n.setLocale(to);
    await flush();
    expect(read()).toEqual(after);
    element.count.set(1);
    await flush();
    expect(read()).toEqual(after.map(text => text.replaceAll('5', '1')));
    expect(['a', 'b', 'button'].map(selector => root.querySelector(selector))).toEqual(elements);
    expect(report).toEqual({ mismatches: [], errors: [] });
  });
});
