import type { ComponentOrDirectiveMetadata, ContextCache } from '@xaendar/compiler';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerPage } from '../types/server-page.type';
import type { ServerRenderFunction } from '../types/server-render-function.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const { resource } = await import('@xaendar/reactivity');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { _eventContractOf } = await import('../utils/event-contract/event-contract.util');
const { CustomElement } = core;
const { _defineServerRender, renderPage, renderToStream } = ssr;

/**
 * Compiles a template for the server, importing the components of the selectors given, and evaluates its code.
 */
async function compile(source: string, signals: string[], components: string[] = []): Promise<ServerRenderFunction> {
  const declarations = components.length ? `@import { ${components.map((_, index) => `Imported${index}`).join(', ')} } from './imported'` : '';
  const cache = { getImport: async (name: string) => ({ type: 'component', selector: components[Number(name.slice('Imported'.length))], properties: new Map() }) as unknown as ComponentOrDirectiveMetadata } as unknown as ContextCache;
  const code = await compileServer(`${declarations}${source}`, { signals, templateDir: '/', cache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

/**
 * Leaves out of a text the scripts holding functions: the event contract and the one the first part brings.
 */
const strip = (text: string) => text.replace(_eventContractOf(text) ?? '', '').replace(/\(window\[Symbol\.for\("xaendar\.swapPart"\)\]=\(function\(.*\)\)\)(?=\(document\.currentScript,)/s, 'FIRST');

/**
 * The script of the values of the resources.
 */
const state = (values: Record<string, unknown[] | null>) => `<script type="application/json" data-xd-state>${JSON.stringify({ 'xaendar.resource': values })}</script>`;

/**
 * The script of a part, the first one or another.
 */
const call = (args: string, first = false) => `<script>${first ? 'FIRST' : 'window[Symbol.for("xaendar.swapPart")]'}(document.currentScript,${args})</script>`;

/**
 * Reads the parts of a page to its end.
 */
async function readAll(stream: ReadableStream<string>): Promise<string[]> {
  const parts = new Array<string>();
  for await (const part of stream) {
    parts.push(strip(part));
  }

  return parts;
}

let run = 0;
const tag = (name: string) => `stream-${name}-${run}`;

/**
 * Defines a component of the test with its template.
 */
async function define(name: string, component: new () => InstanceType<typeof CustomElement>, template: string, signals: string[], components: string[] = []): Promise<void> {
  customElements.define(tag(name), component);
  _defineServerRender(component, await compile(template, signals, components));
}

beforeEach(() => {
  run++;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe('renderToStream()', () => {
  it('sends the page with the @loading of the blocks waiting for a resource declared with stream, then each block once it loads', async () => {
    const slow = Promise.withResolvers<string>();
    const fast = Promise.withResolvers<string>();
    class Page extends CustomElement {
      public readonly head = resource(() => 1, () => Promise.resolve('Head'), { owner: this, key: 'head' });
      public readonly slow = resource(() => 1, () => slow.promise, { owner: this, key: 'slow', stream: true });
      public readonly fast = resource(() => 1, () => fast.promise, { owner: this, key: id => `fast:${id}`, stream: true });
    }
    await define('page', Page, '<h1>{ head() }</h1>@await (slow) {<b style="color: red">{ slow() }</b>} @loading {<i>slow</i>}<hr />@await (fast) {<b>{ fast() }</b>} @loading {<i>fast</i>}', ['head', 'slow', 'fast']);

    const page = await renderToStream(Page, undefined, { nonce: 'n' });
    expect(strip(page.html)).toBe(`<${tag('page')}><template shadowrootmode="open"><h1><!---->Head</h1><!--xd-a:1:1--><i>slow</i><!--/xd-a--><hr><!--xd-a:1:2--><i>fast</i></template></${tag('page')}>${state({ 'head': ['Head'], 'slow': [], 'fast:1': [] })}`);
    expect(page.status).toBe(200);

    const reader = page.stream!.getReader();
    fast.resolve('Fast');
    const first = (await reader.read()).value!;
    expect(first).toContain('<script nonce="n">(window[Symbol.for("xaendar.swapPart")]=(function(');
    expect(strip(first)).toBe(`${state({ 'fast:1': ['Fast'] })}<template data-xd-part="2:0"><b><!---->Fast</b></template>${call('"2","0",[]', true).replace('<script>', '<script nonce="n">')}`);
    slow.resolve('Slow');
    expect((await reader.read()).value).toBe(`${state({ slow: ['Slow'] })}<template data-xd-part="1:0"><style data-xd-style="1" nonce="n">:is([data-xd-style="1.0"],#a#b#c#d#e){color: red;}</style><b data-xd-style="1.0"><!---->Slow</b></template>${call('"1","0",[]').replace('<script>', '<script nonce="n">')}`);
    expect((await reader.read()).done).toBe(true);
  });

  it('starts nothing for a marker the code of the application writes, which holds the place of no part', async () => {
    class Page extends CustomElement { }
    customElements.define(tag('marker'), Page);
    _defineServerRender(Page, out => out.push('<!--xd-a:1:9--><i>raw</i>'));

    const page = await renderToStream(Page);

    expect(page.html).toContain('<!--xd-a:1:9--><i>raw</i>');
    expect(page.stream).toBeUndefined();
  });

  it('renders a page waiting for nothing as renderPage does, which waits for every resource', async () => {
    class Page extends CustomElement {
      public readonly user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, key: 'user', stream: true });
    }
    await define('page', Page, '@await (user) {<b>{ user() }</b>} @loading {<i>loading</i>}', ['user']);
    const whole = await renderPage(Page);
    expect(whole.stream).toBeUndefined();
    expect(strip(whole.html)).toBe(`<${tag('page')}><template shadowrootmode="open"><!--xd-a:0--><b><!---->Ada</b></template></${tag('page')}>${state({ user: ['Ada'] })}`);

    class Plain extends CustomElement { }
    await define('plain', Plain, '<p></p>', []);
    expect(await renderToStream(Plain, undefined, { locale: 'it' })).toEqual({ ...await renderPage(Plain, undefined, { locale: 'it' }) });
    expect((await renderToStream(Plain))).not.toHaveProperty('stream');
  });

  it('waits for a resource without key, warning of it, and leaves to the browser a block listing one the page does not follow', async () => {
    const later = Promise.withResolvers<string>();
    class Page extends CustomElement {
      public readonly unkeyed = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, stream: true });
      public readonly refused = resource(() => 1, () => Promise.resolve('Bob'), { owner: this, key: () => undefined, stream: true });
      public declare late: ReturnType<typeof resource<string, number>>;
      public readonly followed = resource(() => 1, () => later.promise, { owner: this, key: 'followed', stream: true });

      public async onInit(): Promise<void> {
        this.late = resource(() => 1, () => new Promise<string>(() => undefined), { owner: this, key: 'late', stream: true });
        this.late.set('kept');
      }

      public other = Object.assign(() => undefined, { status: () => 'loading', hasValue: () => false, error: () => undefined });
    }
    await define('page', Page, '<p>{ unkeyed() }{ refused() }</p>@await (followed, other) {<b></b>} @loading {<i>loading</i>}', ['unkeyed', 'refused', 'followed']);
    const page = await renderToStream(Page);
    expect(strip(page.html)).toBe(`<${tag('page')}><template shadowrootmode="open"><p><!---->Ada<!---->Bob</p><!--xd-a:1--><i>loading</i></template></${tag('page')}>${state({ late: ['kept'], followed: [] })}`);
    expect(vi.mocked(console.warn).mock.calls.map(([message]) => message)).toEqual(Array.from({ length: 2 }, () => expect.stringContaining('a resource declaring `stream` has no `key`')));

    // No block brings its value: a part of its own does
    later.resolve('Carl');
    expect(await readAll(page.stream!)).toEqual([`${state({ followed: ['Carl'] })}${call('"","",[]', true)}`]);
  });

  it('writes the value of a resource settling while the page is rendered with the page', async () => {
    class Page extends CustomElement {
      public readonly slow = resource(() => 1, () => new Promise<string>(resolve => setTimeout(() => resolve('Slow'), 5)), { owner: this, key: 'slow' });
      public readonly quick = resource(() => 1, () => Promise.resolve('Quick'), { owner: this, key: 'quick', stream: true });
    }
    await define('page', Page, '<p>{ slow() }</p>@await (quick) {<b>{ quick() }</b>} @loading {<i>loading</i>}', ['slow', 'quick']);
    const page = await renderToStream(Page);
    expect(strip(page.html)).toBe(`<${tag('page')}><template shadowrootmode="open"><p><!---->Slow</p><!--xd-a:0--><b><!---->Quick</b></template></${tag('page')}>${state({ quick: ['Quick'], slow: ['Slow'] })}`);
    expect(page).not.toHaveProperty('stream');
  });

  it('renders the components of a part, waiting for their resources, then the parts they hold, with the events the page did not know', async () => {
    const outer = Promise.withResolvers<string>();
    const inner = Promise.withResolvers<string>();
    class Card extends CustomElement {
      public readonly text = resource(() => 1, () => Promise.resolve('Text'), { owner: this, key: 'text' });
      public readonly inner = resource(() => 1, () => inner.promise, { owner: this, key: 'inner', stream: true });
      public noop(): void { }
    }
    class Page extends CustomElement {
      public readonly outer = resource(() => 1, () => outer.promise, { owner: this, key: 'outer', stream: true });
    }
    await define('card', Card, '<p (pointerdown)="noop()">{ text() }</p>@await (inner) {<b (pointerdown)="noop()">{ inner() }</b>}', ['text', 'inner']);
    await define('page', Page, `@await (outer) {<${tag('card')}></${tag('card')}>}`, ['outer'], [tag('card')]);
    const page = await renderToStream(Page);
    outer.resolve('Outer');
    setTimeout(() => inner.resolve('Inner'), 10);
    expect(await readAll(page.stream!)).toEqual([
      `${state({ outer: ['Outer'], text: ['Text'], inner: [] })}<template data-xd-part="1:0"><${tag('card')}><template shadowrootmode="open"><p><!---->Text</p><!--xd-a:1:2--></template></${tag('card')}></template>${call('"1","0",["pointerdown"]', true)}`,
      `${state({ inner: ['Inner'] })}<template data-xd-part="2:0"><b><!---->Inner</b></template>${call('"2","0",[]')}`
    ]);
  });

  it('follows a resource declared with stream which another one of its component gave params to', async () => {
    const orders = Promise.withResolvers<string>();
    class Page extends CustomElement {
      public readonly user = resource(() => 1, () => Promise.resolve(7), { owner: this, key: 'user' });
      public readonly orders = resource(() => this.user(), () => orders.promise, { owner: this, key: id => `orders:${id}`, stream: true });
    }
    await define('page', Page, '<p>{ user() }</p>@await (orders) {<b>{ orders() }</b>} @loading {<i>loading</i>}', ['user', 'orders']);
    const page = await renderToStream(Page);
    expect(strip(page.html)).toBe(`<${tag('page')}><template shadowrootmode="open"><p><!---->7</p><!--xd-a:1:1--><i>loading</i></template></${tag('page')}>${state({ user: [7], 'orders:7': [] })}`);
    orders.resolve('Orders');
    expect(await readAll(page.stream!)).toEqual([`${state({ 'orders:7': ['Orders'] })}<template data-xd-part="1:0"><b><!---->Orders</b></template>${call('"1","0",[]', true)}`]);
  });

  it('writes the value of a resource two blocks list once, the @error of one failing, and no branch for a value undefined', async () => {
    const shared = Promise.withResolvers<string>();
    const other = Promise.withResolvers<string>();
    const nothing = Promise.withResolvers<undefined>();
    class Page extends CustomElement {
      public readonly shared = resource(() => 1, () => shared.promise, { owner: this, key: 'shared', stream: true });
      public readonly other = resource(() => 1, () => other.promise, { owner: this, key: 'other', stream: true });
      public readonly nothing = resource(() => 1, () => nothing.promise, { owner: this, key: 'nothing', stream: true });
    }
    await define('page', Page, '@await (shared) {<b>{ shared() }</b>}@await (shared, other) {<b></b>} @error (error) {<u>{ error.message }</u>}@await (nothing) {<b></b>} @loading {<i></i>}', ['shared', 'other', 'nothing']);
    const page = await renderToStream(Page);
    shared.resolve('Shared');
    setTimeout(() => other.reject(new Error('down')), 5);
    setTimeout(() => nothing.resolve(undefined), 10);
    expect(await readAll(page.stream!)).toEqual([
      `${state({ shared: ['Shared'] })}<template data-xd-part="1:0"><b><!---->Shared</b></template>${call('"1","0",[]', true)}`,
      `${state({ other: [{ $: 'undefined' }, 'down'] as unknown[] })}<template data-xd-part="2:2"><u><!---->down</u></template>${call('"2","2",[]')}`,
      `${state({ nothing: [{ $: 'undefined' }] })}<template data-xd-part="3:"></template>${call('"3","",[]')}`
    ]);
  });

  it('tells the browser to load a value the page cannot carry, or one another resource of the page contradicts', async () => {
    class Opaque { }
    const opaque = Promise.withResolvers<unknown>();
    const second = Promise.withResolvers<string>();
    class Page extends CustomElement {
      public readonly first = resource(() => 1, () => Promise.resolve('first'), { owner: this, key: 'shared' });
      public readonly opaque = resource(() => 1, () => opaque.promise, { owner: this, key: 'opaque', stream: true });
      public readonly second = resource(() => 1, () => second.promise, { owner: this, key: 'shared', stream: true });
    }
    await define('page', Page, '@await (opaque) {<b></b>}', ['first', 'opaque', 'second']);
    const page = await renderToStream(Page);
    expect(page.html).toContain(state({ shared: ['first'], opaque: [] }));
    opaque.resolve(new Opaque());
    setTimeout(() => second.resolve('second'), 5);
    expect(await readAll(page.stream!)).toEqual([
      `${state({ opaque: null })}<template data-xd-part="1:0"><b></b></template>${call('"1","0",[]', true)}`,
      `${state({ shared: null })}${call('"","",[]')}`
    ]);
    expect(console.warn).toHaveBeenCalledTimes(2);
  });

  it('reports a part whose content throws, also in a component of it rendered later, and sends its values alone', async () => {
    const failing = Promise.withResolvers<string>();
    const deep = Promise.withResolvers<string>();
    const refused = new Error('refused');
    class Card extends CustomElement {
      public readonly text = resource(() => 1, () => new Promise<string>(resolve => setTimeout(() => resolve('Text'))), { owner: this, key: 'text' });

      public check(): string {
        throw refused;
      }
    }
    class Page extends CustomElement {
      public readonly failing = resource(() => 1, () => failing.promise, { owner: this, key: 'failing', stream: true });
      public readonly deep = resource(() => 1, () => deep.promise, { owner: this, key: 'deep', stream: true });

      public check(): string {
        throw refused;
      }
    }
    await define('card', Card, '<p>{ check() }</p>', ['text']);
    await define('page', Page, `@await (failing) {<b>{ check() }</b>}@await (deep) {<${tag('card')}></${tag('card')}>}`, ['failing', 'deep'], [tag('card')]);
    const page = await renderToStream(Page);
    failing.resolve('Failing');
    deep.resolve('Deep');
    expect(await readAll(page.stream!)).toEqual([
      `${state({ failing: ['Failing'] })}${call('"","",[]', true)}`,
      `${state({ deep: ['Deep'] })}${call('"","",[]')}`
    ]);
    expect(vi.mocked(console.error).mock.calls).toEqual([[refused], [refused]]);
  });

  it('ends the stream, aborting what still loads, once the signal aborts or nobody reads it', async () => {
    const aborted = new Array<string>();
    const later = Promise.withResolvers<string>();
    class Page extends CustomElement {
      public readonly user = resource(() => 1, ({ abortSignal }) => {
        abortSignal.addEventListener('abort', () => aborted.push('user'));
        return later.promise;
      }, { owner: this, key: 'user', stream: true });
      public readonly alone = resource(() => 1, () => later.promise, { owner: this, key: 'alone', stream: true });
    }
    await define('page', Page, '@await (user) {<b>{ user() }</b>}', ['user']);

    const controller = new AbortController();
    const page = await renderToStream(Page, undefined, { signal: controller.signal });
    controller.abort();
    expect(await readAll(page.stream!)).toEqual([]);
    expect(aborted).toEqual(['user']);

    const left = await renderToStream(Page);
    await left.stream!.cancel();
    expect(aborted).toEqual(['user', 'user']);
    later.resolve('Ada');
    await later.promise;
    // Aborted while its part renders: its text is dropped
    const slow = Promise.withResolvers<string>();
    class Card extends CustomElement {
      public readonly text = resource(() => 1, () => slow.promise, { owner: this, key: 'text' });
    }
    class Deep extends CustomElement {
      public readonly user = resource(() => 1, () => new Promise<string>(resolve => setTimeout(() => resolve('Ada'))), { owner: this, key: 'user', stream: true });
    }
    await define('card', Card, '<p>{ text() }</p>', ['text']);
    await define('deep', Deep, `@await (user) {<${tag('card')}></${tag('card')}>}`, ['user'], [tag('card')]);
    const second = new AbortController();
    const deep = await renderToStream(Deep, undefined, { signal: second.signal });
    await new Promise(resolve => setTimeout(resolve, 5));
    second.abort();
    slow.resolve('Text');
    expect(await readAll(deep.stream!)).toEqual([]);

    // Its error too
    const failing = Promise.withResolvers<never>();
    class Failing extends CustomElement { }
    class Broken extends Deep { }
    customElements.define(tag('failing'), Failing);
    // As an asynchronous structural directive, which fails once the page is over
    _defineServerRender(Failing, out => {
      out.push(failing.promise);
    });
    await define('broken', Broken, `@await (user) {<${tag('failing')}></${tag('failing')}>}`, ['user'], [tag('failing')]);
    const third = new AbortController();
    const broken = await renderToStream(Broken, undefined, { signal: third.signal });
    await new Promise(resolve => setTimeout(resolve, 5));
    third.abort();
    failing.reject(new Error('refused'));
    expect(await readAll(broken.stream!)).toEqual([]);
    await new Promise(resolve => setTimeout(resolve, 5));
    expect(console.error).not.toHaveBeenCalled();
  });

  it('streams nothing for a page redirecting, nor for a part of a content a @try dropped', async () => {
    class Redirecting extends CustomElement {
      public readonly user = resource(() => 1, () => new Promise<string>(() => undefined), { owner: this, key: 'user', stream: true });

      public onInit(): void {
        const page = (this.parentNode as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')];
        page.status = 302;
        page.location = '/other';
      }
    }
    await define('redirect', Redirecting, '@await (user) {<b></b>}', ['user']);
    const redirect = await renderToStream(Redirecting);
    expect([redirect.location, redirect.stream]).toEqual(['/other', undefined]);

    class Trying extends CustomElement {
      public readonly user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, key: 'user', stream: true });

      public check(): string {
        throw new Error('refused');
      }
    }
    await define('trying', Trying, '@try {@await (user) {<b></b>}{ check() }} @catch {<i>caught</i>}', ['user']);
    const page = await renderToStream(Trying);
    expect(page.html).toContain('<!--xd-t:1--><i>caught</i>');
    expect(page.stream).toBeUndefined();
  });

  it('ends a page aborted at any time, once', async () => {
    const reason = new Error('left');
    class Page extends CustomElement {
      public readonly user = resource(() => 1, () => new Promise<string>(() => undefined), { owner: this, key: 'user', stream: true });
      public readonly head = resource(() => 1, () => Promise.resolve('Head'), { owner: this, key: 'head' });
    }
    await define('page', Page, '@await (user, head) {<b></b>}', ['user', 'head']);
    const outcomes = new Set<string>();
    for (let ticks = 0; ticks < 40; ticks++) {
      const controller = new AbortController();
      const page = renderToStream(Page, undefined, { signal: controller.signal });
      const outcome = page.then(({ stream }) => readAll(stream!).then(parts => `sent ${parts.length}`), error => (error as Error).message);
      for (let i = 0; i < ticks; i++) {
        await Promise.resolve();
      }

      controller.abort(reason);
      outcomes.add(await outcome);
    }

    expect(outcomes).toEqual(new Set(['left', 'sent 0']));
  });

  it('gives with its content the value of a resource a block rendered meanwhile lists', async () => {
    const later = Promise.withResolvers<string>();
    const outer = Promise.withResolvers<string>();
    class Page extends CustomElement {
      public readonly outer = resource(() => 1, () => outer.promise, { owner: this, key: 'outer', stream: true });
      public readonly later = resource(() => 1, () => later.promise, { owner: this, key: 'later', stream: true });
    }
    await define('page', Page, '@await (outer) {@await (later) {<b>{ later() }</b>}}', ['outer', 'later']);
    const page = await renderToStream(Page);
    outer.resolve('Outer');
    setTimeout(() => later.resolve('Later'), 5);
    expect(await readAll(page.stream!)).toEqual([
      `${state({ outer: ['Outer'] })}<template data-xd-part="1:0"><!--xd-a:1:2--></template>${call('"1","0",[]', true)}`,
      `${state({ later: ['Later'] })}<template data-xd-part="2:0"><b><!---->Later</b></template>${call('"2","0",[]')}`
    ]);
  });

  it('throws as renderPage does, ending the page', async () => {
    class Page extends CustomElement {
      public check(): string {
        throw new Error('refused');
      }
    }
    await define('page', Page, '<p>{ check() }</p>', []);
    await expect(renderToStream(Page)).rejects.toThrow('refused');
  });
});
