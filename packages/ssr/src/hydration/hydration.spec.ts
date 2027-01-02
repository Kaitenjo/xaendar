/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment happy-dom
import type { _Context } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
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
const { resource, signal } = await import('@xaendar/reactivity');
const { compile } = await import('@xaendar/compiler');
type ContextCache = import('@xaendar/compiler').ContextCache;
const { compileServer } = await import('@xaendar/ssr-compiler');
const { Attribute, CustomDirective, CustomElement, Property, StructuralDirective, _defineDirective, _defineRender, _enableHostDirectives, _enableHydrateTriggers } = core;
const { renderToString, _defineServerRender } = ssr;
const { loadServerHtml, observeHydration } = await import('@xaendar/ssr/testing');

// The components of this spec are not compiled by the plugin, which installs their host directives and what waits for their
// trigger
_enableHostDirectives();
_enableHydrateTriggers();

type Component = InstanceType<typeof CustomElement>;

/**
 * The runtime helpers the code of both generators imports, given to it as parameters.
 */
const helpers: Record<string, unknown> = Object.assign({}, core, ssr);

/**
 * Evaluates the code of a template, the imports of the runtime helpers given as parameters.
 */
function evaluate<Render>(code: string): Render {
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

/**
 * The getter and the setter of the private storage of an accessor, one value per instance, as the ones a decorator of a
 * real `accessor` receives.
 */
function accessorStorage(): { get(this: object): unknown, set(this: object, value: unknown): void } {
  const values = new WeakMap<object, unknown>();
  return {
    get(this: object) {
      return values.get(this);
    },
    set(this: object, value: unknown) {
      values.set(this, value);
    }
  };
}

/**
 * Declares an input on a component class as the accessor `@Property` decorates.
 *
 * @returns Initializes the input of an element, as the accessor does when the element is constructed: a value assigned to
 *   the element before its class was defined is written into the input, which is otherwise created when first read.
 */
function declareInput(klass: object, name: string, value: unknown, alias?: string): (element: object) => unknown {
  const metadata = ((klass as Record<symbol, DecoratorMetadataObject | undefined>)[Symbol.for('Symbol.metadata')] ??= {});
  const target = accessorStorage();
  const access = { get: (element: object) => decorated.get.call(element) };
  const decorated = ((alias ? Property(value, { alias }) : Property(value)) as unknown as (target: unknown, context: unknown) => { init(this: object, value: unknown): unknown, get(this: object): unknown, set(this: object, value: unknown): void })(target, { name, metadata, access });
  // The accessor the decorator returns, as a decorated accessor holds it: its `init` takes the value of the accessor read
  Object.defineProperty((klass as { prototype: object }).prototype, name, { get: decorated.get, set: decorated.set });
  return (element: object) => {
    const input = decorated.init.call(element, undefined);
    if (input) {
      target.set.call(element, input);
    }

    return decorated.get.call(element);
  };
}

/**
 * A structural directive rendering its element once a promise resolves to its `allow` input.
 */
class LaterDirective extends StructuralDirective {
  public allow = (Property(true) as unknown as (target: unknown, context: unknown) => { get(this: object): () => boolean })(accessorStorage(), { name: 'allow', metadata: {} }).get.call(this);

  public shouldRender(): Promise<boolean> {
    return Promise.resolve(this.allow());
  }
}
_defineDirective('later', LaterDirective);

let run = 0;
let onServer = true;

/**
 * The tag name of a component of the current test, on a side: the server renders a class defined under a tag, the
 * browser defines another class of the same component only once the HTML of the server is in the document, under the
 * tag the HTML is renamed to, as a page loading its scripts does.
 */
const tag = (side: 'server' | 'client', name: string) => `${side}-${name}-${run}`;

/**
 * The inputs of the components of the tests, by their name without the side and the run, and of the directives, by their
 * selector as applied in templates (`@@selector`): the name of the property of each input, by the name it is bound with.
 */
const testInputs: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  badge: { label: 'label' },
  copy: { label: 'label' },
  counter: { start: 'start' },
  crossed: { value: 'internalValue', initialValue: 'value' },
  picker: { template: 'template' },
  panel: { body: 'body' },
  titled: { title: 'title' },
  sized: { size: 'size' },
  '@@later': { allow: 'allow' },
  '@@hydratedFill': { content: 'content' }
};

/**
 * The inputs of a component or of a directive, as the metadata of the compiler describe them.
 */
const toProperties = (inputs: Readonly<Record<string, string>> = {}) => new Map(Object.entries(inputs).map(([bound, name]) => [bound, { name, type: 'unknown', required: false, exposed: false, attribute: testAttributes[name] }]));

/**
 * The attributes writing the inputs of the components of the tests, by the name of the property of each input.
 */
const testAttributes: Readonly<Record<string, string>> = { size: 'data-size' };

/**
 * The cache of the metadata the browser compiles the templates with: it tells the inputs of `testInputs`, and no module
 * declaring a component or a directive, so a `@hydrate` loads nothing before rendering its content. Every tag is
 * described as a directive, the only metadata naming no module.
 */
