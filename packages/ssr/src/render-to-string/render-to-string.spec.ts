import { _readFailedPageCookies } from '@xaendar/common';
import type { ComponentOrDirectiveMetadata, ContextCache } from '@xaendar/compiler';
import type { Aliased, ComponentRef, InputSignal } from '@xaendar/core';
import type { Resource } from '@xaendar/reactivity';
import type { ServerCompileOptions } from '@xaendar/ssr-compiler';
import { beforeAll, describe, expect, it, vi } from 'vitest';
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
const { debounced, effect: standaloneEffect, fromEvent, fromObservable, resource, signal, watch } = await import('@xaendar/reactivity');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { Attribute, createComponent, CustomDirective, CustomElement, HostAttribute, Property, Reflected, StructuralDirective, _defineDirective, _enableHostDirectives, _getComponentRuntime, getTransferState } = core;
const { _defineServerRender } = ssr;
// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();

/**
 * Renders a page, leaving out the script of the event contract, which `event-contract.util.spec.ts` covers: the text of
 * a function, which the tests of the HTML of a page have nothing to say about.
 */
const renderToString: typeof ssr.renderToString = async (...args) => (await ssr.renderToString(...args)).replace(/<script>\(.*?<\/script>/s, '');

/**
 * The `<style>` of a tree holding the inline styles of its elements, one rule per block of declarations, by index.
 */
const serverStyle = (nonce: string, ...blocks: string[]) => `<style data-xd-style=""${nonce ? ` nonce="${nonce}"` : ''}>${blocks.map((block, index) => `:is([data-xd-style="${index}"],#a#b#c#d#e){${block}}`).join('')}</style>`;

/**
 * Declares a host attribute on a field of a class, as `@HostAttribute` does.
 */
function declareHostAttribute(name: string, field: string, metadata: DecoratorMetadataObject): void {
  (HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: field, static: false, metadata, access: { get: (owner: Record<string, unknown>) => owner[field] } });
}

/**
 * The metadata the compiler reads of a component or of a directive a template imports: its selector and its inputs,
 * the name of their property by the name they are bound with.
 */
const imported = (type: 'component' | 'directive', selector: string, inputs: Record<string, string>) => ({ type, selector, properties: new Map(Object.entries(inputs).map(([bound, name]) => [bound, { name }])) }) as unknown as ComponentOrDirectiveMetadata;

/**
 * Compiles a template for the server, importing the components and the directives given, and evaluates its code, the
 * imports of the runtime helpers given as parameters.
 */
async function compileWith(source: string, options: Pick<ServerCompileOptions, 'signals' | 'shadowingMembers' | 'islands'>, imports: ComponentOrDirectiveMetadata[] = []): Promise<ServerRenderFunction> {
  const declarations = imports.length ? `@import { ${imports.map((_, index) => `Imported${index}`).join(', ')} } from './imported'` : '';
  const cache = { getImport: async (name: string) => imports[Number(name.slice('Imported'.length))] } as unknown as ContextCache;
  const code = await compileServer(`${declarations}${source}`, { ...options, templateDir: '/', cache });
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

/**
 * Compiles a template for the server and evaluates its code (see {@link compileWith}).
 */
async function compile(source: string, signals: string[] = [], shadowingMembers: string[] = [], imports: ComponentOrDirectiveMetadata[] = []): Promise<ServerRenderFunction> {
  return compileWith(source, { signals, shadowingMembers }, imports);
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
 * Declares an input on a component class as the accessor `@Property` decorates: the property holds the input signal,
 * and assigning it sets the value of the input.
 */
function declareInput(klass: object, name: string, value: unknown, metadata: DecoratorMetadataObject, reflect?: boolean): void {
  const access = { get: (element: object) => decorated.get.call(element) };
  const context = { kind: 'accessor', name, static: false, metadata, access, addInitializer: () => undefined };
  const decorated = (Property(value) as unknown as (target: unknown, context: unknown) => { get(this: object): unknown, set(this: object, value: unknown): void })(accessorStorage(), context);
  if (reflect) {
    (Reflected() as unknown as (target: unknown, context: unknown) => void)(decorated, context);
  }

  Object.defineProperty((klass as { prototype: object }).prototype, name, {
    get(this: object) { return decorated.get.call(this); },
    set(this: object, newValue: unknown) { decorated.set.call(this, newValue); }
  });
}

/**
 * A structural directive rendering its element once a promise resolves to its `allow` input.
 */
class DelayDirective extends StructuralDirective {
  public allow = (Property(true) as unknown as (target: unknown, context: unknown) => { get(this: object): () => boolean })(accessorStorage(), { name: 'allow', metadata: {} }).get.call(this);

  public shouldRender(): Promise<boolean> {
    const allow = this.allow();
    return Promise.resolve(allow);
  }
}
_defineDirective('delay', DelayDirective);

const badgeMetadata: DecoratorMetadataObject = {};
(HostAttribute('class.admin') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'admin', static: false, metadata: badgeMetadata, access: { get: (owner: { admin: () => boolean }) => owner.admin } });

/**
 * A component rendered by the root, writing a class on its own tag.
 */
class UserBadgeElement extends CustomElement {
  public declare label: () => string;
  public declare admin: () => boolean;
}
declareInput(UserBadgeElement, 'label', '', badgeMetadata);
declareInput(UserBadgeElement, 'admin', false, badgeMetadata);
Object.defineProperty(UserBadgeElement, Symbol.for('Symbol.metadata'), { value: badgeMetadata });
customElements.define('user-badge', UserBadgeElement);
_defineServerRender(UserBadgeElement, await compile('<span>{ label() }</span><slot></slot>', ['label']), ':host { display: block }');

const effect = vi.fn();
const standalone = vi.fn();
const rootMetadata: DecoratorMetadataObject = {};

/**
 * The root component, rendering every construct of a template.
 */
class TeamElement extends CustomElement {
  public declare heading: () => string;
  public users = signal([{ id: 1, name: 'Ada', admin: true }, { id: 2, name: 'Bob <2>', admin: false }]);
  public kind = 'b';
  public name = 'team';
  public created: ComponentRef<UserBadgeElement> = createComponent(UserBadgeElement, { owner: this });

  constructor() {
    super();
    this.effect(effect);
    standaloneEffect(standalone);
  }
}
declareInput(TeamElement, 'heading', 'Untitled', rootMetadata);
Object.defineProperty(TeamElement, Symbol.for('Symbol.metadata'), { value: rootMetadata });
customElements.define('team-list', TeamElement);
_defineServerRender(TeamElement, await compile([
  '<h1 class="title" class.long="{ heading().length > 5 }">{ heading() } &amp; { name }</h1>',
  '<template row(user: { name: string, admin: boolean }, index: number)>',
  '  <user-badge label="{ user.name }" admin="{ user.admin }">#{ index }</user-badge>',
  '</template>',
  '@if (users().length) {',
  '  @for (user of users(); track user.id) {',
  '    @render row(user, $index)',
  '  }',
  '} @else {',
  '  <p>Nobody</p>',
  '}',
  '@let total = users().length;',
  '@switch (kind) { @case (\'a\') { <i>a</i> } @case (\'b\', \'c\') { <i>{ total }</i> } @default { <i>?</i> } }',
  '<p @if (total > 1) { title="many" } @else { title="few" }>{ typeof window } { innerWidth }</p>',
  '<input #field value="{ field }" />',
  '<b *delay(allow="{ true }")>late</b><b *delay(allow="{ false }")>never</b>',
  '<xmp>a > b {}</xmp>',
  '<lazy-element></lazy-element>'
].join(''), ['heading', 'users'], ['name'], [imported('component', 'user-badge', { label: 'label', admin: 'admin' }), imported('directive', 'delay', { allow: 'allow' })]));

/**
 * A component reading a value of the transfer state when it is constructed.
 */
class GreetingElement extends CustomElement {
  public greeting = getTransferState<string>('greeting') ?? '';
}
customElements.define('greeting-card', GreetingElement);
_defineServerRender(GreetingElement, await compile('<p>{ greeting }</p>'));

describe('renderToString', () => {
  it('renders a component with its inputs, as declarative shadow roots, the components it renders included, marking the dynamic parts for the browser', async () => {
    const html = await renderToString(TeamElement, { heading: 'Our team' });

    expect(html).toBe([
      '<team-list data-xd-inputs="{&quot;heading&quot;:&quot;Our team&quot;}"><template shadowrootmode="open">',
      '<h1 class="title long"><!---->Our team<!----> &amp; <!---->team</h1>',
      '<!--xd-if:0--><!--xd-for-->',
      '<!--xd-item:n1--><user-badge class="admin"><template shadowrootmode="open"><style>:host { display: block }</style><span><!---->Ada</span><slot></slot></template>#<!---->0</user-badge>',
      '<!--xd-item:n2--><user-badge><template shadowrootmode="open"><style>:host { display: block }</style><span><!---->Bob &lt;2&gt;</span><slot></slot></template>#<!---->1</user-badge>',
      '<!--/xd-for--><!--/xd-if-->',
      '<!--xd-switch:1--><i><!---->2</i><!--/xd-switch-->',
      '<p title="many"><!---->undefined<!----> <!----></p>',
      '<input>',
      '<!--xd-s:1--><b>late</b><!--/xd-s--><!--xd-s:0--><!--/xd-s-->',
      '<xmp>a > b </xmp>',
      '<lazy-element></lazy-element>',
      '</template></team-list>'
    ].join(''));
  });

  it('sets once the inputs of a component createComponent creates on the server, and rejects a name that is no input, as in the browser', async () => {
    class MakerElement extends CustomElement {
      public summary = '';
      public extra: Record<string, () => unknown> = {};

      public onInit(): void {
        const { element } = createComponent(UserBadgeElement, { owner: this, target: undefined as never, properties: [{ ...this.extra }, { condition: () => true, label: () => 'given' }, { condition: () => false, admin: () => true }] as never });
        this.summary = `${element.label()} ${element.admin()}`;
      }
    }
    customElements.define('maker-element', MakerElement);
    _defineServerRender(MakerElement, await compile('<p>{ summary }</p>'));

    expect(await renderToString(MakerElement)).toBe('<maker-element><template shadowrootmode="open"><p><!---->given false</p></template></maker-element>');

    class WrongMakerElement extends MakerElement {
      public override extra = { nope: () => 1 };
    }
    customElements.define('wrong-maker-element', WrongMakerElement);
    _defineServerRender(WrongMakerElement, await compile('<p>{ summary }</p>'));

    await expect(renderToString(WrongMakerElement)).rejects.toThrow('nope');
  });

  it('writes the pieces of the content of an element not decoded so that no two of them side by side end it', async () => {
    class CodeElement extends CustomElement {
      public lt = '<';
      public rest = '/xmp><img src=x onerror=alert(1)>';
    }
    customElements.define('code-sample', CodeElement);
    _defineServerRender(CodeElement, await compile('<xmp>&lt;{ rest }</xmp><xmp>{ lt }{ rest }</xmp><xmp>{ lt }/{ rest.slice(1) }</xmp>'));

    expect(await renderToString(CodeElement)).toBe([
      '<code-sample><template shadowrootmode="open">',
      '<xmp><\\/xmp><img src=x onerror=alert(1)></xmp>',
      '<xmp><\\/xmp><img src=x onerror=alert(1)></xmp>',
      '<xmp><\\/xmp><img src=x onerror=alert(1)></xmp>',
      '</template></code-sample>'
    ].join(''));
  });

  it('fails the page with a part rendered later that throws while an earlier part is pending, leaving no rejection unhandled', async () => {
    const slow = Promise.withResolvers<boolean>();
    /**
     * A structural directive waiting for the promise its input names.
     */
    class GateDirective extends StructuralDirective {
      public which = (Property('') as unknown as (target: unknown, context: unknown) => { get(this: object): () => string })(accessorStorage(), { name: 'which', metadata: {} }).get.call(this);

      public shouldRender(): Promise<boolean> {
        return this.which() === 'slow' ? slow.promise : Promise.resolve(true);
      }
    }
    _defineDirective('gate', GateDirective);
    class GatedElement extends CustomElement {
      public load(): string {
        throw new Error('backend down');
      }
    }
    customElements.define('gated-page', GatedElement);
    _defineServerRender(GatedElement, await compile('<p *gate(which="{ \'slow\' }")>a</p><b *gate(which="{ \'fast\' }")>{ load() }</b>', [], [], [imported('directive', 'gate', { which: 'which' })]));

    await expect(renderToString(GatedElement)).rejects.toThrow('backend down');
    slow.resolve(true);
  });

  it('ignores the failure of the parts rendered later a @try or the page dropped when it threw, leaving no rejection unhandled', async () => {
    const later = Promise.withResolvers<boolean>();
    /**
     * A structural directive waiting for a promise the spec settles.
     */
    class LaterDirective extends StructuralDirective {
      public shouldRender(): Promise<boolean> {
        return later.promise;
      }
    }
    _defineDirective('later', LaterDirective);
    class DroppedElement extends CustomElement {
      public load(): string {
        throw new Error('late failure');
      }

      public fail(): string {
        throw new Error('broken');
      }
    }
    customElements.define('dropped-parts', DroppedElement);
    _defineServerRender(DroppedElement, await compile('@try {<b *later>{ load() }</b>{ fail() }} @catch {<i>caught</i>}', [], [], [imported('directive', 'later', {})]));
    class FailingRootElement extends CustomElement {
      public load(): string {
        throw new Error('late failure');
      }

      public fail(): string {
        throw new Error('root broken');
      }
    }
    customElements.define('failing-root', FailingRootElement);
    _defineServerRender(FailingRootElement, await compile('<b *later>{ load() }</b>{ fail() }', [], [], [imported('directive', 'later', {})]));

    const page = renderToString(DroppedElement);
    await expect(renderToString(FailingRootElement)).rejects.toThrow('root broken');
    expect(await page).toContain('<i>caught</i>');
    later.resolve(true);
    // An unhandled rejection would fail the spec
    await new Promise(resolve => setTimeout(resolve, 10));
  });

  describe('a part rendered later that throws', () => {
    /**
     * Collects the rejections nothing handled while a function runs and a task passes after it.
     */
    async function unhandledDuring(run: () => Promise<void>): Promise<unknown[]> {
      const unhandled: unknown[] = [];
      const collect = (reason: unknown): void => void unhandled.push(reason);
      process.on('unhandledRejection', collect);
      try {
        await run();
        await new Promise(resolve => setTimeout(resolve, 10));
      } finally {
        process.off('unhandledRejection', collect);
      }

      return unhandled;
    }

    /**
     * A component whose template holds a part rendered later, failing, before a binding failing at once.
     */
    class FailingElement extends CustomElement {
      public name(): never {
        throw new Error('nested');
      }

      public email(): never {
        throw new Error('first');
      }
    }
    const template = '<p *delay(allow="{ true }")>{ name() }</p><b>{ email() }</b>';

    it('leaves the parts an element rendered later started, the page failing with its error', async () => {
      class LaterElement extends FailingElement { }
      customElements.define('later-failing-page', LaterElement);
      _defineServerRender(LaterElement, await compile(`<section *delay(allow="{ true }")>${template}</section>`, [], [], [imported('directive', 'delay', { allow: 'allow' })]));

      expect(await unhandledDuring(async () => {
        await expect(renderToString(LaterElement)).rejects.toThrow('first');
      })).toEqual([]);
    });

    it('leaves the parts a component waiting for its injector started, the page failing with its error', async () => {
      class WaitingElement extends FailingElement { }
      customElements.define('waiting-failing-child', WaitingElement);
      _defineServerRender(WaitingElement, await compile(template, [], [], [imported('directive', 'delay', { allow: 'allow' })]));
      class WaitingPageElement extends CustomElement { }
      customElements.define('waiting-failing-page', WaitingPageElement);
      _defineServerRender(WaitingPageElement, await compile('<waiting-failing-child></waiting-failing-child>', [], [], [imported('component', 'waiting-failing-child', {})]));
      // What @xaendar/di installs once initializers are given to it, the element waiting for its injector
      const key = Symbol.for('xaendar.connected');
      const hooks = globalThis as Record<symbol, unknown>;
      hooks[key] = (node: { nodeType: number }) => node.nodeType === 1 ? Promise.resolve() : undefined;
      try {
        expect(await unhandledDuring(async () => {
          await expect(renderToString(WaitingPageElement)).rejects.toThrow('first');
        })).toEqual([]);
      } finally {
        delete hooks[key];
      }
    });
  });

  describe('a page over', () => {
    /**
     * A structural directive rendering its element after 20 ms.
     */
    class SlowDirective extends StructuralDirective {
      public shouldRender(): Promise<boolean> {
        return new Promise(resolve => setTimeout(resolve, 20, true));
      }
    }
    _defineDirective('slow', SlowDirective);

    it('renders nothing of the elements still waiting once its signal aborted', async () => {
      const initialized = vi.fn();
      class CountedElement extends CustomElement {
        public override onInit(): void {
          initialized();
        }
      }
      customElements.define('counted-child', CountedElement);
      _defineServerRender(CountedElement, await compile('<i>a</i>'));
      class AbortedLaterElement extends CustomElement { }
      customElements.define('aborted-later-page', AbortedLaterElement);
      _defineServerRender(AbortedLaterElement, await compile('<counted-child></counted-child><div *slow><counted-child></counted-child></div>', [], [], [imported('component', 'counted-child', {}), imported('directive', 'slow', {})]));

      await expect(renderToString(AbortedLaterElement, undefined, { signal: AbortSignal.timeout(5) })).rejects.toThrow();
      await new Promise(resolve => setTimeout(resolve, 40));
      expect(initialized).toHaveBeenCalledTimes(1);
      // A page written renders them all
      expect(await renderToString(AbortedLaterElement)).toContain('<div><counted-child>');
      expect(initialized).toHaveBeenCalledTimes(3);
    });

    it('connects no component still waiting for its injector once it failed', async () => {
      const initialized = vi.fn();
      class LateElement extends CustomElement {
        public override onInit(): void {
          initialized();
        }
      }
      customElements.define('late-child', LateElement);
      _defineServerRender(LateElement, await compile('<i>a</i>'));
      class FailedPageElement extends CustomElement {
        public boom(): never {
          throw new Error('failed');
        }
      }
      customElements.define('failed-waiting-page', FailedPageElement);
      _defineServerRender(FailedPageElement, await compile('<late-child></late-child><b>{ boom() }</b>', [], [], [imported('component', 'late-child', {})]));
      // What @xaendar/di installs once initializers are given to it, the element waiting for its injector
      const key = Symbol.for('xaendar.connected');
      const hooks = globalThis as Record<symbol, unknown>;
      hooks[key] = (node: { nodeType: number }) => node.nodeType === 1 ? new Promise<void>(resolve => setTimeout(resolve, 10)) : undefined;
      try {
        await expect(renderToString(FailedPageElement)).rejects.toThrow('failed');
        await new Promise(resolve => setTimeout(resolve, 30));
        expect(initialized).not.toHaveBeenCalled();
      } finally {
        delete hooks[key];
      }
    });
  });

  describe('the promise of an onInit', () => {
    it('is not waited for, its rejection reported while the page is rendered and ignored once it is over', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const refused = new Error('refused');
      const late = Promise.withResolvers<never>();
      class RefusedDirective extends CustomDirective {
        public async onInit(): Promise<void> {
          throw refused;
        }
      }
      _defineDirective('refused', RefusedDirective);
      class RefusedElement extends CustomElement {
        public onInit(): Promise<void> {
          return late.promise;
        }
      }
      customElements.define('refused-page', RefusedElement);
      const waiting = Promise.withResolvers<boolean>();
      class RefusedWaitDirective extends StructuralDirective {
        public shouldRender(): Promise<boolean> {
          return waiting.promise;
        }
      }
      _defineDirective('refused-wait', RefusedWaitDirective);
      _defineServerRender(RefusedElement, await compile('<p @@refused>a</p><b *refused-wait>c</b>', [], [], [imported('directive', 'refused', {}), imported('directive', 'refused-wait', {})]));

      const html = renderToString(RefusedElement);
      await vi.waitFor(() => expect(error.mock.calls).toEqual([[refused]]));
      waiting.resolve(true);
      expect(await html).toContain('<b>c</b>');
      late.reject(new Error('late'));
      await new Promise(resolve => setTimeout(resolve));

      expect(error).toHaveBeenCalledOnce();
      error.mockRestore();
    });
  });

  describe('signal', () => {
    it('aborts with the one of the request too, which its visitor leaving aborts', async () => {
      class LeftElement extends CustomElement { }
      customElements.define('left-page', LeftElement);
      _defineServerRender(LeftElement, await compile('<p>a</p>'));
      const request = new Request('https://shop.example/', { signal: AbortSignal.abort(new Error('left')) });

      await expect(ssr.renderPage(LeftElement, undefined, { request })).rejects.toThrow('left');
      await expect(ssr.renderPage(LeftElement, undefined, { request, signal: AbortSignal.timeout(1000) })).rejects.toThrow('left');
    });

    it('rejects with the reason of a signal aborted before the call, running no code of the component', async () => {
      const constructed = vi.fn();
      class AbortedElement extends CustomElement {
        constructor() {
          super();
          constructed();
        }
      }
      customElements.define('aborted-page', AbortedElement);
      _defineServerRender(AbortedElement, await compile('<p>a</p>'));
      const reason = new Error('client gone');

      await expect(renderToString(AbortedElement, undefined, { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
      expect(constructed).not.toHaveBeenCalled();
      // A signal never aborted stops being listened to once the page is written
      const { signal } = new AbortController();
      const removed = vi.spyOn(signal, 'removeEventListener');
      expect(await renderToString(AbortedElement, undefined, { signal })).toContain('<p>a</p>');
      expect(removed).toHaveBeenCalledWith('abort', expect.any(Function));
    });

    it('rejects with the reason of the signal once it aborts, while a part of the page never settles', async () => {
      const never = new Promise<boolean>(() => undefined);
      /**
       * A structural directive waiting for a promise that never settles, as a request without a timeout.
       */
      class HangDirective extends StructuralDirective {
        public shouldRender(): Promise<boolean> {
          return never;
        }
      }
      _defineDirective('hang', HangDirective);
      class HangingElement extends CustomElement { }
      customElements.define('hanging-page', HangingElement);
      _defineServerRender(HangingElement, await compile('<p *hang>a</p>', [], [], [imported('directive', 'hang', {})]));
      const controller = new AbortController();

      const html = renderToString(HangingElement, undefined, { signal: controller.signal });
      await new Promise(resolve => setTimeout(resolve));
      controller.abort(new Error('timed out'));

      await expect(html).rejects.toThrow('timed out');
    });

    it('rejects with the reason of a signal an initializer of the root aborts, running no code of the component', async () => {
      const constructed = vi.fn();
      class RootAbortedElement extends CustomElement {
        constructor() {
          super();
          constructed();
        }
      }
      customElements.define('root-aborted-page', RootAbortedElement);
      _defineServerRender(RootAbortedElement, await compile('<p>a</p>'));
      const controller = new AbortController();
      // What @xaendar/di installs once initializers are given to it, the one of the root aborting the rendering
      const key = Symbol.for('xaendar.connected');
      const hooks = globalThis as Record<symbol, unknown>;
      hooks[key] = (node: { nodeType: number }) => {
        if (node.nodeType === 9) {
          controller.abort(new Error('aborted at the root'));
        }
      };
      try {
        await expect(renderToString(RootAbortedElement, undefined, { signal: controller.signal })).rejects.toThrow('aborted at the root');
        await new Promise(resolve => setTimeout(resolve));
        expect(constructed).not.toHaveBeenCalled();
      } finally {
        delete hooks[key];
      }
    });
  });

  it('writes a static value of an input an attribute writes into the attribute, which the component converts on the server too', async () => {
    const metadata: DecoratorMetadataObject = {};
    class SizeElement extends CustomElement {
      public declare size: () => number;
    }
    const access = { get: (element: object) => decorated.get.call(element) };
    const context = { kind: 'accessor', name: 'size', static: false, metadata, access, addInitializer: () => undefined };
    const decorated = (Property(0) as unknown as (target: unknown, context: unknown) => { get(this: object): unknown, set(this: object, value: unknown): void })(accessorStorage(), context);
    (Attribute('data-size') as unknown as (target: unknown, context: unknown) => void)(decorated, context);
    Object.defineProperty(SizeElement.prototype, 'size', { get(this: object) { return decorated.get.call(this); } });
    Object.defineProperty(SizeElement, Symbol.for('Symbol.metadata'), { value: metadata });
    const initializers = new Array<() => void>();
    core.WebComponent({ selector: 'size-label', templateUrl: './x.html' })(SizeElement, { metadata, addInitializer: (initializer: () => void) => initializers.push(initializer) } as never);
    initializers[0].call(SizeElement);
    _defineServerRender(SizeElement, await compile('<b>{ size() + 1 }</b>', ['size']));
    class SizesElement extends CustomElement { }
    customElements.define('size-list', SizesElement);
    const sizeInput = { type: 'component', selector: 'size-label', properties: new Map([['size', { name: 'size', attribute: 'data-size' }]]) } as unknown as ComponentOrDirectiveMetadata;
    _defineServerRender(SizesElement, await compile('<size-label size="3"></size-label>', [], [], [sizeInput]));

    expect(await renderToString(SizesElement)).toBe('<size-list><template shadowrootmode="open"><size-label data-size="3"><template shadowrootmode="open"><b><!---->4</b></template></size-label></template></size-list>');
  });

  it('writes an attribute without a value empty, as in HTML', async () => {
    class PopoverElement extends CustomElement { }
    customElements.define('bare-popover', PopoverElement);
    _defineServerRender(PopoverElement, await compile('<div popover></div><template><input disabled /></template>'));

    expect(await renderToString(PopoverElement)).toBe('<bare-popover><template shadowrootmode="open"><div popover=""></div><template><input disabled=""></template></template></bare-popover>');
  });

  it('writes the inputs a component reflects as attributes of its element', async () => {
    const metadata: DecoratorMetadataObject = {};
    class LockElement extends CustomElement { }
    declareInput(LockElement, 'locked', false, metadata, true);
    declareInput(LockElement, 'lockLevel', 0, metadata, true);
    Object.defineProperty(LockElement, Symbol.for('Symbol.metadata'), { value: metadata });
    customElements.define('lock-switch', LockElement);
    _defineServerRender(LockElement, await compile('<i></i>'));

    expect(await renderToString(LockElement, { locked: true, lockLevel: 2 })).toBe('<lock-switch locked="" lock-level="2" data-xd-inputs="{&quot;locked&quot;:true,&quot;lockLevel&quot;:2}"><template shadowrootmode="open"><i></i></template></lock-switch>');
    expect(await renderToString(LockElement)).toBe('<lock-switch lock-level="0"><template shadowrootmode="open"><i></i></template></lock-switch>');
  });

  it('writes the options of the shadow root its @WebComponent declares on the declarative shadow root, assigning no slot', async () => {
    class MenuElement extends CustomElement { }
    Object.defineProperty(MenuElement, Symbol.for('Symbol.metadata'), { value: { selector: 'focus-menu', shadowRoot: { delegatesFocus: true, slotAssignment: 'manual', serializable: true } } });
    customElements.define('focus-menu', MenuElement);
    _defineServerRender(MenuElement, await compile('<button>open</button><slot></slot>'));

    expect(await renderToString(MenuElement)).toBe('<focus-menu><template shadowrootmode="open" shadowrootdelegatesfocus shadowrootslotassignment="manual" shadowrootserializable><button>open</button><slot></slot></template></focus-menu>');
  });

  it('writes the transfer state after the element, its values read on the server by the components, without writing empty inputs or an empty state', async () => {
    const lessThan = `${String.fromCharCode(92)}u003c`;

    const html = await renderToString(GreetingElement, {}, { state: { greeting: '</script><b>', since: new Date(0) } });
    const empty = await renderToString(GreetingElement, undefined, { state: {} });

    expect(html).toBe([
      '<greeting-card><template shadowrootmode="open"><p><!---->&lt;/script&gt;&lt;b&gt;</p></template></greeting-card>',
      `<script type="application/json" data-xd-state>{"greeting":"${lessThan}/script>${lessThan}b>","since":{"$":"Date","value":0}}</script>`
    ].join(''));
    expect(empty).toBe('<greeting-card><template shadowrootmode="open"><p><!----></p></template></greeting-card>');
  });

  it('renders the content of a @try, or its @catch with the error when the content throws, after the marker of the block, the last node of the shadow root having no closing one', async () => {
    class SafeCard extends CustomElement {
      public city(): string {
        return 'Rome';
      }
    }
    class BrokenCard extends CustomElement {
      public city(): string {
        throw new Error('No city');
      }
    }
    const template = '<h2>Card</h2>@try {<p>{ city() }</p>} @catch (error) {<i>{ error.message }</i>}';
    customElements.define('safe-card', SafeCard);
    customElements.define('broken-card', BrokenCard);
    _defineServerRender(SafeCard, await compile(template));
    _defineServerRender(BrokenCard, await compile(template));

    expect(await renderToString(SafeCard)).toContain('<h2>Card</h2><!--xd-t:0--><p><!---->Rome</p></template>');
    expect(await renderToString(BrokenCard)).toContain('<h2>Card</h2><!--xd-t:1--><i><!---->No city</i></template>');
  });

  it('catches in a @try the error of a child component the content renders, dropping what the content wrote', async () => {
    class FailingChild extends CustomElement {
      public onInit(): void {
        throw new Error('Child failed');
      }
    }
    class TryingParent extends CustomElement { }
    customElements.define('failing-child', FailingChild);
    customElements.define('trying-parent', TryingParent);
    _defineServerRender(FailingChild, await compile('<p>child</p>'));
    _defineServerRender(TryingParent, await compile('@try {<b>before</b><failing-child></failing-child>} @catch (error) {<p>{ error.message }</p>}'));

    expect(await renderToString(TryingParent)).toContain('<!--xd-t:1--><p><!---->Child failed</p></template>');
  });

  it('starts the root of the document of the page, awaited, then the injector of each component, bound, before its onInit', async () => {
    const log = new Array<string>();
    const loaded = Promise.withResolvers<void>();
    class InjectedChild extends CustomElement {
      public onInit(): void {
        log.push('child onInit');
      }
    }
    class InjectedPage extends CustomElement {
      public declare heading: () => string;
      public onInit(): void {
        log.push('page onInit');
      }
    }
    const pageMetadata: DecoratorMetadataObject = {};
    declareInput(InjectedPage, 'heading', '', pageMetadata);
    Object.defineProperty(InjectedPage, Symbol.for('Symbol.metadata'), { value: pageMetadata });
    customElements.define('injected-child', InjectedChild);
    customElements.define('injected-page', InjectedPage);
    _defineServerRender(InjectedChild, await compile('<i></i>'));
    _defineServerRender(InjectedPage, await compile('<injected-child></injected-child>'));
    // What @xaendar/di installs once initializers are given to it
    const key = Symbol.for('xaendar.connected');
    const started = globalThis as Record<symbol, unknown>;
    started[key] = (node: { nodeType: number, parentNode: { nodeType: number } | null, constructor: { name: string }, heading?: () => string }) => {
      if (node.nodeType === 9) {
        log.push('document');
        return loaded.promise;
      }

      log.push(`${node.constructor.name} in ${node.parentNode?.nodeType}${node.heading ? `, ${node.heading()}` : ''}`);
      return undefined;
    };
    try {
      const html = renderToString(InjectedPage, { heading: 'Home' });
      await Promise.resolve();
      expect(log).toEqual(['document']);
      loaded.resolve();
      await html;
    } finally {
      delete started[key];
    }

    expect(log).toEqual(['document', 'InjectedPage in 9, Home', 'page onInit', 'InjectedChild in 11', 'child onInit']);
  });

  it('renders a component waiting for its injectors once they are over, in its place, its light DOM written meanwhile, and fails the page when they fail', async () => {
    const log = new Array<string>();
    const loaded = Promise.withResolvers<void>();
    class WaitingCard extends CustomElement {
      public onInit(): void {
        log.push('card onInit');
        this.setAttribute('style', 'color: red');
      }
    }
    class WaitingList extends CustomElement { }
    class WaitingPage extends CustomElement {
      public onInit(): void {
        log.push('page onInit');
      }
    }
    customElements.define('waiting-card', WaitingCard);
    customElements.define('waiting-list', WaitingList);
    customElements.define('waiting-page', WaitingPage);
    _defineServerRender(WaitingCard, await compile('<i>card</i>'));
    _defineServerRender(WaitingList, await compile('<slot></slot>'));
    _defineServerRender(WaitingPage, await compile('<waiting-list><waiting-card><b>light</b></waiting-card></waiting-list><p>after</p>'));
    // What @xaendar/di gives for an element waiting for its injectors
    const key = Symbol.for('xaendar.connected');
    const started = globalThis as Record<symbol, unknown>;
    let waiting: Promise<void> = loaded.promise;
    started[key] = (node: object) => node instanceof WaitingCard ? waiting : undefined;
    try {
      const html = renderToString(WaitingPage);
      await Promise.resolve();
      expect(log).toEqual(['page onInit']);
      loaded.resolve();
      const page = await html;
      // The inline style of its host goes into the <style> of the tree it is in, written once it is rendered
      expect(page).toContain(':is([data-xd-style="0"],#a#b#c#d#e){color: red;}');
      expect(page).toMatch(/<waiting-card data-xd-style="0"><template shadowrootmode="open">.*<i>card<\/i><\/template><b>light<\/b><\/waiting-card><\/waiting-list><p>after<\/p>/s);
      expect(log).toEqual(['page onInit', 'card onInit']);
      waiting = Promise.reject(new Error('initializers failed'));
      await expect(renderToString(WaitingPage)).rejects.toThrow('initializers failed');
    } finally {
      delete started[key];
    }
  });

  it('gives each component it constructs its parent in the browser: the document of the page, the shadow root rendering it, the component whose light DOM holds it, in the parts rendered later and after a @try too', async () => {
    const elements = new Map<string, InstanceType<typeof CustomElement>>();
    class ChainLeaf extends CustomElement {
      public onInit(): void {
        elements.set(this.getAttribute('name') ?? 'page', this);
      }
    }
    class ChainFrame extends ChainLeaf {
      public get innerName(): string {
        return `${this.getAttribute('name')}-inner`;
      }
    }
    class ChainBroken extends CustomElement {
      public onInit(): void {
        throw new Error('broken');
      }
    }
    class ChainPage extends ChainLeaf { }
    customElements.define('chain-leaf', ChainLeaf);
    customElements.define('chain-frame', ChainFrame);
    customElements.define('chain-broken', ChainBroken);
    customElements.define('chain-page', ChainPage);
    _defineServerRender(ChainLeaf, await compile('<i></i>'));
    _defineServerRender(ChainBroken, await compile('<i></i>'));
    _defineServerRender(ChainFrame, await compile('<slot></slot><chain-leaf name="{ innerName }"></chain-leaf>'));
    _defineServerRender(ChainPage, await compile([
      '<chain-frame name="frame"><chain-leaf name="projected"></chain-leaf></chain-frame>',
      '<div><chain-leaf name="nested"></chain-leaf></div>',
      '<b *delay(allow="{ true }")><chain-leaf name="late"></chain-leaf></b>',
      '@try {<chain-frame name="tried"><chain-broken></chain-broken></chain-frame>} @catch (error) {<chain-leaf name="caught"></chain-leaf>}',
      '<chain-leaf name="after"></chain-leaf>',
      '<undefined-frame><chain-leaf name="undefined-frame"></chain-leaf></undefined-frame>'
    ].join(''), [], [], [imported('directive', 'delay', { allow: 'allow' })]));

    await renderToString(ChainPage);
    const page = elements.get('page')!;
    const parentOf = (name: string) => elements.get(name)!.parentNode;

    expect(page.parentNode).toMatchObject({ nodeType: 9, parentNode: null });
    expect(page.shadowRoot).toMatchObject({ nodeType: 11, parentNode: null });
    expect(page.shadowRoot!.host).toBe(page);
    expect(parentOf('projected')).toBe(elements.get('frame'));
    expect(parentOf('frame-inner')).toBe(elements.get('frame')!.shadowRoot);
    expect(parentOf('tried-inner')).toBe(elements.get('tried')!.shadowRoot);
    const names = ['frame', 'nested', 'late', 'tried', 'caught', 'after', 'undefined-frame'];
    expect(names.filter(name => parentOf(name) !== page.shadowRoot)).toEqual([]);
  });

  it('lets the code walking the tree, such as the injections of @xaendar/di, find the providers of the components above, with a root per page', async () => {
    const { DIToken, Provide, inject, provideRoot, resetRoot } = await import('@xaendar/di');
    const THEME = new DIToken<string>('THEME');
    class PageCounter {
      public static created = 0;
      public readonly id = ++PageCounter.created;
    }
    class ThemedLabel extends CustomElement {
      public theme = '';
      public page = 0;

      public onInit(): void {
        this.theme = inject(this, THEME);
        this.page = inject(this, PageCounter).id;
      }
    }
    class ThemedPanel extends CustomElement { }
    class ThemedPage extends CustomElement { }
    Provide([{ token: THEME, value: 'dark' }])(ThemedPanel);
    Provide([{ token: THEME, value: 'light' }])(ThemedPage);
    provideRoot([PageCounter]);
    customElements.define('themed-label', ThemedLabel);
    customElements.define('themed-panel', ThemedPanel);
    customElements.define('themed-page', ThemedPage);
    _defineServerRender(ThemedLabel, await compile('<i>{ theme } { page }</i>'));
    _defineServerRender(ThemedPage, await compile('<themed-label></themed-label><themed-panel><themed-label></themed-label></themed-panel>'));
    const labels = (html: string) => html.match(/<i>.*?<\/i>/g)!.map(label => label.replace(/<[^>]*>/g, ''));

    class EagerLabel extends CustomElement {
      public readonly theme: string = inject(this, THEME);
    }
    customElements.define('eager-label', EagerLabel);
    _defineServerRender(EagerLabel, await compile('<i>{ theme }</i>'));

    /**
     * A directive writing the theme its element injects, as an element of the template of a component.
     */
    class ThemeMarkDirective extends CustomDirective {
      public onInit(): void {
        this.element.setAttribute('data-theme', inject(this.element, THEME));
      }
    }
    _defineDirective('themeMark', ThemeMarkDirective);
    _defineServerRender(ThemedPanel, await compile('<slot></slot><themed-label></themed-label><b @@themeMark></b>'));

    try {
      const html = await renderToString(ThemedPage);
      expect(labels(html)).toEqual(['light 1', 'dark 1', 'dark 1']);
      // The element of the directive is in the shadow root of the panel, as in a browser
      expect(html).toContain('<b data-theme="dark"></b>');
      expect(labels(await renderToString(ThemedPage))).toEqual(['light 2', 'dark 2', 'dark 2']);
      // As in a browser, a field initializer runs before the component is in the tree
      await expect(renderToString(EagerLabel)).rejects.toThrow('<eager-label> injects DIToken(THEME) before being connected');
    } finally {
      resetRoot();
    }
  });

  it('runs the initializers following an asynchronous one in the runtime of the page, reading its transfer state', async () => {
    const { Provide, provideInitializer, provideRoot, resetRoot, waitForInitializers } = await import('@xaendar/di');
    const reads = new Array<[string, unknown]>();
    const read = (name: string) => () => {
      reads.push([name, getTransferState('user')]);
    };
    const later = (name: string) => () => {
      read(name)();
      return Promise.resolve();
    };
    class StartedCard extends CustomElement { }
    Provide([provideInitializer(later('card-first')), provideInitializer(read('card-second')), waitForInitializers()])(StartedCard);
    provideRoot([provideInitializer(later('root-first')), provideInitializer(read('root-second'))]);
    customElements.define('started-card', StartedCard);
    _defineServerRender(StartedCard, await compile('<i></i>'));

    try {
      await renderToString(StartedCard, undefined, { state: { user: 'alice' } });
      expect(reads).toEqual([['root-first', 'alice'], ['root-second', 'alice'], ['card-first', 'alice'], ['card-second', 'alice']]);
    } finally {
      resetRoot();
    }
  });

  describe('renderPage', () => {
    it('gives the page answering 200, without redirection nor title, when its code sets none', async () => {
      const page = await ssr.renderPage(GreetingElement);

      expect(page).toEqual({ html: expect.stringContaining('<greeting-card><template shadowrootmode="open"><p><!----></p></template></greeting-card>'), status: 200, location: undefined, headers: undefined, title: undefined, lang: undefined, dir: undefined, links: undefined, meta: undefined });
    });

    it('gives the initializers of the root the request on the document of the page, and answers what they set, joining their transfer state to the one of the options', async () => {
      const { provideInitializer, provideRoot, resetRoot } = await import('@xaendar/di');
      const pages = new Array<unknown>();
      let rendered: ServerPage | undefined;
      const signal = new AbortController().signal;
      provideRoot([provideInitializer(owner => {
        const page = (owner as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')];
        pages.push({ url: page.url, base: page.base, signal: page.signal, request: page.request });
        rendered = page;
        expect(page.sent).toBeUndefined();
        page.headers = { 'Cache-Control': 'public' };
        page.beforeSend = () => page.headers = { 'Cache-Control': 'no-store' };
        page.status = 302;
        page.location = '/shop/login';
        page.title = 'Login';
        page.lang = 'it';
        page.dir = 'rtl';
        page.links = [{ rel: 'canonical', href: 'https://shop.example/login' }];
        page.meta = [{ name: 'description', content: 'Sign in' }];
        page.state['xaendar.router'] = '{"v":1}';
      })]);

      try {
        const request = new Request('https://shop.example/shop/cart?step=2', { headers: { cookie: 'session=1' } });
        const page = await ssr.renderPage(GreetingElement, undefined, { url: '/cart?step=2', base: '/shop/', request, signal, state: { greeting: 'Hi' } });
        expect(pages).toEqual([{ url: '/cart?step=2', base: '/shop/', signal: expect.any(AbortSignal), request }]);
        // The ones the code of the page left once it was written
        expect(page.headers).toEqual({ 'Cache-Control': 'no-store' });
        // What a header written from now on reads: too late
        expect(rendered!.sent).toBe(true);
        expect(page.status).toBe(302);
        expect(page.location).toBe('/shop/login');
        expect(page.title).toBe('Login');
        expect(page.lang).toBe('it');
        expect(page.dir).toBe('rtl');
        expect(page.links).toEqual([{ rel: 'canonical', href: 'https://shop.example/login' }]);
        expect(page.meta).toEqual([{ name: 'description', content: 'Sign in' }]);
        expect(page.html).toContain('<script type="application/json" data-xd-state>{"greeting":"Hi","xaendar.router":"{\\"v\\":1}"}</script>');
      } finally {
        resetRoot();
      }
    });

    it('keeps on the request the cookies a page set before it failed or ran out of time, for the server to send with the page of the failure', async () => {
      const { provideInitializer, provideRoot, resetRoot } = await import('@xaendar/di');
      const controller = new AbortController();
      provideRoot([provideInitializer(async owner => {
        const page = (owner as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')];
        page.headers = { 'Cache-Control': 'public', 'Set-Cookie': ['session=new'] };
        if (page.url === '/late') {
          controller.abort(new Error('late'));
          await new Promise(() => undefined);
        }

        throw new Error('boom');
      })]);

      try {
        const failed = new Request('https://shop.example/failed');
        await expect(ssr.renderPage(GreetingElement, undefined, { url: '/failed', request: failed })).rejects.toThrow('boom');
        expect(_readFailedPageCookies(failed)).toEqual(['session=new']);

        const late = new Request('https://shop.example/late');
        await expect(ssr.renderPage(GreetingElement, undefined, { url: '/late', request: late, signal: controller.signal })).rejects.toThrow('late');
        expect(_readFailedPageCookies(late)).toEqual(['session=new']);

        await expect(ssr.renderPage(GreetingElement, undefined, { url: '/failed' })).rejects.toThrow('boom');
      } finally {
        resetRoot();
      }
    });

    it('gives no URL and the root as base when the options give none, and writes the transfer state of the code of the page alone', async () => {
      const { provideInitializer, provideRoot, resetRoot } = await import('@xaendar/di');
      const pages = new Array<unknown>();
      provideRoot([provideInitializer(owner => {
        const page = (owner as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')];
        pages.push([page.url, page.base, page.signal]);
        page.state.added = 1;
      })]);

      try {
        expect((await ssr.renderPage(GreetingElement)).html).toContain('<script type="application/json" data-xd-state>{"added":1}</script>');
        expect(pages).toEqual([[undefined, '/', undefined]]);
      } finally {
        resetRoot();
      }
    });

    it('gives the page of a bundle built for one locale its base, language and direction, which the options and the code of the page may replace', async () => {
      const { provideInitializer, provideRoot, resetRoot } = await import('@xaendar/di');
      const pages = new Array<unknown>();
      provideRoot([provideInitializer(owner => {
        const page = (owner as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')];
        pages.push([page.base, page.lang, page.dir]);
      })]);
      vi.stubGlobal('__XAENDAR_I18N__', { locale: 'ar', dir: 'rtl', base: '/ar/' });

      try {
        const built = await ssr.renderPage(GreetingElement, undefined, { url: '/ar/cart' });
        await ssr.renderPage(GreetingElement, undefined, { url: '/shop/cart', base: '/shop/' });

        expect(pages).toEqual([['/ar/', 'ar', 'rtl'], ['/shop/', 'ar', 'rtl']]);
        expect([built.lang, built.dir]).toEqual(['ar', 'rtl']);
      } finally {
        vi.unstubAllGlobals();
        resetRoot();
      }
    });

    it('rejects a key of the transfer state set by both the options and the code of the page', async () => {
      const { provideInitializer, provideRoot, resetRoot } = await import('@xaendar/di');
      provideRoot([provideInitializer(owner => {
        (owner as unknown as Record<symbol, ServerPage>)[Symbol.for('xaendar.page')].state.greeting = 'Hello';
      })]);

      try {
        await expect(ssr.renderPage(GreetingElement, undefined, { state: { greeting: 'Hi' } })).rejects.toThrow('The key greeting of the transfer state is set by both the options of the page and its code');
      } finally {
        resetRoot();
      }
    });
  });

  it('disposes of what the providers of the components and of the root of a page created once it is written, or failed', async () => {
    const { Provide, inject, provideRoot, resetRoot } = await import('@xaendar/di');
    const disposed = new Array<string>();
    class Clock {
      public [Symbol.dispose](): void {
        disposed.push('clock');
      }
    }
    class Local {
      public [Symbol.dispose](): void {
        disposed.push('local');
      }
    }
    class TickingCard extends CustomElement {
      public onInit(): void {
        inject(this, Clock);
        inject(this, Local);
      }
    }
    class FailingCard extends TickingCard {
      public override onInit(): void {
        super.onInit();
        throw new Error('render failed');
      }
    }
    Provide([Local])(TickingCard);
    provideRoot([Clock]);
    customElements.define('ticking-card', TickingCard);
    customElements.define('failing-card', FailingCard);
    _defineServerRender(TickingCard, await compile('<i></i>'));
    _defineServerRender(FailingCard, await compile('<i></i>'));

    try {
      await renderToString(TickingCard);
      expect(disposed).toEqual(['local', 'clock']);
      await expect(renderToString(FailingCard)).rejects.toThrow('render failed');
      expect(disposed).toEqual(['local', 'clock', 'local', 'clock']);
    } finally {
      resetRoot();
    }
  });

  it('renders the @case of a @switch one of whose values is strictly equal to the value, or else the @default', async () => {
    const render = await compile('<div>@switch (kind) { @case (\'a\') {<i>a</i>} @case (\'b\', \'c\') {<i>b or c</i>} @default {<i>other</i>} }</div><p></p>');
    const kinds: unknown[] = ['a', 'c', 'z', 'b, c'];
    const html = new Array<string>();
    for (let i = 0; i < kinds.length; i++) {
      const KindCard = class extends CustomElement {
        public kind = kinds[i];
      };
      customElements.define(`kind-card-${i}`, KindCard);
      _defineServerRender(KindCard, render);
      html.push((await renderToString(KindCard)).replace(/^.*shadowrootmode="open"><div>|<\/div>.*$/gs, ''));
    }

    expect(html).toEqual([
      '<!--xd-switch:0--><i>a</i>',
      '<!--xd-switch:1--><i>b or c</i>',
      '<!--xd-switch:2--><i>other</i>',
      '<!--xd-switch:2--><i>other</i>'
    ]);
  });

  it('renders only the @placeholder of a @defer between the markers of the block, or nothing without one, the last one of the shadow root without closing marker', async () => {
    class DeferringCard extends CustomElement { }
    customElements.define('deferring-card', DeferringCard);
    _defineServerRender(DeferringCard, await compile('<h2>Card</h2>@defer (interaction) {<b>content</b>} @placeholder {<button>Load</button>} @loading {<i>loading</i>} @error {<s>error</s>}@defer (idle) {<b>content</b>}'));

    expect(await renderToString(DeferringCard)).toContain('<h2>Card</h2><!--xd-d--><button>Load</button><!--/xd-d--><!--xd-d--></template>');
  });

  it('selects the case of a @switch whose values read a variable of the row or a member, as the browser does', async () => {
    class CaseListElement extends CustomElement {
      public items = ['x', 'y', 'z'];
      public selected = 'y';
      public fallback = 'z';
    }
    customElements.define('case-list', CaseListElement);
    _defineServerRender(CaseListElement, await compile('@for (item of items; track item) { @switch (selected) { @case (item) { <b>{ item }</b> } @case (fallback) { <u>{ item }</u> } @default { <i>{ item }</i> } } }'));

    const html = await renderToString(CaseListElement);

    expect(html.match(/<(b|u|i)><!---->(\w)<\/\1>/g)).toEqual(['<i><!---->x</i>', '<b><!---->y</b>', '<i><!---->z</i>']);
  });

  it('renders a @for of objects without track, the item being its own key, as the browser does', async () => {
    class ObjectListElement extends CustomElement {
      public users = [{ name: 'Ada' }, { name: 'Alan' }];
    }
    customElements.define('object-list', ObjectListElement);
    _defineServerRender(ObjectListElement, await compile('<ul>@for (user of users) { <li>{ user.name }</li> }</ul>'));

    expect(await renderToString(ObjectListElement)).toContain('<!--xd-item:o--><li><!---->Ada</li><!--xd-item:o--><li><!---->Alan</li>');
  });

  it('writes the markers of @xaendar/core, the ones of the code generated by @xaendar/ssr-compiler included', async () => {
    const { _SSR_MARKERS: markers } = core;
    class MarkersElement extends CustomElement {
      public items = [1];
    }
    customElements.define('markers-card', MarkersElement);
    _defineServerRender(MarkersElement, await compile('@if (true) { a }@switch (1) { @case (1) { b } }@for (item of items; track item) { c }@client { d }@client { e } @placeholder { f }@defer (idle) { g } @placeholder { h }'));

    const html = await renderToString(MarkersElement);

    expect(html).toContain([
      `<!--${markers.if}:0--> a <!--/${markers.if}-->`,
      `<!--${markers.switch}:0--> b <!--/${markers.switch}-->`,
      `<!--${markers.for}--><!--${markers.item}:n1--> c <!--/${markers.for}-->`,
      `<!--${markers.client}--><!--/${markers.client}-->`,
      `<!--${markers.client}--> f <!--/${markers.client}-->`,
      `<!--${markers.defer}--> h </template>`
    ].join(''));
  });

  it('closes every block with a marker but the last node of an element or of the shadow root, and the blocks of the body of a @for', async () => {
    class PositionsElement extends CustomElement {
      public rows = [1];
    }
    customElements.define('positions-card', PositionsElement);
    _defineServerRender(PositionsElement, await compile('<p>@if (true) { a } b</p><ul>@for (row of rows; track row) {<li>@if (true) { c }</li>@if (true) { d }}</ul><td>@if (true) {<b></b>@switch (1) { @case (1) { e } }}</td>@if (true) { f }@let g = 1;'));

    const html = await renderToString(PositionsElement);

    expect(html).toContain([
      '<p><!--xd-if:0--> a <!--/xd-if--> b</p>',
      '<ul><!--xd-for--><!--xd-item:n1--><li><!--xd-if:0--> c </li><!--xd-if:0--> d <!--/xd-if--></ul>',
      '<td><!--xd-if:0--><b></b><!--xd-switch:0--> e </td>',
      '<!--xd-if:0--> f </template>'
    ].join(''));
  });

  it('applies the custom directives of a native element, the ones of its selected branches included: onInit and @HostAttribute run, the effects do not, the content assigned to innerHTML follows the start tag, and the line feed the parser drops', async () => {
    const directiveEffect = vi.fn();
    const fillMetadata: DecoratorMetadataObject = {};
    (HostAttribute('class.filled') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'filled', static: false, metadata: fillMetadata, access: { get: (owner: { filled: boolean }) => owner.filled } });

    /**
     * A directive filling its element with the HTML of its input, on the server only.
     */
    class FillDirective extends CustomDirective {
      public content = (Property('') as unknown as (target: unknown, context: unknown) => { get(this: object): () => string })(accessorStorage(), { name: 'content', metadata: fillMetadata }).get.call(this);
      public filled = true;

      constructor() {
        super();
        this.effect(directiveEffect);
      }

      public onInit(): void {
        if (typeof window === 'undefined') {
          this.element.innerHTML = this.content();
        }
      }
    }
    Object.defineProperty(FillDirective, Symbol.for('Symbol.metadata'), { value: fillMetadata });
    _defineDirective('fill', FillDirective);

    /**
     * A directive marking its element with an attribute.
     */
    class MarkDirective extends CustomDirective {
      public onInit(): void {
        this.element.setAttribute('data-mark', '');
      }
    }
    _defineDirective('mark', MarkDirective);

    /**
     * A component applying the directives.
     */
    class FilledElement extends CustomElement {
      public html = '<b>a &amp; b</b>';
      public code = '\nline';
      public on = true;
    }
    customElements.define('filled-card', FilledElement);
    _defineServerRender(FilledElement, await compile('<p @@fill(content="{ html }")></p><span @if (on) { @@mark }>x</span><i @if (!on) { @@mark }>y</i><pre @@fill(content="{ code }")></pre>', [], [], [imported('directive', 'fill', { content: 'content' })]));

    const html = await renderToString(FilledElement);

    // The parser drops the line feed after <pre>, keeping the one the content starts with
    expect(html).toBe('<filled-card><template shadowrootmode="open"><p class="filled"><b>a &amp; b</b></p><span data-mark="">x</span><i>y</i><pre class="filled">\n\nline</pre></template></filled-card>');
    expect(directiveEffect).not.toHaveBeenCalled();
  });

  it('merges the class and the style of the template and of the directives of an element key by key, the template winning, then the directive applied later', async () => {
    const directiveOf = (selector: string, properties: Record<string, [name: string, value: unknown]>) => {
      const metadata: DecoratorMetadataObject = {};
      for (const [member, [name, value]] of Object.entries(properties)) {
        (HostAttribute(name) as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: member, static: false, metadata, access: { get: () => value } });
      }

      const Directive = class extends CustomDirective { };
      Object.defineProperty(Directive, Symbol.for('Symbol.metadata'), { value: metadata });
      _defineDirective(selector, Directive);
    };
    directiveOf('wide', { width: ['style.width.px', 20], color: ['style.color', 'blue'], on: ['class.on', true], kind: ['class', 'wide'] });
    directiveOf('narrow', { width: ['style.width.px', 5], gap: ['style', 'gap: 2px; margin: 2px'] });

    /**
     * A component whose element merges the class and the style of its template and of two directives.
     */
    class MergedElement extends CustomElement {
      public off = null;
    }
    customElements.define('merged-card', MergedElement);
    _defineServerRender(MergedElement, await compile('<p class="a" style="color: red; margin-top: 1px" class.on="{ off }" @@wide @@narrow></p>', [], [], []));

    // The weakest source first: the browser reads the declarations in order, a shorthand before the longhand winning over it
    expect(await renderToString(MergedElement)).toBe(`<merged-card><template shadowrootmode="open">${serverStyle('', 'gap: 2px; margin: 2px; width: 5px; color: red; margin-top: 1px;')}<p class="a wide on" data-xd-style="0"></p></template></merged-card>`);
  });

  it('checks a URL running code as the security of the project asks, on the elements written inline and by the runtime alike', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    /**
     * A component binding a URL running code to the links it renders.
     */
    class LinkElement extends CustomElement {
      public link = 'javascript:alert(1)';
      public on = true;
    }
    customElements.define('unsafe-links', LinkElement);
    _defineServerRender(LinkElement, await compileWith('<a href="{ link }">a</a><a class.on="{ on }" href="{ link }" title="{ link }">b</a><a href="{ \'/safe\' }">c</a>', { signals: [] }));

    // Left out, as the default of the project asks: neither the title nor the safe URL are checked
    expect(await renderToString(LinkElement)).toBe('<unsafe-links><template shadowrootmode="open"><a>a</a><a class="on" title="javascript:alert(1)">b</a><a href="/safe">c</a></template></unsafe-links>');
    expect(warn).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('writes no declaration a style value bound to a key adds with a ;, as a browser rejects it', async () => {
    /**
     * A component binding a value holding a declaration to a style key.
     */
    class InjectedElement extends CustomElement {
      public color = 'red; position: fixed';
    }
    customElements.define('injected-card', InjectedElement);
    _defineServerRender(InjectedElement, await compile('<p style.color="{ color }" style.width="{ \'1px\' }" style.background="{ \'url(a;b)\' }"></p>', [], [], []));

    expect(await renderToString(InjectedElement)).toBe(`<injected-card><template shadowrootmode="open">${serverStyle('', 'width: 1px; background: url(a;b);')}<p data-xd-style="0"></p></template></injected-card>`);
  });

  describe('the inline styles', () => {
    it('moves the inline style of the elements into a rule of the <style> of their shadow root, after the stylesheet, both with the nonce, the elements with the same declarations sharing a rule', async () => {
      /**
       * A component styling the elements of its template.
       */
      class StyledElement extends CustomElement { }
      customElements.define('styled-card', StyledElement);
      _defineServerRender(StyledElement, await compile('<p style="color: red">a</p><i style="color: red"></i><b style.width.px="{ 4 }"></b><span></span>'), ':host { display: block }');

      const html = await ssr.renderToString(StyledElement, undefined, { nonce: 'n"1' });

      expect(html.replace(/<script nonce="n&quot;1">\(.*?<\/script>/s, '')).toBe(`<styled-card><template shadowrootmode="open"><style nonce="n&quot;1">:host { display: block }</style>${serverStyle('n&quot;1', 'color: red;', 'width: 4px;')}<p data-xd-style="0">a</p><i data-xd-style="0"></i><b data-xd-style="1"></b><span></span></template></styled-card>`);
    });

    it('moves into the rule the declarations of a static style as the browser reads them, its comments dropped, each property once as the browser writes it', async () => {
      /**
       * A component styling an element with a comment and a fallback.
       */
      class CommentedElement extends CustomElement { }
      customElements.define('commented-card', CommentedElement);
      _defineServerRender(CommentedElement, await compile('<p style="color: red; /* note */ background: blue; height: 100vh; height: 100dvh"></p>'));

      expect(await renderToString(CommentedElement)).toBe(`<commented-card><template shadowrootmode="open">${serverStyle('', 'color: red; background: blue; height: 100dvh;')}<p data-xd-style="0"></p></template></commented-card>`);
    });

    it('leaves out of the rule a bound value which a browser would read as the end of the rule, as <!-- before url( makes it', async () => {
      /**
       * A component binding to a custom property a value which could come from a user.
       */
      class InjectedElement extends CustomElement {
        public value = '<!--url(a")}*{color:red}")';
      }
      customElements.define('ending-card', InjectedElement);
      _defineServerRender(InjectedElement, await compile('<p style.--a="{ value }" style.color="{ \'blue\' }"></p>'));

      expect(await renderToString(InjectedElement)).toBe(`<ending-card><template shadowrootmode="open">${serverStyle('', 'color: blue;')}<p data-xd-style="0"></p></template></ending-card>`);
    });

    it('moves the inline style of the root of a page into a <style> right before it, and the one of a component into the <style> of the shadow root rendering it', async () => {
      const childMetadata: DecoratorMetadataObject = {};
      declareHostAttribute('style.color', 'color', childMetadata);

      /**
       * A component writing a style property on its element.
       */
      class HostedChild extends CustomElement {
        public color = 'red';
      }
      Object.defineProperty(HostedChild, Symbol.for('Symbol.metadata'), { value: childMetadata });
      customElements.define('hosted-child', HostedChild);
      _defineServerRender(HostedChild, await compile('<i style="gap: 1px"></i>'));
      const rootMetadata: DecoratorMetadataObject = {};
      declareHostAttribute('style.display', 'display', rootMetadata);

      /**
       * A root writing a style property on its element, and binding one on the element of its child.
       */
      class HostedRoot extends CustomElement {
        public display = 'grid';
      }
      Object.defineProperty(HostedRoot, Symbol.for('Symbol.metadata'), { value: rootMetadata });
      customElements.define('hosted-root', HostedRoot);
      _defineServerRender(HostedRoot, await compile('<hosted-child style.width.px="{ 2 }"></hosted-child>'));

      expect(await renderToString(HostedRoot)).toBe([
        // Marked by its rules, matching only the root right after it: another root of the document numbers its rules from 0 too
        '<style data-xd-style="pbqmljr">style[data-xd-style="pbqmljr"]+:is([data-xd-style="0"],#a#b#c#d#e){display: grid;}</style>',
        '<hosted-root data-xd-style="0"><template shadowrootmode="open">',
        serverStyle('', 'color: red; width: 2px;'),
        `<hosted-child data-xd-style="0"><template shadowrootmode="open">${serverStyle('', 'gap: 1px;')}<i data-xd-style="0"></i></template></hosted-child>`,
        '</template></hosted-root>'
      ].join(''));
    });

    it('moves the inline styles of the parts rendered later into the <style> of their shadow root, once every part is rendered', async () => {
      /**
       * A component styling elements structural directives render later.
       */
      class DelayedStylesElement extends CustomElement { }
      customElements.define('delayed-styles', DelayedStylesElement);
      _defineServerRender(DelayedStylesElement, await compile('<p *delay(allow="{ true }")><b *delay(allow="{ true }") style="color: red"></b></p><i style="gap: 1px"></i>', [], [], [imported('directive', 'delay', { allow: 'allow' })]));

      expect(await renderToString(DelayedStylesElement)).toBe(`<delayed-styles><template shadowrootmode="open">${serverStyle('', 'gap: 1px;', 'color: red;')}<!--xd-s:1--><p><!--xd-s:1--><b data-xd-style="1"></b></p><!--/xd-s--><i data-xd-style="0"></i></template></delayed-styles>`);
    });

    it('leaves out of the rule a declaration whose value would end it, writing no attribute for an element left without declarations', async () => {
      /**
       * A component binding a value ending the rule of its element to a style key.
       */
      class BreakingElement extends CustomElement {
        public color = 'red} p {color: blue';
      }
      customElements.define('breaking-card', BreakingElement);
      _defineServerRender(BreakingElement, await compile('<p style.width="{ \'1px\' }" style.color="{ color }"></p><i style.color="{ color }"></i><b style="color: {red}"></b>'));

      expect(await renderToString(BreakingElement)).toBe(`<breaking-card><template shadowrootmode="open">${serverStyle('', 'width: 1px;')}<p data-xd-style="0"></p><i></i><b></b></template></breaking-card>`);
    });
  });

  describe('the interactive components a static template renders', () => {
    const metadata: DecoratorMetadataObject = {};

    /**
     * An interactive component with an input written under an alias.
     */
    class IslandElement extends CustomElement {
      public declare start: () => number;
      public declare kind: () => string;
    }
    declareInput(IslandElement, 'start', 0, metadata);
    declareInput(IslandElement, 'kind', '', metadata);
    (metadata as { aliasToAttribute: Record<string, string> }).aliasToAttribute = { first: 'start', kind: 'kind' };
    Object.defineProperty(IslandElement, Symbol.for('Symbol.metadata'), { value: metadata });
    customElements.define('island-card', IslandElement);

    beforeAll(async () => {
      _defineServerRender(IslandElement, await compile('<b>{ start() }</b>', ['start']));
    });

    /**
     * Compiles a static template rendering the component, and renders it.
     */
    const renderIsland = async (name: string, template: string, Base: typeof CustomElement = CustomElement) => {
      const Static = class extends Base { };
      customElements.define(name, Static);
      _defineServerRender(Static, await compileWith(template, { signals: [], islands: new Set(['island-card', 'unknown-card']) }, [imported('component', 'island-card', { first: 'start', kind: 'kind' })]));
      return renderToString(Static);
    };

    it('writes the inputs bound here by the name of their property, and always the attribute', async () => {
      expect(await renderIsland('static-one', '<island-card first="{ 5 }" kind="a" class="b"></island-card>')).toContain('<island-card class="b" data-xd-inputs="{&quot;start&quot;:5,&quot;kind&quot;:&quot;a&quot;}"><template');
      expect(await renderIsland('static-two', '<island-card></island-card>')).toContain('<island-card data-xd-inputs="{}"><template');
    });

    it('writes the inputs of the conditional bindings, not the classes named like an input', async () => {
      expect(await renderIsland('static-three', '<island-card class.kind="{ true }" @if (true) { first="{ 2 }" }></island-card>')).toContain('data-xd-inputs="{&quot;start&quot;:2}"');
    });

    it('writes an island without a class rendering on the server with the inputs bound here in data-xd-inputs, which the browser sets once it is defined', async () => {
      expect(await renderIsland('static-four', '<unknown-card first="a"></unknown-card>')).toContain('<unknown-card first="a" data-xd-inputs="{}"></unknown-card>');
      const Static = class extends CustomElement { };
      customElements.define('static-lazy', Static);
      _defineServerRender(Static, await compileWith('<lazy-card first="{ 7 }" kind="b" class="c"></lazy-card>', { signals: [], islands: new Set(['lazy-card']) }, [imported('component', 'lazy-card', { first: 'start', kind: 'kind' })]));

      expect(await renderToString(Static)).toContain('<lazy-card class="c" data-xd-inputs="{&quot;start&quot;:7,&quot;kind&quot;:&quot;b&quot;}"></lazy-card>');
    });

    it('reads the expression of an input once, the value rendered being the one written into data-xd-inputs', async () => {
      class CountingStatic extends CustomElement {
        public count = 0;

        public next(): number {
          return ++this.count;
        }
      }
      customElements.define('static-counting', CountingStatic);
      _defineServerRender(CountingStatic, await compileWith('<island-card first="{ next() }"></island-card>', { signals: [], islands: new Set(['island-card']) }, [imported('component', 'island-card', { first: 'start', kind: 'kind' })]));

      expect(await renderToString(CountingStatic)).toContain('<island-card data-xd-inputs="{&quot;start&quot;:1}"><template shadowrootmode="open"><b><!---->1</b>');
    });

    it('throws when a value cannot be written into the HTML', async () => {
      await expect(renderIsland('static-five', '<island-card first="{ Math.max }"></island-card>')).rejects.toThrow('<island-card>.start is a function, which cannot be written into the HTML');
    });
  });

  it('throws when an input or a value of the transfer state cannot be written into the HTML', async () => {
    await expect(renderToString(TeamElement, { heading: (() => 'Our team') as never })).rejects.toThrow('inputs.heading is a function, which cannot be written into the HTML');
    await expect(renderToString(GreetingElement, undefined, { state: { format: () => 'hi' } })).rejects.toThrow('state.format is a function, which cannot be written into the HTML');
  });

  it('takes the inputs declaring an alias by it, setting them and writing them into data-xd-inputs by the name of their property', async () => {
    /**
     * A component whose inputs declare aliases, the name of the property of one being the alias of the other.
     */
    class CrossedElement extends CustomElement {
      public declare internalValue: Aliased<InputSignal<string>, 'value'>;
      public declare value: Aliased<InputSignal<string>, 'initialValue'>;
    }
    const metadata: DecoratorMetadataObject = {};
    declareInput(CrossedElement, 'internalValue', '', metadata);
    declareInput(CrossedElement, 'value', '', metadata);
    Object.defineProperty(CrossedElement, Symbol.for('Symbol.metadata'), { value: Object.assign(metadata, { aliasToAttribute: { value: 'internalValue', initialValue: 'value' } }) });
    customElements.define('crossed-card', CrossedElement);
    _defineServerRender(CrossedElement, await compile('<i>{ internalValue() }</i><b>{ value() }</b>', ['internalValue', 'value']));

    const html = await renderToString(CrossedElement, { value: 'a', initialValue: 'b' });

    expect(html).toContain('<crossed-card data-xd-inputs="{&quot;internalValue&quot;:&quot;a&quot;,&quot;value&quot;:&quot;b&quot;}">');
    expect(html).toContain('<i><!---->a</i><b><!---->b</b>');
    // The types accept it, as a name a host directive may expose: the runtime rejects it
    await expect(renderToString(CrossedElement, { internalValue: 'x' })).rejects.toThrow('"internalValue" is the property of an input of CrossedElement declaring an alias: bind it by its alias');
  });

  it('sets an input a host directive exposes into the directive, by the name it is exposed with, as the client does', async () => {
    /**
     * A directive declaring the input its component exposes.
     */
    class TipDirective extends CustomDirective {
      public declare text: InputSignal<string>;
    }
    const tipMetadata: DecoratorMetadataObject = {};
    declareInput(TipDirective, 'text', '', tipMetadata);
    Object.defineProperty(TipDirective, Symbol.for('Symbol.metadata'), { value: tipMetadata });

    /**
     * A component exposing the input of its host directive as `hint`, read by its template.
     */
    class TipCardElement extends CustomElement {
      public declare hint: InputSignal<string>;
    }
    Object.defineProperty(TipCardElement, Symbol.for('Symbol.metadata'), { value: { hostDirectives: [{ directive: TipDirective, properties: [{ name: 'text', alias: 'hint' }] }] } });
    customElements.define('tip-card', TipCardElement);
    _defineServerRender(TipCardElement, await compile('<p>{ hint() }</p>', ['hint']));

    /**
     * A component binding the exposed input of the tip card.
     */
    class TipPageElement extends CustomElement { }
    customElements.define('tip-page', TipPageElement);
    const tipCard = { type: 'component', selector: 'tip-card', properties: new Map([['hint', { name: 'text', exposed: true }]]) } as unknown as ComponentOrDirectiveMetadata;
    _defineServerRender(TipPageElement, await compile('<tip-card hint="{ \'hello\' }" />', [], [], [tipCard]));

    expect(await renderToString(TipPageElement)).toContain('<tip-card><template shadowrootmode="open"><p><!---->hello</p></template></tip-card>');
    expect(await renderToString(TipCardElement, { hint: 'direct' })).toContain('<p><!---->direct</p>');
    // A name that is neither an input nor an exposed one throws, as it does in createComponent and in the templates
    await expect(renderToString(TipCardElement, { hnit: 'x' })).rejects.toThrow('TipCardElement does not declare a property named "hnit"');
  });

  it('throws when the inputs leave out a required input, before any code of the component runs', async () => {
    const constructed = vi.fn();

    /**
     * A component with a required input, as `@Property.required` declares it.
     */
    class ProfileElement extends CustomElement {
      public declare name: () => string;

      constructor() {
        super();
        constructed();
      }
    }
    const metadata: DecoratorMetadataObject = {};
    declareInput(ProfileElement, 'name', '', metadata);
    Object.defineProperty(ProfileElement, Symbol.for('Symbol.metadata'), { value: Object.assign(metadata, { requiredInputs: new Set(['name']) }) });
    customElements.define('profile-card', ProfileElement);
    _defineServerRender(ProfileElement, await compile('<p>{ name() }</p>', ['name']));
    const missing = 'The required input "name" of ProfileElement is not bound by the inputs of renderToString';

    await expect(renderToString(ProfileElement)).rejects.toThrow(missing);
    await expect(renderToString(ProfileElement, {})).rejects.toThrow(missing);
    expect(constructed).not.toHaveBeenCalled();
    expect(await renderToString(ProfileElement, { name: 'Ada' })).toContain('<p><!---->Ada</p>');
  });

  it('runs no effect of the components, standalone ones included, and renders no component they create, putting the runtime of the browser back', async () => {
    const browser = _getComponentRuntime();

    await renderToString(TeamElement);

    expect(effect).not.toHaveBeenCalled();
    expect(standalone).not.toHaveBeenCalled();
    expect(_getComponentRuntime()).toBe(browser);
  });

  it('throws when the component is not defined', async () => {
    class UndefinedElement extends CustomElement { }

    await expect(renderToString(UndefinedElement)).rejects.toThrow('UndefinedElement is not defined: decorate it with @WebComponent');
  });

  it('writes only the element of a component rendering only in the browser, with its inputs and its trigger, running no code of it', async () => {
    const constructed = vi.fn();
    class BrowserElement extends CustomElement {
      constructor() {
        super();
        constructed();
      }
    }
    Object.defineProperty(BrowserElement, Symbol.for('Symbol.metadata'), { value: { render: false, hydrate: 'idle' } });
    customElements.define('browser-root', BrowserElement);

    const html = await renderToString(BrowserElement, { title: 'Ada' } as never, { state: { a: 1 } });

    expect(html).toContain('<browser-root data-xd-client="" data-xd-hydrate="idle" data-xd-inputs="');
    expect(html).toContain('</browser-root><script type="application/json" data-xd-state>');
    expect(html).not.toContain('<template');
    expect(constructed).not.toHaveBeenCalled();
  });

  it('writes a component rendering only in the browser without inputs', async () => {
    class BareElement extends CustomElement { }
    Object.defineProperty(BareElement, Symbol.for('Symbol.metadata'), { value: { render: false } });
    customElements.define('bare-root', BareElement);

    expect(await renderToString(BareElement)).toBe('<bare-root data-xd-client=""></bare-root>');
  });

  it('writes the event contract right after the element, before the transfer state, with the events of the components of the page, but the ones of the window and of the document', async () => {
    class Listening extends CustomElement { }
    class Nested extends CustomElement { }
    Object.defineProperty(Nested, Symbol.for('Symbol.metadata'), { value: { hostListeners: [{ name: 'pointerenter' }, { name: 'resize', target: 'window' }, { name: 'wheel', target: 'document' }] } });
    customElements.define('listening-root', Listening);
    customElements.define('listening-nested', Nested);
    _defineServerRender(Listening, await compile('<button (pointerdown)="noop()"></button><listening-nested></listening-nested>'));
    _defineServerRender(Nested, await compile('<p></p>'));

    const html = await ssr.renderToString(Listening, undefined, { state: { a: 1 } });

    expect(html).toMatch(/<\/listening-root><script>\(.*"pointerdown","pointerenter".*<\/script><script type="application\/json" data-xd-state>/s);
    expect(html).not.toContain('"resize"');
    expect(html).not.toContain('"wheel"');
  });

  it('records the events of the @HostListener of the directives and of the host directives, marking the elements listening to submit with data-xd-submit', async () => {
    class FocusDirective extends CustomDirective { }
    Object.defineProperty(FocusDirective, Symbol.for('Symbol.metadata'), { value: { hostListeners: [{ name: 'pointerover' }] } });
    class AjaxDirective extends CustomDirective { }
    Object.defineProperty(AjaxDirective, Symbol.for('Symbol.metadata'), { value: { hostListeners: [{ name: 'submit' }, { name: 'mouseenter' }, { name: 'wheel', target: 'document' }] } });
    _defineDirective('ajax-form', AjaxDirective);
    class LoginForm extends CustomElement { }
    Object.defineProperty(LoginForm, Symbol.for('Symbol.metadata'), { value: { hostListeners: [{ name: 'submit' }], hostDirectives: [FocusDirective] } });
    customElements.define('login-form', LoginForm);
    _defineServerRender(LoginForm, await compile('<input name="password" />'));
    class FormsPage extends CustomElement { }
    customElements.define('forms-page', FormsPage);
    _defineServerRender(FormsPage, await compile('<login-form></login-form><form @@ajax-form></form><p></p>', [], [], [imported('directive', 'ajax-form', {})]));

    const html = await ssr.renderToString(FormsPage);

    expect(html).toContain('<login-form data-xd-submit="">');
    expect(html).toContain('<form data-xd-submit=""></form><p></p>');
    expect(html).toMatch(/<\/forms-page><script>\(.*"pointerover","mouseenter".*<\/script>$/s);
    expect(html).not.toContain('"wheel"');
  });

  it('refuses a nonce that is no string, such as the request the server gives render as its second argument', async () => {
    const nonce = new Request('http://localhost/') as unknown as string;
    const message = 'The nonce of the page must be a string, not [object Request]: create it in render(url, request), whose second argument is the request of the page, and return the page with its Content-Security-Policy';

    await expect(ssr.renderToString(UserBadgeElement, undefined, { nonce })).rejects.toThrow(new TypeError(message));
    await expect(ssr.renderToStream(UserBadgeElement, undefined, { nonce })).rejects.toThrow(new TypeError(message));
  });

  it('writes the nonce of the response on the script of the event contract', async () => {
    class Secured extends CustomElement { }
    customElements.define('secured-root', Secured);
    _defineServerRender(Secured, await compile('<p></p>'));

    expect(await ssr.renderToString(Secured, undefined, { nonce: 'r4nd0m' })).toContain('</secured-root><script nonce="r4nd0m">(');
  });

  it('throws when the component has no template compiled for the server', async () => {
    class ClientOnlyElement extends CustomElement { }
    customElements.define('client-only-root', ClientOnlyElement);

    await expect(renderToString(ClientOnlyElement)).rejects.toThrow('ClientOnlyElement has no template compiled for the server');
  });

  describe('foreign elements', () => {
    /**
     * Compiles a template declaring the custom elements of other libraries `xo-*`.
     */
    const compileForeign = (source: string) => compileServer(source, { signals: [], shadowingMembers: [], customElements: ['xo-*'], templateDir: '/', cache: {} as ContextCache }).then(code => {
      const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
      const helpers: Record<string, unknown> = Object.assign({}, core, ssr);
      return new Function(...Object.keys(helpers), body)(...Object.values(helpers)) as ServerRenderFunction;
    });
    const SERVER_CONTENT = Symbol.for('xaendar.serverContent');
    const parents = new Array<unknown>();

    /**
     * A foreign element rendering the class its `child` property gives.
     */
    class HolderElement extends HTMLElement {
      public static child: unknown;
      public readonly holder = true;

      public [SERVER_CONTENT](): unknown {
        parents.push((this as unknown as { parentNode: unknown }).parentNode);
        return HolderElement.child;
      }
    }
    customElements.define('xo-holder', HolderElement);

    /**
     * The page the holder renders, keeping its parent.
     */
    class HeldElement extends CustomElement {
      public onInit(): void {
        parents.push((this as unknown as { parentNode: unknown }).parentNode);
      }
    }
    customElements.define('held-page', HeldElement);
    beforeAll(async () => {
      _defineServerRender(HeldElement, await compile('<p>Held</p>'));
    });

    it('writes a foreign element without content of its own as a native element', async () => {
      class PlainHostElement extends CustomElement { }
      customElements.define('plain-host', PlainHostElement);
      _defineServerRender(PlainHostElement, await compileForeign('<xo-plain title="t"></xo-plain><xo-holder>Given</xo-holder>'));
      HolderElement.child = HeldElement;
      parents.length = 0;

      expect(await renderToString(PlainHostElement)).toBe('<plain-host><template shadowrootmode="open"><xo-plain title="t"></xo-plain><xo-holder>Given</xo-holder></template></plain-host>');
      expect(parents).toEqual([]);
    });

    it('renders the class the method of a foreign element gives as its child, without inputs, the element its parent', async () => {
      class HostElement extends CustomElement { }
      customElements.define('holder-host', HostElement);
      _defineServerRender(HostElement, await compileForeign('<xo-holder title="{ \'t\' }"></xo-holder>'));
      HolderElement.child = HeldElement;
      parents.length = 0;

      const html = await renderToString(HostElement);

      expect(html).toBe('<holder-host><template shadowrootmode="open"><xo-holder title="t"><held-page><template shadowrootmode="open"><p>Held</p></template></held-page></xo-holder></template></holder-host>');
      expect(parents).toHaveLength(2);
      expect(parents[0]).toMatchObject({ nodeType: 11 });
      expect(parents[1]).toBeInstanceOf(HolderElement);
      expect(parents[1]).toMatchObject({ holder: true, parentNode: parents[0] });
    });

    it('writes nothing more for no class or a class not defined, the start tag of a custom element without server render, the element of one rendering in the browser', async () => {
      class EmptyHostElement extends CustomElement { }
      customElements.define('empty-host', EmptyHostElement);
      _defineServerRender(EmptyHostElement, await compileForeign('<xo-holder></xo-holder>'));
      class VanillaElement extends HTMLElement { }
      customElements.define('vanilla-page', VanillaElement);
      class BrowserPageElement extends CustomElement { }
      Object.defineProperty(BrowserPageElement, Symbol.for('Symbol.metadata'), { value: { render: false } });
      customElements.define('browser-page', BrowserPageElement);
      class FieldElement extends CustomElement { }
      Object.defineProperty(FieldElement, Symbol.for('Symbol.metadata'), { value: { selector: 'held-field', extends: 'input' } });
      customElements.define('held-field', FieldElement, { extends: 'input' });
      const wrap = (content: string) => `<empty-host><template shadowrootmode="open"><xo-holder>${content}</xo-holder></template></empty-host>`;

      HolderElement.child = undefined;
      expect(await renderToString(EmptyHostElement)).toBe(wrap(''));
      HolderElement.child = class extends HTMLElement { };
      expect(await renderToString(EmptyHostElement)).toBe(wrap(''));
      HolderElement.child = VanillaElement;
      expect(await renderToString(EmptyHostElement)).toBe(wrap('<vanilla-page></vanilla-page>'));
      HolderElement.child = BrowserPageElement;
      expect(await renderToString(EmptyHostElement)).toBe(wrap('<browser-page data-xd-client=""></browser-page>'));
      HolderElement.child = FieldElement;
      expect(await renderToString(EmptyHostElement)).toBe(wrap('<input is="held-field" data-xd-client="">'));
    });
  });

  describe('customized built-in elements', () => {
    const copyMetadata: DecoratorMetadataObject = { selector: 'copy-button', extends: 'button', hostListeners: [{ name: 'click' }] };
    (HostAttribute('aria-label') as unknown as (value: undefined, context: unknown) => void)(undefined, { kind: 'field', name: 'label', static: false, metadata: copyMetadata, access: { get: (owner: { label: () => string }) => owner.label } });

    /**
     * A customized built-in element without a template, on a tag accepting no shadow root.
     */
    class CopyButtonElement extends core.customElementOf(HTMLButtonElement) {
      public declare label: () => string;
    }
    declareInput(CopyButtonElement, 'label', 'Copy', copyMetadata);
    Object.defineProperty(CopyButtonElement, Symbol.for('Symbol.metadata'), { value: copyMetadata });
    customElements.define('copy-button', CopyButtonElement, { extends: 'button' });

    /**
     * A customized built-in element with a template, on a tag accepting a shadow root.
     */
    class PanelElement extends core.customElementOf(HTMLDivElement) { }
    Object.defineProperty(PanelElement, Symbol.for('Symbol.metadata'), { value: { selector: 'x-panel', extends: 'div' } });
    customElements.define('x-panel', PanelElement, { extends: 'div' });

    beforeAll(async () => {
      _defineServerRender(PanelElement, await compile('<h2>Panel</h2><slot></slot>'));
    });

    it('writes the ones a template renders with their tag and their is first, the shadow root of the one with a template, the attribute waiting for the hydration of the other', async () => {
      class ToolbarElement extends CustomElement { }
      customElements.define('built-in-toolbar', ToolbarElement);
      _defineServerRender(ToolbarElement, await compile('<div is="x-panel" class="wide"><button is="copy-button" label="Copy the code" type="button">Copy</button></div>', [], [], [imported('component', 'x-panel', {}), imported('component', 'copy-button', { label: 'label' })]));

      const html = await renderToString(ToolbarElement);

      expect(html).toContain('<div is="x-panel" class="wide"><template shadowrootmode="open"><h2>Panel</h2><slot></slot></template>');
      expect(html).toContain('<button is="copy-button" type="button" data-xd-client="" aria-label="Copy the code">Copy</button></div>');
    });

    it('gives one with a template the shadow root it attaches, with the options it declares, the components of its template inside', async () => {
      const connected = vi.fn();
      class LeafElement extends CustomElement {
        public onInit(): void {
          connected(this.isConnected, this.parentNode?.nodeType);
        }
      }
      customElements.define('built-in-leaf', LeafElement);
      _defineServerRender(LeafElement, await compile('<i></i>'));
      class FancyElement extends core.customElementOf(HTMLDivElement) { }
      Object.defineProperty(FancyElement, Symbol.for('Symbol.metadata'), { value: { selector: 'fancy-section', extends: 'section', shadowRoot: { delegatesFocus: true } } });
      customElements.define('fancy-section', FancyElement, { extends: 'section' });
      _defineServerRender(FancyElement, await compile('<built-in-leaf></built-in-leaf>', [], [], [imported('component', 'built-in-leaf', {})]));

      expect(await renderToString(FancyElement)).toBe('<section is="fancy-section"><template shadowrootmode="open" shadowrootdelegatesfocus><built-in-leaf><template shadowrootmode="open"><i></i></template></built-in-leaf></template></section>');
      expect(connected).toHaveBeenCalledExactlyOnceWith(true, 11);
    });

    it('renders the root of a page with the tag it extends and its is, without a shadow root when it has no template', async () => {
      expect(await renderToString(CopyButtonElement, { label: 'Paste' })).toBe('<button is="copy-button" data-xd-client="" aria-label="Paste" data-xd-inputs="{&quot;label&quot;:&quot;Paste&quot;}"></button>');
      expect(await renderToString(PanelElement)).toBe('<div is="x-panel"><template shadowrootmode="open"><h2>Panel</h2><slot></slot></template></div>');
    });

    it('writes no end tag for the root extending a void element, and its is on the root rendering only in the browser', async () => {
      class MaskedInputElement extends core.customElementOf(HTMLInputElement) { }
      Object.defineProperty(MaskedInputElement, Symbol.for('Symbol.metadata'), { value: { selector: 'masked-input', extends: 'input' } });
      customElements.define('masked-input', MaskedInputElement, { extends: 'input' });
      class BrowserButtonElement extends core.customElementOf(HTMLButtonElement) { }
      Object.defineProperty(BrowserButtonElement, Symbol.for('Symbol.metadata'), { value: { selector: 'browser-button', extends: 'button', render: false } });
      customElements.define('browser-button', BrowserButtonElement, { extends: 'button' });

      expect(await renderToString(MaskedInputElement)).toBe('<input is="masked-input" data-xd-client="">');
      expect(await renderToString(BrowserButtonElement)).toBe('<button is="browser-button" data-xd-client=""></button>');
    });

    it('checks the origin of the resource a host attribute loads into the native element it extends', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const frameMetadata: DecoratorMetadataObject = { selector: 'embed-frame', extends: 'iframe' };
      declareHostAttribute('src', 'source', frameMetadata);
      class EmbedFrameElement extends core.customElementOf(HTMLIFrameElement) {
        public source = 'https://evil.com/frame.html';
      }
      Object.defineProperty(EmbedFrameElement, Symbol.for('Symbol.metadata'), { value: frameMetadata });
      customElements.define('embed-frame', EmbedFrameElement, { extends: 'iframe' });

      expect(await renderToString(EmbedFrameElement)).toBe('<iframe is="embed-frame" data-xd-client=""></iframe>');
    });

    it('records the events a customized built-in element without a template listens to on its element', async () => {
      expect(await ssr.renderToString(CopyButtonElement)).toMatch(/<\/button><script>\(.*"click".*<\/script>$/s);
    });
  });

  it('gives the current value of the signals of other sources, following none of them', async () => {
    const subscribe = vi.fn();
    const callback = vi.fn();
    class SourcesCard extends CustomElement {
      public readonly text = signal('ada');
      public readonly settled = debounced(this.text, 100);
      public readonly width = fromEvent(subscribe, 'resize', () => 0);
      public readonly messages = fromObservable({ subscribe }, { initial: 'none' });

      public onInit(): void {
        watch(this.text, callback, { owner: this, immediate: true });
        watch(this.text, callback, { owner: null, immediate: true });
      }
    }
    customElements.define('sources-card', SourcesCard);
    _defineServerRender(SourcesCard, await compile('<p>{ settled() } { width() } { messages() }</p>'));

    expect(await renderToString(SourcesCard)).toContain('<p><!---->ada<!----> <!---->0<!----> <!---->none</p>');
    await new Promise(resolve => setTimeout(resolve));
    expect(subscribe).not.toHaveBeenCalled();
    expect(callback).not.toHaveBeenCalled();
  });

  describe('resources', () => {
    /**
     * The state script of the resources of a page.
     */
    const resourceScript = (values: Record<string, unknown[]>) => `<script type="application/json" data-xd-state>${JSON.stringify({ 'xaendar.resource': values })}</script>`;

    it('starts the resources of a component after its inputs and before its onInit, waits for them before writing it, and transfers the ones holding a key', async () => {
      const log = new Array<string>();
      const later = Promise.withResolvers<number>();
      class ResourceCard extends CustomElement {
        public readonly name = signal('ada');
        public readonly user = resource(() => this.name(), ({ params }) => {
          log.push(`load ${params}`);
          return Promise.resolve(params.toUpperCase());
        }, { owner: this, key: name => `user:${name}` });
        public readonly count = resource(() => 1, () => 1, { owner: this, key: 'count' });
        public declare extra: ReturnType<typeof resource<number, number>>;

        public onInit(): void {
          log.push(`onInit ${this.user.status()}`);
          this.extra = resource(() => 1, () => later.promise, { owner: this });
          // Settled at once: nothing to wait for, transferred all the same
          resource(() => 1, () => 3, { owner: this, key: 'settled' });
        }
      }
      class ResourcePage extends CustomElement { }
      customElements.define('resource-card', ResourceCard);
      customElements.define('resource-page', ResourcePage);
      _defineServerRender(ResourceCard, await compile('<p>{ user() } { count() } { extra() }</p>'));
      _defineServerRender(ResourcePage, await compile('<resource-card><b>light</b></resource-card><i>after</i>', [], [], [imported('component', 'resource-card', {})]));

      const html = renderToString(ResourcePage);
      await Promise.resolve();
      expect(log).toEqual(['load ada', 'onInit loading']);
      later.resolve(2);
      expect(await html).toBe(`<resource-page><template shadowrootmode="open"><resource-card><template shadowrootmode="open"><p><!---->ADA<!----> <!---->1<!----> <!---->2</p></template><b>light</b></resource-card><i>after</i></template></resource-page>${resourceScript({ 'user:ada': ['ADA'], count: [1], settled: [3] })}`);
    });

    it('renders the branch of an @await its resources select once they settle: the content, the @error with its error, nothing for an idle one', async () => {
      class AwaitCard extends CustomElement {
        public readonly user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, key: 'await-user' });
        public readonly failing = resource(() => 1, (): Promise<string> => Promise.reject(new Error('down')), { owner: this, key: 'await-failing' });
        public readonly idle = resource(() => undefined, () => 'never', { owner: this });
      }
      customElements.define('await-card', AwaitCard);
      _defineServerRender(AwaitCard, await compile([
        '@await (user) {<p>{ user() }</p>} @loading {<i>loading</i>}',
        '@await (user, failing) {<p>{ user() }</p>} @error (error) {<b>{ error.message }</b>}',
        '@await (failing) {<p>shown</p>}',
        '<hr />@await (idle) {<p>{ idle() }</p>} @loading {<i>loading</i>}'
      ].join('')));

      expect(await renderToString(AwaitCard)).toBe(`<await-card><template shadowrootmode="open"><!--xd-a:0--><p><!---->Ada</p><!--/xd-a--><!--xd-a:2--><b><!---->down</b><!--/xd-a--><!--xd-a:2--><!--/xd-a--><hr><!--xd-a--></template></await-card>${resourceScript({ 'await-user': ['Ada'], 'await-failing': [{ $: 'undefined' }, 'down'] })}`);
    });

    it('renders a resource in error, transferring the message of its error, and loads nothing for undefined params', async () => {
      class FailingCard extends CustomElement {
        public readonly user = resource(() => 1, (): Promise<string> => Promise.reject(new Error('down')), { owner: this, key: 'user', defaultValue: 'nobody' });
        public readonly plain = resource(() => 1, () => Promise.reject('refused'), { owner: this, key: 'plain' });
        public readonly idle = resource(() => undefined, () => 'never', { owner: this, key: 'idle' });
      }
      customElements.define('failing-resource-card', FailingCard);
      _defineServerRender(FailingCard, await compile('<p>{ user.status() } { user() } { idle.status() }</p>'));
      expect(await renderToString(FailingCard)).toBe(`<failing-resource-card><template shadowrootmode="open"><p><!---->error<!----> <!---->nobody<!----> <!---->idle</p></template></failing-resource-card>${resourceScript({ user: ['nobody', 'down'], plain: [{ $: 'undefined' }, 'refused'] })}`);
    });

    it('leaves out with a warning a key given with other values or with a value the HTML cannot carry, never failing the page', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      class Opaque { }
      class TransferCard extends CustomElement {
        public readonly opaque = resource(() => 1, () => new Opaque(), { owner: this, key: 'opaque' });
        // Its key left out: its component may hold the value not transferred
        public readonly afterOpaque = resource(() => 1, () => 'plain', { owner: this, key: 'opaque' });
        public readonly plain = resource(() => 1, () => 'plain', { owner: this, key: 'unreadable' });
        public readonly unreadable = resource(() => 1, () => new Opaque(), { owner: this, key: 'unreadable' });
        public readonly first = resource(() => 1, () => 'first', { owner: this, key: 'shared' });
        public readonly same = resource(() => 1, () => 'first', { owner: this, key: 'shared' });
        public readonly second = resource(() => 1, () => 'second', { owner: this, key: 'shared' });
        public readonly third = resource(() => 1, () => 'third', { owner: this, key: 'shared' });
        public readonly kept = resource(() => 1, () => 'kept', { owner: this, key: 'kept' });
        public readonly unkeyed = resource(() => 1, () => 'unkeyed', { owner: this });
      }
      class ConflictCard extends CustomElement {
        public readonly first = resource(() => 1, () => 'first', { owner: this, key: 'shared' });
        public readonly second = resource(() => 1, () => 'second', { owner: this, key: 'shared' });
      }
      customElements.define('transfer-card', TransferCard);
      customElements.define('conflict-card', ConflictCard);
      _defineServerRender(TransferCard, await compile('<p>{ second() }</p>'));
      _defineServerRender(ConflictCard, await compile('<p>{ second() }</p>'));
      try {
        expect(await renderToString(TransferCard)).toBe(`<transfer-card><template shadowrootmode="open"><p><!---->second</p></template></transfer-card>${resourceScript({ kept: ['kept'] })}`);
        expect(warn.mock.calls.map(([message]) => String(message).split(':')[1])).toEqual([' the value of the resource opaque is not transferred, the browser loads it again', ' the value of the resource unreadable is not transferred, the browser loads it again', ' two resources of the page give the key shared with other values']);
        // The message names the resource, not its entry
        expect(warn.mock.calls[0][0]).toContain('loads it again: the resource opaque is an instance of Opaque, which cannot be written into the HTML');
        expect(await renderToString(ConflictCard)).toBe('<conflict-card><template shadowrootmode="open"><p><!---->second</p></template></conflict-card>');
      } finally {
        warn.mockRestore();
      }
    });

    it('leaves out with a warning a value nested too deep to be written, never failing the page', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      class DeepCard extends CustomElement {
        public readonly replies = resource(() => 1, () => JSON.parse(`${'['.repeat(100_000)}${']'.repeat(100_000)}`) as unknown[], { owner: this, key: 'replies' });
        public readonly kept = resource(() => 1, () => 'kept', { owner: this, key: 'kept' });
      }
      customElements.define('deep-card', DeepCard);
      _defineServerRender(DeepCard, await compile('<p>{ replies().length }</p>'));
      try {
        expect(await renderToString(DeepCard)).toBe(`<deep-card><template shadowrootmode="open"><p><!---->1</p></template></deep-card>${resourceScript({ kept: ['kept'] })}`);
        expect(warn.mock.calls.map(([message]) => String(message))).toEqual([expect.stringMatching(/^Xaendar: the value of the resource replies is not transferred, the browser loads it again: /)]);
      } finally {
        warn.mockRestore();
      }
    });

    it('serializes once the values it transfers', async () => {
      const read = vi.fn(() => 'Ada');
      class OnceCard extends CustomElement {
        public readonly user = resource(() => 1, () => Object.defineProperty({}, 'name', { enumerable: true, get: read }) as { name: string }, { owner: this, key: 'once' });
      }
      customElements.define('once-card', OnceCard);
      _defineServerRender(OnceCard, await compile('<p>{ user.status() }</p>'));
      expect(await renderToString(OnceCard)).toContain(resourceScript({ once: [{ name: 'Ada' }] }));
      expect(read).toHaveBeenCalledOnce();
    });

    it('rejects a page whose transfer state already holds the key of the resources', async () => {
      class KeyedCard extends CustomElement {
        public readonly user = resource(() => 1, () => 'Ada', { owner: this, key: 'user' });
      }
      customElements.define('keyed-card', KeyedCard);
      _defineServerRender(KeyedCard, await compile('<p>{ user() }</p>'));
      await expect(renderToString(KeyedCard, undefined, { state: { 'xaendar.resource': {} } })).rejects.toThrow('The key xaendar.resource of the transfer state holds the values of the resources');
      expect(await renderToString(KeyedCard, undefined, { state: { other: 1 } })).toContain(resourceScript({ user: ['Ada'] }));
      // Reserved on every page: the browser reads it whether a resource gives a value or not
      class UnkeyedCard extends CustomElement { }
      customElements.define('unkeyed-card', UnkeyedCard);
      _defineServerRender(UnkeyedCard, await compile('<p>plain</p>'));
      await expect(renderToString(UnkeyedCard, undefined, { state: { 'xaendar.resource': { user: ['forged'] } } })).rejects.toThrow('The key xaendar.resource of the transfer state holds the values of the resources');
    });

    it('transfers a value under any key, one from the URL included, and leaves out with a warning the value whose key or error throws', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      class AnyKeyCard extends CustomElement {
        public readonly slug = signal('__proto__');
        public readonly post = resource(() => this.slug(), slug => `post ${slug.params}`, { owner: this, key: slug => slug });
        // A key function throwing what is no Error, written as its text
        public readonly broken = resource(() => 1, () => 'x', { owner: this, key: (): string => {
          throw 'no key';
        } });
        public readonly opaque = resource(() => 1, (): Promise<string> => Promise.reject(Object.create(null)), { owner: this, key: 'opaque' });
        // Left out with it: its component may show the error, whose text the page cannot carry
        public readonly sameKey = resource(() => 1, () => Promise.resolve('fine'), { owner: this, key: 'opaque' });
      }
      customElements.define('any-key-card', AnyKeyCard);
      _defineServerRender(AnyKeyCard, await compile('<p>{ post() }</p>'));
      try {
        expect(await renderToString(AnyKeyCard)).toBe(`<any-key-card><template shadowrootmode="open"><p><!---->post __proto__</p></template></any-key-card>${resourceScript({ ['__proto__']: ['post __proto__'] })}`);
        expect(warn.mock.calls.map(([message]) => String(message))).toEqual(['Xaendar: the value of a resource is not transferred, the browser loads it again: no key', expect.stringMatching(/^Xaendar: the value of the resource opaque is not transferred, the browser loads it again: Cannot convert object to primitive value/)]);
      } finally {
        warn.mockRestore();
      }
    });

    it('starts the resources another one gives params to once it settles, whatever their order, without waiting for the slower ones, and transfers them', async () => {
      const loads = new Array<string>();
      const slow = Promise.withResolvers<string>();
      const load = <Value>(name: string, value: Value) => {
        loads.push(name);
        return Promise.resolve(value);
      };
      class ChainCard extends CustomElement {
        public readonly lines: Resource<string | undefined> = resource(() => this.orders()?.[0], ({ params }) => load(`lines ${params}`, 'pen'), { owner: this, key: id => `lines:${id}` });
        public readonly user = resource(() => 1, ({ params }) => load(`user ${params}`, { id: 7 }), { owner: this, key: 'user' });
        // The params throw until the user is there
        public readonly orders: Resource<number[] | undefined> = resource(() => this.user()!.id, ({ params }) => load(`orders ${params}`, [40, 41]), { owner: this, key: id => `orders:${id}` });
        public readonly slow = resource(() => 1, () => slow.promise, { owner: this });
        public readonly never = resource(() => this.slow() === 'other' ? 1 : undefined, () => load('never', 'never'), { owner: this, key: 'never' });
        public declare created: Resource<string | undefined>;
        public readonly creating = resource(() => this.user()?.id, () => {
          this.created = resource(() => 1, () => load('created', 'new'), { owner: this });
          this.dropped[Symbol.dispose]();
          return 'at once';
        }, { owner: this });
        public readonly dropped = resource(() => this.user()?.id, () => load('dropped', 'dropped'), { owner: this, key: 'dropped' });
      }
      customElements.define('chain-card', ChainCard);
      _defineServerRender(ChainCard, await compile('@await (user, orders, lines) {<p>{ orders().length } { lines() } { slow() } { created() } { creating() }</p>}@await (never) {<i>never</i>}'));

      const html = renderToString(ChainCard);
      await new Promise(resolve => setTimeout(resolve));
      expect(loads).toEqual(['user 1', 'orders 7', 'created', 'lines 40']);
      slow.resolve('slow');
      expect(await html).toBe(`<chain-card><template shadowrootmode="open"><!--xd-a:0--><p><!---->2<!----> <!---->pen<!----> <!---->slow<!----> <!---->new<!----> <!---->at once</p><!--/xd-a--><!--xd-a--></template></chain-card>${resourceScript({ user: [{ id: 7 }], 'orders:7': [[40, 41]], 'lines:40': ['pen'] })}`);
      expect(loads).toHaveLength(4);
    });

    it('starts the resources its onInit gives params to, and the ones a value given at once does, whatever their order', async () => {
      const load = <Value>(value: Value) => vi.fn(() => value);
      const loaders = { lines: load('pen'), orders: load([40]), user: load(7), notes: load(Promise.resolve('note')), never: load('never') };
      class GivenCard extends CustomElement {
        public readonly page = signal<number | undefined>(undefined);
        public readonly notes = resource(() => this.page(), loaders.notes, { owner: this, key: id => `notes:${id}` });
        public readonly lines: Resource<string | undefined> = resource(() => this.orders()?.[0], loaders.lines, { owner: this, key: 'lines' });
        public readonly orders: Resource<number[] | undefined> = resource(() => this.user(), loaders.orders, { owner: this, key: 'orders' });
        public readonly user = resource(() => 1, loaders.user, { owner: this, key: 'user' });
        public readonly never = resource(() => this.page() === 1 ? 1 : undefined, loaders.never, { owner: this, key: 'never' });

        public onInit(): void {
          this.page.set(3);
        }
      }
      customElements.define('given-card', GivenCard);
      _defineServerRender(GivenCard, await compile('<p>{ notes() } { lines() }</p>'));
      expect(await renderToString(GivenCard)).toBe(`<given-card><template shadowrootmode="open"><p><!---->note<!----> <!---->pen</p></template></given-card>${resourceScript({ user: [7], orders: [[40]], lines: ['pen'], 'notes:3': ['note'] })}`);
      expect(Object.values(loaders).map(loader => loader.mock.calls.length)).toEqual([1, 1, 1, 1, 0]);
    });

    it('waits for the only resource of a component, created by its onInit', async () => {
      class InitCard extends CustomElement {
        public declare user: Resource<string | undefined>;

        public onInit(): void {
          this.user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, key: 'user' });
        }
      }
      customElements.define('init-card', InitCard);
      _defineServerRender(InitCard, await compile('<p>{ user() }</p>'));
      expect(await renderToString(InitCard)).toBe(`<init-card><template shadowrootmode="open"><p><!---->Ada</p></template></init-card>${resourceScript({ user: ['Ada'] })}`);
    });

    it('starts no resource another one gives params to once the page is over, and transfers none of a content its @try drops', async () => {
      const user = Promise.withResolvers<number>();
      const loads = new Array<number>();
      class OverCard extends CustomElement {
        public readonly user = resource(() => 1, () => user.promise, { owner: this });
        public readonly orders = resource(() => this.user(), ({ params }) => {
          loads.push(params);
          return Promise.resolve('orders');
        }, { owner: this, key: 'orders' });

        public fail(): string {
          throw new Error(this.orders());
        }
      }
      class DroppingPage extends CustomElement { }
      customElements.define('over-card', OverCard);
      customElements.define('dropping-page', DroppingPage);
      _defineServerRender(OverCard, await compile('<p>{ fail() }</p>'));
      _defineServerRender(DroppingPage, await compile('@try {<over-card></over-card>} @catch (error) {<b>{ error.message }</b>}', [], [], [imported('component', 'over-card', {})]));

      const controller = new AbortController();
      const aborted = renderToString(OverCard, undefined, { signal: controller.signal });
      controller.abort(new Error('left'));
      await expect(aborted).rejects.toThrow('left');
      user.resolve(7);
      await new Promise(resolve => setTimeout(resolve));
      expect(loads).toEqual([]);

      expect(await renderToString(DroppingPage)).toBe('<dropping-page><template shadowrootmode="open"><!--xd-t:1--><b><!---->orders</b></template></dropping-page>');
      expect(loads).toEqual([7]);
    });

    it('transfers only the values the HTML shows: not of a resource disposed before its component starts, nor of one started once its component is written, unless it settled at once', async () => {
      const loads = new Array<string>();
      class LateCard extends CustomElement {
        public readonly dropped = resource(() => 1, () => {
          loads.push('dropped');
          return 'dropped';
        }, { owner: this, key: 'dropped' });
        public declare late: Resource<string | undefined> | undefined;
        public declare sync: Resource<string | undefined> | undefined;

        public constructor() {
          super();
          this.dropped[Symbol.dispose]();
        }

        public lazy(): string {
          this.late ??= resource(() => 1, () => Promise.resolve('late'), { owner: this, key: 'late' });
          this.sync ??= resource(() => 1, () => 'sync', { owner: this, key: 'sync' });
          return `${this.late.status()} ${this.sync()}`;
        }
      }
      customElements.define('late-card', LateCard);
      _defineServerRender(LateCard, await compile('<p>{ lazy() }</p>'));
      expect(await renderToString(LateCard)).toBe(`<late-card><template shadowrootmode="open"><p><!---->loading sync</p></template></late-card>${resourceScript({ sync: ['sync'] })}`);
      expect(loads).toEqual([]);
    });

    it('catches in a @try what the template of a component waiting for its resources throws, as a browser does in its first render', async () => {
      const slow = Promise.withResolvers<string | null>();
      class WaitingCard extends CustomElement {
        public readonly user = resource(() => 1, () => Promise.resolve<{ name: string } | null>(null), { owner: this, key: 'waiting' });

        public name(): string {
          return this.user()!.name;
        }
      }
      class ReadyCard extends CustomElement {
        public readonly user = resource(() => 1, () => Promise.resolve('Ada'), { owner: this, key: 'ready' });
      }
      class SlowCard extends CustomElement {
        public readonly user = resource(() => 1, () => slow.promise, { owner: this });
      }
      class TryingPage extends CustomElement { }
      class NestedPage extends CustomElement { }
      class UncaughtPage extends CustomElement { }
      customElements.define('resource-waiting-card', WaitingCard);
      customElements.define('ready-card', ReadyCard);
      customElements.define('slow-card', SlowCard);
      customElements.define('trying-page', TryingPage);
      customElements.define('nested-page', NestedPage);
      customElements.define('uncaught-page', UncaughtPage);
      _defineServerRender(WaitingCard, await compile('<p>{ name() }</p>'));
      _defineServerRender(ReadyCard, await compile('<p>{ user() }</p>'));
      _defineServerRender(SlowCard, await compile('<p>{ user() }</p>'));
      const cards = [imported('component', 'resource-waiting-card', {}), imported('component', 'ready-card', {}), imported('component', 'slow-card', {})];
      _defineServerRender(TryingPage, await compile('@try {<ready-card></ready-card>} @catch {<i>never</i>}<hr />@try {<ready-card></ready-card><resource-waiting-card></resource-waiting-card><resource-waiting-card></resource-waiting-card>} @catch (error) {<i>{ error.constructor.name }</i>}', [], [], cards));
      _defineServerRender(NestedPage, await compile('@try {<b>outer</b>@try {<resource-waiting-card></resource-waiting-card>} @catch (error) {<i>{ error.missing.name }</i>}} @catch (error) {<u>outer caught</u>}', [], [], cards));
      _defineServerRender(UncaughtPage, await compile('<resource-waiting-card></resource-waiting-card>', [], [], cards));

      const ready = '<ready-card><template shadowrootmode="open"><p><!---->Ada</p></template></ready-card>';
      // Only the resources of a content written are transferred
      expect(await renderToString(TryingPage)).toBe(`<trying-page><template shadowrootmode="open"><!--xd-t:0-->${ready}<!--/xd-t--><hr><!--xd-t:1--><i><!---->TypeError</i></template></trying-page>${resourceScript({ ready: ['Ada'] })}`);
      expect(await renderToString(NestedPage)).toBe('<nested-page><template shadowrootmode="open"><!--xd-t:1--><u>outer caught</u></template></nested-page>');
      await expect(renderToString(UncaughtPage)).rejects.toThrow(TypeError);

      // A @catch renders outside of its @try: what a component of it waiting for its resources throws reaches the outer one
      class SyncThrowCard extends CustomElement {
        public readonly user = resource(() => 1, () => 'thrown', { owner: this, key: 'thrown' });

        public onInit(): void {
          throw new Error('at once');
        }
      }
      class SyncKeyedCard extends CustomElement {
        public readonly user = resource(() => 1, () => 'now', { owner: this, key: 'now' });
      }
      class HandedPage extends CustomElement { }
      class DroppedPage extends CustomElement { }
      class SyncCatchPage extends CustomElement { }
      class OuterCatchPage extends CustomElement { }
      customElements.define('sync-throw-card', SyncThrowCard);
      customElements.define('sync-catch-page', SyncCatchPage);
      customElements.define('outer-catch-page', OuterCatchPage);
      customElements.define('sync-keyed-card', SyncKeyedCard);
      customElements.define('handed-page', HandedPage);
      customElements.define('dropped-page', DroppedPage);
      _defineServerRender(SyncThrowCard, await compile('<p>never</p>'));
      _defineServerRender(SyncKeyedCard, await compile('<p>{ user() }</p>'));
      const throwing = [...cards, imported('component', 'sync-throw-card', {}), imported('component', 'sync-keyed-card', {})];
      _defineServerRender(SyncCatchPage, await compile('@try {<sync-throw-card></sync-throw-card>} @catch {<resource-waiting-card></resource-waiting-card>}', [], [], throwing));
      _defineServerRender(OuterCatchPage, await compile('@try {@try {<sync-throw-card></sync-throw-card>} @catch {<resource-waiting-card></resource-waiting-card>}} @catch {<u>outer</u>}', [], [], throwing));
      await expect(renderToString(SyncCatchPage)).rejects.toThrow(TypeError);
      expect(await renderToString(OuterCatchPage)).toBe('<outer-catch-page><template shadowrootmode="open"><!--xd-t:1--><u>outer</u></template></outer-catch-page>');
      // The resources of an inner block written go with its outer one: transferred once it is written, dropped with it
      _defineServerRender(HandedPage, await compile('@try {@try {<sync-keyed-card></sync-keyed-card>} @catch {<i>inner</i>}} @catch {<u>outer</u>}', [], [], throwing));
      _defineServerRender(DroppedPage, await compile('@try {@try {<sync-keyed-card></sync-keyed-card>} @catch {<i>inner</i>}<sync-throw-card></sync-throw-card>} @catch {<u>outer</u>}', [], [], throwing));
      const keyed = '<sync-keyed-card><template shadowrootmode="open"><p><!---->now</p></template></sync-keyed-card>';
      expect(await renderToString(HandedPage)).toBe(`<handed-page><template shadowrootmode="open"><!--xd-t:0--><!--xd-t:0-->${keyed}</template></handed-page>${resourceScript({ now: ['now'] })}`);
      expect(await renderToString(DroppedPage)).toBe('<dropped-page><template shadowrootmode="open"><!--xd-t:1--><u>outer</u></template></dropped-page>');
      // An inner block settling once its outer one dropped its content: its resources go nowhere
      class LateDroppedPage extends CustomElement { }
      customElements.define('late-dropped-page', LateDroppedPage);
      _defineServerRender(LateDroppedPage, await compile('@try {@try {<ready-card></ready-card>} @catch {<i>inner</i>}<sync-throw-card></sync-throw-card>} @catch {<u>outer</u>}', [], [], throwing));
      expect(await renderToString(LateDroppedPage)).toBe('<late-dropped-page><template shadowrootmode="open"><!--xd-t:1--><u>outer</u></template></late-dropped-page>');
      await new Promise(resolve => setTimeout(resolve));

      // The page over while a part of the @try still waits: nothing more is written
      class AbortedPage extends CustomElement { }
      customElements.define('resource-aborted-page', AbortedPage);
      _defineServerRender(AbortedPage, await compile('@try {<resource-waiting-card></resource-waiting-card><slow-card></slow-card>} @catch {<i>caught</i>}', [], [], cards));
      const controller = new AbortController();
      const page = renderToString(AbortedPage, undefined, { signal: controller.signal });
      await new Promise(resolve => setTimeout(resolve));
      controller.abort(new Error('gone'));
      await expect(page).rejects.toThrow('gone');
      slow.resolve('late');
      await new Promise(resolve => setTimeout(resolve));
    });

    it('aborts what still loads once the page is over, and loads nothing for a resource without owner, of an owner that never starts, or created once the component is written', async () => {
      const signals = new Array<AbortSignal>();
      const loads = new Array<string>();
      const settled = Promise.withResolvers<string>();
      const hanging = ({ abortSignal }: { abortSignal: AbortSignal }) => {
        signals.push(abortSignal);
        return settled.promise;
      };
      class HangingCard extends CustomElement {
        public readonly user = resource(() => 1, hanging, { owner: this });
        public readonly standalone = resource(() => 1, () => {
          loads.push('standalone');
          return 'x';
        }, { owner: null });
        public readonly directive = resource(() => 1, () => {
          loads.push('directive');
          return 'x';
        }, { owner: { effect: () => () => undefined } });

        public created(): string {
          resource(() => 1, () => {
            loads.push('created');
            return 'x';
          }, { owner: this });
          return 'written';
        }
      }
      customElements.define('hanging-card', HangingCard);
      _defineServerRender(HangingCard, await compile('<p>{ created() }</p>'));
      const controller = new AbortController();
      const page = renderToString(HangingCard, undefined, { signal: controller.signal });
      await Promise.resolve();
      controller.abort(new Error('too long'));
      await expect(page).rejects.toThrow('too long');
      expect(signals.map(signal => signal.aborted)).toEqual([true]);
      // Settling once the page is over, its component is not written: its template never runs
      settled.resolve('late');
      await new Promise(resolve => setTimeout(resolve));
      expect(loads).toEqual([]);

      // A subclass would run the field initializers of HangingCard too
      class CreatingCard extends CustomElement {
        public readonly user = resource(() => 1, () => 'Ada', { owner: this });
        public readonly created = HangingCard.prototype.created;
      }
      customElements.define('creating-card', CreatingCard);
      _defineServerRender(CreatingCard, await compile('<p>{ created() } { user() }</p>'));
      expect(await renderToString(CreatingCard)).toBe('<creating-card><template shadowrootmode="open"><p><!---->written<!----> <!---->Ada</p></template></creating-card>');
      // The hanging page was never written: only the second one created a resource while it rendered
      expect(loads).toEqual(['created']);
    });
  });
});
