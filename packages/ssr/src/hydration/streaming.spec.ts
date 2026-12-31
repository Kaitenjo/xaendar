// @vitest-environment happy-dom
import type { Resource } from '@xaendar/reactivity';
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
const { CustomElement, _defineRender } = core;
const { renderToStream, _defineServerRender } = ssr;
const { loadServerHtml } = await import('@xaendar/ssr/testing');
const { prepareServerHtml } = await import('../testing/load-server-html');
const { createSwap } = await import('../utils/swap-part/swap-part.util');
const { eventContract } = await import('../utils/event-contract/event-contract.util');

type Component = InstanceType<typeof CustomElement>;

/**
 * The runtime helpers the code of both generators imports, given to it as parameters.
 */
const helpers: Record<string, unknown> = Object.assign({}, core, ssr);

/**
 * The function the script of each part calls, one per page, as the first part brings it.
 */
let swap: ReturnType<typeof createSwap>;

/**
 * The cache the browser compiles the templates with, whose components take no input.
 */
const cache = {
  getOrInsert: async () => ({ type: 'component', properties: new Map() }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

let run = 0;
let onServer = true;
let reading = true;
/**
 * The loads of the resources of the test, by side.
 */
let loads = new Array<string>();

const tag = (side: 'server' | 'client', name: string) => `${side}-${name}-${run}`;
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Evaluates the code of a template, the imports of the runtime helpers given as parameters.
 */
function evaluate<Render>(code: string): Render {
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

/**
 * Compiles a template with both generators, and registers a class of the component for each side. The template may render
 * the components named by `children`.
 */
async function register(name: string, Base: Constructor<Component>, template: (tag: (name: string) => string) => string, signals: string[] = [], children: string[] = []): Promise<{ Server: Constructor<Component>, define: () => void }> {
  const Server = class extends Base { };
  customElements.define(tag('server', name), Server);
  const imports = children.map(child => ({ type: 'component', selector: tag('server', child), properties: new Map() }));
  const serverCache = { getImport: async (imported: string) => imports[Number(imported.slice('Imported'.length))] } as unknown as ContextCache;
  const declarations = children.length ? `@import { ${children.map((_, index) => `Imported${index}`).join(', ')} } from './imported'` : '';
  _defineServerRender(Server, evaluate(await compileServer(`${declarations}${template(child => tag('server', child))}`, { signals, templateDir: '/', cache: serverCache })));

  const Client = class extends Base { };
  _defineRender(Client, evaluate(await compile(template(child => tag('client', child)), { signals, cache })));
  return { Server, define: () => customElements.define(tag('client', name), Client) };
}

/**
 * Creates a streamed resource whose loader settles, on the server, once the test tells: in the browser it loads at once.
 */
function streamed<Value>(owner: Component, key: string, later: Promise<Value>, inBrowser: Value): Resource<Value | undefined> {
  return resource(() => 1, () => {
    loads.push(`${onServer ? 'server' : 'client'} ${key}`);
    return onServer ? later : Promise.resolve(inBrowser);
  }, { owner, key, stream: true });
}

/**
 * Renders a page, puts its first part in the document and gives what reads the next ones, each put there as a browser
 * reading the response does: its transfer state, its template, then its script run.
 */
async function open(Server: Constructor<Component>): Promise<{ host: Element, next: () => Promise<string | undefined> }> {
  const page = await renderToStream(Server);
  const host = loadServerHtml(page.html.replaceAll('server-', 'client-'));
  const reader = page.stream!.getReader();
  return {
    host,
    next: async () => {
      onServer = true;
      const { value } = await reader.read();
      onServer = false;
      value && arrive(value.replaceAll('server-', 'client-'));
      return value;
    }
  };
}

/**
 * Puts a part of the page in the document.
 */
function arrive(part: string): void {
  const state = /^<script type="application\/json" data-xd-state>(.*?)<\/script>/s.exec(part);
  if (state) {
    const script = document.createElement('script');
    script.type = 'application/json';
    script.setAttribute('data-xd-state', '');
    script.textContent = state[1];
    document.body.append(script);
  }

  const template = /<template data-xd-part="([^"]*)">(.*)<\/template><script>/s.exec(part);
  if (template) {
    const element = document.createElement('template');
    element.setAttribute('data-xd-part', template[1]);
    element.content.append(...prepareServerHtml(`<div>${template[2]}</div>`).root.childNodes);
    document.body.append(element);
  }

  const call = document.createElement('script');
  call.type = 'text/plain';
  document.body.append(call);
  const [id, selected, names] = JSON.parse(`[${/\(document\.currentScript,(.*)\)<\/script>$/s.exec(part)![1]}]`);
  swap(call, id, selected, names);
}

/**
 * Ends the page, as a browser does once it read it.
 */
function endPage(): void {
  reading = false;
  document.dispatchEvent(new Event('DOMContentLoaded'));
}

beforeEach(() => {
  run++;
  swap = createSwap(core._SSR_MARKERS.await, core._STREAM_EVENT, core._SERVER_STYLE_ATTRIBUTE, core._EVENT_CONTRACT_KEY);
  onServer = true;
  reading = true;
  loads = [];
  vi.spyOn(document, 'readyState', 'get').mockImplementation(() => reading ? 'loading' : 'interactive');
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  endPage();
  document.body.innerHTML = '';
  delete window[core._EVENT_CONTRACT_KEY];
  vi.restoreAllMocks();
});

describe('a streamed page', () => {
  it('puts a part in place of the @loading of a component not hydrated, which then adopts it', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A profile whose user follows the page.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `before-${run}`, later.promise, 'Bob');
    }
    const profile = await register('before', Profile, () => '<h2 style="color: red">Profile</h2>@await (user) {<b style="color: blue">{ user() }</b><i>end</i>} @loading {<i>loading</i>}<footer>end</footer>', ['user']);
    const { host, next } = await open(profile.Server);
    const root = host.shadowRoot!;
    expect(root.innerHTML).toContain('<!--xd-a:1:1--><i>loading</i><!--/xd-a--><footer>end</footer>');

    later.resolve('Ada');
    await next();
    expect(root.innerHTML).toContain('<!--xd-a:0--><b data-xd-style="1.0"><!---->Ada</b><i>end</i><!--/xd-a--><footer>end</footer>');
    expect(Array.from(root.querySelectorAll('style')).map(style => style.getAttribute('data-xd-style'))).toEqual(['1', '']);
    expect(await next()).toBeUndefined();
    await flush();
    expect(document.querySelector('template')).toBeNull();
    const bold = root.querySelector('b')!;

    profile.define();
    await flush();
    expect(root.querySelector('b')).toBe(bold);
    expect([bold.style.color, root.querySelector('h2')!.style.color, root.querySelector('style')]).toEqual(['blue', 'red', null]);
    expect([(host as Profile).user(), loads]).toEqual(['Ada', [`server before-${run}`]]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('adopts a part in a component hydrated already, with the components it holds, loading nothing', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A card loading its text, transferred with the part holding it.
     */
    class Card extends CustomElement {
      public readonly text = resource(() => 1, () => {
        loads.push(onServer ? 'server card' : 'client card');
        return Promise.resolve('Text');
      }, { owner: this, key: `card-${run}` });
      public clicks = 0;

      public add(): void {
        this.clicks++;
      }
    }
    /**
     * A profile whose user follows the page.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `after-${run}`, later.promise, 'Bob');
      public readonly shown = signal(true);
    }
    const card = await register('card', Card, () => '<p style="color: green">{ text() }</p><button (click)="add()"></button>', ['text']);
    const profile = await register('after', Profile, tag => `<div>@await (user) {<b style="color: blue">{ user() }</b>@if (shown()) {<${tag('card')}></${tag('card')}>}} @loading {<i>loading</i>}</div>`, ['user', 'shown'], ['card']);
    const { host, next } = await open(profile.Server);
    const root = host.shadowRoot!;
    onServer = false;
    card.define();
    profile.define();
    await flush();
    const loading = root.querySelector('i');
    expect([loading?.textContent, (host as Profile).user.status()]).toEqual(['loading', 'loading']);

    later.resolve('Ada');
    await next();
    await flush();
    expect(root.innerHTML).toBe(`<div><b style="color: blue;">Ada</b><${tag('client', 'card')}></${tag('client', 'card')}></div>`);
    const element = root.querySelector(tag('client', 'card')) as Card;
    expect(element.shadowRoot!.querySelector('p')!.textContent).toBe('Text');
    expect(element.shadowRoot!.querySelector('p')!.style.color).toBe('green');
    element.shadowRoot!.querySelector('button')!.click();
    expect(element.clicks).toBe(1);
    expect(loads).toEqual([`server after-${run}`, 'server card']);
    expect(document.querySelector('template')).toBeNull();

    // Its hydration is over: what changes from now on is created
    (host as Profile).shown.set(false);
    await flush();
    (host as Profile).shown.set(true);
    await flush();
    expect(root.querySelector(tag('client', 'card'))).not.toBe(element);
    (host as Profile).user.reload();
    await flush();
    expect(root.querySelector('b')!.textContent).toBe('Bob');
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('removes from a part what the server wrote and the state changed meanwhile no longer gives', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A profile whose tab changes before its user comes.
     */
    class Profile extends CustomElement {
      public tab = signal('old');
      public user: Resource<string | undefined> = streamed(this, 'user', later.promise, 'browser');
    }
    const profile = await register('stale', Profile, () => '@await (user) {<b class="{ tab() }" @if (tab() === \'old\') { title="old" }>{ user() }</b>} @loading {<i>loading</i>}', ['tab', 'user']);
    const { host, next } = await open(profile.Server);
    onServer = false;
    profile.define();
    (host as Profile).tab.set('new');
    await flush();
    later.resolve('Ada');
    await next();
    await flush();

    expect(host.shadowRoot!.querySelector('b')!.outerHTML).toBe('<b class="new">Ada</b>');
    expect(loads).toEqual(['server user']);
  });

  it('adopts the @error of a resource failing, and the parts of a part', async () => {
    const outer = Promise.withResolvers<string>();
    const inner = Promise.withResolvers<string>();
    /**
     * A panel whose content waits for another resource.
     */
    class Panel extends CustomElement {
      public readonly outer: Resource<string | undefined> = streamed(this, `outer-${run}`, outer.promise, 'Bob');
      public readonly inner: Resource<string | undefined> = streamed(this, `inner-${run}`, inner.promise, 'Bob');
    }
    const panel = await register('nested', Panel, () => '@await (outer) {<b>{ outer() }</b>@await (inner) {<b>{ inner() }</b>} @loading {<i>inner</i>} @error (error) {<u>{ error.message }</u>}<hr />} @loading {<i>outer</i>}<footer></footer>', ['outer', 'inner']);
    const { host, next } = await open(panel.Server);
    const root = host.shadowRoot!;
    onServer = false;
    panel.define();
    await flush();

    outer.resolve('Ada');
    await next();
    await flush();
    expect(root.innerHTML).toBe('<b>Ada</b><i>inner</i><!--/xd-a--><hr><!--/xd-a--><footer></footer>');
    inner.reject(new Error('down'));
    await next();
    await flush();
    expect(root.innerHTML).toBe('<b>Ada</b><u>down</u><!--/xd-a--><hr><!--/xd-a--><footer></footer>');
    expect(await next()).toBeUndefined();
    expect(loads).toEqual([`server outer-${run}`, `server inner-${run}`]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('loads in the browser what a page ending early did not bring, and what a part tells is not coming', async () => {
    /**
     * A profile with two resources following the page.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `lost-${run}`, new Promise<string>(() => undefined), 'Bob');
      public readonly other: Resource<string | undefined> = streamed(this, `refused-${run}`, new Promise<string>(() => undefined), 'Carl');
    }
    const profile = await register('lost', Profile, () => '@await (user) {<b>{ user() }</b>} @loading {<i>user</i>}@await (other) {<u>{ other() }</u>} @loading {<i>other</i>}', ['user', 'other']);
    const { host } = await open(profile.Server);
    const root = host.shadowRoot!;
    onServer = false;
    profile.define();
    await flush();
    expect(root.innerHTML).toBe('<i>user</i><!--/xd-a--><i>other</i>');

    // An event of a part holding nothing of them
    document.dispatchEvent(new CustomEvent(core._STREAM_EVENT));
    arrive(`<script type="application/json" data-xd-state>${JSON.stringify({ 'xaendar.resource': { [`refused-${run}`]: null } })}</script><script>f(document.currentScript,"","",[])</script>`);
    await flush();
    expect(root.innerHTML).toBe('<i>user</i><!--/xd-a--><u>Carl</u>');
    endPage();
    await flush();
    expect(root.innerHTML).toBe('<b>Bob</b><!--/xd-a--><u>Carl</u>');
    expect(loads.filter(load => load.startsWith('client'))).toEqual([`client refused-${run}`, `client lost-${run}`]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('fills the @await of a component not hydrated yet, held by a part a hydrated component adopted', async () => {
    const [outer, inner] = [Promise.withResolvers<string>(), Promise.withResolvers<string>()];
    /**
     * A list whose content follows the page.
     */
    class List extends CustomElement {
      public readonly heading: Resource<string | undefined> = streamed(this, `held-title-${run}`, outer.promise, 'browser');
    }
    /**
     * A row of the list, whose content follows the one of the list.
     */
    class Row extends CustomElement {
      public readonly text: Resource<string | undefined> = streamed(this, `held-text-${run}`, inner.promise, 'browser');
    }
    const row = await register('held-row', Row, () => '@await (text) {<b>{ text() }</b>} @loading {<i>loading</i>}', ['text']);
    const list = await register('held-list', List, tag => `@await (heading) {<${tag('held-row')}></${tag('held-row')}>} @loading {<i>loading</i>}`, ['heading'], ['held-row']);
    const { host, next } = await open(list.Server);
    onServer = false;
    list.define();
    await flush();

    outer.resolve('Title');
    await next();
    await flush();
    const element = host.shadowRoot!.querySelector(tag('client', 'held-row'))!;
    expect(element.shadowRoot!.querySelector('i')!.textContent).toBe('loading');
    inner.resolve('Text');
    await next();
    expect(element.shadowRoot!.querySelector('b')!.textContent).toBe('Text');

    row.define();
    await flush();
    expect(element.shadowRoot!.textContent).toBe('Text');
    expect(loads.filter(load => load.startsWith('client'))).toEqual([]);
  });

  it('waits for nothing once the page is read, and loads the new params of a resource waiting', async () => {
    const params = new Array<ReturnType<typeof signal<number>>>();
    /**
     * A profile whose user depends on a signal.
     */
    class Profile extends CustomElement {
      public readonly userId = signal(1);
      public readonly user = resource(() => this.userId(), ({ params }) => onServer ? new Promise<string>(() => undefined) : Promise.resolve(`user ${params}`), { owner: this, key: id => `changed-${run}-${id}`, stream: true });

      constructor() {
        super();
        params.push(this.userId);
      }
    }
    const profile = await register('changed', Profile, () => '@await (user) {<b>{ user() }</b>} @loading {<i>loading</i>}', ['user']);
    const { host } = await open(profile.Server);
    onServer = false;
    profile.define();
    await flush();
    params.at(-1)!.set(2);
    await flush();
    expect(host.shadowRoot!.innerHTML).toBe('<b>user 2</b>');
    endPage();
    await flush();
    expect(host.shadowRoot!.innerHTML).toBe('<b>user 2</b>');
  });

  it('renders again, without a warning, a block whose resources settled before its part arrived', async () => {
    /**
     * A profile whose user follows the page.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `early-${run}`, new Promise<string>(() => undefined), 'Bob');
    }
    const profile = await register('early', Profile, () => '<p></p>@await (user) {<b>{ user() }</b>} @loading {<i>loading</i>}', ['user']);
    const { host } = await open(profile.Server);
    onServer = false;
    arrive(`<script type="application/json" data-xd-state>${JSON.stringify({ 'xaendar.resource': { [`early-${run}`]: ['Ada'] } })}</script><script>f(document.currentScript,"","",[])</script>`);
    profile.define();
    await flush();
    expect(host.shadowRoot!.innerHTML).toBe('<p></p><b>Ada</b>');
    expect(loads).toEqual([`server early-${run}`]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('loads at once a resource hydrating after a page which never brought its value', async () => {
    /**
     * A profile whose user follows the page.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `ended-${run}`, new Promise<string>(() => undefined), 'Bob');
    }
    const profile = await register('ended', Profile, () => '@await (user) {<b>{ user() }</b>} @loading {<i>loading</i>}', ['user']);
    const { host } = await open(profile.Server);
    onServer = false;
    endPage();
    profile.define();
    await flush();
    expect(host.shadowRoot!.innerHTML).toBe('<b>Bob</b>');
    expect(loads).toEqual([`server ended-${run}`, `client ended-${run}`]);
  });

  it('removes a part whose render throws in the browser, which reports it', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A profile whose content throws in the browser alone.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `throwing-${run}`, later.promise, 'Bob');

      public check(name: string): string {
        if (!onServer) {
          throw new Error('refused');
        }

        return name;
      }
    }
    const profile = await register('throwing', Profile, () => '@await (user) {<b>one</b>@if (check(user())) {<u>two</u>}<b>three</b>} @loading {<i>loading</i>}', ['user']);
    const { host, next } = await open(profile.Server);
    onServer = false;
    profile.define();
    await flush();
    const errors = new Array<unknown>();
    const { queueMicrotask } = globalThis;
    // The way `reportError` reports: an error thrown in a microtask
    vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(callback => queueMicrotask(() => {
      try {
        callback();
      } catch (error) {
        errors.push(error);
      }
    }));
    later.resolve('Ada');
    await next();
    await flush();
    expect(errors).toEqual([new Error('refused')]);
    expect(host.shadowRoot!.querySelectorAll('b, i, u')).toHaveLength(0);
  });

  it('follows the parts swapped in the content of a @hydrate waiting for its trigger, recording their events', async () => {
    const later = Promise.withResolvers<string>();
    const deep = Promise.withResolvers<string>();
    /**
     * A profile whose content hydrates once the user acts on it.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `lazy-${run}`, later.promise, 'Bob');
      public readonly deep: Resource<string | undefined> = streamed(this, `deep-${run}`, deep.promise, 'Bob');
      public readonly clicks = signal(0);
    }
    const profile = await register('lazy', Profile, () => '@if (clicks() < 9) {@hydrate (interaction) {@await (user) {<button (click)="clicks.set(clicks() + 1)">{ user() }</button>} @loading {<i>loading</i>}<section>@await (deep) {<button (click)="clicks.set(clicks() + 2)">{ deep() }</button>} @loading {<i>deep</i>}</section>}}<output>{ clicks() }</output>', ['user', 'deep', 'clicks']);
    const { host, next } = await open(profile.Server);
    const root = host.shadowRoot!;
    onServer = false;
    profile.define();
    await flush();

    later.resolve('Ada');
    await next();
    deep.resolve('Deep');
    await next();
    const [button, inner] = root.querySelectorAll('button');
    expect([button.textContent, inner.textContent]).toEqual(['Ada', 'Deep']);
    button.click();
    await flush();
    expect(root.querySelector('output')!.textContent).toBe('1');
    inner.click();
    await flush();
    expect(root.querySelector('output')!.textContent).toBe('3');
    expect(root.querySelector('button')).toBe(button);
    expect(loads.filter(load => load.startsWith('client'))).toEqual([]);

    (host as Profile).clicks.set(9);
    await flush();
    expect(root.innerHTML).toBe('<!--/xd-if--><output>9</output>');
  });

  it('adopts a part holding nothing, for a block whose resources select no branch, and hydrates the ones of a part they swapped', async () => {
    const nothing = Promise.withResolvers<string | undefined>();
    /**
     * A profile whose value is undefined.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed<string | undefined>(this, `nothing-${run}`, nothing.promise, 'Bob');
      public readonly items = signal(['a']);
    }
    const profile = await register('nothing', Profile, () => '<section>@await (user) {<b></b>} @loading {<i></i>}</section>@hydrate (interaction) {<p>@await (user) {@for (item of items(); track item) {<b>{ item }</b>}} @loading {<i></i>}</p>}', ['user', 'items']);
    const { host, next } = await open(profile.Server);
    onServer = false;
    profile.define();
    await flush();
    nothing.resolve(undefined);
    await next();
    await next();
    await flush();
    expect([host.shadowRoot!.querySelector('section')!.innerHTML, host.shadowRoot!.querySelector('p')!.innerHTML]).toEqual(['', '<!--xd-a-->']);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('follows a part swapped at the top of a @hydrate, the content of an element or of the template', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A profile whose content hydrates once the user acts on it, in an element.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `top-${run}`, later.promise, 'Bob');
      public readonly items = signal(['a']);
      public readonly clicks = signal(0);
    }
    const profile = await register('top', Profile, () => '<div>@hydrate (interaction) {@await (user) {@for (item of items(); track item) {<button (click)="clicks.set(clicks() + 1)">{ item }</button>}} @loading {<i>loading</i>}}</div><output>{ clicks() }</output>', ['user', 'items', 'clicks']);
    const { host, next } = await open(profile.Server);
    const root = host.shadowRoot!;
    onServer = false;
    profile.define();
    await flush();
    later.resolve('Ada');
    await next();
    root.querySelector('button')!.click();
    await flush();
    expect(root.querySelector('output')!.textContent).toBe('1');
    (host as Profile).items.set(['a', 'b']);
    await flush();
    expect(root.querySelectorAll('button')).toHaveLength(2);
  });

  it('creates the rows a part adopted holds from then on', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A list following the page.
     */
    class List extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `rows-${run}`, later.promise, 'Bob');
      public readonly items = signal(['a']);
    }
    const list = await register('rows', List, () => '@await (user) {@for (item of items(); track item) {<b>{ item }</b>}}', ['user', 'items']);
    const { host, next } = await open(list.Server);
    onServer = false;
    list.define();
    await flush();
    later.resolve('Ada');
    await next();
    await flush();
    const bold = host.shadowRoot!.querySelector('b');
    (host as List).items.set(['b', 'a', 'c']);
    await flush();
    expect(Array.from(host.shadowRoot!.querySelectorAll('b')).map(element => element.textContent)).toEqual(['b', 'a', 'c']);
    expect(host.shadowRoot!.querySelectorAll('b')[1]).toBe(bold);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('extends the event contract with the nodes of a part, its shadow roots and its events', async () => {
    const later = Promise.withResolvers<string>();
    /**
     * A card listening to an event the page does not.
     */
    class Card extends CustomElement {
      public readonly seen = signal('');
    }
    /**
     * A profile whose user follows the page.
     */
    class Profile extends CustomElement {
      public readonly user: Resource<string | undefined> = streamed(this, `contract-${run}`, later.promise, 'Bob');
    }
    const card = await register('contract-card', Card, () => '<button (pointerdown)="seen.set(\'down\')">{ seen() }</button>', ['seen']);
    const profile = await register('contract', Profile, tag => `@await (user) {text<${tag('contract-card')}></${tag('contract-card')}>} @loading {<i>loading</i>}`, ['user'], ['contract-card']);
    const { host, next } = await open(profile.Server);
    eventContract(host, core._EVENT_CONTRACT_KEY, ['click'], 'data-xd-submit', 10);
    later.resolve('Ada');
    expect(await next()).toContain('(document.currentScript,"1","0",["pointerdown"])');
    const element = host.shadowRoot!.querySelector(tag('client', 'contract-card'))!;
    const button = element.shadowRoot!.querySelector('button')!;
    button.dispatchEvent(new Event('pointerdown', { bubbles: true, composed: true }));
    expect(window[core._EVENT_CONTRACT_KEY]!.events).toHaveLength(1);

    onServer = false;
    card.define();
    profile.define();
    await flush();
    expect(button.textContent).toBe('down');
  });
});
