// @vitest-environment happy-dom
import type { ContextCache } from '@xaendar/compiler';
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  // Keeps the HTMLElement and the customElements of happy-dom, which both renders share
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const di = await import('@xaendar/di');
const { signal } = await import('@xaendar/reactivity');
const { createFixture, destroyFixtures } = await import('@xaendar/core/testing');
const { compile } = await import('@xaendar/compiler');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { hydrateFixture, hydrateHtml, renderFixture } = await import('@xaendar/ssr/testing');
const { CustomElement, Property, getTransferState } = core;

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
 * The cache of the metadata the browser compiles the templates with: no tag is a component.
 */
const cache = {
  getOrInsert: async () => ({ type: 'directive', properties: new Map() }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

/**
 * Declares an input on a component class as the accessor `@Property` decorates.
 *
 * @returns Initializes the input of an element, as the accessor does when the element is constructed.
 */
function declareInput(klass: object, name: string, value: unknown): (element: object) => unknown {
  const metadata = ((klass as Record<symbol, DecoratorMetadataObject | undefined>)[Symbol.for('Symbol.metadata')] ??= {});
  const values = new WeakMap<object, unknown>();
  const target = { get(this: object) { return values.get(this); }, set(this: object, input: unknown) { values.set(this, input); } };
  const access = { get: (element: object) => decorated.get.call(element) };
  const decorated = (Property(value) as unknown as (target: unknown, context: unknown) => { init(this: object, value: unknown): unknown, get(this: object): unknown, set(this: object, value: unknown): void })(target, { name, metadata, access });
  Object.defineProperty((klass as { prototype: object }).prototype, name, { get: decorated.get, set: decorated.set });
  return (element: object) => {
    const input = decorated.init.call(element, undefined);
    if (input) {
      target.set.call(element, input);
    }

    return decorated.get.call(element);
  };
}

let run = 0;

/**
 * Defines a component of the current test holding both renders of its template, as `xd test` compiles the components
 * of a project rendering on the server: the one of the browser and the one of the server.
 */
async function define<C extends Component>(Class: new () => C, template: string, signals: string[] = []): Promise<{ Class: new () => C, tag: string }> {
  const tag = `x-hydrated-${++run}`;
  customElements.define(tag, Class);
  core._defineRender(Class, evaluate(await compile(template, { signals, cache })));
  ssr._defineServerRender(Class, evaluate(await compileServer(template, { signals, templateDir: '/', cache })));
  return { Class, tag };
}

afterEach(() => {
  destroyFixtures();
  di.resetRoot();
  vi.restoreAllMocks();
});

describe('hydrateFixture', () => {
  it('hydrates the HTML of the server without differences, its inputs and its transfer state read, and stays reactive', async () => {
    const destroyed = vi.fn();

    /**
     * A greeting of the name of its input, counting its clicks, with the theme of the transfer state.
     */
    class Greeting extends CustomElement {
      public declare name: () => string;
      public readonly clicks = signal(0);
      public theme: string | undefined;

      constructor() {
        super();
        initName(this);
      }

      public onInit(): void {
        this.theme = getTransferState<string>('theme');
      }

      public onDestroy(): void {
        destroyed();
      }
    }
    const initName = declareInput(Greeting, 'name', 'nobody');
    const { Class, tag } = await define(Greeting, '<p class="{ theme }">Hello { name() }!</p><button (click)="clicks.set(clicks() + 1)">{ clicks() }</button>', ['name', 'clicks']);

    const fixture = await hydrateFixture(Class, { name: 'Ada' }, { state: { theme: 'dark' } });

    expect(fixture.element).toBeInstanceOf(Class);
    expect(fixture.element.localName).toBe(tag);
    expect(fixture.report).toEqual({ mismatches: [], errors: [] });
    expect(fixture.serverHtml).not.toContain('xaendar.eventContract');
    expect(fixture.serverHtml).toContain('data-xd-state');
    expect(fixture.query('p')!.outerHTML).toBe('<p class="dark">Hello Ada!</p>');
    expect(fixture.element.hasAttribute('data-xd-inputs')).toBe(false);

    fixture.query('button')!.click();
    await fixture.whenStable();
    expect(fixture.query('button')!.textContent).toBe('1');
    expect(() => fixture.setInputs({ name: 'Bob' } as never)).toThrow(`${tag} was not mounted by createFixture`);

    destroyFixtures();
    expect(destroyed).toHaveBeenCalledOnce();
    expect(document.body.innerHTML).toBe('');
    expect(document.querySelector('script')).toBeNull();
  });

  it('renders the page in a document of its own: the providers the server injects are not the ones the hydration finds', async () => {
    /**
     * A counter of the components injecting it, provided by the root of each document.
     */
    class Counter {
      public count = 0;
    }
    di.ProvideIn('root')(Counter);

    /**
     * A component showing how many components injected the counter before it, itself included.
     */
    class Counted extends CustomElement {
      public shown = 0;

      public onInit(): void {
        this.shown = ++di.inject(this, Counter).count;
      }
    }
    const { Class } = await define(Counted, '<b>{ shown }</b>');

    const fixture = await hydrateFixture(Class);

    expect(fixture.query('b')!.textContent).toBe('1');
    expect(di.inject(fixture.element, Counter).count).toBe(1);
    expect(fixture.report.mismatches).toEqual([]);
  });

  it('rejects with every difference, the component destroyed, when the browser renders other than the server', async () => {
    /**
     * A component rendering other content at each render: the server renders first.
     */
    class Drifting extends CustomElement {
      public static renders = 0;
      public readonly render = ++Drifting.renders;
    }
    const { Class, tag } = await define(Drifting, '<p title="{ render }">{ render }</p>@if (render === 1) {<b>server</b>} @else {<i>browser</i>}');

    const failure = hydrateFixture(Class);

    await expect(failure).rejects.toThrow([
      `<${tag}> hydrated other than the server rendered it:`,
      `- Xaendar: the server rendered in <${tag}> <!--xd-if:0--> where the browser renders <!--xd-if:1-->, which it renders again`,
      `- <b> removed in the shadow root of <${tag}>`,
      `- <i> created in the shadow root of <${tag}>`,
      `- the text "1" of the server written as "2" in <p> in the shadow root of <${tag}>`,
      `- the attribute title of <p> in the shadow root of <${tag}>: "1" on the server, "2" in the browser`,
      'Give { mismatches: \'report\' } to read them in the report of the fixture.'
    ].join('\n'));
    expect(document.body.innerHTML).toBe('');
  });

  it('names the form holding a difference, with fields named as what it reads, which the browser gives in place of its members', async () => {
    /**
     * A component rendering another text at each render, in a form.
     */
    class Naming extends CustomElement {
      public static renders = 0;
      public readonly render = ++Naming.renders;

      public afterRender(): void {
        const form = this.shadowRoot?.querySelector?.('form');
        for (const name of form instanceof HTMLFormElement ? ['getRootNode', 'localName'] : []) {
          Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
        }
      }
    }
    const { Class, tag } = await define(Naming, '<form>{ render }</form>');

    await expect(hydrateFixture(Class)).rejects.toThrow(`- the text "1" of the server written as "2" in <form> in the shadow root of <${tag}>`);
  });

  it('rejects with an inline style the browser renders other than the server, which moved it into a rule of its <style>', async () => {
    /**
     * A component rendering another color at each render, and the same width: the server renders first.
     */
    class Recolored extends CustomElement {
      public static renders = 0;
      public readonly color = ++Recolored.renders === 1 ? 'red' : 'blue';
    }
    const { Class, tag } = await define(Recolored, '<p style="{ \'color: \' + color }">p</p><i style="width: 1px">i</i>');

    const failure = hydrateFixture(Class);

    await expect(failure).rejects.toThrow([
      `<${tag}> hydrated other than the server rendered it:`,
      `- the attribute style of <p> in the shadow root of <${tag}>: "color: red;" on the server, "color: blue;" in the browser`,
      'Give { mismatches: \'report\' } to read them in the report of the fixture.'
    ].join('\n'));
  });

  it('hydrates without differences the @client and @defer blocks replacing the @placeholder of the server, the last of the shadow root and the ones before a node', async () => {
    /**
     * A page rendering parts only in the browser, a @defer waiting for the browser to be idle.
     */
    class Deferring extends CustomElement {
      public readonly ready = true;
    }
    const { Class } = await define(Deferring, [
      '<p>a</p>@client {<b>client</b>@if (ready) {<i>if</i>}} @placeholder {<i>wait</i>}<hr />',
      '@defer {<u>content</u>@client {<s>nested</s>}} @placeholder {<em>later</em>}<br />',
      '@client {<kbd>last</kbd>} @placeholder {<small>wait</small>}'
    ].join(''));

    const fixture = await hydrateFixture(Class);

    expect(fixture.serverHtml).toContain('<!--xd-c--><i>wait</i><!--/xd-c--><hr>');
    expect(fixture.report).toEqual({ mismatches: [], errors: [] });
    expect(fixture.element.shadowRoot!.textContent).toBe('aclientifcontentnestedlast');
  });

  it('rejects with what the server renders other than the browser in and around a @defer, its @placeholder replaced since', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    /**
     * A page rendering another text and another @placeholder at each render: the server renders first.
     */
    class Drifting extends CustomElement {
      public static renders = 0;
      public readonly render = ++Drifting.renders;
    }
    const { Class, tag } = await define(Drifting, [
      '@defer {<b>content</b>} @placeholder {<i title="{ render }">{ render }</i>@if (render === 1) {<s>server</s>}}',
      '<p>{ render }</p>@client {<kbd>client</kbd>}'
    ].join(''));

    const failure = hydrateFixture(Class);

    await expect(failure).rejects.toThrow([
      `<${tag}> hydrated other than the server rendered it:`,
      `- Xaendar: the server rendered in <${tag}> <!--xd-if:0--> where the browser renders <!--xd-if-->, which it renders again`,
      '- the text "1" of the server written as "2" in <i>',
      `- the text "1" of the server written as "2" in <p> in the shadow root of <${tag}>`,
      '- the attribute title of <i>: "1" on the server, "2" in the browser'
    ].join('\n'));
    warn.mockRestore();
  });

  it('reports the nodes the browser creates in the @placeholder of a @defer whose trigger does not fire, kept since, the last of the shadow root and one before a node', async () => {
    /**
     * A page whose @placeholders hold an interpolation the server renders empty and the browser fills.
     */
    class Waiting extends CustomElement {
      public static renders = 0;
      public readonly text = Waiting.renders++ ? 'filled' : '';
    }
    const { Class } = await define(Waiting, [
      '@defer (interaction) {<b>content</b>} @placeholder {<i>wait</i>{ text }}<hr />',
      '@defer (interaction) {<u>content</u>} @placeholder {<s>wait</s>{ text }}'
    ].join(''));

    const fixture = await hydrateFixture(Class, undefined, { mismatches: 'report' });
    const root = fixture.element.shadowRoot!;
    const [first, last] = Array.from(root.childNodes).filter(node => (node as Node).nodeType === Node.TEXT_NODE);

    expect(fixture.report).toEqual({ mismatches: [{ kind: 'created', node: first, parent: root }, { kind: 'created', node: last, parent: root }], errors: [] });
    expect(root.textContent).toBe('waitfilledwaitfilled');
  });

  it('reports the node the browser creates in the @placeholder of a @defer whose trigger does not fire, a @client it holds swapped since, and leaves out the one of a @defer swapping', async () => {
    /**
     * A page whose @placeholders hold a @client and an interpolation the server renders empty and the browser fills.
     */
    class Nesting extends CustomElement {
      public static renders = 0;
      public readonly text = Nesting.renders++ % 2 ? 'filled' : '';
    }
    const { Class } = await define(Nesting, '@defer (interaction) {<b>content</b>} @placeholder {@client {<s>c</s>} @placeholder {<i>p</i>}{ text }}<hr />');

    const fixture = await hydrateFixture(Class, undefined, { mismatches: 'report' });
    const root = fixture.element.shadowRoot!;
    const text = Array.from(root.childNodes).find(node => (node as Node).nodeType === Node.TEXT_NODE);

    expect(fixture.serverHtml).toContain('<!--xd-d--><!--xd-c--><i>p</i><!--/xd-c--><!----><!--/xd-d--><hr>');
    expect(fixture.report).toEqual({ mismatches: [{ kind: 'created', node: text, parent: root }], errors: [] });
    expect(root.textContent).toBe('cfilled');

    /**
     * The same page, the @defer swapping once the browser is idle.
     */
    class Swapping extends Nesting {}
    const { Class: Idle } = await define(Swapping, '@defer {<b>content</b>} @placeholder {@client {<s>c</s>} @placeholder {<i>p</i>}{ text }}<hr />');

    const swapped = await hydrateFixture(Idle);

    expect(swapped.report).toEqual({ mismatches: [], errors: [] });
    expect(swapped.element.shadowRoot!.textContent).toBe('content');
  });

  it('reports the node the browser creates in the @placeholder of a last @defer whose trigger does not fire, before a last @client it holds', async () => {
    /**
     * A page whose last @defer holds, last in its @placeholder, a @client with no closing marker.
     */
    class LastNesting extends CustomElement {
      public static renders = 0;
      public readonly text = LastNesting.renders++ % 2 ? 'filled' : '';
    }
    const { Class } = await define(LastNesting, '@defer (interaction) {<b>content</b>} @placeholder {{ text }@client {<s>c</s>} @placeholder {<i>p</i>}}');

    const fixture = await hydrateFixture(Class, undefined, { mismatches: 'report' });
    const root = fixture.element.shadowRoot!;
    const text = Array.from(root.childNodes).find(node => (node as Node).nodeType === Node.TEXT_NODE);

    expect(fixture.serverHtml).toContain('<!--xd-d--><!----><!--xd-c--><i>p</i>');
    expect(fixture.report).toEqual({ mismatches: [{ kind: 'created', node: text, parent: root }], errors: [] });
    expect(root.textContent).toBe('filledc');

    /**
     * The same page, the @defer swapping once the browser is idle.
     */
    class LastSwapping extends LastNesting {}
    const { Class: Idle } = await define(LastSwapping, '@defer {<b>content</b>} @placeholder {{ text }@client {<s>c</s>} @placeholder {<i>p</i>}}');

    const swapped = await hydrateFixture(Idle);

    expect(swapped.report).toEqual({ mismatches: [], errors: [] });
    expect(swapped.element.shadowRoot!.textContent).toBe('content');
  });

  it('only reports the differences when asked', async () => {
    /**
     * A component rendering another text at each render.
     */
    class Counting extends CustomElement {
      public static renders = 0;
      public readonly render = ++Counting.renders;
    }
    const { Class } = await define(Counting, '<p>{ render }</p>');

    const fixture = await hydrateFixture(Class, undefined, { mismatches: 'report' });

    expect(fixture.report).toEqual({ mismatches: [{ kind: 'text', node: fixture.query('p')!.lastChild, server: '1', browser: '2' }], errors: [] });
    expect(fixture.query('p')!.textContent).toBe('2');
  });

  it('rejects with the errors reported while it hydrates, the first one as the cause', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    /**
     * A component failing in the browser.
     */
    class Failing extends CustomElement {
      public static renders = 0;

      public onInit(): void {
        if (Failing.renders++) {
          throw new Error('failed in the browser');
        }
      }
    }
    const { Class, tag } = await define(Failing, '<p>content</p>');

    const failure = await hydrateFixture(Class).catch((error: Error) => error);

    expect((failure as Error).message).toContain(`<${tag}> hydrated other than the server rendered it:`);
    expect((failure as Error).message).toContain('- error: failed in the browser');
    expect((failure as Error).cause).toEqual(new Error('failed in the browser'));
    warn.mockRestore();
  });

  it('records the error happy-dom throws to the code inserting an element whose constructor throws', async () => {
    /**
     * A component whose constructor fails in the browser.
     */
    class Unbuilt extends CustomElement {
      public static renders = 0;

      constructor() {
        super();
        // Every other construction: the server constructs first
        if (Unbuilt.renders++ % 2) {
          throw 'not built';
        }
      }
    }
    const { Class } = await define(Unbuilt, '<p>content</p>');

    const fixture = await hydrateFixture(Class, undefined, { mismatches: 'report' });

    expect(fixture.report.errors).toContain('not built');
    await expect(hydrateFixture(Class)).rejects.toThrow('- error: not built');
  });
});