const emptyCache = {
  getOrInsert: async (selector: string) => ({ type: 'directive', properties: toProperties(testInputs[selector.startsWith('@@') ? selector : selector.replace(/^client-(.*)-\d+$/, '$1')]) }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

/**
 * Compiles a template for the server, importing the components and the directives of `testInputs`, as the template of an
 * application imports the ones it renders: the server generator reads their inputs from the imports.
 */
async function compileForServer(template: string, options: Pick<Parameters<typeof compileServer>[1], 'signals' | 'islands'>): Promise<string> {
  const names = Object.keys(testInputs);
  const imports = names.map(name => name.startsWith('@@')
    ? { type: 'directive', selector: name.slice(2), properties: toProperties(testInputs[name]) }
    : { type: 'component', selector: tag('server', name), properties: toProperties(testInputs[name]) });
  const cache = { getImport: async (imported: string) => imports[Number(imported.slice('Imported'.length))] } as unknown as ContextCache;
  return compileServer(`@import { ${names.map((_, index) => `Imported${index}`).join(', ')} } from './imported'${template}`, { ...options, templateDir: '/', cache });
}

/**
 * Compiles a template with both generators, and registers a class of the component for each side.
 */
async function register(name: string, Base: Constructor<Component>, template: (tag: (name: string) => string) => string, signals: string[] = [], css?: string, cache = emptyCache): Promise<{ Server: Constructor<Component>, define: () => void }> {
  const Server = class extends Base { };
  customElements.define(tag('server', name), Server);
  _defineServerRender(Server, evaluate(await compileForServer(template(child => tag('server', child)), { signals })), css);

  const Client = class extends Base { };
  let styleSheet: CSSStyleSheet | undefined;
  if (css) {
    styleSheet = new CSSStyleSheet();
    styleSheet.replaceSync(css);
  }
  _defineRender(Client, evaluate(await compile(template(child => tag('client', child)), { signals, cache })), styleSheet && [styleSheet]);
  return { Server, define: () => customElements.define(tag('client', name), Client) };
}

/**
 * Puts the HTML of the server in the document, as a page loading it does, renamed for the classes of the browser.
 */
const load = (html: string) => loadServerHtml(html.replaceAll('server-', 'client-'));

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * A badge, rendered by the other components, recording the label its `onInit` reads.
 */
class Badge extends CustomElement {
  public static readonly seen = new Array<string>();
  public declare label: () => string;

  constructor() {
    super();
    initLabel(this);
  }

  public onInit(): void {
    Badge.seen.push(this.label());
  }
}
const initLabel = declareInput(Badge, 'label', '');

/**
 * The cache of the metadata the browser compiles the templates rendering the badge with, which tells its inputs.
 */
const badgeCache = {
  getOrInsert: async () => ({ type: 'component', properties: new Map([['label', { name: 'label', type: 'string', required: false, exposed: false }]]) }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

/**
 * Registers the badge of the current test.
 */
const registerBadge = () => register('badge', Badge, () => '<span>{ label() }</span><slot></slot>', ['label'], ':host { display: block }');

beforeEach(() => {
  run++;
  onServer = true;
  Badge.seen.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('hydration', () => {
  /**
   * A team rendering every construct of a template.
   */
  class Team extends CustomElement {
    public users = signal([{ id: 1, name: 'Ada' }, { id: 2, name: 'Bob' }]);
    public kind = signal('b');
    public count = signal(1);
    public empty = '';
    public clicks = 0;

    public select(): void {
      this.clicks++;
    }
  }

  const teamTemplate = (tag: (name: string) => string) => [
    '<h1 class="title" class.long="{ users().length > 1 }">Hello { users()[0].name }!</h1>',
    '<template row(text: string)><em>{ text }</em></template>',
    '@if (users().length) {',
    `@for (user of users(); track user.id) {<${tag('badge')} label="{ user.name }">#{ $index }</${tag('badge')}>}`,
    '} @else {<p>Nobody</p>}',
    '@switch (kind()) { @case (\'a\') {<i>a</i>} @default {<i>{ count() }</i>} }',
    '<button (click)="select()">{ empty }</button>',
    '<b *later(allow="{ true }")>late</b>',
    'tail @render row(\'x\')'
  ].join('');

  it('adopts every node the server rendered, removing only its markers, and keeps the nodes reactive', async () => {
    const badge = await registerBadge();
    const team = await register('team', Team, teamTemplate, ['users', 'kind', 'count']);
    const host = load(await renderToString(team.Server));
    Badge.seen.length = 0;
    const root = host.shadowRoot!;
    const heading = root.querySelector('h1')!;
    const texts = Array.from(heading.childNodes).filter(node => node.nodeType === Node.TEXT_NODE);
    const badges = Array.from(root.querySelectorAll(tag('client', 'badge')));
    const label = badges[0].shadowRoot!.querySelector('span')!.lastChild;
    const report = observeHydration(root);

    badge.define();
    team.define();

    expect(root.querySelector('h1')).toBe(heading);
    expect(Array.from(heading.childNodes)).toEqual(texts);
    expect(Array.from(root.querySelectorAll(tag('client', 'badge')))).toEqual(badges);
    expect(badges[0].shadowRoot!.querySelector('span')!.lastChild).toBe(label);
    // Only the markers and the <style>s of the server are removed, and the empty text of the interpolation of the button created
    expect(report()).toEqual({ mismatches: [], errors: [] });
    expect(console.warn).not.toHaveBeenCalled();
    expect(Badge.seen).toEqual(['Ada', 'Bob']);
    expect(root.innerHTML).toBe([
      '<h1 class="title long">Hello Ada!</h1>',
      `<${tag('client', 'badge')}>#0</${tag('client', 'badge')}><${tag('client', 'badge')}>#1</${tag('client', 'badge')}><!--/xd-for--><!--/xd-if-->`,
      '<i>1</i><!--/xd-switch-->',
      '<button></button>',
      '<b>late</b><!--/xd-s-->',
      'tail <em>x</em>'
    ].join(''));

    const team1 = host as Team;
    team1.users.set([{ id: 2, name: 'Bob' }]);
    team1.count.set(2);
    (root.querySelector('button') as HTMLButtonElement).click();
    await flush();

    expect(heading.textContent).toBe('Hello Bob!');
    expect(heading.className).toBe('title');
    expect(root.querySelectorAll(tag('client', 'badge'))).toHaveLength(1);
    expect(root.querySelector(tag('client', 'badge'))).toBe(badges[1]);
    expect(root.querySelector('i')!.textContent).toBe('2');
    expect(team1.clicks).toBe(1);
  });

  it('creates what the blocks render after the hydration, at any depth', async () => {
    /**
     * A list showing the details of its items on demand.
     */
    class Details extends CustomElement {
      public items = signal(['a']);
      public open = signal(false);
    }
    const details = await register('details', Details, () => [
      '<section>@for (item of items(); track item) {<p>@if (open()) {<b>{ item }</b>}</p>}</section>',
      '<i *later(allow="{ open() }")>late</i>'
    ].join(''), ['items', 'open']);
    const host = load(await renderToString(details.Server));
    const root = host.shadowRoot!;
    const row = root.querySelector('p');

    details.define();
    (host as Details).open.set(true);
    (host as Details).items.set(['a', 'b']);
    await flush();

    expect(root.querySelector('p')).toBe(row);
    expect(Array.from(root.querySelectorAll('b')).map(element => element.textContent)).toEqual(['a', 'b']);
    expect(root.querySelector('i')!.textContent).toBe('late');
    expect(console.warn).not.toHaveBeenCalled();
  });


  it('writes a static value of an input an attribute writes into the attribute, converted on both sides, and the attribute keeps writing the input', async () => {
    /**
     * A label showing its size, written by the attribute data-size.
     */
    class Sized extends CustomElement {
      public declare size: () => number;
    }
    const metadata: DecoratorMetadataObject = {};
    Object.defineProperty(Sized, Symbol.for('Symbol.metadata'), { value: metadata });
    const access = { get: (element: object) => decorated.get.call(element) };
    const context = { kind: 'accessor', name: 'size', static: false, metadata, access, addInitializer: () => undefined };
    const decorated = (Property(0) as unknown as (target: unknown, context: unknown) => { get(this: object): unknown })(accessorStorage(), context);
    (Attribute('data-size') as unknown as (target: unknown, context: unknown) => void)(decorated, context);
    Object.defineProperty(Sized.prototype, 'size', { get(this: object) { return decorated.get.call(this); } });
    core._applyAttributeInputs(Sized);
    const sized = await register('sized', Sized, () => '<b>{ size() + 1 }</b>', ['size']);
    const page = await register('sizes', class extends CustomElement { }, tag => `<${tag('sized')} size="3"></${tag('sized')}>`);
    const host = load(await renderToString(page.Server));
    const label = host.shadowRoot!.firstElementChild!;
    const bold = label.shadowRoot!.querySelector('b');

    expect(label.getAttribute('data-size')).toBe('3');
    expect(bold!.textContent).toBe('4');

    sized.define();
    page.define();
    await flush();
    expect(label.shadowRoot!.querySelector('b')).toBe(bold);
    expect(bold!.textContent).toBe('4');

    label.setAttribute('data-size', '9');
    await flush();
    expect(bold!.textContent).toBe('10');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('adopts an attribute without a value, empty on both sides as in HTML', async () => {
    const page = await register('bare', class extends CustomElement { }, () => '<div popover></div>');
    const host = load(await renderToString(page.Server));
    const div = host.shadowRoot!.firstElementChild!;

    expect(div.getAttribute('popover')).toBe('');

    page.define();
    await flush();
    expect(host.shadowRoot!.firstElementChild).toBe(div);
    expect(div.getAttribute('popover')).toBe('');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('removes the style the server wrote, adopting the stylesheet of the component', async () => {
    const badge = await registerBadge();
    const host = load(await renderToString(badge.Server));

    badge.define();

    expect(host.shadowRoot!.querySelector('style')).toBeNull();
    expect(host.shadowRoot!.adoptedStyleSheets).toHaveLength(1);
  });

  it('adopts an element whose content a custom directive assigned on the server, the directive assigning it in the browser only in its effect', async () => {
    const assigned = new Array<string>();

    /**
     * A directive filling its element with the HTML of its input: in `onInit` on the server, in an effect in the browser.
     */
    class HydratedFillDirective extends CustomDirective {
      public content = (Property('') as unknown as (target: unknown, context: unknown) => { get(this: object): () => string })(accessorStorage(), { name: 'content', metadata: {} }).get.call(this);

      public onInit(): void {
        if (onServer) {
          this.element.innerHTML = this.content();
        }

        this.effect(() => {
          assigned.push(this.content());
          this.element.innerHTML = this.content();
        });
      }
    }
    _defineDirective('hydratedFill', HydratedFillDirective);

    /**
     * A card whose paragraph the directive fills.
     */
    class Card extends CustomElement {
      public html = '<b>bold</b> text';
    }
    const card = await register('card', Card, () => '<p @@hydratedFill(content="{ html }")></p><footer>end</footer>');
    const host = load(await renderToString(card.Server));
    const root = host.shadowRoot!;
    const paragraph = root.querySelector('p')!;
    const footer = root.querySelector('footer');

    expect(paragraph.innerHTML).toBe('<b>bold</b> text');

    onServer = false;
    card.define();

    expect(root.querySelector('p')).toBe(paragraph);
    expect(root.querySelector('footer')).toBe(footer);
    expect(paragraph.innerHTML).toBe('<b>bold</b> text');
    expect(assigned).toEqual(['<b>bold</b> text']);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('renders again a block the server rendered with another branch, with a warning, adopting the rest', async () => {
    /**
     * A panel showing another branch in the browser.
     */
    class Panel extends CustomElement {
      public open = signal(onServer);
    }
    const panel = await register('panel', Panel, () => '<h2>Panel</h2>@if (open()) {<p>open</p>} @else {<p>closed</p>}<footer>end</footer>', ['open']);
    const host = load(await renderToString(panel.Server));
    const root = host.shadowRoot!;
    const heading = root.querySelector('h2');
    const footer = root.querySelector('footer');

    onServer = false;
    panel.define();

    expect(root.innerHTML).toBe('<h2>Panel</h2><p>closed</p><!--/xd-if--><footer>end</footer>');
    expect(root.querySelector('h2')).toBe(heading);
    expect(root.querySelector('footer')).toBe(footer);
    expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'panel')}> <!--xd-if:0--> where the browser renders <!--xd-if:1-->, which it renders again`);
  });

  it('adopts the nodes of a branch rendered inline, which creates no context, and keeps them reactive, or renders it again where the server rendered another one', async () => {
    /**
     * A list whose rows show a branch rendered inline, another one in the browser for the second row.
     */
    class Flags extends CustomElement {
      public rows = signal([{ id: 1, on: true, label: 'a' }, { id: 2, on: onServer, label: 'b' }]);
      public mark = signal('!');
    }
    const flags = await register('flags', Flags, () => '<ul>@for (row of rows(); track row.id) {<li>@if (row.on) {<b title="{ mark() }">{ row.label }</b>} @else {<i>{ row.label }{ mark() }</i>}</li>}</ul>', ['rows', 'mark']);
    const host = load(await renderToString(flags.Server));
    const root = host.shadowRoot!;
    const [first, second] = Array.from(root.querySelectorAll('li > *'));

    onServer = false;
    flags.define();

    // The first row adopts its branch, the second one renders the other branch again
    const items = Array.from(root.querySelectorAll('li'));
    expect(items[0].firstChild).toBe(first);
    expect(items[0].innerHTML).toBe('<b title="!">a</b>');
    expect(items[1].firstChild).not.toBe(second);
    expect(items[1].innerHTML).toBe('<i>b!</i>');
    expect(console.warn).toHaveBeenCalledOnce();
    expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'flags')}> <!--xd-if:0--> where the browser renders <!--xd-if:1-->, which it renders again`);

    const component = host as unknown as Flags;
    component.mark.set('?');
    component.rows.set([{ id: 1, on: false, label: 'c' }, { id: 2, on: false, label: 'b' }]);
    await flush();

    expect(Array.from(root.querySelectorAll('li')).map(item => item.innerHTML)).toEqual(['<i>c?</i>', '<i>b?</i>']);
  });

  it('renders again the items of a @for whose keys the server rendered differently, with a warning', async () => {
    /**
     * A list with other items in the browser.
     */
    class List extends CustomElement {
      public items = signal(onServer ? ['a', 'b'] : ['b', 'c']);
    }
    const list = await register('list', List, () => '<ul>@for (item of items(); track item) {<li>{ item }</li>}</ul>', ['items']);
    const host = load(await renderToString(list.Server));
    const items = Array.from(host.shadowRoot!.querySelectorAll('li'));

    onServer = false;
    list.define();

    const rendered = Array.from(host.shadowRoot!.querySelectorAll('li'));
    expect(rendered.map(item => item.textContent)).toEqual(['b', 'c']);
    expect(rendered).not.toContain(items[1]);
    expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'list')}> other items in a <!--xd-for--> than the browser renders, which it renders again`);
  });

  it('adopts the items of a @for reading some of its variables by their aliases, then moves them, updating the variables in place', async () => {
    /**
     * A list whose items repeat a key.
     */
    class Rows extends CustomElement {
      public rows = signal([{ id: 1, name: 'a' }, { id: 2, name: 'b' }, { id: 1, name: 'c' }]);
    }
    const rows = await register('rows', Rows, () => '<ul>@for (row of rows(); track row.id; i = $index, last = $last) {<li>{ i }:{ row.name }@if (last) {!}</li>}</ul>', ['rows']);
    const host = load(await renderToString(rows.Server));
    const [first, second, third] = Array.from(host.shadowRoot!.querySelectorAll('li'));

    onServer = false;
    rows.define();
    const component = host as unknown as Rows;

    expect(Array.from(host.shadowRoot!.querySelectorAll('li'))).toEqual([first, second, third]);
    expect([first, second, third].map(item => item.textContent)).toEqual(['0:a', '1:b', '2:c!']);

    // happy-dom has no moveBefore: it moves the node as insertBefore does
    Object.assign(Element.prototype, { moveBefore: Node.prototype.insertBefore });
    component.rows.set([{ id: 2, name: 'b' }, { id: 1, name: 'a2' }, { id: 1, name: 'c' }]);
    await flush();

    expect(Array.from(host.shadowRoot!.querySelectorAll('li'))).toEqual([second, first, third]);
    expect([second, first, third].map(item => item.textContent)).toEqual(['0:b', '1:a2', '2:c!']);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('adopts without writing them the nodes of the bindings reading only variables of the template, then updates them when a row is reused', async () => {
    /**
     * A list whose rows read their variables through a @let, a block and a template.
     */
    class Board extends CustomElement {
      public rows = signal([{ id: 1, name: 'a', done: false }, { id: 2, name: 'b', done: true }]);
    }
    const board = await register('board', Board, () => [
      '<template cell(value: string)><em>{ value }</em></template>',
      '<ul>@for (row of rows(); track row.id) {@let label = `${row.name}!`;<li title="{label}">{ label }@if (row.done) {<b>done</b>}@render cell(row.name)</li>}</ul>'
    ].join(''), ['rows']);
    const host = load(await renderToString(board.Server));
    const root = host.shadowRoot!;
    const items = Array.from(root.querySelectorAll('li'));
    const report = observeHydration(root);

    onServer = false;
    board.define();

    // Only the markers of the server are removed: no text and no attribute is written
    expect(Array.from(root.querySelectorAll('li'))).toEqual(items);
    expect(report().mismatches).toEqual([]);
    expect(items.map(item => [item.getAttribute('title'), item.textContent])).toEqual([['a!', 'a!a'], ['b!', 'b!doneb']]);
    expect(console.warn).not.toHaveBeenCalled();

    (host as unknown as Board).rows.set([{ id: 1, name: 'c', done: true }, { id: 2, name: 'b', done: true }]);
    await flush();

    expect(Array.from(root.querySelectorAll('li'))).toEqual(items);
    expect(items.map(item => [item.getAttribute('title'), item.textContent])).toEqual([['c!', 'c!donec'], ['b!', 'b!doneb']]);
  });

  it('keeps the element of an asynchronous structural directive the server rendered until its outcome settles', async () => {
    /**
     * A notice the browser hides once its outcome settles.
     */
    class Notice extends CustomElement {
      public shown = signal(onServer);
    }
    const notice = await register('notice', Notice, () => '<b *later(allow="{ shown() }")>notice</b>', ['shown']);
    const host = load(await renderToString(notice.Server));
    const element = host.shadowRoot!.querySelector('b');

    onServer = false;
    notice.define();

    expect(host.shadowRoot!.querySelector('b')).toBe(element);

    await flush();

    expect(host.shadowRoot!.querySelector('b')).toBeNull();
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('creates an element the server did not render where the browser renders it, with a warning, and removes what is left', async () => {
    const card = await register('card', class extends CustomElement { }, () => '<p>a</p><p>b</p>');
    const host = load(await renderToString(card.Server));
    const root = host.shadowRoot!;
    root.firstChild!.replaceWith(document.createElement('div'));

    card.define();

    expect(root.innerHTML).toBe('<p>a</p><p>b</p>');
    expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'card')}> <div> where the browser renders <p>, which it creates, as what follows it`);
  });

  it('creates what follows a block whose markers a proxy stripped, so that no element keeps the attributes of another one', async () => {
    class Profile extends CustomElement {
      public show = signal(true);
    }
    const profile = await register('stripped', Profile, () => '@if (show()) {<p class="a" title="first">x</p>}<p class="b" id="second">y</p><span>z</span>', ['show']);
    const host = load(await renderToString(profile.Server));
    const root = host.shadowRoot!;
    for (const comment of Array.from(root.childNodes).filter(node => node.nodeType === Node.COMMENT_NODE)) {
      comment.remove();
    }

    profile.define();

    expect(root.innerHTML).toBe('<p class="a" title="first">x</p><!--if--><p class="b" id="second">y</p><span>z</span>');
  });

  it('removes what the server rendered in an element the browser adopts and does not adopt itself, with a warning', async () => {
    class Counter extends CustomElement {
      public clicks = signal(0);
    }
    const counter = await register('counter-table', Counter, () => '<table><tr><td>{ clicks() }</td></tr></table><p>after</p>', ['clicks']);
    const host = load(await renderToString(counter.Server));
    const root = host.shadowRoot!;
    // The parser of the browser adds the <tbody> the server did not write
    expect(root.innerHTML).toBe('<table><tbody><tr><td><!---->0</td></tr></tbody></table><p>after</p>');

    counter.define();
    expect(root.innerHTML).toBe('<table><tr><td>0</td></tr></table><p>after</p>');
    expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'counter-table')}> <tbody> the browser does not render, which it removes along with what follows it`);

    (host as unknown as Counter).clicks.set(5);
    await flush();
    expect(root.innerHTML).toBe('<table><tr><td>5</td></tr></table><p>after</p>');
  });

  it('keeps the value of a field the user edited before the page hydrated', async () => {
    /**
     * A form whose field the user edits before the scripts load.
     */
    class Form extends CustomElement {
      public name = signal('Ada');
    }
    const form = await register('form', Form, () => '<input value="{ name() }" />', ['name']);
    const host = load(await renderToString(form.Server));
    const field = host.shadowRoot!.querySelector('input')!;
    field.value = 'Grace';

    form.define();

    expect(host.shadowRoot!.querySelector('input')).toBe(field);
    expect(field.value).toBe('Grace');
  });

  it('writes on the server a class or a part bound to an expression alone as the browser does, which adopts it without writing', async () => {
    /**
     * Elements whose class and part are the value of an expression: a boolean, a text laid out with spaces, nothing.
     */
    class Tags extends CustomElement {
      public active = signal(false);
      public spaced = '  p   q  ';
      public nothing = null;
    }
    const tags = await register('tags', Tags, () => [
      '<p class="{ active() && \'on\' }">a</p>',
      '<b class="{ !active() }">b</b>',
      '<i part="{ active() }">c</i>',
      '<u class="{ spaced }" part="{ spaced }">d</u>',
      '<s class="{ nothing }" part="{ nothing }">e</s>'
    ].join(''), ['active']);
    const html = await renderToString(tags.Server);
    const host = load(html);
    const root = host.shadowRoot!;
    const report = observeHydration(root);

    expect(html).toContain('<p class="false">a</p><b class="true">b</b><i part="false">c</i><u class="p q" part="p q">d</u><s>e</s>');

    onServer = false;
    tags.define();

    expect(report().mismatches).toEqual([]);
    expect(console.warn).not.toHaveBeenCalled();

    (host as unknown as Tags).active.set(true);
    await flush();
    expect(root.innerHTML).toContain('<p class="on">a</p><b class="false">b</b><i part="true">c</i>');
  });

  it('adopts the texts of the items of a @for whose last interpolation is empty', async () => {
    /**
     * The names of some tags, some of which have none.
     */
    class Names extends CustomElement {
      public names = signal<(string | undefined)[]>(['', 'b', undefined, 'd']);
    }
    const names = await register('names', Names, () => '<p>@for (name of names(); track $index) {, { name }}</p>', ['names']);
    const host = load(await renderToString(names.Server));
    const paragraph = host.shadowRoot!.querySelector('p')!;
    const first = paragraph.childNodes[2];
    const report = observeHydration(host.shadowRoot!);

    onServer = false;
    names.define();

    expect(report().mismatches).toEqual([]);
    expect(first.isConnected).toBe(true);
    expect(paragraph.textContent).toBe(', , b, , d');

    (host as unknown as Names).names.set(['a', '', 'c', 'd']);
    await flush();
    expect(paragraph.textContent).toBe(', a, , c, d');
  });

  it('writes a static class or part laid out with spaces and line breaks as the browser does, whatever the tag binds beside it', async () => {
    /**
     * Elements whose static class and part, or an empty one, are beside every other kind of binding.
     */
    class Laid extends CustomElement {
      public shown = signal(true);
    }
    const laid = await register('laid', Laid, () => [
      '<b class="\n  a\n  b\n" part="p  q">0</b>',
      '<b class="\n  a\n  b\n" part="{ shown() }">1</b>',
      '<b class="\n  a\n  b\n" style.color="{ shown() ? \'red\' : null }">2</b>',
      '<b class="\n  a\n  b\n" @if (shown()) { title="q" }>3</b>',
      '<b class="\n  a\n  b\n" @if (shown()) { class.c="{ true }" }>4</b>',
      '<b class.on="{ shown() }" part="p  q">5</b>',
      '<b class.on="{ shown() }" part="">6</b>',
      '<b class="" part=" ">7</b>'
    ].join(''), ['shown']);
    const html = await renderToString(laid.Server);
    const root = load(html).shadowRoot!;
    const report = observeHydration(root);

    onServer = false;
    laid.define();

    expect(report().mismatches).toEqual([]);
    expect([...root.querySelectorAll('b')].map(element => [element.getAttribute('class'), element.getAttribute('part')])).toEqual([
      ['a b', 'p q'], ['a b', 'true'], ['a b', null], ['a b', null], ['a b c', null], ['on', 'p q'], ['on', null], [null, null]
    ]);
  });

  it('leaves out on the server the attributes bound to null or undefined, as the browser does, which adopts them without writing', async () => {
    /**
     * A hint shown in the title of two elements only while there is one, the second one toggling a class.
     */
    class Hint extends CustomElement {
      public hint = signal<string | null>(null);
      public missing = undefined;
    }
    const hint = await register('hint', Hint, () => '<p title="{ hint() }" data-note="{ missing }">p</p><b title="{ hint() }" class.on="{ hint() }">b</b>', ['hint']);
    const html = await renderToString(hint.Server);
    const host = load(html);
    const root = host.shadowRoot!;
    const report = observeHydration(root);

    expect(html).toContain('<p>p</p><b>b</b>');

    onServer = false;
    hint.define();

    expect(report().mismatches).toEqual([]);
    expect(console.warn).not.toHaveBeenCalled();

    (host as unknown as Hint).hint.set('more');
    await flush();
    expect(Array.from(root.querySelectorAll('p, b')).map(element => element.getAttribute('title'))).toEqual(['more', 'more']);

    (host as unknown as Hint).hint.set(null);
    await flush();
    expect(Array.from(root.querySelectorAll('p, b')).map(element => element.hasAttribute('title'))).toEqual([false, false]);
  });

  it('hydrates a component whose class is defined after the component rendering it, once it is defined', async () => {
    /**
     * A card rendering a badge, whose class the browser defines later.
     */
    class Card extends CustomElement { }
    const badge = await registerBadge();
    const card = await register('card', Card, tag => `<${tag('badge')} label="Lazy"></${tag('badge')}>`);
    const host = load(await renderToString(card.Server));
    Badge.seen.length = 0;
    const element = host.shadowRoot!.firstElementChild!;
    const label = element.shadowRoot!.querySelector('span')!.lastChild;

    card.define();

    expect(Badge.seen).toEqual([]);

    badge.define();

    expect(host.shadowRoot!.firstElementChild).toBe(element);
    expect(element.shadowRoot!.querySelector('span')!.lastChild).toBe(label);
    expect(Badge.seen).toHaveLength(1);
  });

  it('sets the inputs of a component whose class is not defined yet as its properties, which it reads once defined', async () => {
    /**
     * A card rendering a badge, whose class the browser defines later.
     */
    class Card extends CustomElement {
      public name = signal('Ada');
    }
    const badge = await registerBadge();
    const card = await register('card', Card, tag => `<${tag('badge')} label="{ name() }"></${tag('badge')}>`, ['name'], undefined, badgeCache);
    const host = load(await renderToString(card.Server));
    Badge.seen.length = 0;
    const element = host.shadowRoot!.firstElementChild!;

    card.define();
    badge.define();

    expect(host.shadowRoot!.firstElementChild).toBe(element);
    expect(Badge.seen).toEqual(['Ada']);
    expect(element.hasAttribute('label')).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('records the events on a component declaring a trigger while its class is not defined yet, replaying them once it is', async () => {
    class Waiting extends CustomElement {
      public count = signal(0);
      public add(): void {
        this.count.set(this.count() + 1);
      }
    }
    Object.defineProperty(Waiting, Symbol.for('Symbol.metadata'), { value: { hydrate: 'interaction' } });
    const waiting = await register('waiting', Waiting, () => '<button (click)="add()">{ count() }</button>', ['count']);
    const card = await register('card', class extends CustomElement { }, tag => `<${tag('waiting')}></${tag('waiting')}>`);
    const host = load(await renderToString(card.Server));

    card.define();
    const button = host.shadowRoot!.firstElementChild!.shadowRoot!.querySelector('button')!;
    button.click();
    waiting.define();
    await new Promise(resolve => setTimeout(resolve));

    expect(button.textContent).toBe('1');
  });

  it.each([
    ['before', true],
    ['after', false]
  ])('sets the inputs declaring an alias by the name of their property, one named like the alias of the other, its class defined %s the component rendering it', async (_when, first) => {
    /**
     * A component whose input named `value` is bound as `initialValue`, the alias `value` naming another one.
     */
    class Crossed extends CustomElement {
      public declare internalValue: () => string;
      public declare value: () => string;

      constructor() {
        super();
        initInternalValue(this);
        initValue(this);
      }
    }
    const initInternalValue = declareInput(Crossed, 'internalValue', '', 'value');
    const initValue = declareInput(Crossed, 'value', '', 'initialValue');

    /**
     * A card rendering the component.
     */
    class Card extends CustomElement {
      public text = signal('b');
    }
    const crossed = await register('crossed', Crossed, () => '<i>{ internalValue() }</i><b>{ value() }</b>', ['internalValue', 'value']);
    const card = await register('card', Card, tag => `<${tag('crossed')} value="a" initialValue="{ text() }"></${tag('crossed')}>`, ['text']);
    const host = load(await renderToString(card.Server));
    const element = host.shadowRoot!.firstElementChild! as Crossed;
    expect(element.shadowRoot!.innerHTML).toBe('<i><!---->a</i><b><!---->b</b>');

    if (first) {
      crossed.define();
      card.define();
    } else {
      card.define();
      crossed.define();
    }

    expect(element.internalValue()).toBe('a');
    expect(element.value()).toBe('b');
    expect(element.hasAttribute('value')).toBe(false);
    expect(element.hasAttribute('initialValue')).toBe(false);

    (host as Card).text.set('c');
    await flush();

    expect(element.value()).toBe('c');
    expect(element.internalValue()).toBe('a');
    expect(element.shadowRoot!.innerHTML).toBe('<i>a</i><b>c</b>');
    expect(console.warn).not.toHaveBeenCalled();
  });

  describe('the last block of its parent', () => {
    /**
     * A shelf whose blocks are the last nodes of their elements, but the one of the paragraph.
     */
    class Shelf extends CustomElement {
      public show = signal(true);
      public kind = signal('a');
      public items = signal(['a', 'b', 'c']);
      public rows = signal([{ id: 1, on: true }, { id: 2, on: false }]);
    }

    const shelfTemplate = () => [
      '<section>@if (show()) {<b>yes</b>@switch (kind()) { @case (\'a\') {<i>a</i>} @default {<i>other</i>} }} @else {<s>no</s>}</section>',
      '<ul>@for (item of items(); track item) {<li>{ item }</li>}</ul>',
      '<ol>@for (row of rows(); track row.id) {<li><span>@if (row.on) {<b>on</b>} @else {<s>off</s>}</span></li>}</ol>',
      '<p>@if (show()) {<i>a</i>} tail</p>'
    ].join('');

    /**
     * Lists the comments left in a tree.
     */
    const comments = (root: Node) => {
      const found = new Array<string>();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        found.push((node as Comment).data);
      }

      return found;
    };

    it('is written without closing marker, adopted without anchor and without warnings, and renders its updates where it is', async () => {
      const shelf = await register('shelf', Shelf, shelfTemplate, ['show', 'kind', 'items', 'rows']);
      const html = await renderToString(shelf.Server);
      const host = load(html) as Shelf;
      const root = host.shadowRoot!;

      expect(html).toContain('<section><!--xd-if:0--><b>yes</b><!--xd-switch:0--><i>a</i></section>');
      expect(html).not.toContain('<!--/xd-for-->');
      expect(html).toContain('<span><!--xd-if:1--><s>off</s></span>');
      expect(html).toContain('<p><!--xd-if:0--><i>a</i><!--/xd-if--> tail</p>');

      shelf.define();
      const [a, b, c] = Array.from(root.querySelectorAll('ul > li'));
      const [first, second] = Array.from(root.querySelectorAll('ol > li'));

      expect(console.warn).not.toHaveBeenCalled();
      // The block of the paragraph, followed by a text, keeps its anchor
      expect(comments(root)).toEqual(['/xd-if']);
      expect(root.innerHTML).toBe('<section><b>yes</b><i>a</i></section><ul><li>a</li><li>b</li><li>c</li></ul><ol><li><span><b>on</b></span></li><li><span><s>off</s></span></li></ol><p><i>a</i><!--/xd-if--> tail</p>');

      host.kind.set('z');
      await flush();
      expect(root.querySelector('section')!.innerHTML).toBe('<b>yes</b><i>other</i>');

      host.show.set(false);
      await flush();
      expect(root.querySelector('section')!.innerHTML).toBe('<s>no</s>');
      expect(root.querySelector('p')!.innerHTML).toBe('<!--/xd-if--> tail');

      host.show.set(true);
      await flush();
      expect(root.querySelector('section')!.innerHTML).toBe('<b>yes</b><i>other</i>');
      expect(root.querySelector('p')!.innerHTML).toBe('<i>a</i><!--/xd-if--> tail');

      // happy-dom has no moveBefore: it moves the node as insertBefore does
      Object.assign(Element.prototype, { moveBefore: Node.prototype.insertBefore });
      host.items.set(['c', 'a', 'd']);
      await flush();
      const items = Array.from(root.querySelectorAll('ul > li'));
      expect(items.map(item => item.textContent)).toEqual(['c', 'a', 'd']);
      expect(items[0]).toBe(c);
      expect(items[1]).toBe(a);
      expect(items).not.toContain(b);

      host.items.set([]);
      await flush();
      expect(root.querySelector('ul')!.innerHTML).toBe('');
      host.items.set(['x', 'y']);
      await flush();
      expect(root.querySelector('ul')!.innerHTML).toBe('<li>x</li><li>y</li>');

      // The rows move with the block of their cell, which has no anchor of its own
      host.rows.set([{ id: 2, on: true }, { id: 1, on: false }]);
      await flush();
      const rows = Array.from(root.querySelectorAll('ol > li'));
      expect(rows).toEqual([second, first]);
      expect(root.querySelector('ol')!.innerHTML).toBe('<li><span><b>on</b></span></li><li><span><s>off</s></span></li>');
      expect(comments(root)).toEqual(['/xd-if']);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('has no anchor in a page rendered in the browser either', async () => {
      const shelf = await register('shelf', Shelf, shelfTemplate, ['show', 'kind', 'items', 'rows']);
      shelf.define();

      const host = document.body.appendChild(document.createElement(tag('client', 'shelf'))) as Shelf;

      expect(host.shadowRoot!.innerHTML).toBe('<section><b>yes</b><i>a</i></section><ul><li>a</li><li>b</li><li>c</li></ul><ol><li><span><b>on</b></span></li><li><span><s>off</s></span></li></ol><p><i>a</i><!--if--> tail</p>');
      host.show.set(false);
      await flush();
      expect(host.shadowRoot!.querySelector('section')!.innerHTML).toBe('<s>no</s>');
    });

    /**
     * Widgets whose every block is the last node of its element.
     */
    class Widgets extends CustomElement {
      public hits = signal(0);
      public allow = signal(true);

      public risky(): string {
        return 'ok';
      }

      public hit(): void {
        this.hits.update(hits => hits + 1);
      }
    }

    const widgetsTemplate = () => [
      '<div>@try {<b>{ risky() }</b>} @catch (error) {<i>{ error.message }</i>}</div>',
      '<div>@defer (interaction) {<b>content</b>} @placeholder {<button>load</button>}</div>',
      '<div>@hydrate (interaction) {<button (click)="hit()">{ hits() }</button>}</div>',
      '<div>@client {<b>client</b>} @placeholder {<i>wait</i>}</div>',
      '<div><b *later(allow="{ allow() }")>late</b></div>'
    ].join('');

    it('closes no @try, @defer, @hydrate, @client and structural element with a marker, and adopts them without anchor', async () => {
      const widgets = await register('widgets', Widgets, widgetsTemplate, ['hits', 'allow']);
      const html = await renderToString(widgets.Server);
      const host = load(html) as Widgets;
      const root = host.shadowRoot!;
      const [, deferred, hydrated, , structural] = Array.from(root.children);

      expect(html).not.toMatch(/<!--\/xd-/);
      const button = hydrated.querySelector('button')!;

      widgets.define();
      await flush();

      expect(console.warn).not.toHaveBeenCalled();
      // The content of the @hydrate, inert until its trigger fires, keeps the separator of its text
      expect(root.innerHTML).toBe('<div><b>ok</b></div><div><button>load</button></div><div><button><!---->0</button></div><div><b>client</b></div><div><b>late</b></div>');

      deferred.querySelector('button')!.click();
      await flush();
      expect(deferred.innerHTML).toBe('<b>content</b>');

      button.click();
      expect(hydrated.querySelector('button')).toBe(button);
      await flush();
      expect(host.hits()).toBe(1);
      expect(hydrated.innerHTML).toBe('<button>1</button>');

      host.allow.set(false);
      await flush();
      expect(structural.innerHTML).toBe('');
      host.allow.set(true);
      await flush();
      expect(structural.innerHTML).toBe('<b>late</b>');
      expect(comments(root)).toEqual([]);
      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  describe('@hydrate', () => {
    /**
     * A shop whose buying part hydrates at the first interaction.
     */
    class Shop extends CustomElement {
      public bought = 0;
      public open = signal(false);

      public buy(): void {
        this.bought++;
      }
    }

    const shopTemplate = (tag: (name: string) => string) => [
      '<h2>Shop</h2>',
      `@hydrate (interaction) {<button (click)="buy()">Buy</button><${tag('badge')} label="Sale"></${tag('badge')}>@if (open()) {<p>Open</p>}}`,
      '<footer>end</footer>'
    ].join('');

    it('leaves the content the server rendered inert, then adopts it at the first interaction, which it replays', async () => {
      const badge = await registerBadge();
      const shop = await register('shop', Shop, shopTemplate, ['open']);
      const host = load(await renderToString(shop.Server));
      Badge.seen.length = 0;
      const root = host.shadowRoot!;
      const button = root.querySelector('button')!;
      const element = root.querySelector(tag('client', 'badge'))!;

      badge.define();
      shop.define();

      expect(Badge.seen).toEqual([]);
      button.click();

      expect(root.querySelector('button')).toBe(button);
      expect(root.querySelector(tag('client', 'badge'))).toBe(element);
      expect(Badge.seen).toEqual(['Sale']);
      await flush();
      expect((host as Shop).bought).toBe(1);
      expect(root.innerHTML).toBe(`<h2>Shop</h2><button>Buy</button><${tag('client', 'badge')}></${tag('client', 'badge')}><!--/xd-if--><!--/xd-h--><footer>end</footer>`);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders, once hydrated, what the state changed while it waited, without warnings', async () => {
      const badge = await registerBadge();
      const shop = await register('shop', Shop, shopTemplate, ['open']);
      const host = load(await renderToString(shop.Server));
      const root = host.shadowRoot!;

      badge.define();
      shop.define();
      (host as Shop).open.set(true);
      await flush();
      expect(root.querySelector('p')).toBeNull();
      root.querySelector('button')!.click();

      expect(root.querySelector('p')!.textContent).toBe('Open');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('gives an element, once hydrated, only what the branches its conditions select now write, not what the server wrote for the others', async () => {
      class Offer extends CustomElement {
        public locked = signal(true);
        public step = signal(1);
      }
      const offer = await register('offer', Offer, () => [
        '@hydrate (interaction) {',
        '<button @if (locked()) { disabled title="Locked" class="locked off" style="color: red; top: 1px" part="lock" } @else { data-free class="off" }>Buy</button>',
        '<b class="base on" style="color: blue" @if (locked()) { class.on="{ step() > 0 }" style.color="{ `red` }" }>b</b>',
        '<img src="/a.png" alt="" @if (locked()) { width="1" height="2" } @else { width="1" } />',
        '<i @switch (step()) { @case (1) { title="one" } @case (2) { lang="{ `it` }" @if (locked()) { hidden } @else { dir="ltr" } } }>i</i>',
        '<u @if (!locked()) { title="free" }>u</u>',
        '<s @if (locked()) { class="lost" }>s</s>',
        '}'
      ].join(''), ['locked', 'step']);
      const host = load(await renderToString(offer.Server)) as Offer;
      const root = host.shadowRoot!;
      offer.define();
      expect(root.querySelector('button')!.disabled).toBe(true);
      const image = root.querySelector('img')!;
      const written = vi.spyOn(image, 'setAttribute');

      root.querySelector('s')!.removeAttribute('class');
      host.locked.set(false);
      host.step.set(2);
      await flush();
      root.querySelector('i')!.click();

      expect(root.querySelector('button')!.outerHTML).toBe('<button class="off" data-free="">Buy</button>');
      expect(root.querySelector('b')!.outerHTML).toBe('<b class="base on" style="color: blue;">b</b>');
      expect(image.outerHTML).toBe('<img src="/a.png" alt="" width="1">');
      expect(written).not.toHaveBeenCalled();
      expect(root.querySelector('i')!.outerHTML).toBe('<i lang="it" dir="ltr">i</i>');
      expect(root.querySelector('u')!.outerHTML).toBe('<u title="free">u</u>');
      expect(root.querySelector('s')!.outerHTML).toBe('<s>s</s>');

      host.locked.set(true);
      await flush();
      expect(root.querySelector('button')!.disabled).toBe(true);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders the content at once in a page rendered in the browser, whatever its triggers', async () => {
      const badge = await registerBadge();
      const shop = await register('shop', Shop, shopTemplate, ['open']);
      badge.define();
      shop.define();
      const host = document.body.appendChild(document.createElement(tag('client', 'shop')));

      expect(host.shadowRoot!.innerHTML).toBe(`<h2>Shop</h2><button>Buy</button><${tag('client', 'badge')}></${tag('client', 'badge')}><!--if--><!--hydrate--><footer>end</footer>`);
      expect(Badge.seen).toEqual(['Sale']);
    });

    it('leaves the content of a @hydrate (never) as the HTML of the server, its component not defined and its links working', async () => {
      const shop = await register('shop', Shop, name => `<h2>Shop</h2>@hydrate (never) {<a href="#x" (click)="buy()">Buy</a><${name('badge')} label="Sale"></${name('badge')}>}<footer>end</footer>`);
      const badge = await registerBadge();
      const host = load(await renderToString(shop.Server));
      Badge.seen.length = 0;
      const root = host.shadowRoot!;
      const link = root.querySelector('a')!;
      const html = root.innerHTML;

      shop.define();
      const clicks = vi.fn((event: Event) => event.preventDefault());
      root.addEventListener('click', clicks);
      link.click();
      await flush();

      // As any block, it consumes its opening marker
      expect(root.innerHTML).toBe(html.replace('<!--xd-h-->', ''));
      expect(root.querySelector('a')).toBe(link);
      expect(clicks).toHaveBeenCalledOnce();
      expect((host as Shop).bought).toBe(0);
      expect(customElements.get(tag('client', 'badge'))).toBeUndefined();
      expect(console.warn).not.toHaveBeenCalled();

      badge.define();

      expect(Badge.seen).toEqual([]);
    });

    it('renders the content of a @hydrate (never) in a page rendered in the browser', async () => {
      const shop = await register('shop', Shop, () => '@hydrate (never) {<button (click)="buy()">Buy</button>}');
      shop.define();

      const host = document.body.appendChild(document.createElement(tag('client', 'shop'))) as unknown as Shop;
      host.shadowRoot!.querySelector('button')!.click();

      expect(host.bought).toBe(1);
    });
  });

  describe('@try', () => {
    /**
     * A profile whose city cannot be read on the sides `failOn` lists.
     */
    class Profile extends CustomElement {
      public static failOn: Array<'server' | 'client'> = [];
      public clicks = 0;
      public failing = Profile.failOn.includes(onServer ? 'server' : 'client');

      public city(): string {
        if (this.failing) {
          throw new Error(onServer ? 'Server failed' : 'Browser failed');
        }

        return 'Rome';
      }

      public add(): void {
        this.clicks++;
      }
    }

    const profileTemplate = () => '<h2>Profile</h2>@try {<p>{ city() }</p><button (click)="add()">Add</button>} @catch (error) {<i>{ error.message }</i>}<footer>end</footer>';

    /**
     * Renders the profile on the server, then defines it in the browser, failing on the sides given.
     */
    const hydrateProfile = async (...failOn: Array<'server' | 'client'>) => {
      Profile.failOn = failOn;
      const profile = await register('profile', Profile, profileTemplate);
      const html = await renderToString(profile.Server);
      const host = load(html) as Profile;
      const root = host.shadowRoot!;
      const server = { heading: root.querySelector('h2'), footer: root.querySelector('footer'), p: root.querySelector('p'), i: root.querySelector('i') };
      onServer = false;
      profile.define();
      return { html, host, root, server };
    };

    it('adopts the content the server rendered, its listeners bound to its nodes', async () => {
      const { html, host, root, server } = await hydrateProfile();

      expect(html).toContain('<!--xd-t:0--><p><!---->Rome</p><button>Add</button><!--/xd-t-->');
      expect(root.innerHTML).toBe('<h2>Profile</h2><p>Rome</p><button>Add</button><!--/xd-t--><footer>end</footer>');
      expect(root.querySelector('p')).toBe(server.p);
      root.querySelector('button')!.click();
      expect(host.clicks).toBe(1);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders the @catch when the content throws in the browser only, with a warning, adopting what surrounds the block', async () => {
      const { root, server } = await hydrateProfile('client');

      expect(root.innerHTML).toBe('<h2>Profile</h2><i>Browser failed</i><!--/xd-t--><footer>end</footer>');
      expect(root.querySelector('h2')).toBe(server.heading);
      expect(root.querySelector('footer')).toBe(server.footer);
      expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'profile')}> <!--xd-t:0--> where the browser renders <!--xd-t:1-->, which it renders again`);
    });

    it.each([
      ['@if', '<h2>Profile</h2>', '@if (clicks === 0) {<p>{ city() }</p>}'],
      ['@for', '', '@for (name of [\'Ann\', \'Bo\']; track name) {<p>{ name }{ name === \'Bo\' ? city() : \'\' }</p>}']
    ])('renders the @catch when the last node of a nested %s throws in the browser only, removing what the server rendered after it', async (_block, before, nested) => {
      const profile = await register('nested-profile', Profile, () => `${before}@try {${nested}<span>after</span>} @catch (error) {<i>{ error.message }</i>}<footer>end</footer>`);
      Profile.failOn = ['client'];
      const host = load(await renderToString(profile.Server));
      onServer = false;
      profile.define();

      expect(host.shadowRoot!.innerHTML).toBe(`${before}<i>Browser failed</i><!--/xd-t--><footer>end</footer>`);
    });

    it.each([
      ['a branch of an @if rendered inline', '@if (clicks === 0) {<b>x</b>{ city() }<s>y</s>}'],
      ['a branch of an @if with a scope', '@if (clicks === 0) {@let z = 1;<b>x{ z }</b>{ city() }<s>y</s>}'],
      ['a branch of a @switch', '@switch (clicks) {@case (0) {<b>x</b>{ city() }<s>y</s>}}'],
      ['a row of a @for', '@for (name of [\'Ann\', \'Bo\']; track name) {<b>{ name }</b>{ name === \'Bo\' ? city() : \'\' }<s>y</s>}'],
      ['an instance of a template', '@render row()']
    ])('renders the @catch when %s throws in the browser only before other nodes, removing the ones the server rendered', async (_block, nested) => {
      const profile = await register('nested-profile', Profile, () => `<template row()><b>x</b>{ city() }<s>y</s></template><h2>H</h2>@try {${nested}<span>after</span>} @catch (error) {<i>{ error.message }</i>}<footer>end</footer>`);
      Profile.failOn = ['client'];
      const host = load(await renderToString(profile.Server));
      onServer = false;
      profile.define();

      expect(host.shadowRoot!.innerHTML).toBe('<h2>H</h2><i>Browser failed</i><!--/xd-t--><footer>end</footer>');
    });

    it('renders the content again from scratch, without warnings, where the server rendered the @catch, whose error does not reach the browser', async () => {
      const { html, host, root, server } = await hydrateProfile('server');

      expect(html).toContain('<!--xd-t:1--><i><!---->Server failed</i><!--/xd-t-->');
      expect(root.innerHTML).toBe('<h2>Profile</h2><p>Rome</p><button>Add</button><!--/xd-t--><footer>end</footer>');
      expect(root.querySelector('footer')).toBe(server.footer);
      root.querySelector('button')!.click();
      expect(host.clicks).toBe(1);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('creates the @catch again, with the error of the browser, where both sides throw', async () => {
      const { root, server } = await hydrateProfile('server', 'client');

      expect(root.innerHTML).toBe('<h2>Profile</h2><i>Browser failed</i><!--/xd-t--><footer>end</footer>');
      expect(root.querySelector('i')).not.toBe(server.i);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders the @catch in a page rendered in the browser when the content throws', async () => {
      Profile.failOn = ['client'];
      onServer = false;
      const profile = await register('profile', Profile, profileTemplate);
      profile.define();

      const host = document.body.appendChild(document.createElement(tag('client', 'profile')));

      expect(host.shadowRoot!.innerHTML).toBe('<h2>Profile</h2><i>Browser failed</i><!--try--><footer>end</footer>');
    });

    describe('a child component', () => {
      /**
       * A card throwing in the hook `failIn` names, on the sides `failOn` lists, counting the times it is destroyed.
       */
      class Card extends CustomElement {
        public static failIn: 'constructor' | 'onInit' | 'render' = 'onInit';
        public static failOn: Array<'server' | 'client'> = [];
        public static destroyed = 0;

        constructor() {
          super();
          Card.fail('constructor');
        }

        public onInit(): void {
          Card.fail('onInit');
        }

        public static fail(hook: typeof Card.failIn): void {
          if (Card.failIn === hook && Card.failOn.includes(onServer ? 'server' : 'client')) {
            throw new Error(`${hook} failed on the ${onServer ? 'server' : 'browser'}`);
          }
        }

        public heading(): string {
          Card.fail('render');
          return 'Card';
        }

        public onDestroy(): void {
          Card.destroyed++;
        }
      }

      /**
       * A card rendering without errors, counted with the cards destroyed.
       */
      class Fine extends CustomElement {
        public onDestroy(): void {
          Card.destroyed++;
        }
      }

      /**
       * Registers a page rendering in a @try a card rendering without errors, then a card throwing as given.
       */
      const registerCards = async (failIn: typeof Card.failIn, ...failOn: Array<'server' | 'client'>) => {
        Object.assign(Card, { failIn, failOn, destroyed: 0 });
        const fine = await register('fine', Fine, () => '<u>Fine</u>');
        const card = await register('card', Card, () => '<b>{ heading() }</b>');
        const page = await register('page', CustomElement, name => `<h2>Cards</h2>@try {<${name('fine')} /><${name('card')} />} @catch (error) {<i>{ error.message }</i>}<footer>end</footer>`);
        return { page, define: () => { fine.define(); card.define(); page.define(); } };
      };

      it('catches the error of its onInit thrown in the browser only, with a warning, removing the components the content rendered', async () => {
        const { page, define } = await registerCards('onInit', 'client');
        const html = await renderToString(page.Server);
        const root = load(html).shadowRoot!;
        const footer = root.querySelector('footer');
        onServer = false;

        define();

        expect(html).toContain('<!--xd-t:0-->');
        expect(root.innerHTML).toBe('<h2>Cards</h2><i>onInit failed on the browser</i><!--/xd-t--><footer>end</footer>');
        expect(root.querySelector('footer')).toBe(footer);
        expect(Card.destroyed).toBe(2);
        expect(console.warn).toHaveBeenCalledWith(`Xaendar: the server rendered in <${tag('client', 'page')}> <!--xd-t:0--> where the browser renders <!--xd-t:1-->, which it renders again`);
      });

      it('catches the error of its constructor on both sides, the browser creating the @catch again without warnings', async () => {
        const { page, define } = await registerCards('constructor', 'server', 'client');
        const html = await renderToString(page.Server);
        const root = load(html).shadowRoot!;
        onServer = false;

        define();

        expect(html).toContain('<!--xd-t:1--><i><!---->constructor failed on the server</i><!--/xd-t-->');
        expect(root.innerHTML).toBe('<h2>Cards</h2><i>constructor failed on the browser</i><!--/xd-t--><footer>end</footer>');
        expect(console.warn).not.toHaveBeenCalled();
      });

      it('catches the error of its first render in a page rendered in the browser, disposing what it rendered', async () => {
        const { define } = await registerCards('render', 'client');
        onServer = false;
        define();

        const host = document.body.appendChild(document.createElement(tag('client', 'page')));

        expect(host.shadowRoot!.innerHTML).toBe('<h2>Cards</h2><i>render failed on the browser</i><!--try--><footer>end</footer>');
        expect(Card.destroyed).toBe(2);
      });

      it('reports the error of its onInit thrown in the browser outside of a @try, the page hydrating what follows it', async () => {
        /**
         * A page counting its clicks.
         */
        class Counter extends CustomElement {
          public clicks = 0;

          public add(): void {
            this.clicks++;
          }
        }

        Object.assign(Card, { failIn: 'onInit', failOn: ['client'], destroyed: 0 });
        const card = await register('lone-card', Card, () => '<b>{ heading() }</b>');
        const page = await register('counter', Counter, name => `<header><${name('lone-card')} /></header><button (click)="add()">Add</button>`);
        const host = load(await renderToString(page.Server)) as Counter;
        onServer = false;
        // The way `reportError` reports: an error thrown in a microtask
        const reported = new Array<unknown>();
        const queueMicrotask = globalThis.queueMicrotask;
        vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queueMicrotask(() => {
          try {
            callback();
          } catch (error) {
            reported.push(error);
          }
        }));

        card.define();
        page.define();
        host.shadowRoot!.querySelector('button')!.click();
        await Promise.resolve();

        expect(host.clicks).toBe(1);
        expect(reported).toEqual([new Error('onInit failed on the browser')]);
      });

      it('catches the error of its constructor in a page rendered in the browser', async () => {
        const { define } = await registerCards('constructor', 'client');
        onServer = false;
        define();

        const host = document.body.appendChild(document.createElement(tag('client', 'page')));

        expect(host.shadowRoot!.innerHTML).toBe('<h2>Cards</h2><i>constructor failed on the browser</i><!--try--><footer>end</footer>');
        expect(Card.destroyed).toBe(1);
      });
    });
  });

  describe('@client', () => {
    /**
     * An alert whose button exists only in the browser, recording what `afterRender` finds.
     */
    class Alert extends CustomElement {
      public rings = 0;
      public open = signal(true);
      public found: Element | null = null;

      public afterRender(): void {
        this.found = this.shadowRoot!.querySelector('button');
      }

      public ring(): void {
        this.rings++;
      }
    }

    const alertTemplate = () => '<h2>Alert</h2>@client {<button (click)="ring()">Ring</button>} @placeholder {<p>Wait</p>text}<footer>end</footer>';

    it('writes only its markers and its placeholder on the server, not the code of the content', async () => {
      const alert = await register('alert', Alert, alertTemplate);
      const noPlaceholder = await register('bare', Alert, () => '<h2>Bare</h2>@client {<button></button>}');

      expect(await renderToString(alert.Server)).toContain('<h2>Alert</h2><!--xd-c--><p>Wait</p>text<!--/xd-c--><footer>end</footer>');
      // The last node of the shadow root has no closing marker
      expect(await renderToString(noPlaceholder.Server)).toContain('<h2>Bare</h2><!--xd-c--></template>');
    });

    it('creates the content while the component hydrates, in place of the placeholder, adopting what surrounds it without warnings', async () => {
      const alert = await register('alert', Alert, alertTemplate);
      const host = load(await renderToString(alert.Server)) as Alert;
      const root = host.shadowRoot!;
      const heading = root.querySelector('h2');
      const footer = root.querySelector('footer');

      alert.define();

      expect(root.innerHTML).toBe('<h2>Alert</h2><button>Ring</button><!--/xd-c--><footer>end</footer>');
      expect(root.querySelector('h2')).toBe(heading);
      expect(root.querySelector('footer')).toBe(footer);
      expect(host.found).toBe(root.querySelector('button'));
      expect(console.warn).not.toHaveBeenCalled();

      root.querySelector('button')!.click();

      expect(host.rings).toBe(1);
    });

    it('renders the content at once in a page rendered in the browser, never its placeholder', async () => {
      const alert = await register('alert', Alert, alertTemplate);
      alert.define();

      const host = document.body.appendChild(document.createElement(tag('client', 'alert')));

      expect(host.shadowRoot!.innerHTML).toBe('<h2>Alert</h2><button>Ring</button><!--client--><footer>end</footer>');
    });

    it('creates the content in a block rendered again, as any other part of it', async () => {
      const alert = await register('alert', Alert, () => '@if (open()) {@client {<button>Ring</button>} @placeholder {<p>Wait</p>}}', ['open']);
      const host = load(await renderToString(alert.Server)) as Alert;
      const root = host.shadowRoot!;
      alert.define();
      expect(root.innerHTML).toBe('<button>Ring</button>');

      host.open.set(false);
      await flush();
      expect(root.querySelector('button')).toBeNull();

      host.open.set(true);
      await flush();

      expect(root.querySelector('button')).not.toBeNull();
      expect(root.querySelector('p')).toBeNull();
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('keeps the placeholder until the @hydrate holding it hydrates', async () => {
      const alert = await register('alert', Alert, () => '@hydrate (interaction) {<div>@client {<button>Ring</button>} @placeholder {<p>Wait</p>}</div>}');
      const host = load(await renderToString(alert.Server));
      const root = host.shadowRoot!;

      alert.define();
      expect(root.querySelector('p')).not.toBeNull();
      expect(root.querySelector('button')).toBeNull();

      root.querySelector('div')!.click();

      expect(root.querySelector('p')).toBeNull();
      expect(root.querySelector('button')).not.toBeNull();
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('keeps the placeholder until the trigger of the component holding it fires', async () => {
      class Waiting extends Alert { }
      Object.defineProperty(Waiting, Symbol.for('Symbol.metadata'), { value: { hydrate: 'interaction' } });
      const alert = await register('waiting', Waiting, () => '<div>@client {<button>Ring</button>} @placeholder {<p>Wait</p>}</div>');
      const host = load(await renderToString(alert.Server));
      const root = host.shadowRoot!;

      alert.define();
      expect(root.querySelector('p')).not.toBeNull();

      root.querySelector('div')!.click();

      expect(root.querySelector('p')).toBeNull();
      expect(root.querySelector('button')).not.toBeNull();
    });

    it('removes a component of the placeholder without running its hooks, even if its class is defined', async () => {
      const onDestroy = vi.fn();
      class Spinner extends CustomElement {
        public onDestroy = onDestroy;
      }
      const spinner = await register('spinner', Spinner, () => '<i>…</i>');
      const alert = await register('alert', Alert, name => `@client {<button>Ring</button>} @placeholder {<${name('spinner')}></${name('spinner')}>}`);
      const host = load(await renderToString(alert.Server));
      const element = host.shadowRoot!.querySelector(tag('client', 'spinner'))!;
      expect(element.shadowRoot!.innerHTML).toContain('<i>');

      spinner.define();
      alert.define();

      expect(element.isConnected).toBe(false);
      expect(host.shadowRoot!.querySelector('button')).not.toBeNull();
      expect(onDestroy).not.toHaveBeenCalled();
    });
  });

  describe('@defer', () => {
    /**
     * Comments shown once asked for, counting the times they are asked for.
     */
    class Comments extends CustomElement {
      public asked = 0;
      public count = signal(3);

      public ask(): void {
        this.asked++;
      }
    }

    const commentsTemplate = () => '<h2>Post</h2>@defer (interaction) {<ul><li>{ count() } comments</li></ul>} @placeholder {<button (click)="ask()">Show</button>} @loading {<i>Loading</i>}<footer>end</footer>';

    it('adopts the @placeholder the server rendered, its listeners bound, and creates the content at an interaction on it', async () => {
      const comments = await register('comments', Comments, commentsTemplate, ['count']);
      const html = await renderToString(comments.Server);
      const host = load(html) as Comments;
      const root = host.shadowRoot!;
      const button = root.querySelector('button')!;
      const footer = root.querySelector('footer');
      onServer = false;

      comments.define();
      expect(root.querySelector('button')).toBe(button);
      // The triggers are armed once the code rendering the block is done
      await flush();
      button.click();
      await flush();

      expect(html).toContain('<h2>Post</h2><!--xd-d--><button>Show</button><!--/xd-d--><footer>end</footer>');
      expect(host.asked).toBe(1);
      expect(root.innerHTML).toBe('<h2>Post</h2><ul><li>3 comments</li></ul><!--/xd-d--><footer>end</footer>');
      expect(root.querySelector('footer')).toBe(footer);
      host.count.set(4);
      await flush();
      expect(root.querySelector('li')!.textContent).toBe('4 comments');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders the @placeholder, then the content, in a page rendered in the browser', async () => {
      onServer = false;
      const comments = await register('comments', Comments, commentsTemplate, ['count']);
      comments.define();

      const host = document.body.appendChild(document.createElement(tag('client', 'comments')));
      expect(host.shadowRoot!.innerHTML).toBe('<h2>Post</h2><button>Show</button><!--defer--><footer>end</footer>');
      await flush();
      host.shadowRoot!.querySelector('button')!.click();
      await flush();

      expect(host.shadowRoot!.innerHTML).toBe('<h2>Post</h2><ul><li>3 comments</li></ul><!--defer--><footer>end</footer>');
    });
  });

  describe('@await', () => {
    it('adopts the content the server rendered for a resource whose value it transfers, then follows the resource', async () => {
      /**
       * A profile loading its user, on the server and in the browser.
       */
      class AwaitProfile extends CustomElement {
        public readonly user = resource(() => 1, () => Promise.resolve(onServer ? 'Ada' : 'Bob'), { owner: this, key: 'await-profile' });
      }
      const profile = await register('await-profile', AwaitProfile, () => '<h2>Profile</h2>@await (user) {<b>{ user() }</b>} @loading {<i>loading</i>}<footer>end</footer>', ['user']);
      const html = await renderToString(profile.Server);
      const host = load(html) as AwaitProfile;
      const bold = host.shadowRoot!.querySelector('b');
      onServer = false;

      profile.define();
      await flush();

      expect(html).toContain('<h2>Profile</h2><!--xd-a:0--><b><!---->Ada</b><!--/xd-a--><footer>end</footer>');
      expect(host.shadowRoot!.querySelector('b')).toBe(bold);
      expect(bold!.textContent).toBe('Ada');
      host.user.reload();
      await flush();
      expect(host.shadowRoot!.querySelector('b')).toBe(bold);
      expect(bold!.textContent).toBe('Bob');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('adopts the contents of the resources loaded one after the other, the params of one read from another', async () => {
      const loads = new Array<string>();
      /**
       * An account loading its user, then the orders of that user.
       */
      class AwaitAccount extends CustomElement {
        public readonly user = resource(() => 1, () => this.load('user', { id: 7, name: 'Ada' }), { owner: this, key: 'account-user' });
        public readonly orders = resource(() => this.user()?.id, () => this.load('orders', ['pen', 'ink']), { owner: this, key: id => `account-orders:${id}` });

        private load<Value>(name: string, value: Value): Promise<Value> {
          onServer || loads.push(name);
          return Promise.resolve(value);
        }
      }
      const account = await register('await-account', AwaitAccount, () => '@await (user) {<h1>{ user().name }</h1>} @loading {<i>loading</i>}@await (orders) {<p>{ orders().length }</p>} @loading {<i>loading</i>}', ['user', 'orders']);
      const html = await renderToString(account.Server);
      const host = load(html);
      const nodes = [...host.shadowRoot!.querySelectorAll('h1, p')];
      onServer = false;

      account.define();
      await flush();

      expect(nodes.map(node => node.textContent)).toEqual(['Ada', '2']);
      expect([...host.shadowRoot!.querySelectorAll('*')]).toEqual(nodes);
      expect(loads).toEqual([]);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('adopts the resources whose first run finds no params: declared before the one they read, or given them by onInit', async () => {
      const loads = new Array<string>();
      /**
       * An account whose orders are declared before the user they read, and whose notes get their params in `onInit`.
       */
      class AwaitLateParams extends CustomElement {
        public readonly orders = resource(() => this.user()?.id, () => this.load('orders', ['pen', 'ink']), { owner: this, key: id => `late-orders:${id}` });
        public readonly user = resource(() => 1, () => this.load('user', { id: 7, name: 'Ada' }), { owner: this, key: 'late-user' });
        public readonly page = signal<number | undefined>(undefined);
        public readonly notes = resource(() => this.page(), () => this.load('notes', ['a', 'b', 'c']), { owner: this, key: id => `late-notes:${id}` });

        public override onInit(): void {
          this.page.set(3);
        }

        private load<Value>(name: string, value: Value): Promise<Value> {
          onServer || loads.push(name);
          return Promise.resolve(value);
        }
      }
      const account = await register('await-late-params', AwaitLateParams, () => '@await (user) {<h1>{ user().name }</h1>} @loading {<i>loading</i>}@await (orders) {<p>{ orders().length }</p>} @loading {<i>loading</i>}@await (notes) {<b>{ notes().length }</b>} @loading {<i>loading</i>}', ['user', 'orders', 'notes']);
      const html = await renderToString(account.Server);
      const host = load(html);
      const nodes = [...host.shadowRoot!.querySelectorAll('h1, p, b')];
      onServer = false;

      account.define();
      await flush();

      expect(nodes.map(node => node.textContent)).toEqual(['Ada', '2', '3']);
      expect([...host.shadowRoot!.querySelectorAll('*')]).toEqual(nodes);
      expect(loads).toEqual([]);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('adopts the @error the server rendered with the error it transfers, as the last block of its parent', async () => {
      /**
       * A profile whose user fails to load.
       */
      class FailingProfile extends CustomElement {
        public readonly user = resource(() => 1, (): Promise<string> => Promise.reject(new Error('down')), { owner: this, key: 'await-failing' });
      }
      const profile = await register('await-failing', FailingProfile, () => '<section>@await (user) {<b>{ user() }</b>} @error (error) {<i>{ error.message }</i>}</section>', ['user']);
      const html = await renderToString(profile.Server);
      const host = load(html);
      const italic = host.shadowRoot!.querySelector('i');
      onServer = false;

      profile.define();
      await flush();

      expect(html).toContain('<section><!--xd-a:2--><i><!---->down</i></section>');
      expect(host.shadowRoot!.querySelector('i')).toBe(italic);
      expect(italic!.textContent).toBe('down');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders the @loading again, with a warning, for a resource without key loading again in the browser, then its content', async () => {
      /**
       * A profile whose user the page does not transfer.
       */
      class UnkeyedProfile extends CustomElement {
        public readonly user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this });
      }
      const profile = await register('await-unkeyed', UnkeyedProfile, () => '@await (user) {<b>{ user() }</b>} @loading {<i>loading</i>}<footer>end</footer>', ['user']);
      const host = load(await renderToString(profile.Server));
      const footer = host.shadowRoot!.querySelector('footer');
      onServer = false;

      profile.define();
      expect(host.shadowRoot!.innerHTML).toBe('<i>loading</i><!--/xd-a--><footer>end</footer>');
      expect(console.warn).toHaveBeenCalled();
      await flush();

      expect(host.shadowRoot!.innerHTML).toBe('<b>Ada</b><!--/xd-a--><footer>end</footer>');
      expect(host.shadowRoot!.querySelector('footer')).toBe(footer);
    });
  });

  describe('static components', () => {
    /**
     * An interactive component a static one renders, with an input.
     */
    class Counter extends CustomElement {
      public declare start: () => number;
      public clicks = signal(0);

      constructor() {
        super();
        initStart(this);
      }

      public add(): void {
        this.clicks.set(this.clicks() + 1);
      }
    }
    const initStart = declareInput(Counter, 'start', 0);

    /**
     * Compiles a static page for the server only, and renders it: the browser never gets its class.
     */
    async function renderStatic(name: string, template: (tag: (name: string) => string) => string, islands: string[]): Promise<Element> {
      const Static = class extends CustomElement { };
      customElements.define(tag('server', name), Static);
      _defineServerRender(Static, evaluate(await compileForServer(template(child => tag('server', child)), { signals: [], islands: new Set(islands.map(island => tag('server', island))) })));
      return load(await renderToString(Static));
    }

    it('leaves the static component as it is, the interactive one hydrating by itself from its inputs', async () => {
      const counter = await register('counter', Counter, () => '<button (click)="add()">{ start() + clicks() }</button>', ['start', 'clicks']);
      const host = await renderStatic('shell', name => `<p>Static</p><${name('counter')} start="{ 5 }"></${name('counter')}>`, ['counter']);
      const element = host.shadowRoot!.querySelector(tag('client', 'counter'))!;
      const button = element.shadowRoot!.querySelector('button')!;
      const paragraph = host.shadowRoot!.querySelector('p');

      counter.define();

      expect(customElements.get(tag('client', 'shell'))).toBeUndefined();
      expect(host.shadowRoot!.querySelector('p')).toBe(paragraph);
      expect(element.hasAttribute('data-xd-inputs')).toBe(false);
      expect(button.textContent).toBe('5');

      button.click();
      await flush();

      expect(element.shadowRoot!.querySelector('button')).toBe(button);
      expect(button.textContent).toBe('6');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('takes the inline style of an interactive component a static one renders from the <style> of the static one, which stays', async () => {
      const island = await register('styled-island', class extends CustomElement { }, () => '<i>i</i>');
      const host = await renderStatic('styled-shell', name => `<p style="color: red">p</p><${name('styled-island')} style.width.px="{ 3 }"></${name('styled-island')}>`, ['styled-island']);
      const element = host.shadowRoot!.lastElementChild!;
      expect(element.getAttribute('data-xd-style')).toBe('1');

      island.define();

      expect(element.getAttribute('style')).toBe('width: 3px;');
      expect(element.hasAttribute('data-xd-style')).toBe(false);
      expect(host.shadowRoot!.querySelector('p')!.getAttribute('data-xd-style')).toBe('0');
      expect(host.shadowRoot!.firstElementChild!.localName).toBe('style');
    });

    it('waits for the trigger of an interactive component a static one renders', async () => {
      class Waiting extends Counter { }
      Object.defineProperty(Waiting, Symbol.for('Symbol.metadata'), { value: { hydrate: 'interaction' } });
      const counter = await register('waiting', Waiting, () => '<button (click)="add()">{ clicks() }</button>', ['clicks']);
      const host = await renderStatic('shell', name => `<${name('waiting')}></${name('waiting')}>`, ['waiting']);
      const element = host.shadowRoot!.firstElementChild!;
      const button = element.shadowRoot!.querySelector('button')!;

      counter.define();
      expect((element as Waiting).clicks()).toBe(0);
      button.click();
      await flush();

      expect(button.textContent).toBe('1');
    });

    it('adopts a static component without a class in an interactive one, its light DOM included', async () => {
      const Static = class extends CustomElement { };
      customElements.define(tag('server', 'card'), Static);
      _defineServerRender(Static, evaluate(await compileForServer('<i>Card</i><slot></slot>', { signals: [] })));
      class Parent extends CustomElement {
        public clicks = 0;

        public add(): void {
          this.clicks++;
        }
      }
      const parent = await register('parent', Parent, name => `<${name('card')}><button (click)="add()">Add</button></${name('card')}>`);
      const host = load(await renderToString(parent.Server)) as Parent;
      const card = host.shadowRoot!.firstElementChild!;
      const button = card.querySelector('button')!;

      parent.define();
      button.click();

      expect(host.shadowRoot!.firstElementChild).toBe(card);
      expect(card.querySelector('button')).toBe(button);
      expect(card.shadowRoot!.innerHTML).toContain('<i>Card</i>');
      expect(host.clicks).toBe(1);
      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  it('waits for the trigger the @WebComponent of a component declares, replaying the events recorded meanwhile', async () => {
    /**
     * A toggle hydrating at the first interaction.
     */
    class Toggle extends CustomElement {
      public on = signal(false);

      public toggle(): void {
        this.on.set(!this.on());
      }
    }
    Object.defineProperty(Toggle, Symbol.for('Symbol.metadata'), { value: { hydrate: 'interaction' } });
    const toggle = await register('toggle', Toggle, () => '<button (click)="toggle()">{ on() ? \'on\' : \'off\' }</button>', ['on']);
    const page = await register('page', class extends CustomElement { }, tag => `<${tag('toggle')}></${tag('toggle')}>`);
    const host = load(await renderToString(page.Server));
    const element = host.shadowRoot!.firstElementChild!;
    const button = element.shadowRoot!.querySelector('button')!;

    expect(element.getAttribute('data-xd-hydrate')).toBe('interaction');
    toggle.define();
    page.define();
    await flush();
    expect(button.textContent).toBe('off');
    button.click();
    await flush();

    expect(element.shadowRoot!.querySelector('button')).toBe(button);
    expect(button.textContent).toBe('on');
    expect(element.hasAttribute('data-xd-hydrate')).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('hydrates and updates a form with fields named like the members of the DOM the runtime reads', async () => {
    /**
     * A form whose fields are named by the data.
     */
    class Survey extends CustomElement {
      public names = signal(['a', 'b']);
      public sent = signal(false);
      public shown = signal(true);

      public send(event: globalThis.Event): void {
        event.preventDefault();
        this.sent.set(!this.sent());
      }
    }
    const instances = new Array<Survey>();
    const survey = await register('survey', class extends Survey {
      constructor() {
        super();
        instances.push(this);
      }
    }, () => '<p>{ sent() }</p>@if (shown()) {<form class.sent="{ sent() }" style.color="{ sent() ? \'red\' : \'blue\' }" title="{ sent() }" (submit)="send($event)">@for (name of names(); track name) {<input name="{ name }" />}@if (sent()) {<b>sent</b>}<button>Send</button></form>}<i>after</i>', ['names', 'sent', 'shown']);
    const root = load(await renderToString(survey.Server)).shadowRoot!;
    const form = root.querySelector('form')!;
    const names = () => Array.from(root.querySelectorAll('input'), input => input.getAttribute('name')).join();
    // Not `getAttribute` nor `setAttribute`, which the `classList` and the `style` of happy-dom read of the form itself
    for (const name of ['firstChild', 'lastChild', 'nextSibling', 'previousSibling', 'parentNode', 'nodeType', 'localName', 'hasAttribute', 'removeAttribute', 'insertBefore', 'removeChild', 'moveBefore', 'contains', 'getRootNode', 'compareDocumentPosition', 'classList', 'style', 'shadowRoot']) {
      Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
    }

    survey.define();
    await flush();
    const element = instances.at(-1)!;
    expect(console.warn).not.toHaveBeenCalled();
    expect(root.querySelector('form')).toBe(form);
    expect(names()).toBe('a,b');

    root.querySelector('button')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    element.names.set(['c', 'b', 'a']);
    await flush();
    expect(root.querySelector('p')!.textContent).toBe('true');
    expect(names()).toBe('c,b,a');
    expect(root.querySelector('b')!.parentNode).toBe(form);
    expect([form.getAttribute('class'), form.getAttribute('title')]).toEqual(['sent', '']);
    expect(form.getAttribute('style')).toContain('color: red');

    element.sent.set(false);
    await flush();
    expect(root.querySelector('b')).toBeNull();
    expect(form.getAttribute('class')).toBe('');
    element.shown.set(false);
    await flush();
    expect(root.querySelector('form')).toBeNull();
  });

  describe('a component declaring render: false', () => {
    /**
     * A component only the browser renders, recording the input its `onInit` finds.
     */
    class Chart extends CustomElement {
      public static seen = new Array<number>();
      public declare center: () => number;

      constructor() {
        super();
        initCenter(this);
      }

      public onInit(): void {
        Chart.seen.push(this.center());
      }
    }
    const initCenter = declareInput(Chart, 'center', 0);

    /**
     * The cache of the metadata the browser compiles the templates rendering the chart with, which tells its inputs.
     */
    const chartCache = {
      getOrInsert: async () => ({ type: 'component', properties: new Map([['center', { name: 'center', type: 'number', required: false, exposed: false }]]) }),
      getImport: () => Promise.reject(new Error('No import')),
      set: () => undefined
    } as unknown as ContextCache;

    /**
     * Compiles for the server a template importing the chart, whose class the server never gets.
     */
    async function defineOnServer(name: string, template: string, islands: string[], hydrate?: string): Promise<Constructor<Component>> {
      const Server = class extends CustomElement { };
      customElements.define(tag('server', name), Server);
      const getImport = async () => ({
        type: 'component',
        selector: tag('server', 'chart'),
        properties: new Map([['center', { name: 'center', exposed: false }]]),
        clientOnly: hydrate ? { hydrate } : {}
      });
      _defineServerRender(Server, evaluate(await compileServer(`@import { Chart } from './chart.ts';\n${template}`, { signals: [], templateDir: '/src', islands: new Set(islands), cache: { getImport } as unknown as ContextCache })));
      return Server;
    }

    /**
     * Compiles the class of the chart for the browser.
     *
     * @returns Defines it.
     */
    async function registerChart(): Promise<() => void> {
      const Client = class extends Chart { };
      _defineRender(Client, evaluate(await compile('<i>{ center() }</i><slot></slot>', { signals: ['center'], cache: emptyCache })));
      return () => customElements.define(tag('client', 'chart'), Client);
    }

    /**
     * A page holding the chart, with both sides compiled.
     */
    async function registerPage(hydrate?: string): Promise<{ html: string, define: () => void }> {
      const page = (name: string) => `<${name} title="Map" center="{ 5 }"><a>Source</a></${name}>`;
      const Server = await defineOnServer('page', page(tag('server', 'chart')), [], hydrate);
      const Client = class extends CustomElement { };
      _defineRender(Client, evaluate(await compile(page(tag('client', 'chart')), { signals: [], cache: chartCache })));
      return { html: await renderToString(Server), define: () => customElements.define(tag('client', 'page'), Client) };
    }

    beforeEach(() => {
      Chart.seen.length = 0;
    });

    it('writes its element empty on the server, without its class, then renders it in the browser with the inputs of the template holding it', async () => {
      const page = await registerPage();
      const defineChart = await registerChart();

      expect(customElements.get(tag('server', 'chart'))).toBeUndefined();
      expect(page.html).toContain(`<${tag('server', 'chart')} title="Map" data-xd-client=""><a>Source</a></${tag('server', 'chart')}>`);

      const host = load(page.html);
      const element = host.shadowRoot!.firstElementChild!;
      const link = element.querySelector('a');

      defineChart();
      expect(Chart.seen).toEqual([]);
      page.define();

      expect(Chart.seen).toEqual([5]);
      expect(element.shadowRoot!.innerHTML).toContain('<i>5</i>');
      expect(element.hasAttribute('data-xd-client')).toBe(false);
      expect(host.shadowRoot!.firstElementChild).toBe(element);
      expect(element.querySelector('a')).toBe(link);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders by itself from data-xd-inputs in a static template', async () => {
      const Server = await defineOnServer('shell', `<${tag('server', 'chart')} center="{ 8 }"></${tag('server', 'chart')}>`, [tag('server', 'chart')]);
      const defineChart = await registerChart();
      const host = load(await renderToString(Server));
      const element = host.shadowRoot!.firstElementChild!;

      expect(element.hasAttribute('data-xd-inputs')).toBe(true);
      defineChart();

      expect(Chart.seen).toEqual([8]);
      expect(element.hasAttribute('data-xd-inputs')).toBe(false);
      expect(element.shadowRoot!.innerHTML).toContain('<i>8</i>');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('renders as the root of a page from the inputs of renderToString', async () => {
      class Root extends Chart { }
      Object.defineProperty(Root, Symbol.for('Symbol.metadata'), { value: { render: false } });
      customElements.define(tag('server', 'chart'), Root);
      const defineChart = await registerChart();
      const host = load(await renderToString(Root, { center: 7 } as never));

      expect(host.shadowRoot).toBeNull();
      defineChart();

      expect(Chart.seen).toEqual([7]);
      expect(host.shadowRoot!.innerHTML).toContain('<i>7</i>');
    });

    it('waits for its trigger, then renders with the inputs of the template holding it', async () => {
      const page = await registerPage('interaction');
      const defineChart = await registerChart();
      const host = load(page.html);
      const element = host.shadowRoot!.firstElementChild as HTMLElement;

      expect(element.getAttribute('data-xd-hydrate')).toBe('interaction');
      defineChart();
      page.define();
      expect(Chart.seen).toEqual([]);

      element.click();

      expect(Chart.seen).toEqual([5]);
      expect(element.shadowRoot!.innerHTML).toContain('<i>5</i>');
      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  describe('the event contract', () => {
    /**
     * A counter, recording the order of what it handles.
     */
    class Counter extends CustomElement {
      public clicks = signal(0);
      public log = new Array<string>();

      public add(): void {
        this.clicks.set(this.clicks() + 1);
        this.log.push('add');
      }

      public note(value: string): void {
        this.log.push(value);
      }
    }

    /**
     * Runs on the page the script `renderToString` writes, as the parser does.
     */
    function runContract(html: string): Element {
      const host = load(html);
      const script = /<script>(\(.*?)<\/script>/s.exec(html)![1].replace('document.currentScript.previousElementSibling', 'root');
      new Function('root', script)(host);
      return host;
    }

    afterEach(() => {
      delete window[core._EVENT_CONTRACT_KEY];
    });

    it('replays what the user did before the runtime was there, without warnings', async () => {
      const counter = await register('counter', Counter, () => '<button (click)="add()">{ clicks() }</button><input (change)="note(\'changed\')" />', ['clicks']);
      const host = runContract(await renderToString(counter.Server)) as Counter;
      const button = host.shadowRoot!.querySelector('button')!;

      button.click();
      button.click();
      host.shadowRoot!.querySelector('input')!.dispatchEvent(new Event('change', { bubbles: true }));
      counter.define();
      await flush();

      expect(host.log).toEqual(['add', 'add', 'changed']);
      expect(button.textContent).toBe('2');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('replays an event once, the listeners of the page alone handling what follows', async () => {
      const counter = await register('counter', Counter, () => '<button (click)="add()">{ clicks() }</button>', ['clicks']);
      const host = runContract(await renderToString(counter.Server)) as Counter;
      const button = host.shadowRoot!.querySelector('button')!;

      button.click();
      counter.define();
      await flush();
      button.click();
      await flush();

      expect(host.log).toEqual(['add', 'add']);
    });

    it('fires the interaction trigger of a @hydrate for an event of the contract, which a block without listeners needs too', async () => {
      const page = await register('page', Counter, () => '@hydrate (interaction) {<p>{ clicks() }</p>}', ['clicks']);
      const host = runContract(await renderToString(page.Server)) as Counter;
      const paragraph = host.shadowRoot!.querySelector('p')!;

      paragraph.click();
      page.define();
      host.clicks.set(4);
      await flush();

      expect(paragraph.textContent).toBe('4');
      expect(host.shadowRoot!.querySelector('p')).toBe(paragraph);
    });

    it('fires the interaction trigger of a @defer for an event of the contract on its @placeholder, which has no listeners', async () => {
      const page = await register('page', Counter, () => '@defer (interaction) {<p>{ clicks() }</p>} @placeholder {<button>Show</button>}', ['clicks']);
      const host = runContract(await renderToString(page.Server)) as Counter;

      host.shadowRoot!.querySelector('button')!.click();
      page.define();
      await flush();
      // The content replaces the @placeholder in a task of its own, once the click is replayed
      await flush();

      expect(host.shadowRoot!.innerHTML).toBe('<p>0</p>');
    });

    it.each([
      ['on its @placeholder', '@defer (interaction) {<p>{ clicks() }</p>} @placeholder {<button>Show</button>}'],
      ['on the element it names', '<button #more>Show</button>@defer (interaction(more)) {<p>{ clicks() }</p>}']
    ])('fires the interaction trigger of a @defer after a component, which hydrates first, for an event of the contract %s', async (_, block) => {
      const badge = await register('badge', class extends CustomElement { }, () => '<b>new</b>');
      const page = await register('page', Counter, name => `<${name('badge')}></${name('badge')}>${block}`, ['clicks']);
      const host = runContract(await renderToString(page.Server)) as Counter;

      host.shadowRoot!.querySelector('button')!.click();
      badge.define();
      page.define();
      await flush();
      await flush();

      expect(host.shadowRoot!.querySelector('p')?.textContent).toBe('0');
    });

    it.each(['@hydrate', 'component'])('fires the interaction trigger of a @defer for the click hydrating the %s holding it', async kind => {
      const block = '@defer (interaction) {<p>{ clicks() }</p>} @placeholder {<button>Show</button>}';
      class Page extends Counter { }
      if (kind === 'component') {
        Object.defineProperty(Page, Symbol.for('Symbol.metadata'), { value: { hydrate: 'interaction' } });
      }

      const page = await register('page', Page, () => kind === '@hydrate' ? `@hydrate (interaction) {${block}}` : block, ['clicks']);
      const host = load(await renderToString(page.Server)) as Counter;
      page.define();
      await flush();

      host.shadowRoot!.querySelector('button')!.click();
      await flush();
      await flush();

      expect(host.shadowRoot!.querySelector('p')?.textContent).toBe('0');
    });

    it('fires the interaction trigger of a component, adopted by its parent, replaying the event', async () => {
      class Waiting extends Counter { }
      Object.defineProperty(Waiting, Symbol.for('Symbol.metadata'), { value: { hydrate: 'interaction' } });
      const waiting = await register('waiting', Waiting, () => '<button (click)="add()">{ clicks() }</button>', ['clicks']);
      const page = await register('page', class extends CustomElement { }, name => `<${name('waiting')}></${name('waiting')}>`);
      const host = runContract(await renderToString(page.Server));
      const element = host.shadowRoot!.firstElementChild as Waiting;

      element.shadowRoot!.querySelector('button')!.click();
      waiting.define();
      page.define();
      await flush();

      expect(element.log).toEqual(['add']);
      expect(element.hasAttribute('data-xd-hydrate')).toBe(false);
    });

    it('drops the event of a node the hydration replaced', async () => {
      const counter = await register('counter', Counter, () => '<button (click)="add()">{ clicks() }</button>', ['clicks']);
      const host = runContract(await renderToString(counter.Server)) as Counter;
      const button = host.shadowRoot!.querySelector('button')!;
      const paragraph = host.ownerDocument.createElement('p');
      button.replaceWith(paragraph);
      paragraph.click();

      counter.define();
      await flush();

      expect(host.log).toEqual([]);
    });

    it('replays an event in a component that never hydrates to what surrounds it', async () => {
      class Frozen extends CustomElement { }
      Object.defineProperty(Frozen, Symbol.for('Symbol.metadata'), { value: { hydrate: 'never' } });
      const frozen = await register('frozen', Frozen, () => '<i>Frozen</i>');
      const page = await register('page', Counter, name => `<div (click)="add()"><${name('frozen')}></${name('frozen')}></div>`);
      const host = runContract(await renderToString(page.Server)) as Counter;

      host.shadowRoot!.querySelector(tag('client', 'frozen'))!.shadowRoot!.querySelector('i')!.click();
      frozen.define();
      page.define();
      await flush();

      expect(host.log).toEqual(['add']);
    });
  });

  describe('a component declaring hydrate: never', () => {
    /**
     * A component that never hydrates, recording its hook.
     */
    class Frozen extends CustomElement {
      public static inits = 0;
      public clicks = 0;

      public onInit(): void {
        Frozen.inits++;
      }

      public add(): void {
        this.clicks++;
      }
    }
    Object.defineProperty(Frozen, Symbol.for('Symbol.metadata'), { value: { hydrate: 'never' } });

    /**
     * A parent counting the clicks on the light DOM of the component.
     */
    class Parent extends CustomElement {
      public clicks = 0;

      public add(): void {
        this.clicks++;
      }
    }

    beforeEach(() => {
      Frozen.inits = 0;
    });

    it('stays the HTML of the server, while the parent adopts its element and its light DOM', async () => {
      const frozen = await register('frozen', Frozen, () => '<button (click)="add()">Add</button><slot></slot>');
      const parent = await register('parent', Parent, name => `<${name('frozen')}><a (click)="add()">Add</a></${name('frozen')}>`);
      const host = load(await renderToString(parent.Server)) as Parent;
      Frozen.inits = 0;
      const element = host.shadowRoot!.firstElementChild!;
      const button = element.shadowRoot!.querySelector('button')!;
      const link = element.querySelector('a')!;

      expect(element.getAttribute('data-xd-hydrate')).toBe('never');
      frozen.define();
      parent.define();
      button.click();
      link.click();
      await flush();

      expect(Frozen.inits).toBe(0);
      expect((element as Frozen).clicks).toBe(0);
      expect(host.clicks).toBe(1);
      expect(host.shadowRoot!.firstElementChild).toBe(element);
      expect(element.shadowRoot!.querySelector('button')).toBe(button);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('stays the HTML of the server as the root of a page', async () => {
      const frozen = await register('frozen', Frozen, () => '<button (click)="add()">Add</button>');
      const host = load(await renderToString(frozen.Server)) as Frozen;
      Frozen.inits = 0;

      frozen.define();
      host.shadowRoot!.querySelector('button')!.click();
      await flush();

      expect(Frozen.inits).toBe(0);
      expect(host.clicks).toBe(0);
    });

    it('hydrates in the content of a @hydrate that hydrates, the template deciding for that instance', async () => {
      const frozen = await register('frozen', Frozen, () => '<i>Frozen</i>');
      const parent = await register('parent', Parent, name => `@hydrate (interaction) {<button (click)="add()">Add</button><${name('frozen')}></${name('frozen')}>}`);
      const host = load(await renderToString(parent.Server)) as Parent;
      Frozen.inits = 0;

      frozen.define();
      parent.define();
      host.shadowRoot!.querySelector('button')!.click();
      await flush();

      expect(host.clicks).toBe(1);
      expect(Frozen.inits).toBe(1);
      expect(host.shadowRoot!.querySelector(tag('client', 'frozen'))!.hasAttribute('data-xd-hydrate')).toBe(false);
    });

    it('renders when the browser creates it', async () => {
      const frozen = await register('frozen', Frozen, () => '<i>Frozen</i>');
      frozen.define();

      const element = document.body.appendChild(document.createElement(tag('client', 'frozen')));

      expect(element.shadowRoot!.innerHTML).toBe('<i>Frozen</i>');
      expect(Frozen.inits).toBe(1);
    });
  });
});

describe('the contexts of the elements', () => {
  type Context = _Context;

  /**
   * The scopes a scope holds in its containers, groups of three slots from the one its layout (slot `LAYOUT`, 4) gives
   * to the end: the first one holds a scope, `null`, a branch rendered inline, or, for a `@for`, whose keys are in the
   * second one, the scopes of its rows.
   */
  function childrenOf(context: _Context): _Context[] {
    const children = new Array<_Context>();
    for (let i = context[4].containers ?? context.length; i < context.length; i += 3) {
      const content = context[i] as _Context | _Context[] | null;
      if (Array.isArray(context[i + 1])) {
        children.push(...content as _Context[]);
      } else if (Array.isArray(content)) {
        children.push(content as _Context);
      }
    }

    return children;
  }

  /**
   * The nodes a scope tracks, the slots from the one its layout (slot `LAYOUT`, 4) gives to its first container.
   */
  const nodesOf = (context: _Context): Node[] => context.slice(context[4].nodes, context[4].bindings ?? context[4].containers).filter(Boolean) as Node[];

  /**
   * The nodes of each branch rendered inline into a scope, which the first slot of the container of its block holds: the
   * slots of the area of the branch its description lists.
   */
  function inlineNodesOf(context: _Context): Node[][] {
    const branches = new Array<Node[]>();
    for (let i = context[4].containers ?? context.length; i < context.length; i += 3) {
      const content = context[i] as { base: number, nodes: number[] } | unknown[] | null;
      if (content && !Array.isArray(content)) {
        branches.push(content.nodes.map(slot => context[content.base + slot] as Node));
      }
    }

    return branches;
  }

  /**
   * A table of rows and columns, every cell an element reading its row.
   */
  class Grid extends CustomElement {
    public rows = signal([{ id: 1, a: 'a1', b: 'b1' }, { id: 2, a: 'a2', b: 'b2' }, { id: 3, a: 'a3', b: 'b3' }]);
    public cols = signal(['a', 'b']);
    public open = signal(true);
  }

  // happy-dom has no moveBefore, which a @for moves its items with: it moves them as insertBefore does
  beforeEach(() => {
    Object.assign(Element.prototype, { moveBefore: Element.prototype.insertBefore });
  });

  afterEach(() => {
    delete (Element.prototype as Partial<Record<'moveBefore', unknown>>).moveBefore;
  });

  const gridTemplate = () => '<section>@for (row of rows(); track row.id) {<p>@for (col of cols(); track col) {<span>{ row[col] }@if (open()) {<i>!</i>}</span>}</p>}</section>';

  /**
   * The contexts of a tree, each one with the nodes it tracks.
   */
  function collect(context: Context, contexts = new Array<Context>()): Context[] {
    contexts.push(context);
    const children = childrenOf(context);
    for (let i = 0; i < children.length; i++) {
      collect(children[i], contexts);
    }

    return contexts;
  }

  /**
   * Checks that every context, and every branch rendered inline into it, tracks only the nodes at the top of its block,
   * all in the same node, and returns them: the ones of a context, then the ones of its branches.
   */
  function trackedNodes(host: Element): Node[] {
    const nodes = new Array<Node>();
    const contexts = collect((host as unknown as { _xdContext: Context })._xdContext);
    for (let i = 0; i < contexts.length; i++) {
      const groups = [nodesOf(contexts[i])].concat(inlineNodesOf(contexts[i]));
      for (let j = 0; j < groups.length; j++) {
        const own = groups[j];
        for (let k = 0; k < own.length; k++) {
          expect(own[k].parentNode).toBe(own[0].parentNode);
          nodes.push(own[k]);
        }
      }
    }

    return nodes;
  }

  /**
   * The texts of the cells, by row.
   */
  const cells = (root: ShadowRoot) => Array.from(root.querySelectorAll('p')).map(row => Array.from(row.querySelectorAll('span')).map(cell => cell.textContent));

  it('renders the children of an element in its context, tracking only the nodes at the top of the blocks, which the @for moves and removes', async () => {
    const grid = await register('grid', Grid, gridTemplate, ['rows', 'cols', 'open']);
    grid.define();
    const host = document.body.appendChild(document.createElement(tag('client', 'grid'))) as unknown as Grid & Element;
    const root = host.shadowRoot!;

    // The three rows, the six cells and the <i> of each cell: the root context keeps none of its nodes, as the section
    expect(trackedNodes(host).map(node => (node as Element).localName)).toEqual(['p', 'span', 'i', 'span', 'i', 'p', 'span', 'i', 'span', 'i', 'p', 'span', 'i', 'span', 'i']);
    const [first, second, third] = Array.from(root.querySelectorAll('p'));

    host.rows.set([host.rows()[2], host.rows()[0]]);
    host.open.set(false);
    await flush();

    expect(Array.from(root.querySelectorAll('p'))).toEqual([third, first]);
    expect(second.isConnected).toBe(false);
    expect(cells(root)).toEqual([['a3', 'b3'], ['a1', 'b1']]);
    expect(root.querySelectorAll('i')).toHaveLength(0);

    host.rows.set([{ id: 3, a: 'x3', b: 'y3' }]);
    host.open.set(true);
    await flush();

    expect(cells(root)).toEqual([['x3!', 'y3!']]);
    expect(trackedNodes(host)).toHaveLength(5);
  });

  it('adopts the children of the elements in their contexts, and renders in a context of their own the children of an element created in place of a node of the server', async () => {
    const grid = await register('grid', Grid, gridTemplate, ['rows', 'cols', 'open']);
    const host = load(await renderToString(grid.Server)) as unknown as Grid & Element;
    const root = host.shadowRoot!;
    const firstCell = root.querySelector('span')!;
    // The browser creates the second cell of the first row, whose content the server wrote in another element
    const replaced = root.querySelectorAll('span')[1];
    const other = document.createElement('b');
    other.append(...replaced.childNodes);
    replaced.replaceWith(other);

    grid.define();

    expect(root.querySelector('span')).toBe(firstCell);
    expect(console.warn).toHaveBeenCalled();
    expect(cells(root)).toEqual([['a1!', 'b1!'], ['a2!', 'b2!'], ['a3!', 'b3!']]);
    trackedNodes(host);

    host.open.set(false);
    host.rows.set([{ id: 1, a: 'x1', b: 'y1' }]);
    await flush();

    expect(cells(root)).toEqual([['x1', 'y1']]);
    expect(root.querySelector('span')).toBe(firstCell);
    expect(root.querySelectorAll('i')).toHaveLength(0);
  });

  /**
   * A panel whose element applying a structural directive renders a @for, holding an @if, without declaring names.
   */
  class Panel extends CustomElement {
    public allow = signal(true);
    public items = signal(['a', 'b']);
    public flag = signal(true);
  }

  const panelTemplate = () => '<div *later(allow="{ allow() }")><b>x</b>@for (item of items(); track item) {<i>{ item }</i>@if (flag()) {<u>{ item }</u>}}</div><p>end</p>';

  it('adopts the content of an element a structural directive is applied to rendering blocks, in a scope holding their containers, and keeps it reactive', async () => {
    const panel = await register('panel', Panel, panelTemplate, ['allow', 'items', 'flag']);
    const host = load(await renderToString(panel.Server)) as unknown as Panel & Element;
    const root = host.shadowRoot!;
    const bold = root.querySelector('b')!;
    const items = Array.from(root.querySelectorAll('i'));

    panel.define();
    await flush();

    expect(console.warn).not.toHaveBeenCalled();
    expect(root.querySelector('b')).toBe(bold);
    expect(Array.from(root.querySelectorAll('i'))).toEqual(items);

    host.items.set(['b', 'c', 'a']);
    await flush();

    expect(Array.from(root.querySelectorAll('i')).map(node => node.textContent)).toEqual(['b', 'c', 'a']);
    expect(root.querySelectorAll('i')[0]).toBe(items[1]);
    expect(Array.from(root.querySelectorAll('u')).map(node => node.textContent)).toEqual(['b', 'c', 'a']);

    host.flag.set(false);
    await flush();
    expect(root.querySelectorAll('u')).toHaveLength(0);

    // The element goes, with the scope of its content and the scopes of the blocks it holds
    host.allow.set(false);
    await flush();
    expect(root.querySelector('div')).toBeNull();
    expect(root.querySelector('i')).toBeNull();
    expect(root.querySelector('p')!.textContent).toBe('end');

    host.allow.set(true);
    host.flag.set(true);
    await flush();
    expect(Array.from(root.querySelectorAll('u')).map(node => node.textContent)).toEqual(['b', 'c', 'a']);
  });
});

describe('namespaces', () => {
  /**
   * A drawing whose blocks render SVG elements, a template declared in an <svg> and rendered in another one, HTML in a
   * <foreignObject> and MathML.
   */
  class Drawing extends CustomElement {
    public open = signal(true);
    public points = signal([1, 2]);
  }

  const drawingTemplate = () => [
    '<svg><template dot()><rect /></template>@if (open()) { @for (point of points(); track point) { <circle /> } }<foreignObject>@if (open()) { <p /> }</foreignObject></svg>',
    '<svg><g>@if (open()) { @render dot() }</g></svg>',
    '<math><mi>x</mi>@if (open()) { <mn>1</mn> }</math>'
  ].join('');

  /**
   * The namespace of every element of the drawing, by tag name.
   */
  const namespacesOf = (root: ShadowRoot) => Array.from(root.querySelectorAll('*')).map(element => `${element.localName}:${element.namespaceURI!.split('/').at(-1)}`);

  const expected = ['svg:svg', 'circle:svg', 'circle:svg', 'foreignObject:svg', 'p:xhtml', 'svg:svg', 'g:svg', 'rect:svg', 'math:MathML', 'mi:MathML', 'mn:MathML'];

  it('creates each element in its namespace, in the blocks of an <svg>, in a template declared in one and in a <foreignObject>, also when the blocks render again', async () => {
    const drawing = await register('drawing', Drawing, drawingTemplate, ['open', 'points']);
    onServer = false;
    drawing.define();
    const host = document.body.appendChild(document.createElement(tag('client', 'drawing'))) as unknown as Drawing & Element;
    const root = host.shadowRoot!;

    expect(namespacesOf(root)).toEqual(expected);
    host.open.set(false);
    await flush();
    host.open.set(true);
    host.points.set([3, 4]);
    await flush();
    expect(namespacesOf(root)).toEqual(expected);
  });

  it('adopts the elements of the server in their namespace, and creates the ones it renders later there', async () => {
    const drawing = await register('drawing', Drawing, drawingTemplate, ['open', 'points']);
    const host = load(await renderToString(drawing.Server)) as unknown as Drawing & Element;
    const root = host.shadowRoot!;
    onServer = false;
    drawing.define();

    expect(console.warn).not.toHaveBeenCalled();
    host.open.set(false);
    await flush();
    host.open.set(true);
    await flush();
    // happy-dom parses <math> and its children of the server as HTML elements, which a browser parses as MathML
    expect(namespacesOf(root)).toEqual(expected.map(element => element.startsWith('math:') || element.startsWith('mi:') ? element.replace('MathML', 'xhtml') : element));
  });
});

describe('standard <template> elements', () => {
  it('writes a standard <template> with its static content, adopted in the browser with its content', async () => {
    /**
     * A component holding a standard template its code clones.
     */
    class Cloner extends CustomElement {
      public label = signal('a');
    }

    const cloner = await register('cloner', Cloner, () => '<template id="row" title="{ label() }"><li class="item">x</li></template><p>{ label() }</p>', ['label']);
    const html = await renderToString(cloner.Server);
    expect(html).toContain('<template id="row" title="a"><li class="item">x</li></template><p><!---->a</p>');

    const host = load(html);
    const template = host.shadowRoot!.querySelector('template')!;
    const item = template.content.firstChild;
    cloner.define();
    await flush();

    expect(host.shadowRoot!.querySelector('template')).toBe(template);
    expect(template.content.firstChild).toBe(item);
    expect(template.content.childNodes).toHaveLength(1);
    expect(console.warn).not.toHaveBeenCalled();

    (host as Cloner).label.set('b');
    await flush();
    expect(template.title).toBe('b');
  });
});

describe('templates passed as content', () => {
  /**
   * Creates the query of a component holding the template passed to it as content under a name, as the accessor
   * `@Query.contentTemplate` decorates does.
   */
  const queryTemplate = (element: object, name: string) => (core.Query.contentTemplate(name) as unknown as (target: unknown, context: unknown) => { get(this: object): unknown })(accessorStorage(), { name: 'template', metadata: {} }).get.call(element);

  it('renders on the server the template a component receives as content, reading the scope of the parent, and adopts it in the browser, keeping it reactive', async () => {
    /**
     * A list rendering each of its items with the template `row` it receives.
     */
    class List extends CustomElement {
      public items = signal(['a', 'b']);
      public row = queryTemplate(this, 'row');
    }

    /**
     * A page passing to the list a template reading its own marker.
     */
    class Page extends CustomElement {
      public marker = signal('#');
    }

    const list = await register('list', List, () => '<ul>@for (item of items(); track item) {<li>@render row()(item)</li>}</ul>', ['items']);
    const page = await register('page', Page, child => `<${child('list')}><template row(item: string)><b>{ marker() }{ item }</b></template></${child('list')}>`, ['marker']);
    onServer = true;
    const host = load(await renderToString(page.Server));
    const listElement = host.shadowRoot!.querySelector(tag('client', 'list'))!;
    const items = Array.from(listElement.shadowRoot!.querySelectorAll('b'));
    expect(items.map(item => item.textContent)).toEqual(['#a', '#b']);

    onServer = false;
    list.define();
    page.define();
    await flush();

    expect(Array.from(listElement.shadowRoot!.querySelectorAll('b'))).toEqual(items);
    expect(console.warn).not.toHaveBeenCalled();

    (host as Page).marker.set('>');
    (listElement as List).items.set(['a', 'b', 'c']);
    await flush();

    expect(Array.from(listElement.shadowRoot!.querySelectorAll('b')).map(item => item.textContent)).toEqual(['>a', '>b', '>c']);
    expect(listElement.shadowRoot!.querySelector('b')).toBe(items[0]);
  });

  it('renders on the server all the templates a component receives under a name, with their attributes, and adopts them in the browser', async () => {
    const queryAll = (element: object, name: string) => (core.Query.contentTemplateAll(name) as unknown as (target: unknown, context: unknown) => { get(this: object): unknown })(accessorStorage(), { name: 'template', metadata: {} }).get.call(element);

    /**
     * A table writing a header per column, from the attribute of its template, and a cell per row and column.
     */
    class Table extends CustomElement {
      public rows = signal([1, 2]);
      public columns = queryAll(this, 'column');
    }

    /**
     * A page giving the table two columns, the second one without header.
     */
    class Page extends CustomElement {
      public unit = signal('€');
    }

    const table = await register('table', Table, () => '<table><thead><tr>@for (column of columns(); track $index) {<th>{ column.attributes.header }</th>}</tr></thead><tbody>@for (row of rows(); track row) {<tr>@for (column of columns(); track $index) {<td>@render column.template(row)</td>}</tr>}</tbody></table>', ['rows', 'columns']);
    const page = await register('page', Page, child => `<${child('table')}><template column(row: number) header="Id">#{ row }</template><template column(row: number) header="Price" sortable>{ row * 10 }{ unit() }</template></${child('table')}>`, ['unit']);
    onServer = true;
    const host = load(await renderToString(page.Server));
    const tableElement = host.shadowRoot!.querySelector(tag('client', 'table'))!;
    const texts = () => Array.from(tableElement.shadowRoot!.querySelectorAll('th, td')).map(cell => cell.textContent);
    expect(texts()).toEqual(['Id', 'Price', '#1', '10€', '#2', '20€']);
    const cells = Array.from(tableElement.shadowRoot!.querySelectorAll('td'));

    onServer = false;
    table.define();
    page.define();
    await flush();

    expect(Array.from(tableElement.shadowRoot!.querySelectorAll('td'))).toEqual(cells);
    expect(console.warn).not.toHaveBeenCalled();
    expect((tableElement as unknown as { columns: () => Array<{ attributes: object }> }).columns().map(({ attributes }) => attributes)).toEqual([{ header: 'Id' }, { header: 'Price', sortable: '' }]);

    (host as Page).unit.set('$');
    (tableElement as Table).rows.set([1, 2, 3]);
    await flush();

    expect(texts()).toEqual(['Id', 'Price', '#1', '10$', '#2', '20$', '#3', '30$']);
  });

  it('renders the template a component receives as an input, replacing its instance when the input changes', async () => {
    /**
     * A picker rendering the template of its input `template`, if any.
     */
    class Picker extends CustomElement {
      public declare template: () => unknown;

      constructor() {
        super();
        initTemplate(this);
      }
    }
    const initTemplate = declareInput(Picker, 'template', null);

    /**
     * A page choosing which of its templates the picker renders.
     */
    class Page extends CustomElement {
      public bold = signal(true);
    }

    const picker = await register('picker', Picker, () => '<p>@render template()(\'x\')</p>', ['template']);
    const page = await register('page', Page, child => `<template strong(text: string)><b>{ text }</b></template><template em(text: string)><i>{ text }</i></template><${child('picker')} template="{ bold() ? strong : em }"></${child('picker')}>`, ['bold']);
    const host = load(await renderToString(page.Server));
    const pickerElement = host.shadowRoot!.querySelector(tag('client', 'picker'))!;
    const bold = pickerElement.shadowRoot!.querySelector('b');
    expect(bold?.textContent).toBe('x');

    onServer = false;
    picker.define();
    page.define();
    await flush();

    expect(pickerElement.shadowRoot!.querySelector('b')).toBe(bold);
    expect(console.warn).not.toHaveBeenCalled();

    (host as Page).bold.set(false);
    await flush();

    expect(pickerElement.shadowRoot!.querySelector('p')!.innerHTML).toBe('<i>x</i>');
  });

  it('renders another template, or one given later, before what follows the @render, the nodes of the server adopted', async () => {
    /**
     * A panel rendering the template of its input `body`, if any, between a text and a footer, and in each of its rows.
     */
    class Panel extends CustomElement {
      public declare body: () => unknown;
      public rows = signal([1, 2]);

      constructor() {
        super();
        initBody(this);
      }
    }
    const initBody = declareInput(Panel, 'body', null);

    /**
     * A page choosing which of its templates the panel renders.
     */
    class Page extends CustomElement {
      public tab = signal('home');
    }

    const panel = await register('panel', Panel, () => 'Tabs @render body()()end<footer>Foot</footer>@for (row of rows(); track row) {@render body()()}', ['body', 'rows']);
    const page = await register('page', Page, child => `<template home()>Home<b>1</b></template><template about()><i>About</i></template><${child('panel')} body="{ tab() === 'home' ? home : tab() === 'about' ? about : null }"></${child('panel')}>`, ['tab']);
    const mount = async (serve = (served: string) => served) => {
      onServer = true;
      const host = load(serve(await renderToString(page.Server)));
      onServer = false;
      return { host: host as Page, root: host.shadowRoot!.querySelector(tag('client', 'panel'))!.shadowRoot! };
    };
    const { host, root } = await mount();
    const bold = Array.from(root.querySelectorAll('b'));
    const html = () => root.innerHTML.replace(/<!--.*?-->/g, '|');
    const shown = (content: string) => `Tabs ${content}|end<footer>Foot</footer>${content}|${content}|`;
    panel.define();
    page.define();
    await flush();

    expect(Array.from(root.querySelectorAll('b'))).toEqual(bold);
    expect(html()).toBe(shown('Home<b>1</b>'));
    expect(console.warn).not.toHaveBeenCalled();

    host.tab.set('about');
    await flush();
    expect(html()).toBe(shown('<i>About</i>'));

    host.tab.set('none');
    await flush();
    expect(html()).toBe(shown(''));

    host.tab.set('home');
    await flush();
    expect(html()).toBe(shown('Home<b>1</b>'));

    // A proxy stripped the marker opening the first one: it is created in its place, the others adopted
    const stripped = await mount(served => served.replace('<!--xd-r-->', ''));
    await flush();
    expect(console.warn).toHaveBeenCalled();
    expect(stripped.root.innerHTML.replace(/<!--.*?-->/g, '|')).toBe(shown('Home<b>1</b>'));
    stripped.host.tab.set('about');
    await flush();
    expect(stripped.root.innerHTML.replace(/<!--.*?-->/g, '|')).toBe(shown('<i>About</i>'));
  });
});

describe('components a directive creates in its element', () => {
  type CreatedOptions = Parameters<typeof core.createComponent>[1];
  type Created = { name: string, options?: CreatedOptions };
  /**
   * What the directives of the current test create, and the references they got in the browser.
   */
  let creations: () => Created[] = () => [];
  const refs = new Array<ReturnType<typeof core.createComponent>>();

  /**
   * Finds the class of a component on the side running, holding its selector as `@WebComponent` stores it.
   */
  function classOf(name: string): Constructor<Component> {
    const selector = tag(onServer ? 'server' : 'client', name);
    const Class = customElements.get(selector)!;
    const key = Symbol.for('Symbol.metadata');
    Object.defineProperty(Class, key, { value: Object.assign(Object.create((Class as any)[key] ?? null), { selector }), configurable: true });
    return Class as Constructor<Component>;
  }

  /**
   * Creates the components of the test in its element as it starts, of the classes of the side it runs on.
   */
  class CreatorDirective extends CustomDirective {
    public onInit(): void {
      for (const { name, options } of creations()) {
        const ref = core.createComponent(classOf(name), { ...options, owner: this });
        onServer || refs.push(ref);
      }
    }
  }
  _defineDirective('creator', CreatorDirective);

  /**
   * The inputs of a badge, by the getter of its label.
   */
  const labelled = (label: () => string) => ({ properties: [{ label }] }) as unknown as CreatedOptions;

  /**
   * Renders a page applying the directive to a section on the server, and puts it in the document.
   */
  async function loadPage(template = '<section @@creator></section><p>after</p>') {
    class Page extends CustomElement { }
    const page = await register('page', Page, () => template);
    const html = await renderToString(page.Server);
    onServer = false;
    const root = load(html).shadowRoot!;
    return { html, page, root, section: root.querySelector('section')! };
  }

  beforeEach(() => {
    refs.length = 0;
  });

  it('are in the HTML with their content, adopted in place by the same call in the browser, their inputs bound, their content appended', async () => {
    const badge = await registerBadge();
    const label = signal('one');
    const slotted = document.createElement('i');
    creations = () => [{ name: 'badge', options: { ...labelled(() => label()), ...onServer ? {} : { content: [slotted] } } as CreatedOptions }];
    const { html, page, section } = await loadPage();

    expect(html).toMatch(/<section><server-badge-\d+ data-xd-created=""><template shadowrootmode="open">.*<span><!---->one<\/span>/);
    const element = section.firstElementChild!;
    const span = element.shadowRoot!.querySelector('span')!;
    const report = observeHydration(section.getRootNode() as ShadowRoot);
    badge.define();
    page.define();
    await flush();

    // The content alone, which the server does not have
    expect(report().mismatches).toEqual([{ kind: 'created', node: slotted, parent: element }]);
    expect(console.warn).not.toHaveBeenCalled();
    expect(refs[0].element).toBe(element);
    expect([...section.children]).toEqual([element]);
    expect(element.hasAttribute('data-xd-created')).toBe(false);
    expect(element.shadowRoot!.querySelector('span')).toBe(span);
    expect(element.firstChild).toBe(slotted);

    label.set('two');
    await flush();
    expect(span.textContent).toBe('two');

    refs[0].destroy();
    expect(section.childNodes).toHaveLength(0);
  });

  it('are adopted in their order when several are in one element, a different class replacing its own alone, with one warning', async () => {
    const badge = await registerBadge();
    class Other extends CustomElement { }
    const other = await register('other', Other, () => '<b>other</b>');
    creations = () => [{ name: onServer ? 'badge' : 'other' }, { name: 'badge', options: labelled(() => 'second') }, { name: 'badge', options: labelled(() => 'third') }];
    const { page, section } = await loadPage();
    const [, second, third] = section.children;
    badge.define();
    other.define();
    page.define();
    await flush();

    expect([...section.children].map(({ localName }) => localName)).toEqual(['other', 'badge', 'badge'].map(name => tag('client', name)));
    expect(refs[1].element).toBe(second);
    expect(refs[2].element).toBe(third);
    expect(section.children[0].shadowRoot!.textContent).toBe('other');
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`in <${tag('client', 'page')}> <${tag('client', 'badge')}> where the browser renders <${tag('client', 'other')}>`));
  });

  it('follow the trigger of the @hydrate around them, whatever they declare, replaced without a warning when their class changed meanwhile', async () => {
    class Frozen extends CustomElement { }
    Object.defineProperty(Frozen, Symbol.for('Symbol.metadata'), { value: { hydrate: 'never' } });
    const frozen = await register('frozen', Frozen, () => '<b>frozen</b>');
    const badge = await registerBadge();
    creations = () => [{ name: 'frozen' }, { name: onServer ? 'frozen' : 'badge' }];
    const { page, section } = await loadPage('@hydrate (interaction) {<section @@creator></section>}');
    const served = section.firstElementChild!;
    frozen.define();
    badge.define();
    page.define();
    await flush();

    expect(refs).toEqual([]);
    expect(served.hasAttribute('data-xd-hydrate')).toBe(true);

    section.click();
    await flush();

    expect(refs[0].element).toBe(served);
    expect(served.getAttributeNames()).toEqual([]);
    expect([...section.children]).toEqual(refs.map(({ element }) => element));
    expect(section.lastElementChild!.localName).toBe(tag('client', 'badge'));
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('stay as the server wrote them until the browser creates them, whatever other code appended meanwhile', async () => {
    const badge = await registerBadge();
    creations = () => [{ name: 'badge', options: labelled(() => 'late') }];
    const { page, section } = await loadPage();
    const served = section.firstElementChild!;
    const create = creations;
    creations = () => [];
    badge.define();
    page.define();
    await flush();
    Badge.seen.length = 0;
    section.append(document.createElement('hr'));

    expect(served.shadowRoot!.querySelector('span')!.textContent).toBe('late');

    const [{ name, options }] = create();
    const { element } = core.createComponent(classOf(name), { ...options, target: section });

    expect(element).toBe(served);
    expect(Badge.seen).toEqual(['late']);
    expect(section.children).toHaveLength(2);
  });

  it('are written empty when they render only in the browser, which renders them with their inputs, none of their code running on the server', async () => {
    const constructed = new Array<boolean>();
    class Local extends Badge {
      constructor() {
        super();
        constructed.push(onServer);
      }
    }
    Object.defineProperty(Local, Symbol.for('Symbol.metadata'), { value: Object.assign(Object.create((Badge as any)[Symbol.for('Symbol.metadata')]), { render: false }) });
    const local = await register('local', Local, () => '<b>{ label() }</b>', ['label']);
    creations = () => [{ name: 'local', options: labelled(() => 'browser') }];
    const { html, page, section } = await loadPage();

    expect(html).toMatch(/<section><server-local-(\d+) data-xd-created="" data-xd-client=""><\/server-local-\1><\/section>/);
    const served = section.firstElementChild!;
    local.define();
    page.define();
    await flush();

    expect(constructed).toEqual([false]);
    expect(refs[0].element).toBe(served);
    expect(served.shadowRoot!.textContent).toBe('browser');
    expect(served.getAttributeNames()).toEqual([]);
  });

  it('are left to the browser beside the children of the template, with a warning on the server', async () => {
    const badge = await registerBadge();
    creations = () => [{ name: 'badge' }];
    const { html, page, section } = await loadPage('<section @@creator><p>own</p></section>');

    expect(html).toContain('<section><p>own</p></section>');
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(`a directive of <section> creates <${tag('server', 'badge')}> in it, and the template gives it children too`));
    badge.define();
    page.define();
    await flush();

    expect([...section.children]).toEqual([section.querySelector('p'), refs[0].element]);
    // No other warning in the browser
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it('stay beside the children of the template when the hydration removes what the server left of them', async () => {
    const badge = await registerBadge();
    class Page extends CustomElement { }
    const page = await register('page', Page, () => '<section @@creator>@if (true) {<p>own</p>}</section>');
    creations = () => [];
    const html = await renderToString(page.Server);
    onServer = false;
    const section = load(html.replace('<p>own</p>', '<p>own</p><hr>')).shadowRoot!.querySelector('section')!;
    creations = () => [{ name: 'badge' }, { name: 'badge' }];
    badge.define();
    page.define();
    await flush();

    expect([...section.children]).toEqual([section.querySelector('p'), ...refs.map(({ element }) => element)]);
    expect(console.warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('<hr> the browser does not render'));
  });

  it('render the @catch of the @try around them when they throw, the ones created before them left', async () => {
    await registerBadge();
    class Broken extends CustomElement {
      public onInit(): void {
        throw new Error('broken');
      }
    }
    await register('broken', Broken, () => '<b>never</b>');
    creations = () => [{ name: 'badge' }, { name: 'broken' }];
    const { html } = await loadPage('@try {<section @@creator></section>} @catch {<p>caught</p>}');

    expect(html).toContain('<p>caught</p>');
    expect(html).not.toContain('<section>');
  });
});

describe('template parameters with a default value', () => {
  it('gives a parameter its default value for an argument undefined, as JavaScript does, on the server and in the browser, which adopts it', async () => {
    /**
     * A page passing a label undefined to a parameter with a default value, then a label.
     */
    class Page extends CustomElement {
      public label = signal<string | undefined>(undefined);
    }

    const page = await register('page', Page, () => '<template row(item: string, label: string = \'default\')><b>{ item }-{ label }</b></template><p>@render row(\'a\', label())</p><p>@render row(\'b\')</p>', ['label']);
    const host = load(await renderToString(page.Server));
    const root = host.shadowRoot!;
    const items = Array.from(root.querySelectorAll('b'));
    expect(items.map(item => item.textContent)).toEqual(['a-default', 'b-default']);

    onServer = false;
    page.define();
    await flush();

    expect(Array.from(root.querySelectorAll('b'))).toEqual(items);
    expect(console.warn).not.toHaveBeenCalled();

    (host as Page).label.set('x');
    await flush();
    expect(items.map(item => item.textContent)).toEqual(['a-x', 'b-default']);

    (host as Page).label.set(undefined);
    await flush();
    expect(items.map(item => item.textContent)).toEqual(['a-default', 'b-default']);
  });
});

describe('a template rendered by @render throwing', () => {
  it('leaves the server HTML of its instance as it is when it throws in the browser only, outside of a @try, as the rest of the component', async () => {
    /**
     * A card whose label cannot be read in the browser.
     */
    class Flaky extends CustomElement {
      public label(): string {
        if (!onServer) {
          throw new Error('Browser failed');
        }

        return 'B';
      }
    }

    const flaky = await register('flaky-render', Flaky, () => '<h2>Head</h2><template t()><p>A</p><span>{ label() }</span><em>tail</em></template><div>@render t()</div><footer>end</footer>');
    const root = load(await renderToString(flaky.Server)).shadowRoot!;
    const nodes = ['p', 'span', 'em'].map(name => root.querySelector(name));
    onServer = false;

    // The root of the page is upgraded by the definition
    expect(() => flaky.define()).toThrow('Browser failed');

    expect(['p', 'span', 'em'].map(name => root.querySelector(name))).toEqual(nodes);
    expect(root.querySelector('div')!.textContent).toBe('ABtail');
  });
});

describe('@for over iterables, with @empty', () => {
  it('renders the entries of a Map with $count, or the content of the @empty, on the server, and adopts them in the browser', async () => {
    /**
     * A list of the scores of a Map, emptied and filled again.
     */
    class Scores extends CustomElement {
      public scores = signal(new Map([['ada', 3], ['bob', 5]]));
    }

    const scores = await register('scores', Scores, () => '<ul>@for (entry of scores(); track entry[0]) {<li>{ entry[0] }: { entry[1] } of { $count }</li>} @empty {<p>No scores</p>}</ul>', ['scores']);
    const host = load(await renderToString(scores.Server));
    const root = host.shadowRoot!;
    const rows = Array.from(root.querySelectorAll('li'));
    expect(rows.map(row => row.textContent)).toEqual(['ada: 3 of 2', 'bob: 5 of 2']);

    onServer = false;
    scores.define();
    await flush();

    expect(Array.from(root.querySelectorAll('li'))).toEqual(rows);
    expect(console.warn).not.toHaveBeenCalled();

    (host as Scores).scores.set(new Map());
    await flush();
    expect(root.querySelector('li')).toBeNull();
    expect(root.querySelector('p')?.textContent).toBe('No scores');

    (host as Scores).scores.set(new Map([['eve', 1]]));
    await flush();
    expect(root.querySelector('p')).toBeNull();
    expect(root.querySelector('li')?.textContent).toBe('eve: 1 of 1');
  });

  it('adopts the content of the @empty the server rendered', async () => {
    /**
     * A list without items.
     */
    class Nothing extends CustomElement {
      public items = signal(new Set<string>());
    }

    const nothing = await register('nothing', Nothing, () => '<ul>@for (item of items(); track item) {<li>{ item }</li>} @empty {<p>None</p>}</ul>', ['items']);
    const host = load(await renderToString(nothing.Server));
    const paragraph = host.shadowRoot!.querySelector('p');
    expect(paragraph?.textContent).toBe('None');

    onServer = false;
    nothing.define();
    await flush();

    expect(host.shadowRoot!.querySelector('p')).toBe(paragraph);
    expect(console.warn).not.toHaveBeenCalled();
  });
});

describe('static attributes', () => {
  it('leaves the classes and the parts another script added before the hydration, adding the ones the element lacks', async () => {
    const page = await register('page', class extends CustomElement { }, () => '<p class="card  wide" part="text" title="a">kept</p><p class="card wide" part="text" title="a">lacking</p><p class="card" title="a">without</p>');
    const host = load(await renderToString(page.Server));
    const [kept, lacking, without] = host.shadowRoot!.querySelectorAll('p');
    kept.className = ' dark\n card wide';
    kept.setAttribute('part', 'text themed');
    lacking.className = 'dark card';
    lacking.setAttribute('part', 'themed');
    lacking.title = 'b';
    without.removeAttribute('class');
    const report = observeHydration(host);
    page.define();
    await flush();

    expect([kept, lacking, without].map(element => [element.className, element.getAttribute('part'), element.title])).toEqual([
      [' dark\n card wide', 'text themed', 'a'],
      ['dark card wide', 'themed text', 'a'],
      ['card', null, 'a']
    ]);
    expect(report().mismatches).toEqual([
      expect.objectContaining({ kind: 'attribute', name: 'class', server: 'dark card', browser: 'dark card wide' }),
      expect.objectContaining({ kind: 'attribute', name: 'part', server: 'themed', browser: 'themed text' }),
      expect.objectContaining({ kind: 'attribute', name: 'title', server: 'b', browser: 'a' }),
      expect.objectContaining({ kind: 'attribute', name: 'class', server: null, browser: 'card' })
    ]);
  });
});

describe('style bindings', () => {
  it('writes the style properties on the server, with their unit and the custom properties, and adopts them in the browser without writing them again', async () => {
    /**
     * A bar whose width and colour are bound.
     */
    class Bar extends CustomElement {
      public width = signal(40);
      public accent = signal('red');
    }

    const bar = await register('bar', Bar, () => '<div style="height: 4px;" style.width.%="{width()}" style.--accent="{accent()}" style.color="{null}"></div>', ['width', 'accent']);
    const html = await renderToString(bar.Server);
    expect(html).toContain('<style data-xd-style="">:is([data-xd-style="0"],#a#b#c#d#e){height: 4px; width: 40%; --accent: red;}</style><div data-xd-style="0"></div>');

    const host = load(html);
    const div = host.shadowRoot!.querySelector('div')!;
    const setProperty = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    bar.define();
    await flush();

    // The declarations of its rule taken into its inline style at once, nothing written again, the <style> removed
    expect(setProperty).not.toHaveBeenCalled();
    expect(div.hasAttribute('data-xd-style')).toBe(false);
    expect(div.getAttribute('style')).toBe('height: 4px; width: 40%; --accent: red;');
    expect(host.shadowRoot!.querySelector('style')).toBeNull();
    expect(console.warn).not.toHaveBeenCalled();

    (host as Bar).width.set(75);
    await flush();
    expect(div.style.getPropertyValue('width')).toBe('75%');
    expect(div.style.getPropertyValue('height')).toBe('4px');
  });

  it('merges the class and the style a template binds on a component with the ones of its host attributes, the template winning, and adopts them without writing them again', async () => {
    /**
     * A tile writing its own classes and style on its element.
     */
    class Tile extends CustomElement { }
    const metadata: DecoratorMetadataObject = {};
    const members: Record<string, unknown> = { layout: 'display: flex; gap: 1px; width: 10px', kind: 'tile base', on: true };
    const properties: Record<string, string> = { layout: 'style', kind: 'class', on: 'class.on' };
    for (const [member, name] of Object.entries(properties)) {
      (core.HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: member, static: false, metadata, access: { get: () => members[member] } });
    }

    Object.defineProperty(Tile, Symbol.for('Symbol.metadata'), { value: metadata });
    const tile = await register('tile', Tile, () => '<p>t</p>');

    /**
     * A board binding the class and the style of its tile.
     */
    class Board extends CustomElement {
      public gap = signal<number | null>(4);
    }

    const board = await register('board', Board, child => `<${child('tile')} class="extra" class.on="{ false }" style.gap.px="{ gap() }"></${child('tile')}>`, ['gap']);
    const html = await renderToString(board.Server);
    expect(html).toContain('<server-tile-');
    expect(html).toMatch(/<style data-xd-style="">:is\(\[data-xd-style="0"\],#a#b#c#d#e\)\{gap: 4px; display: flex; width: 10px;\}<\/style><server-tile-\d+ class="extra tile base" data-xd-style="0">/);

    const host = load(html);
    const element = host.shadowRoot!.lastElementChild as HTMLElement;
    const setProperty = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    tile.define();
    board.define();
    await flush();

    expect(setProperty).not.toHaveBeenCalled();
    expect(element.getAttribute('style')).toBe('gap: 4px; display: flex; width: 10px;');
    expect(element.hasAttribute('data-xd-style')).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();

    (host as Board).gap.set(null);
    await flush();
    expect(element.style.getPropertyValue('gap')).toBe('1px');
    expect(element.className).toBe('extra tile base');
  });

  it('merges the parts a template binds on an element with the ones of a directive, writes them on the server and adopts them without writing them again', async () => {
    /**
     * A directive marking its element as the current one.
     */
    class Current extends CustomDirective { }
    const metadata: DecoratorMetadataObject = {};
    (core.HostAttribute('part.current') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'on', static: false, metadata, access: { get: () => true } });
    Object.defineProperty(Current, Symbol.for('Symbol.metadata'), { value: metadata });
    _defineDirective('current', Current);

    /**
     * Tabs exposing the selected one with a part.
     */
    class Tabs extends CustomElement {
      public selected = signal(true);
    }

    const tabs = await register('tabs', Tabs, () => '<button part="tab" part.selected="{selected()}" @@current>A</button>', ['selected']);
    const html = await renderToString(tabs.Server);
    expect(html).toContain('<button part="tab selected current">A</button>');

    const host = load(html);
    const button = host.shadowRoot!.querySelector('button')!;
    const setAttribute = vi.spyOn(button, 'setAttribute');
    tabs.define();
    await flush();

    expect(setAttribute).not.toHaveBeenCalled();
    expect(button.getAttribute('part')).toBe('tab selected current');
    expect(console.warn).not.toHaveBeenCalled();

    (host as Tabs).selected.set(false);
    await flush();
    expect(button.getAttribute('part')).toBe('tab current');
  });

  it('takes the inline style of the root of a page from the <style> before it, which the browser leaves', async () => {
    /**
     * A root writing a style property on its element.
     */
    class Grid extends CustomElement {
      public display = signal('grid');
    }
    const metadata: DecoratorMetadataObject = {};
    (core.HostAttribute('style.display') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'display', static: false, metadata, access: { get: (owner: Grid) => owner.display } });
    Object.defineProperty(Grid, Symbol.for('Symbol.metadata'), { value: metadata });
    const grid = await register('grid', Grid, () => '<p>g</p>');
    const html = await renderToString(grid.Server);
    expect(html.startsWith('<style data-xd-style="pbqmljr">style[data-xd-style="pbqmljr"]+:is([data-xd-style="0"],#a#b#c#d#e){display: grid;}</style><server-grid-')).toBe(true);

    load(html);
    const host = document.body.querySelector(tag('client', 'grid')) as HTMLElement & Grid;
    const setProperty = vi.spyOn(CSSStyleDeclaration.prototype, 'setProperty');
    grid.define();
    await flush();

    expect(setProperty).not.toHaveBeenCalled();
    expect(host.hasAttribute('data-xd-style')).toBe(false);
    expect(host.getAttribute('style')).toBe('display: grid;');
    expect(host.previousElementSibling!.localName).toBe('style');

    host.display.set('flex');
    await flush();
    expect(host.style.getPropertyValue('display')).toBe('flex');
  });
});

describe('attribute precedence', () => {
  it('writes on the server the attribute of the strongest level, attr. writing the attribute of an input, and adopts it in the browser without writing it again', async () => {
    /**
     * A component writing its own attributes on its element, with an input named like a native attribute.
     */
    class Titled extends CustomElement {
      public declare title: any;

      constructor() {
        super();
        initTitle(this);
      }
    }

    const metadata: DecoratorMetadataObject = {};
    const members: Record<string, unknown> = { id: 'component', hidden: true, role: 'note' };
    const properties: Record<string, string> = { id: 'id', hidden: 'aria-hidden', role: 'role' };
    for (const [member, name] of Object.entries(properties)) {
      (core.HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: member, static: false, metadata, access: { get: () => members[member] } });
    }

    Object.defineProperty(Titled, Symbol.for('Symbol.metadata'), { value: metadata });
    const initTitle = declareInput(Titled, 'title', '');
    const titled = await register('titled', Titled, () => '<p>{ title() }</p>', ['title']);

    /**
     * A directive writing the title of its element.
     */
    class TitleDirective extends CustomDirective { }
    const directiveMetadata: DecoratorMetadataObject = {};
    (core.HostAttribute('title') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'title', static: false, metadata: directiveMetadata, access: { get: () => 'directive' } });
    Object.defineProperty(TitleDirective, Symbol.for('Symbol.metadata'), { value: directiveMetadata });
    _defineDirective('precedenceTitle', TitleDirective);

    /**
     * A page binding the attributes of the component and of an element applying the directive.
     */
    class Page extends CustomElement {
      public id = signal<string | null>('template') as any;
      public tip = signal<string | null>(null);
    }

    const page = await register('page', Page, child => `<${child('titled')} title="{ 'input' }" attr.title="native" attr.id="{ id() }" attr.aria-hidden="{ false }"></${child('titled')}><span @@precedenceTitle attr.title="{ tip() }"></span>`, ['id', 'tip']);
    const html = await renderToString(page.Server);
    expect(html).toMatch(/<server-titled-\d+ title="native" id="template" aria-hidden="false" role="note">/);
    expect(html).toContain('<p><!---->input</p>');
    expect(html).toContain('<span title="directive"></span>');

    const host = load(html);
    const element = host.shadowRoot!.firstElementChild!;
    const span = host.shadowRoot!.querySelector('span')!;
    const report = observeHydration(element, span);
    titled.define();
    page.define();
    await flush();

    expect(report().mismatches).toEqual([]);
    expect(console.warn).not.toHaveBeenCalled();
    expect((element as Titled).title()).toBe('input');

    (host as Page).id.set(null);
    (host as Page).tip.set('template');
    await flush();
    expect(element.getAttribute('id')).toBe('component');
    expect(span.getAttribute('title')).toBe('template');
  });
});

describe('customized built-in elements', () => {
  it('adopts a customized built-in element by its tag and its is, written without shadow root when it has no template, and sets its inputs', async () => {
    /**
     * A customized built-in element without a template, defined only for the server: happy-dom upgrades no element
     * its parser creates with an is attribute.
     */
    class CopyButton extends core.customElementOf(HTMLButtonElement) {
      public declare label: () => string;
    }
    declareInput(CopyButton, 'label', '');
    customElements.define(tag('server', 'copy'), CopyButton, { extends: 'button' });

    /**
     * A toolbar rendering the button.
     */
    class Toolbar extends CustomElement {
      public text = signal('Copy the code');
    }

    const toolbar = await register('toolbar', Toolbar, child => `<button is="${child('copy')}" label="{ text() }" type="button">Copy</button>`, ['text']);
    const host = load(await renderToString(toolbar.Server));
    const button = host.shadowRoot!.querySelector('button')!;
    expect(button.outerHTML).toBe(`<button is="${tag('client', 'copy')}" type="button" data-xd-client="">Copy</button>`);

    toolbar.define();

    expect(host.shadowRoot!.querySelector('button')).toBe(button);
    expect((button as unknown as { label: string }).label).toBe('Copy the code');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('starts a resource holding a key from the value the server waited for, without calling its loader, adopting what it rendered', async () => {
    const loads = new Array<string>();
    /**
     * A profile loading its user, on the server and in the browser.
     */
    class Profile extends CustomElement {
      public readonly user = resource(() => 1, () => {
        loads.push(onServer ? 'server' : 'client');
        return Promise.resolve('Ada');
      }, { owner: this, key: id => `user:${id}` });
      public readonly other = resource(() => 1, () => {
        loads.push(onServer ? 'server other' : 'client other');
        return Promise.resolve('Bob');
      }, { owner: this });
    }
    const profile = await register('profile', Profile, () => '@if (user()) {<b>{ user() }</b>} @else {<i>loading</i>}', ['user']);
    const host = load(await renderToString(profile.Server));
    onServer = false;
    const bold = host.shadowRoot!.querySelector('b');
    expect(bold?.textContent).toBe('Ada');

    profile.define();
    await flush();
    // The value of the server: the same nodes, no warning; the resource without key loads again
    expect(host.shadowRoot!.querySelector('b')).toBe(bold);
    expect([(host as Profile).user(), (host as Profile).user.status(), loads]).toEqual(['Ada', 'resolved', ['server', 'server other', 'client other']]);
    expect(console.warn).not.toHaveBeenCalled();

    // A profile created in the browser, as another page of the application would, loads its own: only a component
    // hydrating the HTML of the server takes its value
    const created = document.createElement(host.localName) as Profile;
    document.body.append(created);
    await flush();
    expect([created.user(), loads.slice(3)]).toEqual(['Ada', ['client', 'client other']]);
  });

  it('loads the resources of a component rendering only in the browser, which the server never ran', async () => {
    const loads = new Array<string>();
    /**
     * A card rendered on the server, transferring its user.
     */
    class UserCard extends CustomElement {
      public readonly user = resource(() => 1, () => {
        loads.push(onServer ? 'server' : 'client card');
        return Promise.resolve('Ada');
      }, { owner: this, key: 'user:1' });
    }
    /**
     * A panel rendering only in the browser (`data-xd-client` with a template), giving the same key.
     */
    class ClientPanel extends CustomElement {
      public readonly user = resource(() => 1, () => {
        loads.push('client panel');
        return Promise.resolve('Bob');
      }, { owner: this, key: 'user:1' });
    }
    const card = await register('user-card', UserCard, () => '<b>{ user() }</b>', ['user']);
    const panel = await register('client-panel', ClientPanel, () => '<i>{ user() }</i>', ['user']);
    const cardElement = load(`${await renderToString(card.Server)}<${tag('client', 'client-panel')} data-xd-client></${tag('client', 'client-panel')}>`) as UserCard;
    onServer = false;
    card.define();
    panel.define();
    await flush();
    const panelElement = document.querySelector(tag('client', 'client-panel')) as ClientPanel;
    expect([cardElement.user(), panelElement.user(), loads]).toEqual(['Ada', 'Bob', ['server', 'client panel']]);
  });
});

describe('directives of a component', () => {
  /**
   * Declares the `@HostAttribute` of a class, by name, each one giving its value.
   */
  const hostAttributes = (attributes: Record<string, (owner: any) => unknown>): DecoratorMetadataObject => {
    const metadata: DecoratorMetadataObject = {};
    for (const [name, get] of Object.entries(attributes)) {
      (core.HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name, static: false, metadata, access: { get } });
    }

    return metadata;
  };

  it('writes on the server what the host directives of a component and the ones its template applies write on its tag, merged as in the browser, and adopts it without writing it again', async () => {
    const started = new Array<string>();
    /**
     * A host directive naming the role its component gives it.
     */
    class Role extends CustomDirective {
      public role = 'none';

      public onInit(): void {
        started.push('host directive');
        this.role = 'note';
      }
    }
    Object.defineProperty(Role, Symbol.for('Symbol.metadata'), { value: hostAttributes({ role: owner => owner.role, class: () => 'host', title: () => 'host directive', 'style.color': () => 'red' }) });

    /**
     * A tile with a host directive, writing attributes of its own.
     */
    class Tile extends CustomElement {
      public onInit(): void {
        started.push('component');
      }
    }
    const metadata = hostAttributes({ id: () => 'tile', title: () => 'component', 'style.color': () => 'blue', 'style.gap': () => '1px' });
    Object.defineProperty(Tile, Symbol.for('Symbol.metadata'), { value: Object.assign(metadata, { hostDirectives: [{ directive: Role }] }) });

    /**
     * A directive of the template, applied always.
     */
    class Tint extends CustomDirective {
      public onInit(): void {
        started.push('directive');
        this.element.setAttribute('data-tint', '');
      }
    }
    Object.defineProperty(Tint, Symbol.for('Symbol.metadata'), { value: hostAttributes({ class: () => 'tint', title: () => 'directive', 'style.color': () => 'green' }) });
    _defineDirective('tileTint', Tint);

    /**
     * A directive of the template, applied by a conditional binding.
     */
    class Mark extends CustomDirective { }
    Object.defineProperty(Mark, Symbol.for('Symbol.metadata'), { value: hostAttributes({ class: () => 'mark', 'style.color': () => 'black' }) });
    _defineDirective('tileMark', Mark);

    /**
     * A page applying directives to a tile.
     */
    class Page extends CustomElement {
      public on = signal(true);
    }

    const tile = await register('tile', Tile, () => '<p>tile</p>');
    const page = await register('page', Page, child => `<${child('tile')} class="own" @@tileTint @if (on()) { @@tileMark }>text</${child('tile')}>`, ['on']);
    const html = await renderToString(page.Server);

    expect(started).toEqual(['host directive', 'component', 'directive']);
    const written = /<server-tile-\d+ ([^>]*)>/.exec(html)![1];
    expect(written).toContain('class="own host tint mark"');
    expect(written).toContain('id="tile"');
    expect(written).toContain('title="directive"');
    expect(written).toContain('role="note"');
    expect(written).toContain('data-tint=""');
    expect(html).toContain('gap: 1px;');
    expect(html).toContain('color: black;');

    const host = load(html);
    const element = host.shadowRoot!.querySelector<HTMLElement>(tag('client', 'tile'))!;
    const report = observeHydration(element);
    tile.define();
    page.define();
    await flush();

    expect(report().mismatches).toEqual([]);
    expect(console.warn).not.toHaveBeenCalled();
    expect(element.className).toBe('own host tint mark');
    expect(element.style.getPropertyValue('color')).toBe('black');
    expect(element.style.getPropertyValue('gap')).toBe('1px');

    (host as Page).on.set(false);
    await flush();
    expect(element.className).toBe('own host tint');
    expect(element.style.getPropertyValue('color')).toBe('green');
  });

  describe('once the state changed while the server HTML waited', () => {
    let kind = 'old';

    /**
     * A page changing its state before what it holds hydrates.
     */
    class Page extends CustomElement {
      public on = signal<true | null>(true);
      public name = signal('old');
      public look = signal('color: red; order: 4');
    }
    const signals = ['on', 'name', 'look'];

    /**
     * A tile with a class of its own, adding another one with its code.
     */
    class Tile extends CustomElement {
      public onInit(): void {
        this.classList.add('code');
      }
    }

    beforeEach(() => {
      kind = 'old';
      Object.defineProperty(Tile, Symbol.for('Symbol.metadata'), { configurable: true, value: hostAttributes({ class: () => `tile-${kind}` }) });
    });

    /**
     * Changes what the page shows.
     */
    const change = (page: Page): void => {
      kind = 'new';
      page.on.set(null);
      page.name.set('new');
      page.look.set('order: 5');
    };

    it('removes from the content of a @hydrate what the server wrote and nothing gives any more, keeping what other code writes', async () => {
      /**
       * A directive naming what its element is, adding a class with its code.
       */
      class Tone extends CustomDirective {
        public onInit(): void {
          this.element.classList.add('code');
        }
      }
      Object.defineProperty(Tone, Symbol.for('Symbol.metadata'), { value: hostAttributes({ class: () => `tone-${kind}`, role: () => 'note' }) });
      _defineDirective('staleTone', Tone);
      customElements.define(tag('client', 'foreign'), class extends HTMLElement { });
      const tile = await register('tile', Tile, () => '<p>tile</p>');
      const page = await register('page', Page, child => `@hydrate (interaction) {<section>${[
        '<p class="{ name() }" part="{ name() }">string</p>',
        '<p class="base" class.on="{ on() }" style.margin="{ on() ? \'1px\' : null }" style.--gap="{ on() ? \'1px\' : null }">keys</p>',
        '<p style="{ look() }">style</p>',
        '<p class.base="{ true }" @if (on()) { class="extra" title="t" style.order="{ 3 }" @if (name()) { lang="en" } }>branch</p>',
        '<p @if (on()) { title="old" class="{ name() }" } @else { title="new" class="other" }>branches</p>',
        '<p @@staleTone>directive</p>',
        '<p @if (on()) { @@staleTone } @else if (!name()) { @@staleUnknown }>directive of a branch</p>',
        `<${child('foreign')} class="{ name() }" class.on="{ on() }"></${child('foreign')}>`,
        `<${child('tile')}></${child('tile')}>`
      ].join('')}</section>}`, signals);
      const host = load(await renderToString(page.Server)) as Page;
      const elements = Array.from(host.shadowRoot!.querySelector('section')!.children) as HTMLElement[];
      tile.define();
      page.define();
      elements[7].classList.add('library');
      change(host);

      elements[0].click();
      await flush();

      const { children } = host.shadowRoot!.querySelector('section')!;
      expect(Array.from(children)).toEqual(elements);
      expect(elements.map(({ attributes }) => Object.fromEntries(Array.from(attributes, ({ name, value }) => [name, value])))).toEqual([
        { class: 'new', part: 'new' },
        { class: 'base' },
        { style: 'order: 5;' },
        { class: 'base' },
        { title: 'new', class: 'other' },
        { class: 'code tone-new', role: 'note' },
        { class: '' },
        { class: 'old library new' },
        { class: 'code tile-new' }
      ]);
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('removes what the server wrote on a component waiting for its own trigger as it hydrates, but under the directives of the template, whose code already ran', async () => {
      class Waiting extends Tile { }
      Object.defineProperty(Waiting, Symbol.for('Symbol.metadata'), { value: Object.assign(hostAttributes({ class: () => `tile-${kind}` }), { hydrate: 'interaction' }) });
      class Raw extends CustomDirective {
        public onInit(): void {
          this.element.classList.add('raw');
        }
      }
      _defineDirective('staleRaw', Raw);
      const tile = await register('tile', Waiting, () => '<p>tile</p>');
      const page = await register('page', Page, child => `<${child('tile')} class="{ name() }"></${child('tile')}><${child('tile')} @@staleRaw></${child('tile')}>`, signals);
      const host = load(await renderToString(page.Server)) as Page;
      const [alone, directed] = host.shadowRoot!.querySelectorAll<HTMLElement>(tag('client', 'tile'));
      tile.define();
      page.define();
      change(host);
      await flush();

      expect(alone.className.split(' ').sort()).toEqual(['code', 'new', 'tile-old']);
      alone.click();
      directed.click();
      await flush();

      expect(alone.className.split(' ').sort()).toEqual(['code', 'new', 'tile-new']);
      expect(directed.className.split(' ').sort()).toEqual(['code', 'raw', 'tile-new', 'tile-old']);
    });

    it('removes it too from a component moved while it waited for its trigger', async () => {
      class Waiting extends Tile { }
      Object.defineProperty(Waiting, Symbol.for('Symbol.metadata'), { value: Object.assign(hostAttributes({ class: () => `tile-${kind}`, part: () => kind }), { hydrate: 'interaction' }) });
      const tile = await register('tile', Waiting, () => '<p>tile</p>');
      const page = await register('page', Page, child => `<${child('tile')}></${child('tile')}><p></p>`);
      const host = load(await renderToString(page.Server)) as Page;
      const moved = host.shadowRoot!.querySelector<HTMLElement>(tag('client', 'tile'))!;
      tile.define();
      page.define();
      change(host);
      await flush();

      moved.remove();
      await flush();
      host.shadowRoot!.append(moved);
      await flush();
      expect([moved.className.split(' ').sort().join(' '), moved.getAttribute('part')]).toEqual(['code tile-old', 'old']);

      moved.click();
      await flush();
      expect([moved.className.split(' ').sort().join(' '), moved.getAttribute('part')]).toEqual(['code tile-new', 'new']);
    });
  });

  it('writes the content a directive assigns to a component into its light DOM, after its shadow root, and adopts the component', async () => {
    const assigned = new Array<string>();

    /**
     * A directive filling its element: in `onInit` on the server, in an effect in the browser.
     */
    class TileFill extends CustomDirective {
      public onInit(): void {
        if (onServer) {
          this.element.innerHTML = '<b>bold</b>';
        }

        this.effect(() => {
          assigned.push(this.element.innerHTML);
          this.element.innerHTML = '<b>bold</b>';
        });
      }
    }
    _defineDirective('tileFill', TileFill);

    /**
     * A frame around its content.
     */
    class Frame extends CustomElement { }

    /**
     * A page filling a frame.
     */
    class Page extends CustomElement { }

    const frame = await register('frame', Frame, () => '<slot></slot>');
    const page = await register('page', Page, child => `<${child('frame')} @@tileFill></${child('frame')}><i>after</i>`);
    const html = await renderToString(page.Server);
    expect(html).toMatch(/<slot><\/slot><\/template><b>bold<\/b><\/server-frame-\d+><i>after<\/i>/);

    const host = load(html);
    const element = host.shadowRoot!.querySelector<HTMLElement>(tag('client', 'frame'))!;
    onServer = false;
    frame.define();
    page.define();
    await flush();

    expect(console.warn).not.toHaveBeenCalled();
    expect(host.shadowRoot!.querySelector(tag('client', 'frame'))).toBe(element);
    expect(assigned).toEqual(['<b>bold</b>']);
    expect(element.innerHTML).toBe('<b>bold</b>');
  });

  it('applies the directives of a component waiting for its resources once it is written, with what its onInit assigned to its content', async () => {
    /**
     * A directive titling its element.
     */
    class LaterTitle extends CustomDirective<HTMLElement> {
      public onInit(): void {
        this.element.title = 'later';
      }
    }
    _defineDirective('laterTitle', LaterTitle);

    /**
     * A component loading its data, writing its own light DOM.
     */
    class Loading extends CustomElement {
      public readonly user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, key: 'later-title' });

      public onInit(): void {
        this.textContent = '<own>';
      }
    }

    /**
     * A page titling the component.
     */
    class Page extends CustomElement { }

    await register('loading', Loading, () => '<p>{ user() }</p>', ['user']);
    const page = await register('page', Page, child => `<${child('loading')} @@laterTitle></${child('loading')}>`);

    expect(await renderToString(page.Server)).toMatch(/<server-loading-\d+ title="later"><template shadowrootmode="open"><p><!---->Ada<\/p><\/template>&lt;own&gt;<\/server-loading-\d+>/);
  });
});