describe('the providers of a fixture', () => {
  /**
   * The service of the components.
   */
  class Cart {
    public readonly total: number = 3;
  }

  /**
   * The one of the tests.
   */
  class FakeCart extends Cart {
    public static created = 0;
    public static disposed = 0;
    public override readonly total = 7;
    constructor() {
      super();
      FakeCart.created++;
    }

    public [Symbol.dispose](): void {
      FakeCart.disposed++;
    }
  }

  /**
   * Defines a component declaring its service, which shows its total.
   */
  async function defineShop() {
    /**
     * A shop.
     */
    class Shop extends CustomElement {
      public total = 0;

      public onInit(): void {
        this.total = di.inject(this, Cart).total;
      }
    }
    di.Provide([Cart])(Shop);
    const shop = await define(Shop, '<b>{ total }</b>');
    // As @WebComponent writes it, for createFixture
    Object.defineProperty(Shop, Symbol.for('Symbol.metadata'), { value: { selector: shop.tag } });
    return shop;
  }

  afterEach(() => {
    FakeCart.created = FakeCart.disposed = 0;
  });

  it('are seen by the component createFixture mounts from its onInit, and disposed of with it', async () => {
    const { Class } = await defineShop();
    const fixture = createFixture(Class, { providers: [{ token: Cart, class: FakeCart }] });
    expect(fixture.query('b')!.textContent).toBe('7');
    expect(createFixture(Class).query('b')!.textContent).toBe('3');
    fixture.destroy();
    expect([FakeCart.created, FakeCart.disposed]).toEqual([1, 1]);
  });

  it('are seen on both sides by hydrateFixture, each with its own value, and by renderFixture', async () => {
    const { Class } = await defineShop();
    const providers = [{ token: Cart, class: FakeCart }] as const;
    const fixture = await hydrateFixture(Class, undefined, { providers });
    expect(fixture.serverHtml).toContain('7');
    expect(fixture.query('b')!.textContent).toBe('7');
    expect([FakeCart.created, FakeCart.disposed]).toEqual([2, 1]);
    fixture.destroy();
    expect(FakeCart.disposed).toBe(2);

    expect((await renderFixture(Class, undefined, { providers })).markup()).toContain('<b>7</b>');
    expect(FakeCart.disposed).toBe(3);
    expect((await renderFixture(Class)).markup()).toContain('<b>3</b>');
  });

  it('are taken away when the hydration cannot start', async () => {
    const { Class } = await defineShop();
    vi.spyOn(customElements, 'get').mockReturnValue(undefined);
    await expect(hydrateFixture(Class, undefined, { providers: [{ token: Cart, class: FakeCart }] })).rejects.toThrow('is not defined, so nothing would hydrate it');
    expect((globalThis as unknown as Record<symbol, Map<object, unknown>>)[Symbol.for('xaendar.fixtureProviders')].size).toBe(0);
  });

  it('are checked against their tokens, as the ones of createInjector', async () => {
    const { Class } = await defineShop();
    const API_URL = new di.DIToken<string>('API_URL');
    // Never called: what the types refuse
    const refused = () => {
      // @ts-expect-error: a number is no URL
      createFixture(Class, { providers: [{ token: API_URL, value: 1 }] });
      // @ts-expect-error: a class without the members of the service
      createFixture(Class, { providers: [{ token: Cart, class: Map }] });
      // @ts-expect-error: an initializer
      createFixture(Class, { providers: [di.provideInitializer(() => undefined)] });
      // @ts-expect-error: a number is no URL
      void hydrateFixture(Class, undefined, { providers: [{ token: API_URL, value: 1 }] });
      // @ts-expect-error: a number is no URL
      void renderFixture(Class, undefined, { providers: [{ token: API_URL, value: 1 }] });
    };
    expect(refused).toBeTypeOf('function');
    createFixture(Class, { providers: [Cart, { token: API_URL, factory: () => '/api' }] });
  });
});

describe('hydrateHtml', () => {
  it('hydrates HTML rendered elsewhere into the target given, which stays once the fixture is destroyed', async () => {
    /**
     * A static badge.
     */
    class Badge extends CustomElement { }
    const { Class, tag } = await define(Badge, '<b>badge</b>');
    const { page } = await renderFixture(Class);
    const target = document.body.appendChild(document.createElement('section'));

    const fixture = await hydrateHtml<InstanceType<typeof Class>>(page.html, { target });

    expect(fixture.element.parentNode).toBe(target);
    expect(fixture.serverHtml).toBe(`<${tag}><template shadowrootmode="open"><b>badge</b></template></${tag}>`);
    // Removed by the test: the fixture removes the rest
    fixture.element.remove();
    fixture.destroy();
    expect(target.isConnected).toBe(true);
    expect(target.childNodes).toHaveLength(0);
    target.remove();
  });

  it('describes the differences in the light DOM, in a shadow root and of a comment', async () => {
    /**
     * A component changing its light DOM and its shadow root in the browser.
     */
    class Changing extends CustomElement {
      public static renders = 0;

      public onInit(): void {
        if (Changing.renders++) {
          this.setAttribute('data-changed', '');
          this.firstChild!.remove();
          queueMicrotask(() => this.shadowRoot!.append('added'));
        }
      }
    }
    const { Class, tag } = await define(Changing, '<b>content</b>');
    const { html } = await renderFixture(Class);

    await expect(hydrateHtml(html.replace(`<${tag}>`, `<${tag}><!--note-->`))).rejects.toThrow([
      `- <!--note--> removed in <${tag}>`,
      `- "added" created in the shadow root of <${tag}>`,
      `- the attribute data-changed of <${tag}>: null on the server, "" in the browser`
    ].join('\n'));
  });

  it('refuses HTML holding nothing to hydrate', async () => {
    await expect(hydrateHtml('<style></style>')).rejects.toThrow('The HTML holds no element to hydrate');
  });

  it('refuses a root whose class is not defined, by its tag or by the one it customizes', async () => {
    await expect(hydrateHtml('<x-undefined-root></x-undefined-root>')).rejects.toThrow('<x-undefined-root> is not defined, so nothing would hydrate it: import the class of its component in the spec, as a value');
    await expect(hydrateHtml('<button is="x-undefined-button"></button>')).rejects.toThrow('<x-undefined-button> is not defined');
    expect(document.body.innerHTML).toBe('');
  });
});
